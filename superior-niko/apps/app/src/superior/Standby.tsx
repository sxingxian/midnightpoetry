// Superior Niko at rest, over everything: what it looks like (rest.js), the time, and one line when something new waits.
// awake.tsx decides when. It goes to sleep from where Niko is on the page, and the page shows again as it wakes.
import { useEffect, useRef, useState } from 'react';
import type { StandbyLook } from '@niko/shared';
import { Mark } from './Mark';
import { hush, where } from './orbit.js';
import { createRest, type Rest } from './rest.js';
import './superior.css';

const LIFT_MS = 500;
/** The device's own way of writing the time, without "am" or "pm": there is only room for the numbers. */
const clock = (d: Date) => new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit' }).formatToParts(d).filter((x) => x.type === 'hour' || x.type === 'minute' || (x.type === 'literal' && x.value.trim())).map((x) => x.value).join('');

/** `settled`: asleep already when it first shows, so it doesn't lie down. */
export default function Standby({ on, settled, locked, look, hint, news, onGone }: { on: boolean; settled: boolean; locked: boolean; look: StandbyLook; hint: string; news: string | null; onGone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), rest = useRef<Rest | null>(null), gone = useRef(onGone);
  gone.current = onGone;
  const [lift, setLift] = useState(false), [now, setNow] = useState(() => new Date());
  const lifting = useRef(0);
  const up = () => { hush(false); setLift(true); window.clearTimeout(lifting.current); lifting.current = window.setTimeout(() => gone.current(), LIFT_MS); };
  useEffect(() => {
    // Where it can't be drawn, or stops being: the time on black.
    const lost = () => { rest.current?.stop(); rest.current = null; if (canvas.current) canvas.current.hidden = true; };
    try { rest.current = createRest({ canvas: canvas.current!, from: where, look, settled, onUp: up, onLost: lost }); } catch (e) { console.warn(e); }
    if (!rest.current) canvas.current!.hidden = true;
    const t = window.setInterval(() => setNow(new Date()), 5000);
    return () => { window.clearInterval(t); window.clearTimeout(lifting.current); hush(false); rest.current?.stop(); rest.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!on) { if (rest.current) rest.current.rest(false); else up(); return; }
    window.clearTimeout(lifting.current); setLift(false); rest.current?.rest(true);
    const t = window.setTimeout(() => hush(true), 1200);
    return () => { window.clearTimeout(t); hush(false); };
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { rest.current?.look(look); }, [look]);
  useEffect(() => { if (news) rest.current?.ping(); }, [news]);
  // Nothing stays lit in exactly one place all night.
  const m = now.getMinutes(), nudge = { translate: `${(m % 5) * 3 - 6}px ${(m % 7) * 2 - 6}px` };
  return (
    <div className={'sn-rest' + (on ? ' on' : '') + (lift ? ' lift' : '')} data-look={look} style={{ ...(settled && { animation: 'none' }), ...(locked && { cursor: 'pointer' }) }} aria-hidden="true" onMouseDown={(e) => e.preventDefault() /* the code field it opens keeps the keys */}>
      <canvas ref={canvas} />
      <span className="sn-rest-mark" style={nudge}><Mark /></span>
      <div className="sn-rest-at"><div style={nudge}><time>{clock(now)}</time><p>{now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}</p><div className={'sn-rest-news' + (news ? ' on' : '')}><p>{news}</p></div></div></div>
      <p className="sn-rest-hint">{hint}</p>
    </div>
  );
}
