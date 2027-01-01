import type { CoreMode } from '@niko/ui';
export interface OrbitApp { id: string; name: string; hex: string }
export interface Orbit {
  set(apps: OrbitApp[]): void;
  /** The apps (or a smaller Niko: 'linked-niko', 'home-niko') in use: light runs to them and their names show. */
  light(ids: string[]): void;
  /** Message cards, each placed beside its app (or the smaller Niko) and joined to it by a line. */
  links(l: { id: string; el: HTMLElement }[]): void;
  /** Another view is on screen: Niko goes to its place there, at light speed (`jump`, to and from Home) or in a burst. */
  view(jump: boolean): void;
  mode(m: CoreMode): void;
  peek(id: string | null): void;
  linked(id: 'linked-niko' | 'home-niko', on: boolean): void;
  /** A smaller Niko left its place, as it stands beside Superior Niko itself (Beside.tsx). */
  away(id: 'linked-niko', on: boolean): void;
  /** Where a smaller Niko's place is on screen, and how big. */
  spot(id: 'linked-niko'): { x: number; y: number; r: number } | null;
  /** Superior Niko is on its way to another view. */
  flying(): boolean;
  /** The colour of the app in use, as red, green and blue from 0 to 1. */
  tint(rgb: [number, number, number] | null): void;
  stop(): void;
}
export declare function createOrbit(o: { /** Whether Home is on screen. */ home?: () => boolean; canvas: HTMLCanvasElement; wires: SVGSVGElement; slot: () => Element | null | undefined; onLost?: () => void; /** Drawn again after being lost. */ onBack?: () => void; scrollTop?: () => number; sats?: boolean }): Orbit;
export declare const still: boolean;
export declare function where(): { x: number; y: number; sc: number } | null;
export declare function hush(on: boolean): void;
