import { z } from "zod";
import { blocksSchema, type Block } from "./blocks";

export type Highlight = { label: string; value: string };

export type Product = {
  id: string;
  slug: string;
  name: string;
  kind: string;
  headline: string;
  headline_em: string;
  headline_style: "serif" | "sans";
  description: string;
  highlights: Highlight[];
  cta_label: string;
  cta_url: string | null;
  site_url: string | null;
  accent_dark: string;
  accent_light: string;
  button_dark: string;
  button_light: string;
  status: "draft" | "live" | "hidden";
  sort_order: number;
  section: "apps" | "also";
  filter_group: FilterGroup;
  status_label: string;
  logo_path: string | null;
  logo_tile: string | null;
  demo_kind: "builtin" | "steps" | "none";
  demo_key: string | null;
  demo_copy: DemoCopy;
};

export const FILTER_GROUPS = [
  ["money", "Money & plans"],
  ["home", "Home & family"],
  ["work", "Work & chats"],
  ["read", "Read, reflect & create"],
] as const;
export type FilterGroup = (typeof FILTER_GROUPS)[number][0];

/** Words around a demo, edited in the admin. Empty means "use the demo's own words". */
export const demoCopySchema = z
  .object({
    button: z.string().trim().max(40).optional(),
    title: z.string().trim().max(60).optional(),
    intro: z.string().trim().max(140).optional(),
    cta: z.string().trim().max(40).optional(),
  })
  .strict();
export type DemoCopy = z.infer<typeof demoCopySchema>;

export type DemoStep = {
  id: string;
  product_id: string;
  position: number;
  image_path: string;
  alt: string;
  caption: string;
  tap_x: number | null;
  tap_y: number | null;
  tap_label: string;
};

export type Category = { id: string; product_id: string; name: string; slug: string; sort_order: number };

export type GuideStatus = "draft" | "scheduled" | "published" | "archived";
export type AdSpot = "inline" | "end" | "side" | "hub";

export type Guide = {
  id: string;
  product_id: string;
  category_id: string | null;
  slug: string;
  title: string;
  standfirst: string;
  blocks: Block[];
  start_here: boolean;
  meta_title: string;
  meta_description: string;
  author_name: string;
  status: GuideStatus;
  publish_at: string | null;
  published_at: string | null;
  ads_enabled: boolean;
  ad_spots: AdSpot[];
  /** false: noindex, left out of the sitemap, no ads. Visitors can still open it. */
  search_visible: boolean;
  version: number;
  updated_at: string;
};

export type AdSettings = {
  enabled: boolean;
  house_enabled: boolean;
  network_enabled: boolean;
  spots: AdSpot[];
  max_per_page: number;
  excluded_category_ids: string[];
  adsense_client: string | null;
  adsense_units: Partial<Record<AdSpot, string>>;
};

export type Ad = {
  id: string;
  name: string;
  kind: "sponsor" | "house";
  sponsor_name: string;
  eyebrow: string;
  headline: string;
  body: string;
  cta_label: string;
  url: string;
  image_path: string | null;
  spots: AdSpot[];
  starts_at: string | null;
  ends_at: string | null;
  status: "draft" | "live" | "paused";
};

const highlightsSchema = z.array(z.object({ label: z.string(), value: z.string() })).max(3).catch([]);

const LOGO_PATH = /^(\/brand\/[a-z0-9-]+\.(svg|png|webp)|products\/[a-z0-9-]+\.(webp|png|jpg))$/;

export function normaliseProduct(row: Record<string, unknown>): Product {
  const copy = demoCopySchema.safeParse(row.demo_copy ?? {});
  const logo = typeof row.logo_path === "string" && LOGO_PATH.test(row.logo_path) ? row.logo_path : null;
  return {
    ...(row as unknown as Product),
    highlights: highlightsSchema.parse(row.highlights),
    section: row.section === "also" ? "also" : "apps",
    filter_group: (FILTER_GROUPS.some(([g]) => g === row.filter_group) ? row.filter_group : "work") as FilterGroup,
    status_label: typeof row.status_label === "string" && row.status_label ? row.status_label : "Live",
    logo_path: logo,
    logo_tile: typeof row.logo_tile === "string" && /^#[0-9A-Fa-f]{6}$/.test(row.logo_tile) ? row.logo_tile : null,
    demo_kind: row.demo_kind === "builtin" || row.demo_kind === "steps" ? row.demo_kind : "none",
    demo_key: typeof row.demo_key === "string" ? row.demo_key : null,
    demo_copy: copy.success ? copy.data : {},
  };
}

/** Where a product's logo is served from: shipped with the site, or uploaded to storage. */
export function logoSrc(path: string | null, supabaseUrl: string): string | null {
  if (!path) return null;
  return path.startsWith("/brand/") ? path : `${supabaseUrl}/storage/v1/object/public/media/${path}`;
}

/** Rows come from our own DB, but blocks are re-validated so a bad row can't break a page. */
export function normaliseGuide(row: Record<string, unknown>): Guide {
  const parsed = blocksSchema.safeParse(row.blocks);
  return { ...(row as unknown as Guide), blocks: parsed.success ? parsed.data : [] };
}
