import type { WorldProduct } from "./configs";
import type { WorldId } from "./scenes";

export type StartOptions = { root: HTMLElement; products: WorldProduct[]; signal: AbortSignal };
type WorldModule = { start: (opts: StartOptions) => Promise<() => void> };

/** Each world is its own code chunk: only the live one is ever downloaded. */
const LOADERS: Record<WorldId, () => Promise<WorldModule>> = {
  isles: () => import("./isles/world"),
  valley: () => import("./valley/world"),
  studio: () => import("./studio/world"),
  planet: () => import("./planet/world"),
  train: () => import("./train/world"),
  book: () => import("./book/world"),
  sky: () => import("./sky/world"),
};

export function loadWorld(id: WorldId): Promise<WorldModule> {
  return LOADERS[id]();
}
