import { builtinDemo } from "@/components/demos/catalog";
import { readableOn } from "@/lib/ads";
import { FILTER_GROUPS, logoSrc, type DemoStep, type FilterGroup, type Product } from "./types";
import type { ShelfStep } from "@/components/demos/StepsDemo";

export type ShelfDemo = {
  kind: "builtin" | "steps";
  key: string | null;
  button: string;
  title: string;
  intro: string;
  steps: string[];
  cta: string;
  screens: ShelfStep[];
};

export type ShelfItem = {
  slug: string;
  name: string;
  kind: string;
  status: string;
  headline: string;
  em: string;
  sans: boolean;
  description: string;
  facts: string;
  group: FilterGroup;
  logo: string | null;
  tile: string | null;
  colours: Record<"pa-d" | "pb-d" | "pbf-d" | "pa-l" | "pb-l" | "pbf-l", string>;
  visitHref: string | null;
  visitLabel: string;
  ctaUrl: string | null;
  demo: ShelfDemo | null;
};

export const GROUP_LABELS = Object.fromEntries(FILTER_GROUPS) as Record<FilterGroup, string>;

/** What a card and its Try it panel need, worked out on the server so the browser gets plain data. */
export function toShelfItem(p: Product, steps: DemoStep[], supabaseUrl: string): ShelfItem {
  let demo: ShelfDemo | null = null;
  const copy = p.demo_copy;
  const builtin = p.demo_kind === "builtin" ? builtinDemo(p.demo_key) : undefined;
  const mine = steps.filter((s) => s.product_id === p.id).sort((a, b) => a.position - b.position);
  if (builtin) {
    demo = {
      kind: "builtin",
      key: builtin.key,
      button: copy.button || `Try it · ${builtin.label}`,
      title: copy.title || `Try ${p.name} · ${builtin.title}`,
      intro: copy.intro || builtin.intro,
      steps: builtin.steps,
      cta: copy.cta || p.cta_label,
      screens: [],
    };
  } else if (p.demo_kind === "steps" && mine.length) {
    demo = {
      kind: "steps",
      key: null,
      button: copy.button || "Try it",
      title: copy.title || `Try ${p.name}`,
      intro: copy.intro || `A quick walk through ${p.name}, one screen at a time.`,
      steps: [],
      cta: copy.cta || p.cta_label,
      screens: mine.map((s) => ({
        src: `${supabaseUrl}/storage/v1/object/public/media/${s.image_path}`,
        alt: s.alt,
        caption: s.caption,
        tapX: s.tap_x,
        tapY: s.tap_y,
        tapLabel: s.tap_label,
      })),
    };
  }
  return {
    slug: p.slug,
    name: p.name,
    kind: p.kind,
    status: p.status_label,
    headline: p.headline,
    em: p.headline_em,
    sans: p.headline_style === "sans",
    description: p.description,
    facts: p.highlights.map((h) => `${h.label}: ${h.value}`).join(" · "),
    group: p.filter_group,
    logo: logoSrc(p.logo_path, supabaseUrl),
    tile: p.logo_tile,
    colours: {
      "pa-d": p.accent_dark,
      "pb-d": p.button_dark,
      "pbf-d": readableOn(p.button_dark),
      "pa-l": p.accent_light,
      "pb-l": p.button_light,
      "pbf-l": readableOn(p.button_light),
    },
    visitHref: p.site_url ?? p.cta_url,
    visitLabel: `Visit ${p.name}`,
    ctaUrl: p.cta_url ?? p.site_url,
    demo,
  };
}
