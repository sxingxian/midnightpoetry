// The orbit on its own: before the app opens (sign in, join, choose a plan), and beside the inbox, calendar and notes.
import { useEffect, useRef } from 'react';
import type { CoreMode } from '@niko/ui';
import { createOrbit, type Orbit } from './orbit.js';
import './superior.css';

export function OrbitCore({ mode }: { mode: CoreMode }) {
  const canvas = useRef<HTMLCanvasElement>(null), wires = useRef<SVGSVGElement>(null), slot = useRef<HTMLDivElement>(null), orbit = useRef<Orbit | null>(null);
  useEffect(() => { const o = createOrbit({ canvas: canvas.current!, wires: wires.current!, slot: () => slot.current, sats: false }); orbit.current = o; return () => o.stop(); }, []);
  useEffect(() => { orbit.current?.mode(mode); }, [mode]);
  return <><canvas ref={canvas} className="sn-gl" aria-hidden="true" /><svg ref={wires} className="sn-wires" aria-hidden="true" /><div ref={slot} className="sn-auth" /></>;
}
