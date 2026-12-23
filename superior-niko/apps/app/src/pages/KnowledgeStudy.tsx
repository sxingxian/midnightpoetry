// Settings · Knowledge · While you're away, as the Study-Settings mockup: Niko studies in short sessions between set
// hours, in this person's own time, only while nobody is using their account. Read only; nothing it works out is used
// until they keep it. The jobs appear here as each one is built.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, Switch } from '@niko/ui';
import { STUDY_CAP_STEPS, STUDY_JOBS, studyHoursText, studyJobOn, studyPassesText, zoneCity, type StudyAccess, type StudyCheck, type StudyInterest, type StudyJobId, type StudyLast, type StudyPrefs, type StudySettings, type StudyState } from '@niko/shared';

type Data = { access: StudyAccess; prefs: StudyPrefs; zone: string; settings: StudySettings; state: StudyState };

const browserZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } };
/** "Today 1:02 pm", "Yesterday 4:30 pm", "Mon 10:30 am". */
function when(ms: number): string {
  const d = new Date(ms), now = new Date();
  const t = d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s/g, ' ');
  const day = (x: Date) => x.toDateString();
  if (day(d) === day(now)) return `Today ${t}`;
  if (day(d) === day(new Date(now.getTime() - 86_400_000))) return `Yesterday ${t}`;
  return `${d.toLocaleDateString('en-GB', { weekday: 'short' })} ${t}`;
}
const rounds = (n: number) => `${n} ${n === 1 ? 'round' : 'rounds'}`;
function lastLine(l: StudyLast | null): string {
  if (!l) return 'None yet';
  const extra = [l.checks ? `${l.checks} to check` : '', l.finds ? `${l.finds} ${l.finds === 1 ? 'find' : 'finds'}` : ''].filter(Boolean).join(' · ');
  const how = { done: `${rounds(l.rounds)}${extra ? ` · ${extra}` : ''}`, back: `stopped when you came back${extra ? ` · ${extra}` : ''}`, busy: 'skipped: you were using Niko', nothing: 'nothing to study yet',
    budget: 'stopped early to save the day’s free allowance', error: 'stopped by a problem · tries again next time' }[l.end];
  return `${when(l.at)} · ${how}`;
}

