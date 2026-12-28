// The orbit on its own: before the app opens (sign in, join, choose a plan), beside the inbox, calendar and notes, and in the corner of settings.
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import type { CoreMode } from '@niko/ui';
import { createOrbit, type Orbit } from './orbit.js';
import './superior.css';

export function OrbitCore({ mode }: { mode: CoreMode }) {
  const canvas = useRef<HTMLCanvasElement>(null), wires = useRef<SVGSVGElement>(null), slot = useRef<HTMLDivElement>(null), orbit = useRef<Orbit | null>(null);
  useEffect(() => { const o = createOrbit({ canvas: canvas.current!, wires: wires.current!, slot: () => slot.current, scrollTop: () => -(slot.current?.getBoundingClientRect().top ?? 0), sats: false }); orbit.current = o; return () => o.stop(); }, []);
  useEffect(() => { orbit.current?.mode(mode); }, [mode]);
  // Between two settings pages, or the inbox and the calendar where they share a screen.
  const { pathname } = useLocation(), was = useRef(pathname);
  useEffect(() => { if (was.current !== pathname) { was.current = pathname; orbit.current?.view(false); } }, [pathname]);
  return <><canvas ref={canvas} className="sn-gl" aria-hidden="true" /><svg ref={wires} className="sn-wires" aria-hidden="true" /><div ref={slot} className="sn-auth" /></>;
}
