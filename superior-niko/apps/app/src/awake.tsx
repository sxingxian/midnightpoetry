// In full screen (or opened from the Home Screen as an app), Niko keeps the screen from going to sleep with the Screen
// Wake Lock API, so it stays ready to hear "Niko". Browsers can't keep the screen on and still let the system dim it
// (the wake lock stops both), so Niko dims itself instead: after a minute with nothing going on, a dark veil fades in;
// any touch, key, mouse movement or Niko starting to listen or speak brings the screen straight back.
// Superior Niko goes to sleep instead (superior/Standby.tsx), then or when it is told to, in the look chosen in Settings.
// Locking sends it to sleep too, in any window: that is its locked screen, there from the moment
// Niko opens, and only a tap or a key leaves it, to ask for the code.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { standbyLook, type StandbyLook } from '@niko/shared';
import { SUPERIOR } from '@niko/ui';
import { installedFull, useFullscreen } from './fullscreen';
import { useNiko } from './niko';

const Standby = lazy(() => import('./superior/Standby'));
const DIM_AFTER_MS = 60_000;
/** Just asleep: a hand still leaving the mouse doesn't wake it, nor a nudge of the table later on. */
const SETTLE_MS = 1500, NUDGE_PX = 14;
type Waiting = { key: string; text: string } | null;
type Sentinel = { release: () => Promise<void>; released: boolean; addEventListener: (t: 'release', f: () => void) => void };

