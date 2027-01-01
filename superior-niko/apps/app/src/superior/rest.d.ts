import type { StandbyLook } from '@niko/shared';
export interface Rest { /** Lie down, or get up. */ rest(on: boolean): void; look(l: StandbyLook): void; /** One warm ring: something came in. */ ping(): void; stop(): void }
/** Null where the browser can't draw it. */
export declare function createRest(o: { canvas: HTMLCanvasElement; from: () => { x: number; y: number; sc: number } | null; look: StandbyLook; settled?: boolean; /** Getting up: the page may show again. */ onUp: () => void; onLost: () => void }): Rest | null;
