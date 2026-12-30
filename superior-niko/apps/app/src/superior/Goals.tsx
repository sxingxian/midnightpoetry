// Goals for the Zorix bots, as in the approved mockup: what waits for the person first, then one goal with its plan, what
// each bot did and why Niko kept it or sent it back. What was asked and answered in full opens on each step.
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api } from '@niko/ui';
import { GOAL_LIMITS, needsYou, type GoalInfo, type GoalRecord, type GoalStep } from '@niko/shared';
import { useShared } from './Frame';
import { View } from './Pages';

type All = { goals: GoalInfo[]; today: number; blocked: string | null };
const message = (e: unknown) => (e as Error).message;
const live = (g: GoalInfo) => g.status === 'planning' || g.status === 'work';
const day = (ms: number) => { const d = new Date(ms), gone = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 86400_000); return gone === 0 ? 'today' : gone === 1 ? 'yesterday' : gone < 7 && gone > 0 ? `on ${d.toLocaleDateString(undefined, { weekday: 'long' })}` : `on ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}`; };
const state = (g: GoalInfo) => (g.status === 'planning' ? 'Making a plan' : g.status === 'plan' ? 'Waiting for your yes' : g.status === 'done' ? 'Done' : g.status === 'stopped' ? 'Stopped' : g.ask ? (g.ask.kind === 'bot' ? `${g.ask.from} asks you something` : 'I need to know something') : g.wait ? 'Paused' : 'Working on it');

