// Superior Niko's glass pages: Apps, one app, Mind, Access and Activity, as in the approved prototype.
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '@niko/ui';
import { Stories } from './Stories';
import { line, Logo, Orb, Rows, useShared, type App } from './Frame';

const GROUPS: [string, string][] = [['money', 'Money & plans'], ['home', 'Home & family'], ['work', 'Work & chats'], ['read', 'Read, reflect & create']];
const message = (e: unknown) => (e as Error).message;

/** One choice out of a few, as a row of segments. */
function Levels<T extends string>({ label, value, options, onChange, disabled }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; disabled?: boolean }) {
  return <div className="sn-lv" role="group" aria-label={label}>{options.map(([k, t]) => <button key={k} type="button" aria-pressed={value === k} disabled={disabled} onClick={() => { if (value !== k) onChange(k); }}>{t}</button>)}</div>;
}
function View({ title, sub, err, children }: { title: string; sub?: ReactNode; err?: string; children: ReactNode }) {
  return <div className="sn-view" key={title}><h2>{title}</h2>{sub && <p className="sn-m sn-lead">{sub}</p>}{err && <p className="err" role="alert">{err}</p>}{children}</div>;
}

export function Apps() {
  const { apps, ready, open } = useShared();
  const on = apps.filter((a) => a.on);
  const groups = [...GROUPS, ...[...new Set(on.map((a) => a.group))].filter((g) => !GROUPS.some(([k]) => k === g)).map((g) => [g, 'More'] as [string, string])];
  return (
    <View title="Your apps">
      {ready && !on.length && <p className="sn-m sn-lead">{apps.length ? 'All apps are switched off. Turn them on in Access.' : 'No apps to show right now. Check again in a few minutes.'}</p>}
      <div className="sn-apps">{groups.map(([k, name]) => { const list = on.filter((a) => a.group === k); return list.length ? (
        <section key={k}><h3>{name}</h3>{list.map((a) => <button key={a.slug} onClick={() => open(a)}><Logo app={a} /><span>{a.name}<small>{a.kind}</small></span></button>)}</section>
      ) : null; })}</div>
    </View>
  );
}

/** What Niko may do in an app, with a key the person makes there: read, or also prepare changes for them to tap. */
function Reads({ app: a }: { app: App }) {
  const { reload, tell } = useShared();
  const r = a.reads!, now = r.changes ? 'change' : 'read';
  const [want, setWant] = useState<'read' | 'change'>(now);
  const [key, setKey] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => setWant(now), [now]);
  const act = async (method: string, said: string, body?: unknown) => { setBusy(true); setErr(''); try { await api(`/superior/apps/${a.slug}/key`, { method, body }); setKey(''); await reload(); tell(said); } catch (e) { setErr(message(e)); } finally { setBusy(false); } };
  const pick = (v: 'read' | 'change') => { setErr(''); if (v === 'read' && r.changes) void act('PUT', `I only read ${a.name} now. That key can still make changes, so the safest is to delete it in ${a.name} and link one that only reads.`, { changes: false }); else setWant(v); };
  const until = r.until && new Date(r.until).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }), change = want === 'change';
  return (
    <section className="sn-reads" aria-label={`What Niko may do in ${a.name}`}>
      <h3 className="sn-gap">What Niko may do in {a.name}</h3>
      {err && <p className="err" role="alert">{err}</p>}
      <Levels label={`What Niko may do in ${a.name}`} value={want} disabled={busy} options={[['read', 'Read only'], ['change', 'Read, and change shifts']] as ['read' | 'change', string][]} onChange={pick} />
      <p className="sn-m">{change ? `Niko can look things up, and prepare moving or adding a shift. You see each change first, and it happens only when you tap it. Niko can do what your role lets you do in ${a.name}, and no more.` : 'Niko can look up your shifts and your spaces’ events. It can’t change anything.'}</p>
      {(!r.linked || want !== now) && <>
        <ol className="sn-m sn-how"><li>In {a.name}, <a href={new URL('/developers', a.url).href} target="_blank" rel="noopener noreferrer">open the API page</a>. It needs {a.name} Unlimited.</li><li>{change ? 'Make a new integration with Read, Insert and Update ticked. Leave Delete off, and choose your spaces.' : 'Make a new integration. Leave only Read ticked, and choose your spaces.'}</li><li>Copy the key it shows and paste it here.{r.linked && ' It replaces the one you linked.'}</li></ol>
        {change && <p className="sn-m sn-s">This key could do more in {a.name} than Niko will, so keep it as safe as a password. Niko uses it only to move and add shifts.</p>}
        <form className="sn-link" onSubmit={(e) => { e.preventDefault(); void act('POST', change ? 'Linked. Ask me to move or add a shift.' : 'Linked. Ask me about your shifts.', { key, changes: change }); }}><input type="password" aria-label={`Key from ${a.name}`} value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} maxLength={200} placeholder={`Key from ${a.name}`} /><button className="sn-b sn-p" disabled={busy || !key.trim()}>Link</button></form>
      </>}
      {r.linked && <div className="sn-row"><button className="sn-b" disabled={busy} onClick={() => void act('DELETE', `I can’t read ${a.name} any more.`)}>Stop reading</button>{until && <span className="sn-m sn-s">Your key runs out on {until}.</span>}</div>}
      <p className="sn-m sn-s">AI doesn’t see what {a.name} sends back unless you allow it in <Link to="/connections">Settings, Connections</Link>.</p>
    </section>
  );
}

