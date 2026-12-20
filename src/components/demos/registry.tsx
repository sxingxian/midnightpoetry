"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import { DemoSkeleton } from "./DemoSkeleton";

type Loader = () => Promise<{ default: ComponentType }>;

/** Each demo is its own chunk, fetched when its Try it button is pointed at or focused, or when its panel opens. */
const LOADERS: Record<string, Loader> = {
  "zyra-swap": () => import("./ZyraSwap"),
  "zeno-receipt": () => import("./ZenoReceipt"),
  "zora-sky": () => import("./ZoraSky"),
  "zotikos-settle": () => import("./ZotikosSettle"),
  "niko-morning": () => import("./NikoMorning"),
  "zorion-middle": () => import("./ZorionMiddle"),
  "morpho-poll": () => import("./MorphoPoll"),
  "irori-house": () => import("./IroriHouse"),
  "zia-home": () => import("./ZiaHome"),
  "digibook-page": () => import("./DigibookPage"),
  "astro-card": () => import("./AstroCard"),
  "zephyr-grade": () => import("./ZephyrGrade"),
  "zorix-day": () => import("./ZorixDay"),
  "metadosi-code": () => import("./MetadosiCode"),
};

export const DEMO_REGISTRY_KEYS = Object.keys(LOADERS);

/** Start downloading a demo early (on hover, focus or touch), so the panel opens with it ready. */
export function preloadDemo(key: string | null | undefined) {
  if (key && LOADERS[key]) void LOADERS[key]().catch(() => undefined);
}

export const DEMOS: Record<string, ComponentType> = Object.fromEntries(
  Object.entries(LOADERS).map(([key, load]) => [key, dynamic(load, { ssr: false, loading: () => <DemoSkeleton /> })]),
);