export function Awake() {
  const n = useNiko();
  const fs = useFullscreen();
  const want = !!n.me && (fs.on || installedFull());
  const lock = useRef<Sentinel | null>(null);
  // 'rest': Superior Niko's standby screen covers everything. Over something being read or watched it is the plain veil, as before.
  const [dim, setDim] = useState<false | 'veil' | 'rest'>(false);
  const last = useRef(Date.now()), since = useRef(0), from = useRef<[number, number] | null>(null);
  // Superior Niko: asked to rest (a command, or "Try it" in Settings, with the look to try), and what is new meanwhile.
  const [asked, setAsked] = useState<{ look?: StandbyLook } | null>(null), [shown, setShown] = useState<StandbyLook | null>(null);
  const waiting = useRef<Waiting>(null), before = useRef<string | undefined>(undefined), asleep = useRef(false), [news, setNews] = useState<string | null>(null);

  // The wake lock: taken while wanted, taken again when the page comes back into view (browsers drop it when hidden).
  useEffect(() => {
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<Sentinel> } }).wakeLock;
    if (!want || !wl) return;
    let gone = false;
    const take = async () => {
      if (gone || document.visibilityState !== 'visible' || (lock.current && !lock.current.released)) return;
      try { const s = await wl.request('screen'); if (gone) { void s.release(); return; } lock.current = s; } catch { /* battery saver, or not allowed: the screen sleeps as usual */ }
    };
    void take();
    const vis = () => { if (document.visibilityState === 'visible') void take(); };
    document.addEventListener('visibilitychange', vis);
    return () => { gone = true; document.removeEventListener('visibilitychange', vis); void lock.current?.release().catch(() => undefined); lock.current = null; };
  }, [want]);

  const { pathname } = useLocation();
  const locked = SUPERIOR && n.locked, rests = want || locked;
  const busy = !SUPERIOR || (!locked && (!!(n.reply || n.map || n.picture || n.browser || n.sight) || /^\/(open\/|bots$)/.test(pathname)));
  const calm = useRef(!busy); calm.current = !busy;
  const nRef = useRef(n); nRef.current = n;
  useEffect(() => { last.current = Date.now(); }, [rests]);

  // Niko's own dimming.
  useEffect(() => {
    if (!rests && dim !== 'rest') { setDim(false); return; }
    const wake = (e: Event) => {
      if (dim === 'rest') {
        if (nRef.current.locked && (e.type === 'pointermove' || e.type === 'wheel')) return;
        if (e.type === 'pointermove') {
          const { clientX: x, clientY: y } = e as PointerEvent, at = (from.current ??= [x, y]);
          if (Date.now() - since.current < SETTLE_MS) { from.current = [x, y]; return; }
          if (Math.hypot(x - at[0], y - at[1]) < NUDGE_PX) return;
        }
        // The key that wakes it does nothing else. (A tap lands on the standby screen.)
        if (e.type === 'keydown') { e.preventDefault(); e.stopPropagation(); }
        if (nRef.current.locked) nRef.current.requestUnlock('Enter your code.');
      }
      last.current = Date.now(); setDim(false);
    };
    const evs = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    for (const e of evs) window.addEventListener(e, wake, { passive: e !== 'keydown', capture: true });
    const t = window.setInterval(() => { if (rests && Date.now() - last.current >= DIM_AFTER_MS) setDim((d) => d || (calm.current ? 'rest' : 'veil')); }, 2000);
    return () => { for (const e of evs) window.removeEventListener(e, wake, { capture: true }); window.clearInterval(t); };
  }, [rests, dim]);
  // Listening, thinking or speaking counts as use.
  useEffect(() => { if (n.mode !== 'idle') { last.current = Date.now(); setDim(false); } }, [n.mode]);

  // Locked: asleep, unless the code is being asked for (by voice, too).
  useEffect(() => { if (n.lockAsk) { last.current = Date.now(); setDim(false); } else if (locked) setDim('rest'); }, [n.lockAsk, locked]);
  // Opened already locked: nothing of the page shows before the standby screen, and Niko is asleep from the start.
  const opening = useRef(true), settled = useRef(false);
  useEffect(() => { if (n.me && !n.me.locked) opening.current = false; }, [n.me]);

  useEffect(() => {
    if (!SUPERIOR) return;
    // A new item (pages/Glance.tsx) would pass unseen under the standby screen.
    const look = () => { last.current = Date.now(); setDim((d) => (d === 'rest' ? false : d)); };
    const ask = (e: Event) => setAsked({ look: (e as CustomEvent<{ look?: StandbyLook } | null>).detail?.look });
    const wait = (e: Event) => { const w = waiting.current = (e as CustomEvent<Waiting>).detail; if (asleep.current) setNews(w && w.key !== before.current ? w.text : null); };
    window.addEventListener('niko:standby', ask); window.addEventListener('niko:waiting', wait); window.addEventListener('niko:new', look);
    return () => { window.removeEventListener('niko:standby', ask); window.removeEventListener('niko:waiting', wait); window.removeEventListener('niko:new', look); };
  }, []);
  useEffect(() => { if (asked && n.mode === 'idle') setDim('rest'); }, [asked, n.mode]);
  useEffect(() => {
    asleep.current = dim === 'rest';
    // A code half typed doesn't wait there for the next person.
    if (dim === 'rest' && nRef.current.lockAsk) nRef.current.cancelUnlock();
    if (dim === 'rest') { settled.current = opening.current; opening.current = false; since.current = Date.now(); from.current = null; before.current = waiting.current?.key; setNews(null); setShown(asked?.look ?? standbyLook(n.me?.appearance.standby)); } else setAsked(null);
  }, [dim]); // eslint-disable-line react-hooks/exhaustive-deps

  const veil = want ? <div className={'awake-dim' + (dim === 'veil' ? ' on' : '')} aria-hidden="true" /> : null;
  const cover = <div className="sn-rest" style={{ animation: 'none' }} aria-hidden="true" />;
  if (SUPERIOR && opening.current && n.me?.locked && !shown) return cover;
  if (shown && n.me) {
    const hears = !!n.me.engine.wake && n.micOn && !n.wakeNote && !n.quiet;
    return <>{veil}<Suspense fallback={settled.current ? cover : null}><Standby on={dim === 'rest'} settled={settled.current} locked={locked} look={shown} hint={locked ? (hears ? 'Locked. Say “Niko” or tap, then enter your code' : 'Locked. Tap anywhere, then enter your code') : hears ? 'Say “Niko”, or tap anywhere' : 'Tap anywhere to wake Niko'} news={news} onGone={() => setShown(null)} /></Suspense></>;
  }
  return veil;
}