export function Goals() {
  const { tell, reload } = useShared();
  const [all, setAll] = useState<All | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState(''), [sure, setSure] = useState(''), detail = useRef<HTMLElement>(null);
  const load = useCallback(async () => { try { setAll(await api<All>('/superior/goals')); setErr(''); } catch (e) { setErr(message(e)); } }, []);
  useEffect(() => { void load(); }, [load]);
  // Set by voice or in words while this page is open.
  useEffect(() => { const on = () => { setPicked(''); void load(); }; window.addEventListener('niko:goal', on); return () => window.removeEventListener('niko:goal', on); }, [load]);
  const planning = !!all?.goals.some((g) => g.status === 'planning'), running = !!all?.goals.some(live);
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, planning ? 3000 : 15_000);
    return () => window.clearInterval(t);
  }, [running, planning, load]);
  /** True when it worked. */
  const act = async (path: string, said?: string, body: object = {}): Promise<boolean> => {
    setBusy(true); setErr('');
    try { await api(`/superior/goals${path}`, { method: 'POST', body }); if (said) tell(said); void reload().catch(() => undefined); await load(); setSure(''); return true; }
    catch (e) { const why = message(e); await load(); setErr(why); return false; } finally { setBusy(false); }
  };
  const goals = all?.goals ?? [], needs = goals.filter(needsYou), going = goals.filter((g) => live(g) && !needsYou(g)), past = goals.filter((g) => g.status === 'done' || g.status === 'stopped');
  const g = goals.find((x) => x.id === picked) ?? needs[0] ?? going[0] ?? past[0], work = goals.filter((x) => x.status === 'work').length;
  const pick = (id: string) => { setPicked(id); setSure(''); setErr(''); if (innerWidth <= 960) requestAnimationFrame(() => detail.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth', block: 'start' })); };
  return (
    <View title="Goals" err={err} sub={all ? `${work} of ${GOAL_LIMITS.running} running. ${all.today} of ${GOAL_LIMITS.day} tasks used in the last 24 hours.` : undefined}>
      {all?.blocked && <p className="sn-ask2">{all.blocked} <Link to={/Connections/.test(all.blocked) ? '/connections' : '/apps/zorix'}>{/Connections/.test(all.blocked) ? 'Open Connections' : 'Open Zorix’s page'}</Link></p>}
      {all && !goals.length && !all.blocked && <NewGoal busy={busy} onSet={(text) => act('', 'I’m making a plan. Nothing starts before you say yes.', { text })} />}
      {goals.length > 0 && <div className="sn-goals">
        <nav aria-label="Your goals">
          {([['Needs you', needs], ['Working on it', going], ['Earlier', past]] as [string, GoalInfo[]][]).map(([name, list]) => list.length > 0 && <section key={name}><h3>{name}</h3>{list.map((x) => <button key={x.id} aria-current={x.id === g?.id} onClick={() => pick(x.id)}>{x.title}<small className={needsYou(x) || x.wait ? 'sn-need' : live(x) ? 'sn-live' : ''}>{state(x)}</small></button>)}</section>)}
          {!all?.blocked && <button className="sn-new" aria-expanded={sure === 'new'} onClick={() => setSure(sure === 'new' ? '' : 'new')}>New goal</button>}
          {work > 0 && (sure === 'all' ? <Sure yes="Yes, stop everything" busy={busy} onYes={() => void act('/stop', 'Everything I gave your bots is stopped.')} onNo={() => setSure('')} /> : <button className="sn-new" onClick={() => setSure('all')}>Stop everything</button>)}
        </nav>
        {sure === 'new' ? <NewGoal busy={busy} onSet={async (text) => { const ok = await act('', 'I’m making a plan. Nothing starts before you say yes.', { text }); if (ok) setPicked(''); return ok; }} />
          : g && <Goal key={g.id} g={g} busy={busy} sure={sure} setSure={setSure} act={act} at={detail} />}
      </div>}
    </View>
  );
}

function Sure({ yes, onYes, onNo, busy, children }: { yes: string; onYes: () => void; onNo: () => void; busy: boolean; children?: ReactNode }) {
  return <div className="sn-row"><button className="sn-b sn-p" disabled={busy} onClick={onYes}>{yes}</button><button className="sn-b" onClick={onNo}>Keep going</button>{children}</div>;
}
/** A few words to send: a goal, an answer or what should change. */
function Say({ label, hint, send, busy, max, min = 2, onSend, children }: { label: string; hint: string; send: string; busy: boolean; max: number; min?: number; onSend: (text: string) => Promise<boolean>; children?: ReactNode }) {
  const [text, setText] = useState('');
  const go = async (e: FormEvent) => { e.preventDefault(); if (await onSend(text.trim())) setText(''); };
  return <form className="sn-sayit" onSubmit={go}><textarea aria-label={label} placeholder={hint} rows={3} maxLength={max} value={text} onChange={(e) => setText(e.target.value)} /><div className="sn-row"><button className="sn-b sn-p" disabled={busy || text.trim().length < min}>{send}</button>{children}</div></form>;
}
function NewGoal({ onSet, busy }: { onSet: (text: string) => Promise<boolean>; busy: boolean }) {
  return (
    <section className="sn-goal"><h2>What do you want to reach?</h2>
      <Say label="Your goal" hint="Find the best way to launch my photo app, without paid ads" send="Make a plan" busy={busy} max={GOAL_LIMITS.said} min={10} onSend={onSet} />
      <p className="sn-m sn-s">Say what matters to you: who it is for, what to leave out, by when. Your bots get these words, so leave out anything private. You can also say it: “Niko, set a goal: find the best way to launch my photo app”.</p>
    </section>
  );
}

function Goal({ g, busy, sure, setSure, act, at }: { g: GoalInfo; busy: boolean; sure: string; setSure: (s: string) => void; act: (path: string, said?: string, body?: object) => Promise<boolean>; at: React.RefObject<HTMLElement | null> }) {
  const p = `/${g.id}`, by = new Date((g.started ?? 0) + g.days * 86400_000), days = (n: number) => (n === 1 ? 'one day' : `${n} days`);
  return (
    <section className="sn-goal" ref={at} aria-label={g.title}>
      <div><h2>{g.title}</h2><p className="sn-m">{g.status === 'done' ? `Finished ${day(g.updated)}.` : g.status === 'stopped' ? `Stopped ${day(g.updated)}.` : `You asked ${day(g.created)}. ${state(g)}.`}</p></div>
      {g.status === 'planning' && <p className="sn-m" role="status">I’m working out the steps. This takes a minute or so, and you can leave this page.</p>}
      {g.ask && <div className="sn-ask2">
        <h3>{g.ask.kind === 'bot' ? `${g.ask.from} asks: ${g.ask.question}` : g.ask.question}</h3>
        {g.ask.kind === 'bot' && <p className="sn-m sn-s">I looked in your goal and your earlier answers. Neither says it, so I’m asking you.</p>}
        {g.ask.last ? <div className="sn-row">{g.ask.use && <button className="sn-b sn-p" disabled={busy} onClick={() => void act(`${p}/use`, 'I’ll go on with what there is.')}>Use it as it is</button>}</div>
          : <Say key={g.ask.question} label="Your answer" hint="Your answer" send="Send answer" busy={busy} max={g.ask.kind === 'bot' ? 1500 : 800} onSend={(text) => act(`${p}/answer`, 'Thank you. I’ll go on with that.', { text })}>{g.ask.use && <button type="button" className="sn-b" disabled={busy} onClick={() => void act(`${p}/use`, 'I’ll go on with what there is.')}>Use it as it is</button>}</Say>}
      </div>}
      {g.wait && <p className="sn-ask2" role="status">{g.wait}</p>}
      {g.sum && <p className="sn-sum">{g.sum}</p>}
      {g.steps.length > 0 && g.status !== 'planning' && <>
        <h3>{g.status === 'plan' ? 'My plan' : g.status === 'work' ? 'Steps so far' : 'How it went'}</h3>
        <ol className="sn-plan">{g.steps.map((s, i) => <StepRow key={i} s={s} goal={g} at={i} />)}</ol>
        <dl className="sn-facts">
          <div><dt>Done means</dt><dd>{g.done}</dd></div>
          <div><dt>Limits</dt><dd>{g.status === 'plan' ? `${GOAL_LIMITS.tasks} tasks and ${days(g.days)} at most. If that isn’t enough, I stop and tell you.` : `${g.used} of ${GOAL_LIMITS.tasks} tasks used.${g.status === 'work' ? ` Ends by ${by.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} at the latest.` : ''}`}</dd></div>
          {(g.status === 'plan' || g.status === 'work') && <div><dt>Always your yes</dt><dd>Posting, spending, prices, code, and anything outside this plan.</dd></div>}
        </dl>
      </>}
      {g.status === 'plan' && (sure === 'change' ? <Say label="What should be different" hint="What should be different?" send="Plan it again" busy={busy} max={800} onSend={(text) => act(`${p}/change`, 'I’m planning it again with that. Nothing starts before you say yes.', { text })}><button type="button" className="sn-b" onClick={() => setSure('')}>Cancel</button></Say>
        : <div className="sn-row"><button className="sn-b sn-p" disabled={busy} onClick={async () => { if (await act(`${p}/start`, 'Started. I’ll tell you when it’s done, or when I need you.', { v: g.v })) window.dispatchEvent(new CustomEvent('niko:bots')); }}>Start this goal</button><button className="sn-b" onClick={() => setSure('change')}>Change the plan</button><button className="sn-b" disabled={busy} onClick={() => void act(`${p}/stop`, 'All right, I leave it.')}>No thanks</button></div>)}
      {live(g) && (sure === 'stop' ? <Sure yes="Yes, stop it" busy={busy} onYes={() => void act(`${p}/stop`, 'Stopped.')} onNo={() => setSure('')}><p className="sn-m sn-s">What is finished stays here. Posts it made still wait for your OK in Zorix.</p></Sure> : <div className="sn-row"><button className="sn-b" onClick={() => setSure('stop')}>Stop this goal</button></div>)}
      {(g.status === 'done' || g.status === 'stopped') && <div className="sn-row">
        {g.status === 'done' && g.useful === undefined && <><button className="sn-b" disabled={busy} onClick={() => void act(`${p}/useful`, 'Thank you. I’ll remember that this helped.', { yes: true })}>This was useful</button><button className="sn-b" disabled={busy} onClick={() => void act(`${p}/useful`, 'Noted. Thank you for telling me.', { yes: false })}>Not useful</button></>}
        <button className="sn-b" disabled={busy} onClick={() => void act(`${p}/remove`)}>Remove</button>
      </div>}
    </section>
  );
}

const DID = { next: '', now: ', working now', done: '', off: ', not done' } as const;
function StepRow({ s, goal, at }: { s: GoalStep; goal: GoalInfo; at: number }) {
  const [tries, setTries] = useState<GoalRecord[] | null>(null), [err, setErr] = useState('');
  const read = () => { api<{ tries: GoalRecord[] }>(`/superior/goals/${goal.id}/steps/${at}`).then((r) => { setTries(r.tries); setErr(''); }).catch((e) => setErr(message(e))); };
  const now = s.status === 'now' && !goal.ask;
  return (
    <li className={`sn-is-${s.status}`}>
      <i aria-hidden="true">{s.status === 'done' ? '✓' : ''}</i>
      <h4>{s.title}</h4>
      <p className="sn-m sn-s">{s.who}{s.status === 'now' && !now ? ', waiting for you' : DID[s.status]}</p>
      {goal.status === 'plan' && <p className="sn-m">Done when: {s.done}</p>}
      {s.back.map((b, i) => <p key={i} className="sn-need">{i < s.back.length - 1 || s.tries > s.back.length ? 'Sent back. ' : 'Not good enough. '}{b}</p>)}
      {s.kept && <p>Kept. {s.kept}</p>}
      {(s.back.length > 0 || s.status === 'done') && <details onToggle={(e) => { if (e.currentTarget.open) read(); }}>
        <summary>What I asked, and the answer</summary>
        {err && <p className="err" role="alert">{err}</p>}
        {!tries && !err && <p className="sn-m">Looking it up.</p>}
        {tries?.map((r, i) => <div className="sn-rec" key={i}>
          {tries.length > 1 && <h5>Try {i + 1}</h5>}
          <p><span className="sn-m">I asked: </span>{r.asked}</p>
          {r.answered.map((x, j) => <p key={j} className="sn-m">{x}.</p>)}
          {r.results.map((x, j) => <p key={j}><span className="sn-m">{x.bot}: </span>{x.title && <b>{x.title}{'\n'}</b>}{x.text}{x.cut && <span className="sn-m">{'\n'}The rest is in Zorix.</span>}</p>)}
          {r.problems.map((x, j) => <p key={j} className="sn-need">{x}</p>)}
          {r.posts.map((x, j) => <p key={j}><span className="sn-m">Post for {x.channel}, {x.status}: </span>{x.text}</p>)}
        </div>)}
      </details>}
    </li>
  );
}
