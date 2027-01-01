// Superior Niko's frame, laid out as in the approved prototype: the orbit in the middle on Home, or beside a glass page
// with Niko speaking under it; the page links above, the ask bar below. Everything shown is this person's own.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { api, Icon, type CoreMode } from '@niko/ui';
import { asksToRest, botView, nikoCall, nikoMayKnow, forBots, forGoal, opensInside, aiAllowed, guess, justYes, LOOK, TAKEN_NAME, type Taken, type AheadAnswer, type AheadGo, type KnLearnedItem } from '@niko/shared';
import { useNiko } from '../niko';
import { canShareScreen, canUseCamera } from '../sight';
import { enterFullscreen } from '../fullscreen';
import { AnswerCards, HabitRow, MicButton, ResumeRow, ShowMenu } from '../pages/Core';
import { LockEntry } from '../pages/Lock';
import { GlanceStack } from '../pages/Glance';
import { MapCard } from '../pages/Map';
import { PictureCard } from '../pages/Picture';
import { BrowserPanel } from '../browser/BrowserPanel';
import { keepAlerts } from './Alerts';
import { NextStep, stepsFor, useFacts, type Waiting } from './Ahead';
import { ChangeCard, type Found } from './Change';
import { Mark } from './Mark';
import { MayAi, More } from './More';
import { Beside } from './Beside';
import { createOrbit, type Orbit } from './orbit.js';
import './superior.css';

export interface App { slug: string; name: string; kind: string; about: string; url: string; hex: string; group: string; label: string; logo: boolean; tile: string | null; headline: string; facts: { label: string; value: string }[]; screens: { key: string; label: string; path: string }[]; fresh: boolean; on: boolean; reads: { linked: boolean; until: string | null; changes: boolean; /** Whether the AI may read what the app calls private; null: not asked yet. */ privateAi?: boolean | null } | null; stories: boolean }
export type Offer = { id: string; kind: string; said: string; means: string; now: string | null; from: 'niko' | 'home' };
export type Mind = { canLink: boolean; linked: boolean; mode: 'learn' | 'ask'; problem: string | null; home: { can: boolean; linked: boolean; sentAt: string | null }; notes: KnLearnedItem[]; offers: Offer[] };
/** The original Niko beside Superior Niko: whether it stays until thanked, and the answer it knew something for. */
type Pair = { stays: boolean; for: string };
type Base = { apps: App[]; linked: boolean; home: boolean; canLink: boolean; connected: boolean; news: string[]; /** Goals that wait for the person. */ goals?: number };
export interface Shared {
  apps: App[]; linked: boolean; ready: boolean; mind: Mind | null; mindError: string;
  reload: () => Promise<void>; loadMind: () => Promise<void>;
  open: (a: App, screen?: string) => void;
  /** Whether the ask bar is up over an app that is open inside Niko. */
  asking: boolean; ask: (up: boolean) => void;
  /** The original Niko is here too, doing this; null while it isn't. */
  beside: CoreMode | null;
  /** What Niko says beside the page, for something just done here. Shown, not spoken. */
  tell: (text: string) => void;
}
const PHONE = matchMedia('(max-width: 640px)'), onPhone = (f: () => void) => { PHONE.addEventListener('change', f); return () => PHONE.removeEventListener('change', f); };
/** A phone's width: the same line superior.css draws. */
export const usePhone = () => useSyncExternalStore(onPhone, () => PHONE.matches);
export const useShared = () => useOutletContext<Shared>();
export const line = (x: { kind: string; said: string; means: string }) => (x.kind === 'remembered' || x.said === x.means ? x.means : `${x.said}: ${x.means}`);

const PAGES: [string, string, RegExp][] = [
  ['/', 'Home', /^(go )?home$/],
  ['/apps', 'Apps', /^((show|open|see|list)( me)? )?(all )?(my |the )?apps( page)?$|^what can you open$/],
  ['/goals', 'Goals', /^((show|open|see)( me)? )?(my |your |the )?goals( page)?$|^how (is|are) (my|the|your) goals? (going|doing)$|^stop (all |my |the )*goals?$/],
  ['/bots', 'Bots', /^(my )?bots( page)?$/],
  ['/mind', 'Mind', /^((show|open)( me)? )?(your |the )?mind( page)?$|^what (do you know( about me)?|have you learned)$/],
  ['/access', 'Access', /^((show|open)( me)? )?(the )?access( page)?$|^what can you (see|reach|access)$/],
  ['/activity', 'Activity', /^((show|open)( me)? )?(my |the )?activity( page)?$|^what did you do$/],
];
/** "Read me a bedtime story", "a story about trains", "what are the latest stories". */
const STORY = /^(?:(?:can you |please )*(?:read|tell)(?: me)? )?(?:an? |the |another )?(?:new |calm |bedtime |scary |short )*story(?: (?:about|of|called) (.+?))?(?: please)?$|^(?:(?:what are|show|list|read)(?: me)? )?(?:the |your )?(?:latest|newest|new) stories$/;
/** The app itself, open inside Niko; else its page here, with the screen that was asked for put first. */
const pageOf = (a: App, screen?: string) => `/${opensInside(a) ? 'open' : 'apps'}/${a.slug}${a.screens.some((s) => s.key === screen) ? `?to=${screen}` : ''}`;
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
  if (path === '/goals') return ['Tell me a goal, and I’ll plan it for your bots. Nothing starts before your yes.', <Rows items={[['You say yes once', 'To the plan. I run the steps, and send back what isn’t good enough'], ['Always yours to decide', 'Posting, spending, prices, code, and anything outside the plan'], ['Stop any time', 'Here or in Zorix. Whatever hasn’t started never does']]} />];
  if (path === '/bots') return ['Here are your bots, live.'];
  if (path === '/access') return ['Some things stay locked for everyone.', <Rows items={[['Inside your apps', 'I read only the ones you link. I change one only when you tap the card'], ['Moving money', 'You do it in the app'], ['Sign-in codes', 'I never see them'], ['Admin and deleting accounts', 'Not reachable from here']]} />];
  return ['Here’s what I’ve done for you.', <p className="sn-m">Looking something up isn’t a change, so it isn’t listed.</p>];
}

