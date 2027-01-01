// Superior Niko's glass pages: Apps, one app, Mind, Access and Activity, as in the approved prototype.
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '@niko/ui';
import { LOOK, opensInside } from '@niko/shared';
import { AppLink } from './Bots';
import { Stories } from './Stories';
import { line, Logo, Orb, Rows, usePhone, useShared, type App } from './Frame';

const GROUPS: [string, string][] = [['money', 'Money & plans'], ['home', 'Home & family'], ['work', 'Work & chats'], ['read', 'Read, reflect & create']];
const message = (e: unknown) => (e as Error).message;

/** One choice out of a few, as a row of segments. */
function Levels<T extends string>({ label, value, options, onChange, disabled }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; disabled?: boolean }) {
  return <div className="sn-lv" role="group" aria-label={label}>{options.map(([k, t]) => <button key={k} type="button" aria-pressed={value === k} disabled={disabled} onClick={() => { if (value !== k) onChange(k); }}>{t}</button>)}</div>;
}
export function View({ title, sub, err, children }: { title: string; sub?: ReactNode; err?: string; children: ReactNode }) {
  return <div className="sn-view" key={title}><h2>{title}</h2>{sub && <p className="sn-m sn-lead">{sub}</p>}{err && <p className="err" role="alert">{err}</p>}{children}</div>;
}

/** A part of a page that is looked up now and then: closed under its name on a phone (`short`, if that says more), open everywhere else. */
function Fold({ title, short = title, open, children }: { title: string; short?: string; open?: boolean; children: ReactNode }) {
  return usePhone() ? <details className="sn-fold" open={open}><summary>{short}</summary><div>{children}</div></details> : <><h3 className="sn-gap">{title}</h3>{children}</>;
}

