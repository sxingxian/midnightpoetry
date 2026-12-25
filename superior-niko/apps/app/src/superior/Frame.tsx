// Superior Niko's frame, laid out as in the approved prototype: the orbit in the middle on Home, or beside a glass page
// with Niko speaking under it; the page links above, the ask bar below. Everything shown is this person's own.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { api, Icon } from '@niko/ui';
import { aiAllowed, justYes, type Brief, type KnLearnedItem } from '@niko/shared';
import { useNiko } from '../niko';
import { canShareScreen, canUseCamera } from '../sight';
import { enterFullscreen } from '../fullscreen';
import { AnswerCards, HabitRow, MicButton, ResumeRow, ShowMenu } from '../pages/Core';
import { LockEntry } from '../pages/Lock';
import { GlanceStack } from '../pages/Glance';
import { MapCard } from '../pages/Map';
import { PictureCard } from '../pages/Picture';
import { BrowserPanel } from '../browser/BrowserPanel';
import { ChangeCard, type Found } from './Change';
import { createOrbit, type Orbit } from './orbit.js';
import './superior.css';

export interface App { slug: string; name: string; kind: string; about: string; url: string; hex: string; group: string; label: string; logo: boolean; tile: string | null; headline: string; facts: { label: string; value: string }[]; screens: { key: string; label: string; path: string }[]; fresh: boolean; on: boolean; reads: { linked: boolean; until: string | null; changes: boolean } | null; stories: boolean }
export type Offer = { id: string; kind: string; said: string; means: string; now: string | null; from: 'niko' | 'home' };
export type Mind = { canLink: boolean; linked: boolean; mode: 'learn' | 'ask'; problem: string | null; home: { can: boolean; linked: boolean; sentAt: string | null }; notes: KnLearnedItem[]; offers: Offer[] };
type Base = { apps: App[]; linked: boolean; home: boolean; canLink: boolean; connected: boolean };
export interface Shared {
  apps: App[]; linked: boolean; ready: boolean; mind: Mind | null; mindError: string;
  reload: () => Promise<void>; loadMind: () => Promise<void>;
  open: (a: App, screen?: string) => void;
  /** What Niko says beside the page, for something just done here. Shown, not spoken. */
  tell: (text: string) => void;
}
export const useShared = () => useOutletContext<Shared>();
export const line = (x: { kind: string; said: string; means: string }) => (x.kind === 'remembered' || x.said === x.means ? x.means : `${x.said}: ${x.means}`);

const PAGES: [string, string, RegExp][] = [
  ['/', 'Home', /^(go )?home$/],
  ['/apps', 'Apps', /^((show|open|see|list)( me)? )?(all )?(my |the )?apps( page)?$|^what can you open$/],
  ['/mind', 'Mind', /^((show|open)( me)? )?(your |the )?mind( page)?$|^what (do you know( about me)?|have you learned)$/],
  ['/access', 'Access', /^((show|open)( me)? )?(the )?access( page)?$|^what can you (see|reach|access)$/],
  ['/activity', 'Activity', /^((show|open)( me)? )?(my |the )?activity( page)?$|^what did you do$/],
];
/** "Read me a bedtime story", "a story about trains", "what are the latest stories". */
const STORY = /^(?:(?:can you |please )*(?:read|tell)(?: me)? )?(?:an? |the |another )?(?:new |calm |bedtime |scary |short )*story(?: (?:about|of|called) (.+?))?(?: please)?$|^(?:(?:what are|show|list|read)(?: me)? )?(?:the |your )?(?:latest|newest|new) stories$/;
/** An app's page here, with the screen that was asked for put first. */
const pageOf = (a: App, screen?: string) => `/apps/${a.slug}${a.screens.some((s) => s.key === screen) ? `?to=${screen}` : ''}`;
const PACE = { idle: 1, listening: 1.7, speaking: 2.1, thinking: 3.4 };

