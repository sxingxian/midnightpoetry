import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BUILTIN_DEMOS, DEMO_KEYS, builtinDemo } from "@/components/demos/catalog";
import { BUILTIN_LOGOS } from "@/lib/content/logos";
import { toShelfItem } from "@/lib/content/shelf";
import { logoSrc, normaliseProduct, type DemoStep } from "@/lib/content/types";

const registry = readFileSync("src/components/demos/registry.tsx", "utf8");
const migration = readFileSync("supabase/migrations/20261220000100_products_logos_demos.sql", "utf8");

const row = (extra: Record<string, unknown> = {}) =>
  normaliseProduct({
    id: "p1",
    slug: "zeno",
    name: "Zeno",
    kind: "Split the bill",
    headline: "Every line,",
    headline_em: "fairly yours.",
    headline_style: "serif",
    description: "Snap any receipt.",
    highlights: [{ label: "Split", value: "By item" }],
    cta_label: "Scan a receipt",
    cta_url: "https://zenoapp.midnightpoetry.studio/scan",
    site_url: "https://zeno.midnightpoetry.studio/",
    accent_dark: "#F0A684",
    accent_light: "#A04A2A",
    button_dark: "#F8F0E1",
    button_light: "#1F1D1A",
    status: "live",
    sort_order: 2,
    ...extra,
  });

describe("built-in demos", () => {
  it("every demo in the catalogue has a component, and every component is in the catalogue", () => {
    const loaded = [...registry.matchAll(/"([a-z]+-[a-z]+)": \(\) => import/g)].map((m) => m[1]);
    expect(loaded.sort()).toEqual([...DEMO_KEYS].sort());
    for (const d of BUILTIN_DEMOS) expect(d.steps).toHaveLength(3);
  });

  it("the migration only assigns demos that exist", () => {
    for (const key of migration.match(/'[a-z]+-(swap|receipt|sky|settle|morning|middle|poll|house|home|page|card|grade|day|code)'/g) ?? []) expect(DEMO_KEYS).toContain(key.slice(1, -1));
  });

  it("demos never reach the network, storage, camera, microphone or location", () => {
    for (const f of readdirSync("src/components/demos").filter((f) => f.endsWith(".tsx"))) {
      const src = readFileSync(`src/components/demos/${f}`, "utf8");
      expect(src, f).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB|getUserMedia|geolocation|SpeechRecognition|dangerouslySetInnerHTML|eval\(/);
    }
  });

  it("no location names in the demo or product copy", () => {
    const all = readdirSync("src/components/demos").map((f) => readFileSync(`src/components/demos/${f}`, "utf8")).join("\n") + migration;
    expect(all).not.toMatch(/Singapore|Bishan/i);
  });
});

describe("built-in logos", () => {
  it("each file exists, and SVGs carry no scripts, handlers, outside links or embedded content", () => {
    for (const l of BUILTIN_LOGOS) {
      const file = `public${l.path}`;
      expect(existsSync(file), file).toBe(true);
      if (file.endsWith(".svg")) {
        const svg = readFileSync(file, "utf8");
        expect(svg, file).not.toMatch(/<script|\son[a-z]+\s*=|foreignObject|<image|href\s*=|@import|url\((?!#)|javascript:/i);
      }
    }
    for (const path of migration.match(/'\/brand\/[a-z0-9-]+\.(svg|png|webp)'/g) ?? []) expect(BUILTIN_LOGOS.map((l) => l.path)).toContain(path.slice(1, -1));
  });

  it("serves built-in logos from the site and uploads from storage", () => {
    expect(logoSrc("/brand/zeno.png", "https://x.supabase.co")).toBe("/brand/zeno.png");
    expect(logoSrc("products/a-1.webp", "https://x.supabase.co")).toBe("https://x.supabase.co/storage/v1/object/public/media/products/a-1.webp");
    expect(logoSrc(null, "https://x.supabase.co")).toBeNull();
  });
});

describe("product rows", () => {
  it("fills safe defaults before the migration has run", () => {
    const p = row();
    expect([p.section, p.filter_group, p.status_label, p.logo_path, p.demo_kind, p.demo_copy]).toEqual(["apps", "work", "Live", null, "none", {}]);
  });

  it("drops a logo path or demo words that don't pass the checks", () => {
    const p = row({ logo_path: "javascript:alert(1)", demo_copy: { button: "x".repeat(41) }, logo_tile: "red" });
    expect([p.logo_path, p.demo_copy, p.logo_tile]).toEqual([null, {}, null]);
  });

  it("builds a card with the demo's own words unless the admin reworded them", () => {
    const own = toShelfItem(row({ demo_kind: "builtin", demo_key: "zeno-receipt", logo_path: "/brand/zeno.png" }), [], "https://x.supabase.co");
    expect(own.demo?.button).toBe("Try it · Split a receipt");
    expect(own.demo?.title).toBe("Try Zeno · Split a receipt");
    expect(own.demo?.cta).toBe("Scan a receipt");
    expect(own.visitHref).toBe("https://zeno.midnightpoetry.studio/");
    expect(own.facts).toBe("Split: By item");
    const mine = toShelfItem(row({ demo_kind: "builtin", demo_key: "zeno-receipt", demo_copy: { button: "Try the receipt" } }), [], "https://x.supabase.co");
    expect(mine.demo?.button).toBe("Try the receipt");
  });

  it("shows no Try it for an unknown built-in demo or a step-through demo with no screens", () => {
    expect(toShelfItem(row({ demo_kind: "builtin", demo_key: "gone-demo" }), [], "").demo).toBeNull();
    expect(toShelfItem(row({ demo_kind: "steps" }), [], "").demo).toBeNull();
  });

  it("puts step-through screens in order, from storage", () => {
    const steps: DemoStep[] = [
      { id: "b", product_id: "p1", position: 2, image_path: "demos/b.webp", alt: "B", caption: "", tap_x: null, tap_y: null, tap_label: "" },
      { id: "a", product_id: "p1", position: 1, image_path: "demos/a.webp", alt: "A", caption: "First", tap_x: 50, tap_y: 40, tap_label: "Tap" },
      { id: "z", product_id: "other", position: 1, image_path: "demos/z.webp", alt: "Z", caption: "", tap_x: null, tap_y: null, tap_label: "" },
    ];
    const d = toShelfItem(row({ demo_kind: "steps" }), steps, "https://x.supabase.co").demo;
    expect(d?.screens.map((s) => s.alt)).toEqual(["A", "B"]);
    expect(d?.screens[0]?.src).toBe("https://x.supabase.co/storage/v1/object/public/media/demos/a.webp");
  });

  it("looks demos up by key", () => {
    expect(builtinDemo("astro-card")?.product).toBe("Astro");
    expect(builtinDemo("nope")).toBeUndefined();
  });
});