const things = (k: number) => (k === 1 ? 'one new thing' : `${k} new things`);
/** The next steps already said aloud in this tab, so reloading the page doesn't say them again. */
const SAID = 'sn-said-first';
const saidFirst = (): string[] => { try { return JSON.parse(sessionStorage.getItem(SAID) ?? '[]'); } catch { return []; } };

export function Frame() {
  const n = useNiko();
  const nav = useNavigate();
  const { pathname } = useLocation();
  // Light speed is on its way to or from Home: what is there waits until the dark lifts.
  const at = useRef({ path: pathname, jump: false }), [settled, setSettled] = useState(pathname);
  if (at.current.path !== pathname) at.current = { path: pathname, jump: (at.current.path === '/') !== (pathname === '/') };
  useEffect(() => { const t = window.setTimeout(() => setSettled(pathname), 1600); return () => window.clearTimeout(t); }, [pathname]);
  const root = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), wires = useRef<SVGSVGElement>(null), askw = useRef<HTMLDivElement>(null), bar = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const [orbit, setOrbit] = useState<Orbit | null>(null);
  const [flat, setFlat] = useState(false);
  const [data, setData] = useState<Base | null>(null);
  const [mind, setMind] = useState<Mind | null>(null);
  const [mindError, setMindError] = useState('');
  const [text, setText] = useState('');
  const [asked, setAsked] = useState('');
  // The page a question was asked from. An answer that didn't open another one gets a phone's whole screen, not the space above that page.
  const [from, setFrom] = useState('');
  useEffect(() => { if (n.mode === 'thinking') setFrom(pathname); }, [n.mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const [told, setTold] = useState('');
  const [focus, setFocus] = useState(false);
  const [show, setShow] = useState(false);
  // On a phone only the suggestions that fit are shown; the rest open with More.
  const [all, setAll] = useState(false);
  useEffect(() => setAll(false), [pathname, n.reply]);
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
  // The page ends above the ask bar, however tall that is right now, so its last lines are never left behind it.
  useEffect(() => {
    if (!bar.current) return;
    const o = new ResizeObserver(([e]) => root.current?.style.setProperty('--bar', `${Math.ceil(e!.borderBoxSize[0]!.blockSize)}px`));
    o.observe(bar.current);
    return () => o.disconnect();
  }, [locked]);
  const phone = usePhone();
  const apps = useMemo(() => data?.apps ?? [], [data]);
  const app = /^\/(apps|open)\//.test(pathname) ? apps.find((a) => a.slug === pathname.slice(6)) : undefined;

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
  const first = n.me?.permissions?.speakFirst ?? 'screen';
  const see = useFacts(!!data && !locked && (data.connected || apps.some((x) => x.on && x.reads?.linked && (x.slug === 'zyra' || LOOK[x.slug]?.soon))), first !== 'ask');

  // ---------------------------------------------------------------- the orbit
  useEffect(() => {
    const o = createOrbit({ home: () => at.current.path === '/', canvas: canvas.current!, wires: wires.current!, slot: () => root.current?.querySelector('.sn-at'), scrollTop: () => root.current?.scrollTop ?? 0, onLost: () => setFlat(true), onBack: () => setFlat(false) });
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
  const open = useCallback((a: App, screen?: string) => { n.dismissReply(); setAsked(''); setTold(''); nav(pageOf(a, screen)); root.current?.scrollTo(0, 0); }, [n, nav]);
  const goTo = useCallback((to: string) => { n.dismissReply(); setAsked(''); setTold(''); setShow(false); nav(to); root.current?.scrollTo(0, 0); }, [n, nav]);
  const zorixOn = apps.some((x) => x.slug === 'zorix' && x.on && x.reads?.linked);
  const watchBots = useCallback((w: { view?: string; follow?: string } = {}) => { const q = new URLSearchParams(w as Record<string, string>).toString(); goTo('/bots' + (q && `?${q}`)); }, [goTo]);
  // An alert was tapped while the app was already open: Home, read again. And alerts are kept going when the app opens.
  useEffect(() => {
    const sw = navigator.serviceWorker, on = (e: MessageEvent) => { if ((e.data as { niko?: unknown } | null)?.niko === 'home') { goTo('/'); see.load(0); } };
    sw?.addEventListener('message', on);
    return () => sw?.removeEventListener('message', on);
  }, [goTo, see.load]);
  const alertsFor = !locked && n.me?.permissions?.alerts;
  useEffect(() => { if (alertsFor) void keepAlerts(alertsFor).catch(() => undefined); }, [!alertsFor]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = useCallback((d: AheadGo) => { if ('ask' in d) void n.ask(d.ask); else if (d.title) n.openItem(d.to, d.title); else { n.dismissReply(); nav('/' + d.to); } }, [n, nav]);
  // Thinking ahead: while the words are still coming in, what they ask for is worked out from what was already looked up.
  // Only ever looking: anything that changes something waits for the whole sentence, then for the person's yes.
  const [early, setEarly] = useState<{ q: string; a: AheadAnswer } | null>(null), earlyRef = useRef(early); earlyRef.current = early;
  const [hint, setHint] = useState<{ text: string; kind?: 'ok' | 'stop' } | null>(null), topic = useRef<'free' | 'on' | null>(null), [got, setGot] = useState<AheadAnswer | null>(null);
  const warm = useRef(0), clear = useRef<number | undefined>(undefined), said1 = useRef<{ words: string; typed: boolean } | null>(null);
  const listen = useCallback((words: string, typed = false): boolean => {
    window.clearTimeout(clear.current);
    if (!words.trim()) { said1.current = null; setHint(null); clear.current = window.setTimeout(() => setEarly(null), typed ? 0 : 1500); return false; }
    said1.current = { words, typed };
    see.load(3 * 60_000);
    // Niko's own reading of the day starts now rather than once the question is sent.
    if (data?.connected && Date.now() - warm.current > 150_000) { warm.current = Date.now(); void api(`/brief/warm?tz=${new Date().getTimezoneOffset()}`, { method: 'POST' }).catch(() => undefined); }
    const g = guess(words, see.fresh(), Date.now(), topic.current);
    if (g?.kind === 'look') { setEarly({ q: words, a: g.answer }); setFound({ for: g.answer.text, rows: g.answer.rows }); setHint({ text: `Answered while you were still ${typed ? 'typing' : 'talking'}`, kind: 'ok' }); return true; }
    setEarly(null); setHint(g ? { text: `${g.name}: I’ll show you first. Nothing happens until you ${g.tap ? 'tap' : 'say so'}.`, kind: 'stop' } : typed ? null : { text: 'Listening…' });
    return false;
  }, [see.load, see.fresh, data?.connected]); // eslint-disable-line react-hooks/exhaustive-deps
  // Thinking ended (answered, failed or stopped): what was shown meanwhile makes way.
  useEffect(() => (n.mode === 'thinking' ? () => setEarly(null) : undefined), [n.mode]);
  useEffect(() => { n.setPartialHandler(listen); return () => n.setPartialHandler(null); }, [listen]); // eslint-disable-line react-hooks/exhaustive-deps
  // What was being looked up came in while they are still talking.
  useEffect(() => { if (said1.current && !earlyRef.current) listen(said1.current.words, said1.current.typed); }, [see.facts]); // eslint-disable-line react-hooks/exhaustive-deps
  // Said or typed: opening an app, or one of these pages. Everything else goes on to Niko as usual.
  useEffect(() => {
    n.setCommandHandler((p) => {
      if (asksToRest(p)) { n.setStatus('Heard', 'Resting.', 'idle'); window.dispatchEvent(new CustomEvent('niko:standby')); return true; }
      // The original Niko, called in or thanked.
      const call = nikoCall(p, !!pairRef.current);
      if (call === 'go') { setPair(null); n.answer(p, 'Just the two of us again.', false); return true; }
      if (call === 'come') {
        if (!data?.linked) { goTo('/mind'); n.answer(p, 'Link your Niko here first.', false); return true; }
        setPair({ stays: true, for: '' }); n.answer(p, 'Niko is here. It stays until you thank it.', false); return true;
      }
      // Watching their bots: which picture, and whom to follow. Only looking, and only with Zorix linked.
      const watch = zorixOn ? botView(p, pathname === '/bots') : null;
      if (watch) { watchBots(watch); n.setStatus('Heard', 'Here are your bots.', 'idle'); return true; }
      if (forBots(p) === 'clear' || forGoal(p) === 'clear') return false; // the whole of it is for their bots
      const g = guess(p, see.fresh(), Date.now(), topic.current);
      topic.current = g?.kind === 'look' ? g.topic : null; setHint(null); setGot(null);
      // Several things today: what is known stays on screen while the AI says which one matters.
      if (g?.kind === 'look' && g.answer.judge) { setEarly({ q: p, a: g.answer }); setFound({ for: g.answer.text, rows: g.answer.rows }); setAsked(p); setTold(''); return false; }
      if (g?.kind === 'look') {
        const { text: t, rows, own } = g.answer;
        setAsked(earlyRef.current?.q ?? p); setTold(''); setFrom(pathname); setEarly(null); setGot(g.answer); setFound({ for: t, rows });
        n.answer(p, t, own && !n.me?.permissions?.appsToAi); return true;
      }
      setEarly(null);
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
  }, [apps, open, goTo, watchBots, zorixOn, pathname, see.fresh, n.me?.permissions?.appsToAi, data?.linked]); // eslint-disable-line react-hooks/exhaustive-deps
  // The original Niko comes beside Superior Niko when it is called, or when it knows something about what was asked. Then it
  // goes again once the answer was heard, or as soon as the answer turns out to hold nothing of it.
  const [pair, setPair] = useState<Pair | null>(null), pairRef = useRef(pair); pairRef.current = pair;
  useEffect(() => { const on = (e: Event) => { setPair((p) => ({ stays: !!p?.stays, for: (e as CustomEvent<string>).detail })); }; const thanked = () => setPair(null); window.addEventListener('niko:knew', on); window.addEventListener('niko:thanked', thanked); return () => { window.removeEventListener('niko:knew', on); window.removeEventListener('niko:thanked', thanked); }; }, []);
  useEffect(() => {
    if (n.mode !== 'thinking' || !data?.linked) return;
    setPair((p) => (p?.stays ? { stays: true, for: '' } : nikoMayKnow(mind?.notes ?? [], n.line) ? { stays: false, for: '' } : null));
  }, [n.mode, n.line]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!pair || pair.stays || n.mode === 'thinking' || n.mode === 'speaking') return;
    const t = window.setTimeout(() => setPair(null), pair.for && n.reply === pair.for ? 7000 : 600);
    return () => window.clearTimeout(t);
  }, [pair, n.mode, n.reply]);
  useEffect(() => { if (locked || (data && !data.linked)) setPair(null); }, [locked, data?.linked]); // eslint-disable-line react-hooks/exhaustive-deps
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
  // A goal was set in words: its plan shows on Goals, with the answer beside it.
  useEffect(() => { const on = () => nav('/goals'); window.addEventListener('niko:goal', on); return () => window.removeEventListener('niko:goal', on); }, [nav]);
  // Their bots were given a task: they are shown at work, with the answer above them.
  useEffect(() => { const on = () => nav('/bots'); window.addEventListener('niko:bots', on); return () => window.removeEventListener('niko:bots', on); }, [nav]);
  // The question being answered, typed or spoken: Niko shows it in quotes while it thinks.
  useEffect(() => { if (n.mode === 'thinking' && n.line.startsWith('“')) { setAsked(n.line.slice(1, -1)); setTold(''); setShow(false); if (innerWidth < 961) root.current?.scrollTo(0, 0); } }, [n.mode, n.line]);
  const submit = (e: FormEvent) => { e.preventDefault(); const t = text.trim(); if (!t) return; setText(''); said1.current = null; setHint(null); n.typing(false); input.current?.blur(); void n.ask(t); };
  const type = (t: string) => { setText(t); input.current?.focus(); };

  // ---------------------------------------------------------------- what is on screen
  const thinking = n.mode === 'thinking';
  // Whether saying "Niko" works right now, said by the ask bar: Home's words are the day's, and pages have their own.
  const deaf = n.wakeNote ?? (n.quiet && n.me?.engine.wake ? `${n.quiet.why === 'meeting' ? `Quiet during ${n.quiet.title ?? 'your meeting'}` : 'Quiet'}. I’m not listening for “Niko”.` : null);
  // On a phone that is one short line, and the whole of it a tap away. A note that asks for a tap is short, and is said as it is.
  const [why, setWhy] = useState(false), brief = phone && !!n.wakeNote && n.wakeNote.length > 60;
  useEffect(() => setWhy(false), [deaf]);
  const hears = !!n.me?.engine.wake && n.micOn && !deaf;
  // A map, a picture or the browser takes the glass page's place, as an app would.
  const big = n.browser ? <BrowserPanel s={n.browser} d={n.browserDriver} phone={innerWidth < 901} onClose={n.closeBrowser} onHandToNiko={n.handToNiko} /> : n.map ? <MapCard v={n.map} tabbable /> : n.picture ? <PictureCard pic={n.picture} tabbable /> : null;
  const home = pathname === '/' && !big;
  const busyTasks = n.jobs.length > 0 || n.tasks.some((t) => t.status === 'running' || Date.now() - t.updated < 86_400_000);
  const talk = !home || !!early || !!n.reply || (!!told && found?.for === told) || thinking || !!n.sight || busyTasks;
  // An app is open inside Niko: it has the whole screen, and the ask bar and answers come up over it when they are wanted.
  const inside = pathname.startsWith('/open/') && !big;
  const [page, note] = home || inside ? ['', null] : pageLine(pathname, mind, app);
  // Another view: Niko goes to its place there.
  const view = pathname + (big ? '?big' : ''), was = useRef(view);
  useEffect(() => { if (was.current !== view) { const moved = was.current.split('?')[0] !== pathname; was.current = view; orbit?.view(moved && at.current.jump); } }, [orbit, view]);
  const said = early?.a.text ?? n.reply ?? (thinking ? '' : told || page);
  // Nothing said yet but the page's own line: on a phone the page's title stands beside Niko instead, and says the same.
  const stage = pathname === '/bots' && !big;
  const [asking, setAsking] = useState(false);
  useEffect(() => setAsking(false), [pathname]);
  const over = asking || !!early || !!n.reply || thinking || n.mode === 'listening' || (!!told && said === told) || !!n.voiceChip || !!n.habitAsk || !!n.fullscreenAsk;
  const askInside = (up: boolean) => { if (up) { setAsking(true); window.setTimeout(() => input.current?.focus(), 60); } else { n.stop(); n.dismissReply(); setAsked(''); setTold(''); setText(''); setEarly(null); setHint(null); setAsking(false); } };
  const plain = !home && !big && !inside && !stage && !!page && said === page;

  const a = n.me?.access;
  const days = a?.kind === 'trial' && a.until ? Math.max(1, Math.ceil((Date.parse(a.until) - Date.now()) / 86400_000)) : 0;
  const offers = mind?.offers.length ?? 0, fromHome = mind?.offers.filter((o) => o.from === 'home').length ?? 0, fromNiko = offers - fromHome;
  const setup = !!a && Date.now() - Date.parse(a.since) < 14 * 86400_000;
  const nikoApp = apps.find((x) => x.slug === 'niko');
  // Said with an app's reason when the day itself couldn't be weighed against it.
  const unseen = see.facts?.calendar === 'none' ? ' I can’t see your calendar, so something there may matter more.' : see.facts?.calendar === 'failed' ? ' I couldn’t read your calendar just now, so something there may matter more.' : '';
  const waiting = ([
    days > 0 && days <= 3 && { key: 'trial', icon: <Icon name="user" size={18} />, title: days === 1 ? 'Your free trial ends today' : `Your free trial ends in ${days} days`, sub: 'Choose a plan to keep going', why: 'When it ends, I stop until you choose a plan.', go: () => nav('/account') },
    ...(see.facts?.mail ?? []).slice(0, 2).map((m) => ({ key: `m${m.id}`, icon: <Icon name="mail" size={18} />, title: `${m.from} is waiting for a reply`, sub: m.subject, about: `“${m.subject}”`, why: `${m.from} hasn’t had an answer from you yet.`, go: () => n.openItem('inbox', m.subject) })),
    ...(see.facts?.apps ?? []).flatMap((x) => { const a = apps.find((y) => y.on && y.slug === x.slug), q = LOOK[x.slug]?.soon?.say; return a && q ? [{ key: `a${x.slug}:${x.text}${x.pick?.about ?? ''}`, icon: <Logo app={a} />, title: (x.pick?.text ?? x.text).replace(/\.$/, ''), sub: `From ${a.name}`, about: x.pick?.about, why: `${x.pick?.why ?? LOOK[x.slug]!.soon!.why}${unseen}`, go: () => void n.ask(q), own: true }] : []; }),
    (data?.goals ?? 0) > 0 && { key: 'goals', icon: <Orb />, title: data!.goals === 1 ? 'A goal needs you' : `${data!.goals} goals need you`, sub: 'A plan to say yes to, or a question', why: 'Your bots can’t go on until you answer.', go: () => goTo('/goals') },
    fromNiko > 0 && { key: 'offers', icon: <Orb />, title: `Niko has ${things(fromNiko)} for me`, sub: 'You decide what I keep', why: 'Knowing these would help me help you, and I keep none of them until you say yes.', go: () => goTo('/mind') },
    fromHome > 0 && { key: 'home', icon: <Orb home />, title: `Niko at home has ${things(fromHome)} for me`, sub: 'You decide what I keep', why: 'Knowing these would help me help you, and I keep none of them until you say yes.', go: () => goTo('/mind') },
    (data?.news?.length ?? 0) > 0 && { key: `s${data!.news.join()}`, icon: <Orb />, title: data!.news.length === 1 && data!.news[0] !== 'all' ? `${TAKEN_NAME[data!.news[0] as Taken] ?? 'A setting'} now follows your Nikos` : 'I now follow your Nikos’ settings', sub: 'See what I use, and why', why: 'It changed how I work for you, so check it’s what you want.', go: () => goTo('/mind') },
    ...apps.filter((x) => x.fresh && x.on).map((x) => ({ key: `n${x.slug}`, icon: <Logo app={x} />, title: `${x.name} is new from the studio`, sub: x.kind, why: 'It was added in the last week. Nothing of yours is waiting on it, so it can keep.', go: () => open(x) })),
    setup && data && !data.connected && { key: 'connect', icon: <Icon name="mail" size={18} />, title: 'Connect your mail and calendar', sub: 'Then I can tell you what’s next', why: 'Without them I can’t see your day or who is waiting for you, so I can’t tell what matters most.', go: () => nav('/connections') },
    setup && data?.canLink && !data.linked && { key: 'link', icon: nikoApp ? <Logo app={nikoApp} /> : <Orb />, title: 'Link your Niko', sub: 'I’ll learn what it already knows about you', why: 'It already knows things about you that you’d otherwise have to tell me again.', go: () => goTo('/mind') },
  ].filter(Boolean) as Waiting[]);
  const h = new Date().getHours(), name = n.me?.name?.split(' ')[0];
  const greeting = `${h < 5 || h >= 18 ? 'Good evening' : h < 12 ? 'Good morning' : 'Good afternoon'}${name ? `, ${name}` : ''}.`;
  const [later, setLater] = useState<ReadonlySet<string>>(new Set());
  const ahead = stepsFor(see, later, apps.some((x) => x.on && x.stories), waiting, act, greeting);
  const showNext = home && !talk && !locked && first !== 'ask' && !!data;
  const sayKey = see.moved?.key ?? ahead.step?.key;
  // At rest, the same next step is one line under the time. Never while locked, or when Home was asked to stay quiet.
  const restKey = showNext && see.ready ? sayKey : undefined, restLine = restKey ? see.moved?.text ?? ahead.step?.text : undefined;
  useEffect(() => { window.dispatchEvent(new CustomEvent('niko:waiting', { detail: restKey && restLine ? { key: restKey, text: restLine } : null })); }, [restKey, restLine]);
  // Said aloud too, when chosen: once each, by day, while Home is on screen and nothing else is going on.
  useEffect(() => {
    if (first !== 'aloud' || !showNext || !see.ready || !sayKey || n.mode !== 'idle' || h < 7 || h >= 22 || document.visibilityState !== 'visible' || saidFirst().includes(sayKey)) return;
    if (n.speakUp(`${ahead.hi} ${ahead.step?.text ?? ''}`.trim(), (ahead.own || !!ahead.step?.own) && !n.me?.permissions?.appsToAi)) try { sessionStorage.setItem(SAID, JSON.stringify([...saidFirst().slice(-50), sayKey])); } catch { /* private mode */ }
  }, [first, showNext, sayKey, n.mode, see.now]); // eslint-disable-line react-hooks/exhaustive-deps
  // A card stays up when the answer to it was only "yes": it still waits for the tap.
  const mineNow = !!found && found.for === said, pending = !!found && found.change?.kind === 'card' && !mineNow && !!n.reply && justYes(asked);
  // An answer can end with what to do next: its own, or else the step waiting on Home.
  const onward = !n.reply || thinking || (mineNow && found.more) ? null : got?.next && got.text === n.reply ? { label: got.next.label, go: () => act(got.next!.do) } : first !== 'ask' && see.facts && ahead.step ? { label: `Next: ${ahead.step.text.replace(/\.$/, '')}`, go: () => { setLater(new Set([...later, ahead.step!.key])); ahead.step!.go(); } } : null;

  const alone = !home && !big && !stage && !!n.reply && !thinking && from === pathname, card = mineNow && !!found.more?.card;
  const back = alone && <button className="sn-b sn-under" onClick={() => goTo(pathname + location.search)}>Back to {app?.name ?? PAGES.find(([to]) => to === pathname)?.[1] ?? 'the page'}</button>;
  const off = n.me?.aiOff ?? [];
  const sights = (['camera', 'screen', 'photo'] as const).filter((k) => aiAllowed(off, `ag:sight:${k}`) && (k === 'photo' || (k === 'camera' ? canUseCamera() : canShareScreen())));
  const more = (app ? apps.filter((x) => x.on && x.slug !== app.slug && x.group === app.group) : apps.filter((x) => x.on)).slice(0, 2).map((x) => `Open ${x.name}`);
  const chips = pathname === '/goals' && !big ? ['What are my bots doing?', 'Home'] : home ? ['Brief me', ...(apps.some((x) => x.on && x.stories) ? ['Bedtime story'] : []), 'What can you do?', 'What have you learned?', 'What can you open?', ...more] : app ? [...more, 'Home'] : ['Brief me', 'What can you do?', 'Home'];
  // A phone keeps its suggestions for Home: on a page they would cover it, and the menu goes to the same places.
  const tries = phone && (!home || talk) ? [] : chips; // an answer on a phone stands alone
  const nikoDoes: CoreMode | null = !pair ? null : thinking ? 'thinking' : n.mode === 'listening' ? 'listening' : n.mode === 'speaking' && pair.for ? 'speaking' : 'idle';
  const beside = <><div className="sn-at" />{!inside && !stage && <Beside orbit={orbit} does={nikoDoes} />}</>;
  const shared: Shared = { beside: nikoDoes, apps, linked: !!data?.linked, ready: !!data, mind, mindError, reload, loadMind, open, asking: over, ask: askInside, tell: (t) => { n.dismissReply(); setAsked(''); setTold(t); } };
  const tone = app ? { '--h': hue(app.hex).toFixed(0), '--s': `${Math.max(30, Math.min(95, sat(app.hex))).toFixed(0)}%` } as CSSProperties : undefined;
  return (
    <div className={'sn' + (flat ? ' sn-flat' : at.current.jump && settled !== pathname ? ' sn-jump' : '') + (pair ? ' sn-pair' : '')} ref={root} data-mode={mode} data-inside={inside ? (over ? 'over' : 'app') : undefined} style={tone}>
      <canvas ref={canvas} className="sn-gl" aria-hidden="true" /><svg ref={wires} className="sn-wires" aria-hidden="true" />
      <header>
        <Mark /><b><span className="sn-sup">SUPERIOR </span>NIKO</b>
        <span className="sn-note">{days > 0 && <Link to="/account"><span className="sn-long">Free trial, </span>{days} {days === 1 ? 'day' : 'days'} left</Link>}</span>
        {!locked && <>
          <button ref={menuBtn} className="sn-menu" aria-label="Menu" aria-expanded={menu} aria-controls="sn-pages" onClick={() => setMenu(!menu)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16" /><path d="M4 12h16" /><path d="M4 18h16" /></svg></button>
          <nav id="sn-pages" aria-label="Pages">{PAGES.filter(([to]) => to !== '/bots' || zorixOn).map(([to, label], i) => <NavLink key={to} to={to} end={to !== '/apps'} className="sn-b" style={{ '--i': i } as CSSProperties} onClick={(e) => { e.preventDefault(); setMenu(false); goTo(to); }}>{to === '/mind' && offers ? `Mind (${offers})` : label}</NavLink>)}<Link to="/account" className="sn-b sn-set" style={{ '--i': PAGES.length } as CSSProperties} aria-label="Settings"><Icon name="user" size={19} /><span className="sn-setl">Settings</span></Link></nav>
        </>}
      </header>
      <main className={(home ? 'sn-home' : '') + (talk || showNext ? ' sn-talk' : '') + (showNext ? ' sn-ahead' : '') + (alone && !inside ? ' sn-alone' : '') + (plain ? ' sn-plain' : '') + (stage ? ' sn-live' : '') + (inside ? ' sn-inapp' + (over ? ' sn-over' : '') : '')}>
        <section className="sn-stage" aria-label={home ? 'Home' : 'Page'}>
          {home ? <div className="sn-well">{beside}</div> : big ? <div className="sn-view sn-bigview">{big}</div> : <Outlet context={shared} />}
        </section>
        <aside className="sn-side">
          {!home && <div className="sn-slot">{beside}</div>}
          <div className="sn-panel" aria-live="polite">
            {locked ? <><h1>Niko is locked.</h1>{n.lockAsk ? <LockEntry /> : <div className="sn-row"><button className="sn-b sn-p" onClick={() => n.requestUnlock()}>Unlock</button></div>}</>
              : showNext && (n.mode === 'idle' || n.label === 'Standing by' || n.mode === 'speaking') ? !see.ready ? <h1>{greeting}</h1> : <NextStep a={ahead} onLater={(k) => setLater(new Set([...later, k]))} />
              : home && !talk ? <h1>{n.mode === 'idle' ? (first === 'ask' ? 'I’m here when you need me.' : greeting) : n.line}</h1>
              : <>
                {early ? <p className="sn-you">{early.q}…</p> : asked && (n.reply || thinking) && <p className="sn-you">{asked}</p>}
                {thinking && <div className="sn-card"><ul className="sn-steps">{(n.steps.length ? n.steps : ['Thinking it over']).map((s, i, all) => <li key={i} className={i === all.length - 1 ? 'sn-now' : ''}><span>{s}</span></li>)}</ul></div>}
                {n.reply && n.steps.length > 0 && !thinking && <p className="sn-you sn-s">{[...new Set(n.steps)].join(', ')}</p>}
                {said && !card && <Said text={said} />}
                {!!pair?.for && n.reply === pair.for && <Link to="/mind" className="sn-knew">From what Niko knows</Link>}
                {mineNow && found.ask && <MayAi key={'may' + found.for} ask={found.ask} again={async () => { await n.refreshMe(); void n.ask(asked); }} />}
                {mineNow && found.rows.length > 0 && <div className="sn-card"><Rows items={found.rows} /></div>}
                {mineNow && found.more && <More key={found.for} m={found.more} app={apps.find((x) => x.on && x.slug === found.more!.slug)} said={<Said text={said} />} back={back} onDrawn={(d) => { setFound({ for: d.say, rows: d.rows, more: d.more }); n.answer(asked, d.say, !n.me?.permissions?.appsToAi); }} />}
                {(mineNow || pending) && (found.change || found.back) && <ChangeCard key={found.for + (found.back ?? '')} f={found} show={showChange} />}
                {n.reply && n.voiceProblem && !n.resumable && <p className="sn-you sn-s">Your first voice couldn’t speak, so I used the next one. <Link to="/voice">Voice settings</Link></p>}
                {n.reply && !((mineNow || pending) && found.change) && <ResumeRow />}
                {onward && !early && <div className="sn-row"><button className="sn-b" onClick={onward.go}>{onward.label}</button></div>}
                {back && !card && <div className="sn-row sn-under">{back}</div>}
                <div className="sn-extras"><AnswerCards onCorrect={() => type('No, ')} /></div>
              </>}
            {!locked && n.habitAsk && <><p>{n.line}</p><HabitRow /></>}
            {!locked && n.voiceChip && <div className="sn-card"><p>Not your voice? I stayed quiet.</p><div className="sn-row"><button className="sn-b sn-p" onClick={n.thatWasMe}>That was me</button><button className="sn-b" onClick={n.dismissVoiceChip}>Dismiss</button></div></div>}
            {n.fullscreenAsk && <div className="sn-card"><p>Browsers need a tap for full screen.</p><div className="sn-row"><button className="sn-b sn-p" onClick={() => { n.answerFullscreen(false); void enterFullscreen(); }}>Go full screen</button><button className="sn-b" onClick={() => n.answerFullscreen(false)}>Not now</button></div></div>}
          </div>
          {!locked && note && !n.reply && !thinking && !((mineNow || pending) && found.change) && <div className="sn-card sn-holds">{note}</div>}
        </aside>
      </main>
      <GlanceStack wide={innerWidth > 900} />
      {!locked && <div className="sn-bar" ref={bar}><div>
        {show && <ShowMenu kinds={sights} leaving={false} onPick={(k, f) => { setShow(false); void n.showNiko(k, f); }} onClose={() => setShow(false)} />}
        {(tries.length > 0 || n.quiet) && <div className={'sn-try' + (all ? ' sn-all' : '')}><div className="sn-chips">
          {n.quiet && <button className="sn-b" onClick={() => n.setQuiet(false)}>Read answers aloud</button>}
          {tries.map((t) => <button key={t} className="sn-b" onClick={() => void n.ask(t)}>{t}</button>)}
          {home && (n.sight || sights.length > 0) && <button className="sn-b" onClick={() => (n.sight ? n.stopShowing() : setShow(!show))} aria-expanded={n.sight ? undefined : show}>{n.sight ? 'Stop showing Niko' : 'Show Niko something'}</button>}
        </div>{tries.length > 0 && <button className="sn-b sn-moreb" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Less' : 'More'}</button>}</div>}
        {n.resumable && n.reply && (n.mode === 'idle' || n.line.startsWith('The voice stopped')) ? null /* its buttons stand under the answer */ : hint ? <p className={'sn-hint' + (hint.kind ? ` sn-${hint.kind}` : '')} role="status">{hint.text}</p>
          : n.mode === 'listening' && (!home || talk) ? <p className="sn-hint" role="status">{n.line}</p>
          : deaf && n.mode === 'idle' ? <p className={'sn-hint sn-stop' + (brief ? ' sn-brief' : '')} role="status">{brief && !why ? 'Niko can’t hear you.' : deaf}{brief && <button type="button" aria-expanded={why} onClick={() => setWhy(!why)}>{why ? 'Hide' : 'How to fix it'}</button>}</p> : null}
        <div className="sn-askw" ref={askw}><i className="sn-glow" aria-hidden="true"><i /></i>
          <form className="sn-ask" onSubmit={submit}>
            <button type="button" className="sn-orb" aria-label="Superior Niko. Go home" onClick={() => goTo('/')}><Mark /></button>
            <input ref={input} value={text} onChange={(e) => { setText(e.target.value); n.typing(!!e.target.value, true); listen(e.target.value, true); }} onFocus={() => setFocus(true)} onBlur={() => { setFocus(false); n.typing(false); }} autoComplete="off" maxLength={2000} placeholder={hears ? 'Say “Niko” or type' : 'Ask Niko anything'} aria-label="Ask Niko" />
            {n.mode === 'thinking' || n.mode === 'speaking' ? <button type="button" className="sn-ib" onClick={n.stop} aria-label="Stop"><Icon name="stop" /></button> : <MicButton size={21} live={n.mode === 'listening'} label="Speak to Niko" />}
            <button className="sn-ib sn-go" aria-label="Send"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg></button>
          </form>
        </div>
      </div></div>}
    </div>
  );
}