// An app's own colour, as a hue for the page and a brighter one for the orbit.
const chan = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
const hue = (hex: string) => { const [r, g, b] = chan(hex), x = Math.max(r, g, b), d = x - Math.min(r, g, b) || 1; return ((x === r ? (g - b) / d : x === g ? 2 + (b - r) / d : 4 + (r - g) / d) * 60 + 360) % 360; };
const sat = (hex: string) => { const v = chan(hex), x = Math.max(...v), n = Math.min(...v), l = (x + n) / 2; return x === n ? 0 : ((x - n) / (1 - Math.abs(2 * l - 1))) * 100; };
const vivid = (h: number, s: number) => { const S = Math.max(.55, Math.min(.95, s / 100)), L = .66, k = (n: number) => (n + h / 30) % 12, q = S * Math.min(L, 1 - L); return [0, 8, 4].map((n) => L - q * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))) as [number, number, number]; };

export function Logo({ app }: { app: App }) {
  const [bad, setBad] = useState(false);
  return <span className="sn-ico" style={app.tile ? { background: app.tile } : undefined}>{app.logo && !bad ? <img src={`/api/superior/logo/${app.slug}`} alt="" loading="lazy" onError={() => setBad(true)} /> : <span style={{ color: app.hex }}>{app.name[0]}</span>}</span>;
}
export const Orb = ({ home }: { home?: boolean }) => <span className={'sn-ico sn-nk' + (home ? ' sn-nkh' : '')} aria-hidden="true" />;
export function Rows({ items }: { items: [ReactNode, ReactNode, ReactNode?][] }) {
  return <ul className="sn-rows">{items.map(([a, b, c], i) => <li key={i}><div>{a}<small>{b}</small></div>{c}</li>)}</ul>;
}
/** What Niko says, written in word by word. */
function Said({ text }: { text: string }) {
  return <h1 id="sn-said" key={text}>{text.trim().split(/\s+/).flatMap((w, i) => [<span key={i} style={{ animationDelay: `${Math.min(i * 38, 1100)}ms` }}>{w}</span>, ' '])}</h1>;
}

/** Beside each page: what Niko says about it, and what holds there. */
function pageLine(path: string, m: Mind | null, app: App | undefined): [string, ReactNode?] {
  if (app) return [app.stories ? 'Pick a story, or give me a topic.' : `Here’s ${app.name}.`];
  if (path === '/apps') return ['Here’s everything. You can also just tell me where to go.'];
  if (path === '/mind') {
    const k = m?.offers.length ?? 0;
    return [!m ? 'Looking at what I know.' : k ? `${m.offers.every((o) => o.from === 'home') ? 'Niko at home has' : m.offers.some((o) => o.from === 'home') ? 'Your Nikos have' : 'Niko has'} ${things(k)} for me. Shall I keep ${k === 1 ? 'it' : 'them'}?` : m.linked || m.home.linked ? `I’m up to date with ${m.linked && m.home.linked ? 'both your Nikos' : m.linked ? 'Niko' : 'Niko at home'}.` : m.canLink ? 'Link your Niko, and I’ll learn what it knows.' : 'This is what I know about you.',
      <Rows items={[['Only what you’ve confirmed', 'Never your mail, files or messages'], ['Only yours', 'Nobody else’s notes, ever'], ['One way', 'Niko teaches me. I don’t change it']]} />];
  }
  if (path === '/access') return ['Some things stay locked for everyone.', <Rows items={[['Inside your apps', 'I read only the ones you link. I change one only when you tap the card'], ['Moving money', 'You do it in the app'], ['Sign-in codes', 'I never see them'], ['Admin and deleting accounts', 'Not reachable from here']]} />];
  return ['Here’s what I’ve done for you.', <p className="sn-m">Looking something up isn’t a change, so it isn’t listed.</p>];
}

