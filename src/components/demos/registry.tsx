"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";

const loading = () => <p className="demo-note">Loading the demo…</p>;

/** Each demo is its own chunk, fetched only when its panel opens. */
export const DEMOS: Record<string, ComponentType> = {
  "zyra-swap": dynamic(() => import("./ZyraSwap"), { ssr: false, loading }),
  "zeno-receipt": dynamic(() => import("./ZenoReceipt"), { ssr: false, loading }),
  "zora-sky": dynamic(() => import("./ZoraSky"), { ssr: false, loading }),
  "zotikos-settle": dynamic(() => import("./ZotikosSettle"), { ssr: false, loading }),
  "niko-morning": dynamic(() => import("./NikoMorning"), { ssr: false, loading }),
  "zorion-middle": dynamic(() => import("./ZorionMiddle"), { ssr: false, loading }),
  "morpho-poll": dynamic(() => import("./MorphoPoll"), { ssr: false, loading }),
  "irori-house": dynamic(() => import("./IroriHouse"), { ssr: false, loading }),
  "zia-home": dynamic(() => import("./ZiaHome"), { ssr: false, loading }),
  "digibook-page": dynamic(() => import("./DigibookPage"), { ssr: false, loading }),
  "astro-card": dynamic(() => import("./AstroCard"), { ssr: false, loading }),
  "zephyr-grade": dynamic(() => import("./ZephyrGrade"), { ssr: false, loading }),
  "zorix-day": dynamic(() => import("./ZorixDay"), { ssr: false, loading }),
  "metadosi-code": dynamic(() => import("./MetadosiCode"), { ssr: false, loading }),
};