export function AppPage() {
  const { slug } = useParams();
  const [q] = useSearchParams();
  const { apps, ready } = useShared();
  const a = apps.find((x) => x.slug === slug && x.on);
  // Retired, switched off or never existed: back to the list.
  if (!a) return ready ? <Navigate to="/apps" replace /> : <div className="sn-view" />;
  const opened = () => void api(`/superior/opened/${a.slug}`, { method: 'POST' }).catch(() => undefined);
  const go = (label: string, url: string, first = false) => <a key={label} className={'sn-b' + (first ? ' sn-p' : '')} href={url} target="_blank" rel="noopener noreferrer" onClick={opened}>{label}</a>;
  const at = (s: { path: string }) => new URL(s.path, a.url).href, full = go('Open full app', a.url);
  // The screen Niko was asked for takes the top button, ready to press.
  const want = a.screens.find((s) => s.key === q.get('to')), rest = a.screens.filter((s) => s !== want);
  return (
    <div className="sn-view" key={a.slug}>
      <div className="sn-vh"><Logo app={a} /><div><h2>{a.name}</h2><p className="sn-m sn-s">{a.kind}</p></div>
        {want ? go(`Open ${want.label[0]!.toLowerCase()}${want.label.slice(1)}`, at(want), true) : full}</div>
      {a.stories ? <Stories /> : <>
      {a.headline && <p className="sn-big">{a.headline}</p>}
      {a.about && <p className="sn-m sn-about">{a.about}</p>}
      {a.screens.length > 0 && <nav className="sn-row sn-go2" aria-label={`Screens in ${a.name}`}>{rest.map((s) => go(s.label, at(s)))}{want && full}</nav>}
      {a.reads && <Reads app={a} />}
      <Rows items={[...a.facts.map((f) => [f.label, f.value] as [string, string]), ['Address', new URL(a.url).hostname]]} />
      </>}
    </div>
  );
}