export function Apps() {
  const { apps, ready, open } = useShared();
  const on = apps.filter((a) => a.on);
  const groups = [...GROUPS, ...[...new Set(on.map((a) => a.group))].filter((g) => !GROUPS.some(([k]) => k === g)).map((g) => [g, 'More'] as [string, string])];
  return (
    <View title="Your apps">
      {ready && !on.length && <p className="sn-m sn-lead">{apps.length ? 'All apps are switched off. Turn them on in Access.' : 'No apps to show right now. Check again in a few minutes.'}</p>}
      <div className="sn-apps">{groups.map(([k, name]) => { const list = on.filter((a) => a.group === k); return list.length ? (
        <section key={k}><h3>{name}</h3>{list.map((a) => <div key={a.slug} className="sn-app"><button onClick={() => open(a)}><Logo app={a} /><span>{a.name}<small>{a.kind}</small></span></button>{opensInside(a) && <Link className="sn-ib" to={`/apps/${a.slug}`} aria-label={`About ${a.name}, and what Niko may do there`}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.6v.1" /></svg></Link>}</div>)}</section>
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

const Never = ({ items }: { items: string[] }) => <><h3 className="sn-gap">Never</h3><ul className="sn-m sn-how sn-nev">{items.map((x) => <li key={x}>{x}</li>)}</ul></>;
const AiNote = ({ name }: { name: string }) => <p className="sn-m sn-s">AI doesn’t see what {name} sends back unless you allow it in <Link to="/connections">Settings, Connections</Link>.</p>;

/** Another way to do the same, closed under its name. */
/** The look-only apps (LOOK): allowed on the app's own page here, or with a code made there, and the few things Niko may then ask. */
function Look({ app: a }: { app: App }) {
  const { reload, tell } = useShared();
  const k = LOOK[a.slug]!, linked = a.reads!.linked, zorix = a.slug === 'zorix';
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const act = async (method: string, said: string, body?: unknown) => { setBusy(true); setErr(''); try { await api(`/superior/apps/${a.slug}/key`, { method, body }); setCode(''); await reload(); tell(said); } catch (e) { setErr(message(e)); } finally { setBusy(false); } };
  return (
    <section className="sn-reads" aria-label={`What Niko may see in ${k.name}`}>
      <p className="sn-m" role="status"><b>{linked ? 'Linked.' : 'Not linked yet.'}</b> {linked ? `${k.soon ? 'When you ask, and on Home when something is waiting' : 'Only when you ask'}. Try “${k.example}”` : `Niko can open ${k.name}, but can’t see inside.`}</p>
      {zorix && linked && <div className="sn-row"><Link className="sn-b sn-p" to="/bots">Watch your bots</Link></div>}
      {!(linked && (!zorix || a.reads!.changes)) && <AppLink key={String(linked)} slug={a.slug} name={k.name} first={!linked} label={linked ? 'Let Niko give your bots work' : `Link ${k.name}`} onCode={(key) => void act('POST', zorix ? 'Zorix is linked. Say “show me my bots” any time.' : `${k.name} is linked. Try asking: ${k.example}`, { key })} />}
      {!linked && <details className="sn-fold"><summary>Use a code instead</summary><div>
        <div className="sn-row"><a className="sn-b" href={new URL(`${k.open}#superior-niko`, a.url).href} target="_blank" rel="noopener noreferrer">Open {k.name} and make a code</a></div>
        <p className="sn-m sn-s">Then type the code here. It works once, for ten minutes.{k.tip && ` ${k.tip}`}{a.slug === 'zorix' && ' Switch on “lets it give work to my bots” there first if you want Niko to do that too.'}</p>
        <form className="sn-link" onSubmit={(e) => { e.preventDefault(); void act('POST', `${k.name} is linked. Try asking: ${k.example}`, { key: code }); }}><input aria-label={`Code from ${k.name}`} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={9} placeholder={`Code from ${k.name}`} /><button className="sn-b sn-p" disabled={busy || code.replace(/[^A-Z0-9]/g, '').length !== 8}>Link</button></form>
      </div></details>}
      {err && <p className="err" role="alert">{err}</p>}
      <Fold title="What Niko may see" short={linked ? `Your link with ${k.name}` : undefined} open={!linked}>
      <Rows items={[...k.asks.map((x): [string, string, string] => [x.label, x.note, x.private ? 'Private' : 'Look']), ...(a.slug === 'zorix' && a.reads!.changes ? [['Give your bots a task', 'Up to 12 a day. Any post they make waits for your OK in Zorix', 'When you ask'] as [string, string, string]] : []), ...(k.next?.draw ? [['Draw today’s card', 'It goes in your journal', 'When you tap one'] as [string, string, string]] : [])]} />
      {linked && a.reads!.privateAi !== undefined && <>
        <h3 className="sn-gap">Private things</h3>
        <p className="sn-m sn-s">Niko always shows them to you. May its AI read them too, to explain them and join them up with your other apps?</p>
        <Levels label={`Private things from ${k.name}`} value={a.reads!.privateAi ? 'yes' : 'no'} disabled={busy} options={[['no', 'Just show me'], ['yes', 'The AI may read them']] as ['no' | 'yes', string][]} onChange={(v) => void act('PUT', v === 'yes' ? `The AI may read private things from ${k.name} now.` : `The AI doesn’t read private things from ${k.name} now.`, { privateAi: v === 'yes' })} />
      </>}
      {linked && a.slug === 'zorix' && !a.reads!.changes && <p className="sn-m sn-s">Niko can also give your bots work, such as “ask my bots for three launch ideas”, once you allow it with the button above.</p>}
      <Never items={[...k.never, k.next?.draw ? 'Changing or deleting anything, or paying' : a.slug === 'zorix' ? 'Changing settings or deleting anything' : 'Changing, sending or paying anything']} />
      <AiNote name={k.name} />
      {linked && <div className="sn-row"><button className="sn-b" disabled={busy} onClick={() => void act('DELETE', `${k.name} is unlinked. What it told me is gone from our conversation.`)}>End the link</button></div>}
      </Fold>
    </section>
  );
}

/** Zia: allowed on its own page here, or with a code made there. What it may do is chosen here, and is never more than Zia's own token allows. */
function Zia({ app: a }: { app: App }) {
  const { reload, tell } = useShared();
  const r = a.reads!;
  const [change, setChange] = useState(r.changes);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => setChange(r.changes), [r.changes]);
  const act = async (method: string, said: string, body?: unknown) => { setBusy(true); setErr(''); try { await api('/superior/apps/zia/key', { method, body }); setCode(''); await reload(); tell(said); } catch (e) { setErr(message(e)); } finally { setBusy(false); } };
  const pick = (v: 'look' | 'change') => (r.linked ? void act('PUT', v === 'change' ? 'I can pause your own location now, after you tap.' : 'I only look in Zia now.', { changes: v === 'change' }) : setChange(v === 'change'));
  return (
    <section className="sn-reads" aria-label="What Niko may do in Zia">
      <p className="sn-m" role="status"><b>{r.linked ? 'Linked.' : 'Not linked yet.'}</b> {r.linked ? 'Only when you ask. Niko never checks on your family by itself.' : 'Niko can open Zia, but can’t see inside.'}</p>
      {!r.linked && <><AppLink slug="zia" name="Zia" first label="Link Zia" onCode={(key) => void act('POST', 'Zia is linked. Ask me who’s home.', { key, changes: change })} />
      <details className="sn-fold"><summary>Use a code instead</summary><div>
        <ol className="sn-m sn-how"><li>In Zia, open your account, then Superior Niko.</li><li>Tap “Make a code” and type it here. It works once, for ten minutes.</li></ol>
        <form className="sn-link" onSubmit={(e) => { e.preventDefault(); void act('POST', 'Zia is linked. Ask me who’s home.', { key: code, changes: change }); }}><input aria-label="Code from Zia" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={9} placeholder="Code from Zia" /><button className="sn-b sn-p" disabled={busy || code.replace(/[^A-Z0-9]/g, '').length !== 8}>Link</button></form>
      </div></details></>}
      {err && <p className="err" role="alert">{err}</p>}
      <Fold title="What Niko may do" short={r.linked ? 'Your link with Zia' : undefined} open={!r.linked}>
      <Levels label="What Niko may do in Zia" value={change ? 'change' : 'look'} disabled={busy} options={[['look', 'Look'], ['change', 'Look, and ask first']] as ['look' | 'change', string][]} onChange={pick} />
      <Rows items={[['Who is home or out', 'In words, such as “about 3 km from home”', 'Look'], ['Which bus someone is on', 'If they share their rides', 'Look'], ...(change ? [['Pause your own location', 'Up to 8 hours. Your family sees that you paused', 'Ask first'] as [string, string, string]] : [])]} />
      <p className="sn-m sn-s">When you ask about someone, Zia shows them that you looked, just as it does for the map.</p>
      <Never items={['An exact place, address or past trips', 'Anyone else’s pause, or a child’s settings', 'Members and invites', 'Sending or cancelling an SOS']} />
      <AiNote name="Zia" />
      {r.linked && <div className="sn-row"><button className="sn-b" disabled={busy} onClick={() => void act('DELETE', 'Zia is unlinked. What it told me is gone from our conversation.')}>End the link</button></div>}
      </Fold>
    </section>
  );
}

/** irori: a code made here and typed at home. What Niko may see is chosen at home and only shown here, asked from the hub each time. */
function Irori({ app: a }: { app: App }) {
  const { reload, tell } = useShared();
  const linked = a.reads!.linked;
  const [h, setH] = useState<{ linked: boolean; can: boolean; may?: { rooms: boolean; lists: boolean; doors: boolean; change: boolean } | null } | null>(null);
  const [code, setCode] = useState<{ code: string; minutes: number } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { void api<NonNullable<typeof h>>('/superior/home').then(setH, (e) => setErr(message(e))); }, [linked]);
  // While a code is showing, look every few seconds: irori is where it gets typed in.
  useEffect(() => {
    if (!code) return;
    if (linked) { setCode(null); tell('irori is linked. Ask me about your home.'); return; }
    const t = window.setInterval(() => void reload(), 4000), end = window.setTimeout(() => setCode(null), code.minutes * 60_000);
    return () => { window.clearInterval(t); window.clearTimeout(end); };
  }, [code, linked]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (what: () => Promise<unknown>) => { setBusy(true); setErr(''); try { await what(); } catch (e) { setErr(message(e)); } finally { setBusy(false); } };
  const may = h?.may, see = (on: boolean | undefined, usual: string, yes = 'Look') => (may ? (on ? yes : 'Off') : linked ? '' : usual);
  return (
    <section className="sn-reads" aria-label="What Niko may do at home">
      <p className="sn-m" role="status">{!linked ? <><b>Not linked yet.</b> Niko can’t see your home.</> : !h ? 'Asking your home…' : may ? <><b>Linked.</b> Your home’s hub calls out to Niko. Nothing calls into your home.</> : <><b>Your home can’t be reached.</b> Its hub may be off or offline. Nothing is kept here, so there is nothing to show.</>}</p>
      {!linked && h && (h.can ? <>
        <ol className="sn-m sn-how"><li>On a screen at home, open Settings in irori, then your own accounts.</li><li>Find Superior Niko, type the code, and choose what I may see. Children can’t link.</li></ol>
        {code && <p role="status"><b className="sn-code">{code.code.slice(0, 4)} {code.code.slice(4)}</b><br /><span className="sn-m sn-s">It works once, for {code.minutes} minutes.</span></p>}
        <div className="sn-row"><button className="sn-b sn-p" disabled={busy} onClick={() => void act(async () => setCode(await api('/superior/home', { method: 'POST' })))}>{code ? 'New code' : 'Get a code'}</button></div>
      </> : <p className="sn-m sn-s">Linking comes with irori’s release.</p>)}
      {err && <p className="err" role="alert">{err}</p>}
      <Fold title="What you allow, chosen at home" short={linked ? 'Your link with irori' : undefined} open={!linked}>
      <Rows items={[['Lights and temperature', 'Which are on, and how warm it is', see(may?.rooms, 'Look')], ['Family lists', 'Such as the shopping list', see(may?.lists, 'Look')], ['Whether doors are shut and locked', 'Off until you turn it on', see(may?.doors, 'Off')], ['Lights, fans, temperature and lists', 'Changing them. Off until you turn it on', see(may?.change, 'Off', 'Ask first')]]} />
      <p className="sn-m sn-s">These can only be changed in irori, at home. Someone who gets into Niko can’t give themselves more.</p>
      <Never items={['Open or unlock a door, gate or garage', 'Cameras, alarms and who is home', 'Plugs and switches, because Niko can’t know what they power', 'Anything for a child’s profile or the shared screen']} />
      <AiNote name="your home" />
      {linked && <div className="sn-row"><button className="sn-b" disabled={busy} onClick={() => void act(async () => { await api('/superior/home', { method: 'DELETE' }); await reload(); tell('irori is unlinked. What it told me is gone from our conversation.'); })}>End the link</button></div>}
      </Fold>
    </section>
  );
}

export function AppPage() {
  const { slug } = useParams();
  const [q] = useSearchParams();
  const { apps, ready } = useShared(), phone = usePhone();
  const a = apps.find((x) => x.slug === slug && x.on);
  // Retired, switched off or never existed: back to the list.
  if (!a) return ready ? <Navigate to="/apps" replace /> : <div className="sn-view" />;
  const opened = () => void api(`/superior/opened/${a.slug}`, { method: 'POST' }).catch(() => undefined);
  const go = (label: string, url: string, first = false) => opensInside(a) ? <Link key={label} className={'sn-b' + (first ? ' sn-p' : '')} to={`/open/${a.slug}${url === a.url ? '' : `?to=${a.screens.find((s) => at(s) === url)?.key ?? ''}`}`}>{label}</Link> : <a key={label} className={'sn-b' + (first ? ' sn-p' : '')} href={url} target="_blank" rel="noopener noreferrer" onClick={opened}>{label}</a>;
  const at = (s: { path: string }) => new URL(s.path, a.url).href, full = go(`Open ${a.name}`, a.url);
  // The screen Niko was asked for takes the top button, ready to press.
  const want = a.screens.find((s) => s.key === q.get('to')), rest = a.screens.filter((s) => s !== want);
  const top = want ? go(`Open ${want.label[0]!.toLowerCase()}${want.label.slice(1)}`, at(want), true) : go(`Open ${a.name}`, a.url, true);
  const screens = <nav className="sn-row sn-go2" aria-label={`Screens in ${a.name}`}>{phone && top}{rest.map((s) => go(s.label, at(s)))}{want && full}</nav>;
  const facts = <Rows items={[...a.facts.map((f) => [f.label, f.value] as [string, string]), ['Address', new URL(a.url).hostname]]} />;
  return (
    <div className="sn-view" key={a.slug}>
      <div className="sn-vh"><Logo app={a} /><div><h2>{a.name}</h2><p className="sn-m sn-s">{a.kind}</p></div>
        {!phone && top}</div>
      {a.stories ? <>{phone && screens}<Stories /></> : <>
      {a.headline && <p className="sn-big">{a.headline}</p>}
      {!phone && a.about && <p className="sn-m sn-about">{a.about}</p>}
      {(phone || a.screens.length > 0) && screens}
      {a.reads && (a.slug === 'zia' ? <Zia app={a} /> : a.slug === 'irori' ? <Irori app={a} /> : LOOK[a.slug] ? <Look app={a} /> : <Reads app={a} />)}
      {phone ? <Fold title={`About ${a.name}`}>{a.about && <p className="sn-m sn-about">{a.about}</p>}{facts}</Fold> : facts}
      </>}
    </div>
  );
}

type Taken = { on: boolean; notesOnly: boolean; homeOff: boolean; news: string[]; items: { key: string; name: string; value: string; from: 'niko' | 'home' | 'here' | 'start'; why: string }[] };
const FROM = { niko: 'From Niko', home: 'From home', here: 'Chosen here', start: 'Superior Niko’s own' };
const CHANGE: Record<string, string> = { voice: '/voice', hear: '/voice', weather: '/connections/weather', rules: '/connections' };
/** The settings that follow the linked Nikos: what each is now, whose it is, and back to following. */
function Follows({ linked }: { linked: string }) {
  const { reload, tell } = useShared();
  const [t, setT] = useState<Taken | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { api<Taken>('/superior/settings').then((x) => { setT(x); if (x.news.length) void reload(); }).catch((e) => setErr(message(e))); }, [linked]); // eslint-disable-line react-hooks/exhaustive-deps
  const follow = async (key: string, name: string) => { setBusy(true); setErr(''); try { setT(await api<Taken>('/superior/settings', { method: 'PUT', body: { follow: key } })); tell(`${name} follows your Nikos again.`); } catch (e) { setErr(message(e)); } finally { setBusy(false); } };
  if (!t && !err) return null;
  return (<>
    <h3 className="sn-gap">Settings from your Nikos</h3>
    {err && <p className="err" role="alert">{err}</p>}
    {t?.on && <p className="sn-m sn-s sn-fnote">I follow the better of your Nikos for each of these. Change one here and it stays yours, until you follow again.</p>}
    {t?.notesOnly && <p className="sn-m sn-s">Your link with Niko shares notes only. To follow its settings too, make a new code in Niko (Settings, then Account), and enter it here after choosing Off above.</p>}
    {t?.homeOff && <p className="sn-m sn-s">Niko at home isn’t sharing its settings. To follow them too, turn on “AI and voice settings” in irori, under What Niko remembers.</p>}
    {t && !t.on && !t.notesOnly && !t.homeOff && <p className="sn-m sn-none">Link a Niko above, and I’ll follow its AI, voice and other settings.</p>}
    {t?.items.map((x) => (
      <div className="sn-acc" key={x.key}><div>{x.name}<div className="sn-m sn-s">{x.value}</div></div>
        <div className="sn-from"><b>{FROM[x.from]}</b>{x.why && <small className="sn-m">{x.why}</small>}</div>
        {x.from === 'here' ? <button className="sn-b" disabled={busy} onClick={() => void follow(x.key, x.name)} aria-label={`${x.name}: follow my Nikos again`}>Follow again</button> : <Link className="sn-b" to={CHANGE[x.key] ?? '/engine'} aria-label={`Change ${x.name}`}>Change</Link>}
      </div>))}
  </>);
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
    <View title="What Superior Niko knows" err={err || mindError} sub="Your Niko passes up what it has learned about you, and its settings. You decide which notes stay. It never shares your mail, files, sign-ins or anyone else’s notes.">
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

      {m && (m.linked || m.home.linked) && <Follows linked={`${m.linked}${m.home.linked}`} />}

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