const things = (k: number) => (k === 1 ? 'one new thing' : `${k} new things`);
type Signal = { id: string; key: string; home?: boolean; app?: App; icon?: string; who: string; title: string; sub: string; go: () => void };
/** Cards beside the orbit for what needs this person, each joined to its app by a line. */
function Signals({ list, orbit }: { list: Signal[]; orbit: Orbit | null }) {
  const box = useRef<HTMLDivElement>(null);
  const ids = list.map((s) => s.key).join();
  useEffect(() => {
    const place = () => orbit?.links(innerWidth < 1240 ? [] : [...(box.current?.children ?? [])].map((el, i) => ({ id: list[i]!.id, el: el as HTMLElement })));
    place(); window.addEventListener('resize', place);
    return () => { window.removeEventListener('resize', place); orbit?.links([]); orbit?.peek(null); };
  }, [ids, orbit]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div id="sn-sig" ref={box}>{list.map((s) => (
    <button key={s.key} className="sn-sg" onClick={s.go} onPointerEnter={() => orbit?.peek(s.id)} onPointerLeave={() => orbit?.peek(null)} onFocus={() => orbit?.peek(s.id)} onBlur={() => orbit?.peek(null)}>
      <b>{s.app ? <Logo app={s.app} /> : s.icon ? <Icon name={s.icon} size={18} /> : <Orb home={s.home} />}{s.who}</b><span>{s.title}</span><small>{s.sub}</small>
    </button>
  ))}</div>;
}

export function Frame() {
  const n = useNiko();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const root = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), wires = useRef<SVGSVGElement>(null), askw = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const [orbit, setOrbit] = useState<Orbit | null>(null);
  const [flat, setFlat] = useState(false);
  const [data, setData] = useState<Base | null>(null);
  const [mind, setMind] = useState<Mind | null>(null);
  const [mindError, setMindError] = useState('');
  const [brief, setBrief] = useState<Pick<Brief, 'mail' | 'events'> | null>(null);
  const [text, setText] = useState('');
  const [asked, setAsked] = useState('');
  const [told, setTold] = useState('');
  const [focus, setFocus] = useState(false);
  const [show, setShow] = useState(false);
  // The pages' menu on small screens. Going somewhere, Esc or a tap anywhere else closes it.
  const [menu, setMenu] = useState(false), menuBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => setMenu(false), [pathname]);
  useEffect(() => {
    if (!menu) return;
    const away = (e: PointerEvent) => { if (!(e.target as Element).closest('.sn-menu, #sn-pages')) setMenu(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMenu(false); menuBtn.current?.focus(); } };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [menu]);
  const locked = n.locked;
  const apps = useMemo(() => data?.apps ?? [], [data]);
  const app = pathname.startsWith('/apps/') ? apps.find((a) => a.slug === pathname.slice(6)) : undefined;

  const reload = useCallback(async () => { if (!locked) setData(await api<Base>('/superior')); }, [locked]);
  const loadMind = useCallback(async () => { try { setMind(await api<Mind>('/superior/mind')); setMindError(''); } catch (e) { setMindError((e as Error).message); } }, []);
  // Read again whenever the page is looked at after a while, so a new or retired app shows without reloading.
  useEffect(() => {
    let at = 0;
    const load = () => { if (document.visibilityState === 'visible' && Date.now() - at > 60_000) { at = Date.now(); void reload().catch(() => { at = 0; }); } };
    load();
    const t = window.setInterval(load, 5 * 60_000);
    document.addEventListener('visibilitychange', load);
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', load); };
  }, [reload]);
  useEffect(() => { if (data && !locked) void loadMind(); }, [data?.linked, data?.home, locked, loadMind]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (data?.connected && !locked) api<Brief>(`/brief?parts=mail,events&tz=${new Date().getTimezoneOffset()}`).then(setBrief).catch(() => undefined); }, [data?.connected, locked]);

  // ---------------------------------------------------------------- the orbit
  useEffect(() => {
    const o = createOrbit({ canvas: canvas.current!, wires: wires.current!, slot: () => root.current?.querySelector('.sn-well, .sn-slot'), scrollTop: () => root.current?.scrollTop ?? 0, onLost: () => setFlat(true) });
    setOrbit(o);
    return () => o.stop();
  }, []);
  useEffect(() => { orbit?.set(apps.filter((a) => a.on).map((a) => ({ id: a.slug, name: a.name, hex: a.hex }))); orbit?.linked('linked-niko', !!data?.linked); orbit?.linked('home-niko', !!data?.home); }, [orbit, apps, data?.linked, data?.home]);
  useEffect(() => { orbit?.light(app ? [app.slug] : pathname === '/mind' ? [data?.linked && 'linked-niko', data?.home && 'home-niko'].filter((x): x is string => !!x) : []); orbit?.tint(app ? vivid(hue(app.hex), sat(app.hex)) : null); }, [orbit, app, pathname, data?.linked, data?.home]);
  const mode = n.mode === 'idle' && focus ? 'listening' : n.mode;
  // The bar's light runs faster while Niko listens, thinks or speaks.
  useEffect(() => {
    orbit?.mode(mode);
    for (const a of askw.current?.getAnimations({ subtree: true }) ?? []) if ((a as CSSAnimation).animationName?.startsWith('sn-ask')) a.updatePlaybackRate(PACE[mode]);
  }, [orbit, mode]);

  // ---------------------------------------------------------------- asking
  const open = useCallback((a: App, screen?: string) => { n.dismissReply(); setAsked(''); setTold(''); nav(pageOf(a, screen)); }, [n, nav]);
  const goTo = useCallback((to: string) => { n.dismissReply(); setAsked(''); setTold(''); setShow(false); nav(to); root.current?.scrollTo(0, 0); }, [n, nav]);
  // Said or typed: opening an app, or one of these pages. Everything else goes on to Niko as usual.
  useEffect(() => {
    n.setCommandHandler((p) => {
      const page = PAGES.find(([, , re]) => re.test(p));
      // A story, asked for in words: its page opens with the topic filled in.
      const told = STORY.exec(p), tales = told && apps.find((x) => x.on && x.stories);
      if (tales) { goTo(`/apps/${tales.slug}${told[1] ? `?about=${encodeURIComponent(told[1].slice(0, 80))}` : ''}`); n.setStatus('Heard', 'Pick a story, or give me a topic.', 'idle'); return true; }
      if (page) { goTo(page[0]); n.setStatus('Heard', page[1], 'idle'); return true; }
      const want = (/^(?:please )?(?:open|show(?: me)?|launch|start|go to|take me to)(?: up)?(?: the| my)? (.+?)(?: app)?(?: please)?$/.exec(p)?.[1] ?? p).trim();
      const a = apps.find((x) => x.on && (x.name.toLowerCase() === want || x.slug === want.replace(/ /g, '-')));
      if (a) { open(a); n.setStatus('Heard', `Here’s ${a.name}.`, 'idle'); return true; }
      // "Open Zotikos insights": the app and one of its screens, by their names.
      for (const x of apps) for (const s of x.on ? x.screens : []) if (want === `${x.name} ${s.label}`.toLowerCase()) { open(x, s.key); n.setStatus('Heard', `Here’s ${x.name}.`, 'idle'); return true; }
      return false;
    });
    return () => n.setCommandHandler(null);
  }, [apps, open, goTo]); // eslint-disable-line react-hooks/exhaustive-deps
  // What an app sent back for an answer, or a change prepared there: shown under the answer it belongs to.
  const [found, setFound] = useState<Found | null>(null);
  useEffect(() => { const on = (e: Event) => setFound((e as CustomEvent<Found>).detail); window.addEventListener('niko:found', on); return () => window.removeEventListener('niko:found', on); }, []);
  const showChange = (say: string, more?: Pick<Found, 'change' | 'back'>) => { n.dismissReply(); setAsked(''); setTold(say); setFound({ for: say, rows: [], ...more }); root.current?.scrollTo(0, 0); };
  // Niko's answer named an app: its page opens, with the answer beside it.
  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent<{ app: string; screen?: string }>).detail, a = apps.find((x) => x.on && x.slug === d.app); if (a) nav(pageOf(a, d.screen)); };
    window.addEventListener('niko:app', on);
    return () => window.removeEventListener('niko:app', on);
  }, [apps, nav]);
  // The question being answered, typed or spoken: Niko shows it in quotes while it thinks.
  useEffect(() => { if (n.mode === 'thinking' && n.line.startsWith('“')) { setAsked(n.line.slice(1, -1)); setTold(''); setShow(false); if (innerWidth < 961) root.current?.scrollTo(0, 0); } }, [n.mode, n.line]);
  const submit = (e: FormEvent) => { e.preventDefault(); const t = text.trim(); if (!t) return; setText(''); n.typing(false); input.current?.blur(); void n.ask(t); };
  const type = (t: string) => { setText(t); input.current?.focus(); };

  // ---------------------------------------------------------------- what is on screen
  const thinking = n.mode === 'thinking';
  // A map, a picture or the browser takes the glass page's place, as an app would.
  const big = n.browser ? <BrowserPanel s={n.browser} d={n.browserDriver} phone={innerWidth < 901} onClose={n.closeBrowser} onHandToNiko={n.handToNiko} /> : n.map ? <MapCard v={n.map} tabbable /> : n.picture ? <PictureCard pic={n.picture} tabbable /> : null;
  const home = pathname === '/' && !big;
  const busyTasks = n.jobs.length > 0 || n.tasks.some((t) => t.status === 'running' || Date.now() - t.updated < 86_400_000);
  const talk = !home || !!n.reply || (!!told && found?.for === told) || thinking || !!n.sight || busyTasks;
  const [page, note] = home ? ['', null] : pageLine(pathname, mind, app);
  const said = n.reply ?? (thinking ? '' : told || page);

  const a = n.me?.access;
  const days = a?.kind === 'trial' && a.until ? Math.max(1, Math.ceil((Date.parse(a.until) - Date.now()) / 86400_000)) : 0;
  const offers = mind?.offers.length ?? 0, fromHome = mind?.offers.filter((o) => o.from === 'home').length ?? 0, fromNiko = offers - fromHome;
  const setup = !!a && Date.now() - Date.parse(a.since) < 14 * 86400_000;
  const nikoApp = apps.find((x) => x.slug === 'niko');
  const next = brief?.events.find((e) => !e.allDay && e.start > Date.now() - 600_000), mail = brief?.mail[0];
  const signals = ([
    days > 0 && days <= 3 && { key: 'trial', id: '', icon: 'user', who: 'Your plan', title: days === 1 ? 'Your free trial ends today' : `Your free trial ends in ${days} days`, sub: 'Choose a plan to keep going', go: () => nav('/account') },
    mail && { key: `m${mail.id}`, id: '', icon: 'mail', who: mail.source, title: `${mail.from} is waiting for a reply`, sub: mail.subject, go: () => nav('/inbox') },
    next && { key: `e${next.id}`, id: '', icon: 'calendar', who: next.source, title: next.title, sub: `Next, at ${next.time}`, go: () => nav('/calendar') },
    fromNiko > 0 && { key: 'offers', id: 'linked-niko', who: 'Niko', title: `Niko has ${things(fromNiko)} for me`, sub: 'You decide what I keep', go: () => goTo('/mind') },
    fromHome > 0 && { key: 'home', id: 'home-niko', home: true, who: 'Niko at home', title: `Niko at home has ${things(fromHome)} for me`, sub: 'You decide what I keep', go: () => goTo('/mind') },
    ...apps.filter((x) => x.fresh && x.on).map((x) => ({ key: `n${x.slug}`, id: x.slug, app: x, who: x.name, title: 'New from the studio', sub: x.kind, go: () => open(x) })),
    setup && data?.canLink && !data.linked && { key: 'link', id: 'linked-niko', app: nikoApp, who: 'Niko', title: 'Link your Niko', sub: 'I’ll learn what it already knows about you', go: () => goTo('/mind') },
    setup && data && !data.connected && { key: 'connect', id: '', icon: 'mail', who: 'Mail and calendar', title: 'Connect your mail and calendar', sub: 'Then I can brief you', go: () => nav('/connections') },
  ].filter(Boolean) as Signal[]).slice(0, 3);
  const h = new Date().getHours(), name = n.me?.name?.split(' ')[0];
  const greeting = `${h < 5 || h >= 18 ? 'Good evening' : h < 12 ? 'Good morning' : 'Good afternoon'}${name ? `, ${name}` : ''}.${data ? ` ${['Nothing needs', 'One thing needs', 'Two things need', 'Three things need'][signals.length]} you.` : ''}`;

  const off = n.me?.aiOff ?? [];
  const sights = (['camera', 'screen', 'photo'] as const).filter((k) => aiAllowed(off, `ag:sight:${k}`) && (k === 'photo' || (k === 'camera' ? canUseCamera() : canShareScreen())));
  const more = (app ? apps.filter((x) => x.on && x.slug !== app.slug && x.group === app.group) : apps.filter((x) => x.on)).slice(0, 2).map((x) => `Open ${x.name}`);
  const chips = home ? [...(apps.some((x) => x.on && x.stories) ? ['Read me a bedtime story'] : []), 'Brief me', 'What have you learned?', 'What can you open?', ...more, 'What can you do?'] : app ? [...more, 'Home'] : ['Brief me', 'What can you do?', 'Home'];
  // A card stays up when the answer to it was only "yes": it still waits for the tap.
  const mineNow = !!found && found.for === said, waiting = !!found && found.change?.kind === 'card' && !mineNow && !!n.reply && justYes(asked);
  const shared: Shared = { apps, linked: !!data?.linked, ready: !!data, mind, mindError, reload, loadMind, open, tell: (t) => { n.dismissReply(); setAsked(''); setTold(t); } };
  const tone = app ? { '--h': hue(app.hex).toFixed(0), '--s': `${Math.max(30, Math.min(95, sat(app.hex))).toFixed(0)}%` } as CSSProperties : undefined;
  return (
    <div className={'sn' + (flat ? ' sn-flat' : '')} ref={root} data-mode={mode} style={tone}>
      <canvas ref={canvas} className="sn-gl" aria-hidden="true" /><svg ref={wires} className="sn-wires" aria-hidden="true" />
      <header>
        <b><span className="sn-sup">SUPERIOR </span>NIKO</b>
        <span className="sn-note">{days > 0 && <Link to="/account">Free trial, {days} {days === 1 ? 'day' : 'days'} left</Link>}</span>
        {!locked && <>
          <button ref={menuBtn} className="sn-menu" aria-label="Menu" aria-expanded={menu} aria-controls="sn-pages" onClick={() => setMenu(!menu)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16" /><path d="M4 12h16" /><path d="M4 18h16" /></svg></button>
          <nav id="sn-pages" aria-label="Pages">{PAGES.map(([to, label], i) => <NavLink key={to} to={to} end={to !== '/apps'} className="sn-b" style={{ '--i': i } as CSSProperties} onClick={(e) => { e.preventDefault(); setMenu(false); goTo(to); }}>{to === '/mind' && offers ? `Mind (${offers})` : label}</NavLink>)}<Link to="/account" className="sn-b sn-set" style={{ '--i': PAGES.length } as CSSProperties} aria-label="Settings"><Icon name="user" size={19} /><span className="sn-setl">Settings</span></Link></nav>
        </>}
      </header>
      <main className={(home ? 'sn-home' : '') + (talk ? ' sn-talk' : '')}>
        <section className="sn-stage" aria-label={home ? 'Home' : 'Page'}>
          {home ? <><div className="sn-well" />{!talk && !locked && <Signals list={signals} orbit={orbit} />}</> : big ? <div className="sn-view sn-bigview">{big}</div> : <Outlet context={shared} />}
        </section>
        <aside className="sn-side">
          {!home && <div className="sn-slot" />}
          <div className="sn-panel" aria-live="polite">
            {locked ? <><h1>Niko is locked.</h1>{n.lockAsk ? <LockEntry /> : <div className="sn-row"><button className="sn-b sn-p" onClick={() => n.requestUnlock()}>Unlock</button></div>}</>
              : home && !talk ? <h1>{n.mode === 'idle' ? greeting : n.line}</h1>
              : <>
                {asked && (n.reply || thinking) && <p className="sn-you">{asked}</p>}
                {thinking && <div className="sn-card"><ul className="sn-steps">{(n.steps.length ? n.steps : ['Thinking it over']).map((s, i, all) => <li key={i} className={i === all.length - 1 ? 'sn-now' : ''}><span>{s}</span></li>)}</ul></div>}
                {n.reply && n.steps.length > 0 && !thinking && <p className="sn-you sn-s">{[...new Set(n.steps)].join(', ')}</p>}
                {said && <Said text={said} />}
                {mineNow && found.rows.length > 0 && <div className="sn-card"><Rows items={found.rows} /></div>}
                {(mineNow || waiting) && (found.change || found.back) && <ChangeCard key={found.for + (found.back ?? '')} f={found} show={showChange} />}
                {n.reply && n.voiceProblem && <p className="sn-you sn-s">Your first voice couldn’t speak, so I used the next one. <Link to="/voice">Voice settings</Link></p>}
                {(mineNow || waiting) && found.change ? null : n.reply ? <ResumeRow /> : !thinking && note && <div className="sn-card sn-note">{note}</div>}
                <div className="sn-extras"><AnswerCards onCorrect={() => type('No, ')} /></div>
              </>}
            {!locked && n.habitAsk && <><p>{n.line}</p><HabitRow /></>}
            {!locked && n.voiceChip && <div className="sn-card"><p>Not your voice? I stayed quiet.</p><div className="sn-row"><button className="sn-b sn-p" onClick={n.thatWasMe}>That was me</button><button className="sn-b" onClick={n.dismissVoiceChip}>Dismiss</button></div></div>}
            {n.fullscreenAsk && <div className="sn-card"><p>Browsers need a tap for full screen.</p><div className="sn-row"><button className="sn-b sn-p" onClick={() => { n.answerFullscreen(false); void enterFullscreen(); }}>Go full screen</button><button className="sn-b" onClick={() => n.answerFullscreen(false)}>Not now</button></div></div>}
          </div>
        </aside>
      </main>
      <GlanceStack wide={innerWidth > 900} />
      {!locked && <div className="sn-bar"><div>
        {show && <ShowMenu kinds={sights} leaving={false} onPick={(k, f) => { setShow(false); void n.showNiko(k, f); }} onClose={() => setShow(false)} />}
        <div className="sn-chips">
          {n.quiet && <button className="sn-b" onClick={() => n.setQuiet(false)}>Read answers aloud</button>}
          {chips.map((t) => <button key={t} className="sn-b" onClick={() => void n.ask(t)}>{t}</button>)}
          {home && (n.sight || sights.length > 0) && <button className="sn-b" onClick={() => (n.sight ? n.stopShowing() : setShow(!show))} aria-expanded={n.sight ? undefined : show}>{n.sight ? 'Stop showing Niko' : 'Show Niko something'}</button>}
        </div>
        <div className="sn-askw" ref={askw}><i className="sn-glow" aria-hidden="true"><i /></i>
          <form className="sn-ask" onSubmit={submit}>
            <button type="button" className="sn-orb" aria-label="Superior Niko. Go home" onClick={() => goTo('/')} />
            <input ref={input} value={text} onChange={(e) => { setText(e.target.value); n.typing(!!e.target.value, true); }} onFocus={() => setFocus(true)} onBlur={() => { setFocus(false); n.typing(false); }} autoComplete="off" maxLength={2000} placeholder="Ask Niko anything" aria-label="Ask Niko" />
            {n.mode === 'thinking' || n.mode === 'speaking' ? <button type="button" className="sn-ib" onClick={n.stop} aria-label="Stop"><Icon name="stop" /></button> : <MicButton size={21} live={n.mode === 'listening'} label="Speak to Niko" />}
            <button className="sn-ib sn-go" aria-label="Send"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg></button>
          </form>
        </div>
      </div></div>}
    </div>
  );
}
