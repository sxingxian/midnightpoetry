"use client";

import { useEffect, useRef } from "react";
import { SCENE_EVENT, hasWebgl, markWebglOff, readScene, webglOff } from "@/components/site/scene";
import type { WorldProduct } from "@/worlds/configs";
import type { WorldId } from "@/worlds/scenes";

/**
 * Starts the live 3D world in the server-rendered page around it, after first paint. Nothing 3D is downloaded in
 * 2D, on a device without WebGL, or until the visitor switches to 3D. If the world can't start, the page stays
 * as it is: the poem, the places and every app, with nothing broken.
 */
export function WorldMount({ world, products }: { world: WorldId; products: WorldProduct[] }) {
  const anchor = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const root = anchor.current?.closest<HTMLElement>(".world-landing");
    if (!root) return;
    const ac = new AbortController();
    let dispose: (() => void) | null = null;
    let starting = false;

    async function start() {
      if (starting || dispose || ac.signal.aborted) return;
      if (readScene() === "2d" || webglOff()) return;
      if (!hasWebgl()) return markWebglOff();
      starting = true;
      try {
        const { loadWorld } = await import("@/worlds/load");
        const mod = await loadWorld(world);
        if (ac.signal.aborted) return;
        const stop = await mod.start({ root: root!, products, signal: ac.signal });
        if (ac.signal.aborted) stop();
        else dispose = stop;
      } catch (e) {
        console.error("[world] could not start", e);
        markWebglOff(); // falls back to the 2D page; re-checked on the next visit
      } finally {
        starting = false;
      }
    }

    // after first paint, when the browser is idle (Safari has no requestIdleCallback)
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(() => void start(), { timeout: 1500 });
    else setTimeout(() => void start(), 200);
    const onScene = () => void start();
    window.addEventListener(SCENE_EVENT, onScene);
    return () => {
      window.removeEventListener(SCENE_EVENT, onScene);
      ac.abort();
      dispose?.();
      dispose = null;
    };
  }, [world, products]);

  return <span ref={anchor} hidden />;
}