/** The While you're away tab. */
export function StudyTab({ onChanged }: { onChanged?: () => void }) {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { setD(await api<Data>('/knowledge/study')); setErr(''); } catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  // Niko needs this device's time zone to keep to your hours; it is sent with the first use if not known yet.
  useEffect(() => { if (d && !d.zone && browserZone()) void api('/knowledge/study/seen', { body: { zone: browserZone() } }).then(load, () => undefined); }, [d?.zone]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async (change: Partial<Omit<StudyPrefs, 'jobs'>> & { jobs?: Partial<Record<StudyJobId, boolean>> }) => {
    if (!d) return;
    setBusy(true); setErr('');
    try {
      const r = await api<{ prefs: StudyPrefs; state: StudyState }>('/knowledge/study', { method: 'PUT', body: change });
      setD({ ...d, prefs: r.prefs, state: r.state }); onChanged?.();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  if (!d) return <section className="g kn-card"><b className="kn-h">Learn while you’re away</b>{err ? <p className="err" role="alert">{err}</p> : <p className="srow-hint">Loading…</p>}</section>;
  const { access, prefs, settings, state } = d;
  const can = access.available, on = can && prefs.on;
  const zone = d.zone || browserZone();
  const jobs = STUDY_JOBS.filter((j) => j.ready && access.jobs[j.id]);
  return (<>
    <section className="g kn-card kn-study" aria-label="Learn while you’re away">
      <div className="kn-learn-top">
        <span className="kn-learn-t"><b className="kn-h">Learn while you’re away</b><span className="srow-hint lg">When you haven’t used Niko for {settings.idle} minutes, Niko studies for you in short sessions. It only reads, never sends or changes anything, and nothing it works out is used until you keep it.</span></span>
        <Switch on={on} onChange={(v) => void save({ on: v })} label="Learn while you’re away" disabled={!can || busy} />
      </div>
      {access.why === 'device' && <span className="kn-paused">Not available while what Niko learns is kept on this device only. Niko studies on its server, so choose Niko as the place under What Niko learned to use this.</span>}
      {access.why === 'paused' && <span className="kn-paused">Learning is paused under What Niko learned, so Niko doesn’t study either. Turn learning back on to use this.</span>}
      {can && !prefs.on && <span className="kn-paused">Off. Niko only learns while you use it. What you already kept stays.</span>}
      <div className={'kn-levels kn-study-cards' + (on ? '' : ' dim')}>
        <div className="kn-level"><span className="k">When</span><span>Every day · {studyHoursText(settings)} · your time{zone ? ` (${zoneCity(zone)})` : ''}</span><span className="srow-hint">Short sessions around {studyPassesText(settings)}. Using Niko on any device stops a session straight away.</span></div>
        <div className="kn-level"><span className="k">Last session</span><span>{lastLine(state.last)}</span><span className="srow-hint">{!on ? 'Off for now.' : state.running ? 'Studying now.' : state.next ? `Next around ${new Date(state.next).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true })}${new Date(state.next).toDateString() === new Date().toDateString() ? '' : ' tomorrow'}, if you’re away.` : 'Booked when you next open Niko.'}</span></div>
      </div>
      {jobs.length > 0 && <div className={'kn-study-jobs' + (on ? '' : ' dim')}>
        <span className="k">What Niko studies</span>
        {jobs.map((j) => (
          <div key={j.id} className="kn-learn-sit">
            <span className="kn-learn-t"><span className="srow-name">{j.name}</span><span className="srow-hint">{j.sub}</span></span>
            <Switch on={on && studyJobOn(prefs, j.id)} onChange={(v) => void save({ jobs: { [j.id]: v } })} label={j.name} disabled={!on || busy} />
          </div>
        ))}
      </div>}
      {access.ownKeys && <div className={'kn-learn-sit' + (on ? '' : ' dim')}>
        <span className="kn-learn-t"><span className="srow-name">Use my own AI keys while I’m away</span>
          <span className="srow-hint">Off: Niko studies only with what your plan includes, and stops early on busy days. On: your own keys and model server can be used too, up to a daily limit you set.</span>
          {prefs.ownKeys && <label className="kn-study-cap"><span className="srow-hint">Up to</span>
            <select className="in kn-sel" aria-label="Most tokens a day with my own keys" value={prefs.ownCap} disabled={!on || busy} onChange={(e) => void save({ ownCap: Number(e.target.value) })}>
              {STUDY_CAP_STEPS.map((n) => <option key={n} value={n}>{n.toLocaleString('en')}</option>)}
            </select><span className="srow-hint">tokens a day (about {Math.round(STUDY_CAP_STEPS.includes(prefs.ownCap) ? prefs.ownCap * 0.75 : 0).toLocaleString('en')} words)</span></label>}
        </span>
        <Switch on={on && prefs.ownKeys} onChange={(v) => void save({ ownKeys: v })} label="Use my own AI keys while I’m away" disabled={!on || busy} />
      </div>}
      {err && <p className="err" role="alert">{err}</p>}
    </section>
    {can && <ToCheck />}
    {on && access.jobs.finds && studyJobOn(prefs, 'finds') && <Interests />}
  </>);
}

function ToCheck() {
  const c = useChecks(true);
  return (
    <section className="g kn-card" aria-label="To check">
      <b className="kn-h">To check{c.checks?.length ? ` · ${c.checks.length}` : ''}</b>
      <span className="srow-hint lg">Keep what’s right and Niko uses it like anything you told it. Anything you leave goes after 60 days.</span>
      <ChecksList {...c} />
    </section>
  );
}

/** Your interests: what Niko looks for finds on. Followed ones get finds daily; suggestions wait for Follow. */
function Interests() {
  const [d, setD] = useState<{ interests: StudyInterest[]; sources: string[] } | null>(null);
  const [topic, setTopic] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const load = useCallback(async () => { try { setD(await api('/knowledge/interests')); setErr(''); } catch (e) { setErr((e as Error).message); } }, []);
  useEffect(() => { void load(); }, [load]);
  const run = async (id: string, f: () => Promise<unknown>) => { setBusy(id); setErr(''); try { await f(); await load(); } catch (e) { setErr((e as Error).message); } finally { setBusy(''); } };
  const add = (e: React.FormEvent) => { e.preventDefault(); if (topic.trim()) void run('add', async () => { await api('/knowledge/interests', { body: { topic } }); setTopic(''); }); };
  const howText = (i: StudyInterest) => i.how === 'noticed' ? 'Asked about it on 3 days · not confirmed' : `${i.how === 'told' ? 'You told Niko' : 'Added by you'} · ${new Date(i.since).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
  const stateText = (i: StudyInterest) => i.state === 'follow' ? 'Following · finds daily' : i.state === 'muted' ? 'Muted · no finds' : `Suggested · fades in ${i.fadesIn ?? 60} days`;
  return (
    <section className="g kn-card" aria-label="Your interests">
      <b className="kn-h">Your interests</b>
      <span className="srow-hint lg">What you like and like to do. Niko looks for new things on the ones you follow, once a day.</span>
      <form className="kn-int-add" onSubmit={add}>
        <input className="in" value={topic} maxLength={60} onChange={(e) => setTopic(e.target.value)} placeholder="Add a topic, like trail running" aria-label="Add a topic" />
        <button className="pri" disabled={busy === 'add' || !topic.trim()}>Add</button>
      </form>
      {d && d.interests.length === 0 && <p className="srow-hint">Nothing yet. Tell Niko what you love, add a topic here, or keep using Niko and it will suggest some.</p>}
      {d?.interests.map((i) => (
        <div key={i.id} className={'kn-int' + (i.state === 'muted' ? ' dim' : '')}>
          <span className="kn-learn-t"><span className="srow-name">{i.topic}</span><span className="srow-hint">{howText(i)}</span>
            <span className={'kn-int-state ' + i.state}>{stateText(i)}</span></span>
          <span className="kn-int-do">
            <button className={i.state === 'follow' ? 'sec' : 'pri'} disabled={busy === i.id} onClick={() => void run(i.id, () => api(`/knowledge/interests/${i.id}`, { method: 'PATCH', body: { state: i.state === 'follow' ? 'muted' : 'follow' } }))}>{i.state === 'follow' ? 'Mute' : 'Follow'}</button>
            <button className="sec" disabled={busy === i.id} onClick={() => void run(i.id, () => api(`/knowledge/interests/${i.id}`, { method: 'DELETE' }))}>{i.state === 'suggested' ? 'No thanks' : 'Remove'}</button>
          </span>
        </div>
      ))}
      {d && <div className="kn-int-src">
        <span className="srow-hint">{d.sources.length ? `Finds come from ${d.sources.length > 1 ? `${d.sources.slice(0, -1).join(', ')} and ${d.sources.at(-1)}` : d.sources[0]}.` : 'Add a source to get daily finds. Niko won’t make up news from what the AI already knows.'} Niko never picks up health, religion, politics, sexuality, money troubles or ethnicity by itself. You can still add them here.</span>
        <Link className="sec" to="/engine/data">{d.sources.length ? 'Sources' : 'Add a source'}</Link>
      </div>}
      {err && <p className="err" role="alert">{err}</p>}
    </section>
  );
}

/** To check: what Niko worked out while you were away. Nothing is used until you answer. */
export function useChecks(on: boolean) {
  const [checks, setChecks] = useState<StudyCheck[] | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    if (!on) { setChecks(null); return; }
    try { setChecks((await api<{ checks: StudyCheck[] }>('/knowledge/checks')).checks); setErr(''); } catch (e) { setErr((e as Error).message); }
  }, [on]);
  useEffect(() => { void load(); }, [load]);
  const answer = async (c: StudyCheck, value: number | 'keep' | 'no') => {
    try {
      await api(`/knowledge/checks/${c.id}`, { body: { value } });
      setChecks((l) => (l ?? []).filter((x) => x.id !== c.id)); setErr('');
    } catch (e) { setErr((e as Error).message); }
  };
  return { checks, err, answer, reload: load };
}

export function ChecksList({ checks, err, answer, empty = true }: Pick<ReturnType<typeof useChecks>, 'checks' | 'err' | 'answer'> & { empty?: boolean }) {
  const [busy, setBusy] = useState('');
  if (!checks) return err ? <p className="err" role="alert">{err}</p> : null;
  const go = async (c: StudyCheck, v: number | 'keep' | 'no') => { setBusy(c.id); try { await answer(c, v); } finally { setBusy(''); } };
  return (
    <div className="kn-checks">
      {checks.length === 0 && empty && <p className="srow-hint">Nothing to check. What Niko works out while you’re away shows here.</p>}
      {checks.map((c) => (
        <article key={c.id} className="kn-check" aria-label={c.title}>
          <span className="kn-check-top"><span className="kn-tag">{c.tag}</span>{c.source && <span className="srow-hint">{c.source}</span>}</span>
          <b className="kn-check-t">{c.title}</b>
          {c.detail && <span className="srow-hint">{c.detail}</span>}
          <span className="kn-check-do">
            {c.options.map((o) => (
              <button key={String(o.value)} className={o.value === 'no' ? 'sec' : 'pri'} disabled={busy === c.id} onClick={() => void go(c, o.value)}>{o.label}</button>
            ))}
          </span>
          {c.fadesIn <= 14 && <span className="srow-hint">Goes in {c.fadesIn} day{c.fadesIn === 1 ? '' : 's'} if you leave it.</span>}
        </article>
      ))}
      {err && <p className="err" role="alert">{err}</p>}
    </div>
  );
}

/** The aside beside While you're away. */
export function StudyAside() {
  return (
    <aside className="kn-aside" aria-label="About learning while you’re away">
      <span className="k">How it works</span>
      <p>Niko studies only in your hours, and only when nobody is using your account on any device.</p>
      <p>It reads what Niko already keeps for you and the sources you chose. It never drafts, sends, buys or opens anything.</p>
      <p>What it works out waits for you to check. Keep it and Niko uses it like anything you told it. Not right and it’s gone.</p>
      <span className="k">Where it’s kept</span>
      <p>In the same place as What Niko learned, with the same copy in your own app.</p>
      <span className="k">Never</span>
      <p>Your conversations. Opening Inbox, Calendar or Notes still clears them.</p>
      <p>Passwords, codes, card or account numbers, or judgements about people.</p>
    </aside>
  );
}