export function MindPage() {
  const { mind: m, mindError, loadMind, reload, tell } = useShared();
  const [err, setErr] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [homeCode, setHomeCode] = useState<{ code: string; minutes: number } | null>(null);
  useEffect(() => { void loadMind(); }, [loadMind]);
  // While a code for home is showing, look every few seconds: irori is where it gets typed in.
  const homeOn = !!m?.home.linked;
  useEffect(() => {
    if (!homeCode) return;
    if (homeOn) { setHomeCode(null); void reload(); tell('Linked. Here’s what Niko at home knows.'); return; }
    const t = window.setInterval(() => void loadMind(), 4000), end = window.setTimeout(() => setHomeCode(null), homeCode.minutes * 60_000);
    return () => { window.clearInterval(t); window.clearTimeout(end); };
  }, [homeCode, homeOn]); // eslint-disable-line react-hooks/exhaustive-deps
  const makeHome = async () => { setBusy(true); setErr(''); try { setHomeCode(await api('/superior/home', { method: 'POST' })); } catch (e) { setErr(message(e)); } finally { setBusy(false); } };
  const act = async (path: string, method: string, said: string, body?: unknown) => {
    setBusy(true); setErr('');
    try { await api(path, { method, body }); await Promise.all([loadMind(), reload()]); tell(said); return true; } catch (e) { setErr(message(e)); return false; } finally { setBusy(false); }
  };
  const link = async (e: FormEvent) => { e.preventDefault(); if (await act('/superior/link', 'POST', 'Linked. Here’s what Niko knows.', { code })) setCode(''); };
  const setMode = (v: 'off' | 'ask' | 'learn') => void (v === 'off' ? act('/superior/link', 'DELETE', 'Niko is unlinked. I keep what you already agreed to.') : act('/superior/link', 'PUT', v === 'ask' ? 'I’ll ask Niko when I need to, and keep nothing.' : 'I’ll learn from Niko again.', { mode: v }));
  return (
    <View title="What Superior Niko knows" err={err || mindError} sub="Your Niko passes up what it has learned about you. You decide what stays. It only shares what you’ve confirmed, never your mail, files or anyone else’s notes.">
      <h3>Linked Nikos</h3>
      <div className="sn-acc"><Orb /><div>Niko<div className="sn-m sn-s">Your mail, calendar, notes and chats</div></div>
        {m?.linked && <Levels label="Niko" value={m.mode} disabled={busy} options={[['off', 'Off'], ['ask', 'Ask when needed'], ['learn', 'Learn from']] as ['off' | 'ask' | 'learn', string][]} onChange={setMode} />}
        {m && !m.linked && m.canLink && <form className="sn-link" onSubmit={link}><input aria-label="Code from Niko" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={9} placeholder="Code from Niko" /><button className="sn-b sn-p" disabled={busy || code.replace(/[^A-Z0-9]/g, '').length !== 8}>Link</button></form>}
        {m && !m.linked && !m.canLink && <span className="sn-m sn-s">Not ready yet</span>}
      </div>
      {m && !m.linked && m.canLink && <p className="sn-m sn-s sn-hint2">In Niko, open Settings, then Account, and choose “Link to Superior Niko”. It shows a code.</p>}
      {m?.problem && <p className="sn-m sn-s sn-hint2" role="status">{m.problem}</p>}
      <div className="sn-acc"><Orb home /><div>Niko at home<div className="sn-m sn-s">Your home, through irori</div></div>
        {m?.home.linked && <Levels label="Niko at home" value="learn" disabled={busy} options={[['off', 'Off'], ['learn', 'Learn from']] as ['off' | 'learn', string][]} onChange={(v) => { if (v === 'off') void act('/superior/home', 'DELETE', 'Niko at home is unlinked. I keep what you already agreed to.'); }} />}
        {m && !m.home.linked && !m.home.can && <span className="sn-m sn-s">Coming with irori</span>}
        {m && !m.home.linked && m.home.can && <button className="sn-b" disabled={busy} onClick={() => void makeHome()}>{homeCode ? 'New code' : 'Get a code'}</button>}
      </div>
      {homeCode && !homeOn && <p className="sn-hint2" role="status"><b className="sn-code">{homeCode.code.slice(0, 4)} {homeCode.code.slice(4)}</b><br /><span className="sn-m sn-s">In irori, open your own accounts in Settings, find “What Niko remembers”, and type this in. It works once, for {homeCode.minutes} minutes.</span></p>}

      <h3 className="sn-gap">New from your Nikos</h3>
      {m?.offers.length ? m.offers.map((o) => (
        <div className="sn-acc" key={o.id}><div>{line(o)}<div className="sn-m sn-s">{o.now ? `I have “${o.now}”. Keeping this replaces it` : o.from === 'home' ? 'You asked Niko at home to remember this' : 'Niko learned this from you'}</div></div>
          <div className="sn-row"><button className="sn-b sn-p" disabled={busy} onClick={() => void act(`/superior/mind/${o.id}/keep`, 'POST', 'Kept.')}>Keep</button><button className="sn-b" disabled={busy} onClick={() => void act(`/superior/mind/${o.id}/no`, 'POST', 'Not kept. I won’t ask about it again.')}>No</button></div></div>
      )) : <p className="sn-m sn-none">Nothing new right now.</p>}

      <h3 className="sn-gap">Kept</h3>
      {m?.notes.length ? m.notes.map((x) => (
        <div className="sn-acc" key={x.id}><div>{line(x)}<div className="sn-m sn-s">{x.how}</div></div><button className="sn-b" disabled={busy} onClick={() => void act(`/knowledge/learned/${x.id}`, 'DELETE', `Forgotten: ${line(x)}.`)}>Forget</button></div>
      )) : <p className="sn-m sn-none">Nothing kept yet. Say “remember that…” and it shows up here.</p>}
    </View>
  );
}

export function Access() {
  const { apps, reload, tell } = useShared();
  const [err, setErr] = useState('');
  const set = async (a: App, on: boolean) => { setErr(''); try { await api(`/superior/apps/${a.slug}`, { body: { on } }); await reload(); tell(on ? `${a.name} is back.` : `${a.name} is off. I won’t show it or bring it up.`); } catch (e) { setErr(message(e)); } };
  return (
    <View title="What Superior Niko may do" err={err} sub="On lets Niko find an app and open it for you. Off hides it from the orbit and from answers. Niko reads only the apps you link on their own page, and changes something there only when you tap the card for it.">
      {apps.map((a) => <div className="sn-acc" key={a.slug}><Logo app={a} /><div>{a.name}<div className="sn-m sn-s">{a.kind}</div></div><Levels label={a.name} value={a.on ? 'on' : 'off'} options={[['off', 'Off'], ['on', 'On']]} onChange={(v) => void set(a, v === 'on')} /></div>)}
      <div className="sn-acc"><Orb /><div>Your mail, calendars and notes<div className="sn-m sn-s">Only the accounts you connect yourself</div></div><Link className="sn-b" to="/connections">Connections</Link></div>
    </View>
  );
}

export function Activity() {
  const [items, setItems] = useState<{ id: string; at: string; text: string }[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api('/superior/activity').then((r) => setItems(r.items)).catch((e) => setErr(message(e))); }, []);
  const when = (d: string) => { const t = new Date(d), today = new Date().toDateString() === t.toDateString(); return `${today ? 'Today' : t.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}, ${t.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`; };
  return (
    <View title="What Superior Niko did" err={err} sub="Everything you asked for or agreed to, newest first.">
      {items && (items.length ? <Rows items={items.map((x) => [x.text, when(x.at)])} /> : <p>Nothing yet. Open an app or keep a note, and it shows up here.</p>)}
    </View>
  );
}
