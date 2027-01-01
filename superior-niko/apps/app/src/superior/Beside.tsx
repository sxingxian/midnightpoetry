// The original Niko, beside Superior Niko while it is needed: its own sphere of particles (startCore, as in its own app). It bursts
// out of its small ball on the orbit and goes back into it. Light runs to it with the question, and back with what it knows.
import { useEffect, useRef, useState } from 'react';
import { startCore, type CoreHandle, type CoreMode } from '@niko/ui';
import { lightOver } from './fx.js';
import { still, where, type Orbit } from './orbit.js';

type Spot = { x: number; y: number; r: number };
/** Niko's own colour, and the same as red, green and blue for the burst. */
const HUE = 190, TEAL: [number, number, number] = [.35, .9, 1];
const span = (p: number, a: number, b: number) => Math.max(0, Math.min(1, (p - a) / (b - a)));

export function Sphere({ does, particles, className, at }: { does: CoreMode; particles: number; className: string; at?: React.Ref<HTMLCanvasElement> }) {
  const own = useRef<HTMLCanvasElement>(null), core = useRef<CoreHandle | null>(null);
  useEffect(() => { core.current = startCore(own.current!, { particles, hue: HUE, mode: does }); return () => core.current?.stop(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => core.current?.setMode(does), [does]);
  return <canvas ref={(el) => { own.current = el; if (typeof at === 'function') at(el); else if (at) at.current = el; }} className={className} aria-hidden="true" />;
}

/** `does`: what it is doing, or null while it isn't here. */
export function Beside({ orbit, does, says }: { orbit: Orbit | null; does: CoreMode | null; says: string }) {
  const here = !!does, [up, setUp] = useState(here), [shown, setShown] = useState(false), last = useRef<CoreMode>('idle');
  if (does) last.current = does;
  const ball = useRef<HTMLCanvasElement>(null), air = useRef<HTMLCanvasElement>(null);
  const flow = useRef({ on: 0, way: 1 }), fly = useRef<{ out: boolean; p: number; from: Spot | null; then: () => void; done: boolean } | null>(null);
  // Asked: light runs to it. It knows something: light runs back, a little of it for as long as it stays.
  flow.current = !shown ? { on: 0, way: 1 } : does === 'thinking' ? { on: .8, way: -1 } : says ? { on: does === 'speaking' ? 1 : .25, way: 1 } : { on: .15, way: 1 };
  useEffect(() => {
    if (!orbit || (!here && !up)) return;
    orbit.away('linked-niko', here);
    const land = () => { setShown(here); if (!here) window.setTimeout(() => setUp(false), 450); };
    if (here) setUp(true); else setShown(false);
    // No burst with less motion, without WebGL, or while Superior Niko itself is flying: it just comes and goes.
    if (still || orbit.flying() || !orbit.spot('linked-niko') || !ball.current?.offsetHeight && !here) { const t = window.setTimeout(land, 60); return () => window.clearTimeout(t); }
    fly.current = { out: here, p: 0, from: null, then: land, done: false };
    return () => { if (fly.current) { fly.current = null; if (!orbit.flying()) lightOver()?.clear(); } };
  }, [orbit, here]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => orbit?.away('linked-niko', false), [orbit]);

  useEffect(() => {
    const c = air.current; if (!up || !orbit || still || !c) return;
    const g = c.getContext('2d')!, bits: { t: number; v: number; o: number; s: number }[] = []; let raf = 0, then = performance.now(), on = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame); const dt = Math.max(0, Math.min(.05, (now - then) / 1000)); then = now;
      const el = ball.current, w = where(); if (!el || !w || document.hidden) return;
      const b = el.getBoundingClientRect(), A: Spot = { x: b.left + b.width / 2, y: b.top + b.height / 2, r: el.offsetHeight * .29 }, B: Spot = { x: w.x, y: w.y, r: w.sc * 1.36 };
      const d = Math.min(devicePixelRatio || 1, 1.5), W = innerWidth, H = innerHeight; if (c.width !== Math.round(W * d) || c.height !== Math.round(H * d)) { c.width = Math.round(W * d); c.height = Math.round(H * d); }
      g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); g.globalCompositeOperation = 'lighter';
      const { way } = flow.current; on += (flow.current.on - on) * (1 - Math.exp(-dt * 5));
      if (on > .05 && Math.random() < on * dt * 95) bits.push({ t: 0, v: .75 + Math.random() * .5, o: (Math.random() - .5) * 2, s: 1 + Math.random() * 2.1 });
      const p0 = way > 0 ? A : B, p1 = way > 0 ? B : A, L = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1, ux = (p1.x - p0.x) / L, uy = (p1.y - p0.y) / L;
      const path = (t: number, o: number): [number, number] => { const q = p0.r * .9 + (L - p0.r * .9 - p1.r * 1.02) * t, s = Math.sin(Math.PI * t) * o * p0.r * .55 + o * p0.r * .35 * (1 - t); return [p0.x + ux * q - uy * s, p0.y + uy * q + ux * s - Math.sin(Math.PI * t) * p0.r * .25]; };
      if (on > .02) for (const o of [-.7, 0, .7]) { g.beginPath(); for (let i = 0; i <= 24; i++) g.lineTo(...path(i / 24, o)); g.strokeStyle = `rgba(140,225,255,${.2 * on})`; g.lineWidth = 1.2; g.stroke(); }
      for (let i = bits.length; i--;) {
        const q = bits[i]!; q.t += dt * q.v; if (q.t > 1) { bits.splice(i, 1); continue; }
        const [x, y] = path(q.t, q.o), k = Math.min(1, q.t * 8, (1 - q.t) * 8), m = way > 0 ? q.t : 1 - q.t;
        g.strokeStyle = `rgba(${Math.round(120 + 110 * m)},${Math.round(230 - 70 * m)},255,${.5 * k})`; g.lineWidth = q.s * .8; g.beginPath(); g.moveTo(...path(Math.max(0, q.t - .05), q.o)); g.lineTo(x, y); g.stroke();
        g.fillStyle = `rgba(255,255,255,${.9 * k})`; g.beginPath(); g.arc(x, y, q.s * .75, 0, 7); g.fill();
      }
      const f = fly.current; if (!f) return;
      const sat = orbit.spot('linked-niko') ?? A, to = f.out ? A : sat, fx = lightOver(), from = f.from ??= f.out ? sat : A;
      const p = f.p = Math.min(1, f.p + dt / (f.out ? 1.25 : 1.05)), q = span(p, .7, 1), h = span(p, .03, .34), waves: number[][] = [];
      if (h > 0 && h < 1) waves.push([from.x, from.y, -from.r * (1.4 + h), .9 * (1 - h) ** 1.8]);
      if (q > 0 && q < 1) { waves.push([to.x, to.y, -to.r * (1.4 + q), .9 * (1 - q) ** 1.8]); if (f.out) waves.push([to.x, to.y, to.r * (1 + 3.4 * q), .8 * (1 - q) ** 1.5]); }
      if (!orbit.flying()) fx?.draw({ kind: 1, p, a: from, b: to, ra: from.r, rb: to.r, near: 1, tint: TEAL, ta: 1, waves, veil: 0 });
      if (!f.done && (p > (f.out ? .68 : .8) || !fx)) { f.done = true; f.then(); }
      if (p === 1 || !fx) { if (!orbit.flying()) fx?.clear(); fly.current = null; }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [up, orbit]);
  if (!up) return null;
  return <>
    <div className={'sn-beside' + (shown ? ' sn-here' : '')}><Sphere at={ball} className="sn-sphere" does={does ?? last.current} particles={innerWidth < 700 ? 700 : 1100} /><div className="sn-who"><b>NIKO</b><p>{says}</p></div></div>
    <canvas ref={air} className="sn-air" aria-hidden="true" />
  </>;
}
