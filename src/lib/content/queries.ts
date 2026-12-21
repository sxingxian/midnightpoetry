import "server-only";
import { cache } from "react";
import { createPublicClient } from "@/lib/supabase/server";
import { DEFAULT_PAGES, type SitePage, type SitePageSlug } from "./site-pages";
import { normaliseStory, type Story } from "./stories";
import { normaliseGuide, normaliseProduct, type Ad, type AdSettings, type Category, type DemoStep, type Guide, type Product } from "./types";

// The public (anon) role can only read these columns; "*" would be refused.
const BASE_PRODUCT_COLUMNS =
  "id, slug, name, kind, headline, headline_em, headline_style, description, highlights, cta_label, cta_url, site_url, accent_dark, accent_light, button_dark, button_light, status, sort_order, created_at, updated_at";
const PRODUCT_COLUMNS = `${BASE_PRODUCT_COLUMNS}, section, filter_group, status_label, logo_path, logo_tile, demo_kind, demo_key, demo_copy`;
const GUIDE_COLUMNS =
  "id, product_id, category_id, slug, title, standfirst, blocks, start_here, meta_title, meta_description, author_name, status, publish_at, published_at, ads_enabled, ad_spots, search_visible, version, created_at, updated_at";
/** Server log line for a failed public query (shows in Cloudflare → Workers → Logs). Never sent to the browser. */
function logFailure(what: string, error: { code?: string; message?: string } | null) {
  console.error(`[content] ${what} failed`, { code: error?.code ?? "unknown", message: error?.message ?? "" });
}

const GUIDE_LIST_COLUMNS = "id, product_id, category_id, slug, title, standfirst, start_here, search_visible, status, publish_at, published_at, updated_at";

export const getLiveProducts = cache(async (): Promise<Product[]> => {
  const db = createPublicClient();
  let { data, error }: { data: Record<string, unknown>[] | null; error: { code?: string; message?: string } | null } = await db.from("products").select(PRODUCT_COLUMNS).eq("status", "live").order("sort_order");
  // The site can go live a few minutes before its migration (Deploy Supabase is run by hand).
  // Until the new columns exist (42703 = undefined column), show the products without logos or demos.
  if (error?.code === "42703") ({ data, error } = await db.from("products").select(BASE_PRODUCT_COLUMNS).eq("status", "live").order("sort_order"));
  if (error) {
    logFailure("products", error);
    throw new Error("Could not load products");
  }
  return (data ?? []).map(normaliseProduct);
});

/** Step-through demo screens; RLS limits anon to live products. */
export const getDemoSteps = cache(async (): Promise<DemoStep[]> => {
  const { data, error } = await createPublicClient()
    .from("product_demo_steps")
    .select("id, product_id, position, image_path, alt, caption, tap_x, tap_y, tap_label")
    .order("position");
  if (error) {
    logFailure("demo steps", error);
    return [];
  }
  return (data ?? []) as DemoStep[];
});

export const getCategories = cache(async (): Promise<Category[]> => {
  const { data, error } = await createPublicClient().from("categories").select("id, product_id, name, slug, sort_order").order("sort_order");
  if (error) {
    logFailure("categories", error);
    throw new Error("Could not load categories");
  }
  return (data ?? []) as Category[];
});

export type GuideListItem = Pick<Guide, "id" | "product_id" | "category_id" | "slug" | "title" | "standfirst" | "start_here" | "search_visible" | "published_at" | "updated_at">;

export const getPublishedGuides = cache(async (): Promise<GuideListItem[]> => {
  // RLS already limits anon to published / due guides.
  const { data, error } = await createPublicClient().from("guides").select(GUIDE_LIST_COLUMNS).order("published_at", { ascending: false, nullsFirst: false });
  if (error) {
    logFailure("guides", error);
    throw new Error("Could not load guides");
  }
  return (data ?? []) as GuideListItem[];
});

export const getGuide = cache(async (productSlug: string, slug: string): Promise<{ guide: Guide; product: Product } | null> => {
  const db = createPublicClient();
  const { data: product } = await db.from("products").select(BASE_PRODUCT_COLUMNS).eq("slug", productSlug).eq("status", "live").maybeSingle();
  if (!product) return null;
  const { data: guide } = await db.from("guides").select(GUIDE_COLUMNS).eq("product_id", product.id).eq("slug", slug).maybeSingle();
  if (!guide) return null;
  return { guide: normaliseGuide(guide), product: normaliseProduct(product) };
});

/**
 * Where an archived guide's address now points (merged or rewritten guides), following
 * up to 3 hops so a chain becomes one redirect. Null unless the chain ends at a live guide
 * (a redirect to a draft, say a rewrite that isn't published yet, would only land on a 404).
 */
export const getGuideRedirect = cache(async (productSlug: string, slug: string): Promise<string | null> => {
  const db = createPublicClient();
  const { data: product } = await db.from("products").select("id").eq("slug", productSlug).eq("status", "live").maybeSingle();
  if (!product) return null;
  let from = slug;
  const seen = new Set([slug]);
  for (let hop = 0; hop < 3; hop++) {
    const { data } = await db.from("guide_redirects").select("to_slug").eq("product_id", product.id).eq("from_slug", from).maybeSingle();
    const next: string | undefined = data?.to_slug;
    if (!next || seen.has(next)) break;
    if (await getGuide(productSlug, next)) return next;
    from = next;
    seen.add(next);
  }
  return null;
});

const STORY_LIST_COLUMNS = "id, slug, kind, title, standfirst, cover_path, cover_alt, is_lead, show_on_landing, search_visible, customer_kind, customer_name, published_at, publish_at, updated_at";
const STORY_COLUMNS = `${STORY_LIST_COLUMNS}, product_id, glance, blocks, meta_title, meta_description, author_name, customer_about, customer_url, customer_logo_path, status, version`;

export type StoryListItem = Pick<Story, "id" | "slug" | "kind" | "title" | "standfirst" | "cover_path" | "cover_alt" | "is_lead" | "show_on_landing" | "search_visible" | "customer_kind" | "customer_name" | "published_at" | "publish_at" | "updated_at">;

/** When a story went live. A scheduled story goes live by itself, so it has no published_at yet. */
export const storyDate = (s: Pick<Story, "published_at" | "publish_at" | "updated_at">) => s.published_at ?? s.publish_at ?? s.updated_at;

/** The site can go live a few minutes before its migration (Deploy Supabase is run by hand): no table means no stories yet. */
const noStoriesTable = (code?: string) => code === "PGRST205" || code === "42P01";

/** Published (or due) stories, newest first; RLS decides which. Throws if they can't be read, so an outage never looks like "no stories". */
export const loadStories = cache(async (): Promise<StoryListItem[]> => {
  const { data, error } = await createPublicClient().from("stories").select(STORY_LIST_COLUMNS).limit(200);
  if (error && noStoriesTable(error.code)) return [];
  if (error) {
    logFailure("stories", error);
    throw new Error("Could not load stories");
  }
  return (data as unknown as StoryListItem[]).sort((a, b) => storyDate(b).localeCompare(storyDate(a)));
});

/** The same list for pages where stories are an extra (landing page, sitemap): none, rather than an error. */
export const getPublishedStories = async (): Promise<StoryListItem[]> => {
  try {
    return await loadStories();
  } catch {
    return [];
  }
};

/** Is there anything at /stories yet? Asked by the header and footer on every page, so it reads one id. */
export const hasPublishedStories = cache(async (): Promise<boolean> => {
  try {
    const { data } = await createPublicClient().from("stories").select("id").limit(1);
    return !!data?.length;
  } catch {
    return false;
  }
});

export const getStory = cache(async (slug: string): Promise<Story | null> => {
  const { data, error } = await createPublicClient().from("stories").select(STORY_COLUMNS).eq("slug", slug).maybeSingle();
  if (error && !noStoriesTable(error.code)) {
    logFailure("story", error);
    throw new Error("Could not load the story"); // an error page, not a 404 that search engines would act on
  }
  return data ? normaliseStory(data as unknown as Record<string, unknown>) : null;
});

export const getAdSettings = cache(async (): Promise<AdSettings | null> => {
  const { data } = await createPublicClient().from("ad_settings").select("enabled, house_enabled, network_enabled, spots, max_per_page, excluded_category_ids, adsense_client, adsense_units").eq("id", 1).maybeSingle();
  return (data as AdSettings | null) ?? null;
});

export const getRunningAds = cache(async (): Promise<Ad[]> => {
  const { data } = await createPublicClient().from("ads").select("id, kind, sponsor_name, eyebrow, headline, body, cta_label, url, image_path, spots, starts_at, ends_at, status");
  // The internal ad name stays private to the admin.
  return ((data ?? []) as Omit<Ad, "name">[]).map((a) => ({ ...a, name: "" }));
});

/** The studio's public contact email (set by an owner in the admin), or null. Never throws. */
export const getContactEmail = cache(async (): Promise<string | null> => {
  try {
    const { data } = await createPublicClient().from("site_settings").select("contact_email").eq("id", 1).maybeSingle();
    const email = (data as { contact_email: string | null } | null)?.contact_email ?? null;
    return email && /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(email) ? email : null;
  } catch {
    return null;
  }
});

/**
 * One standing page (About, Contact, Privacy, Terms). Falls back to the built-in
 * text when the database has no row or can't be reached, so the page is never empty.
 */
export const getSitePage = cache(async (slug: SitePageSlug): Promise<SitePage> => {
  const fallback: SitePage = { slug, title: DEFAULT_PAGES[slug].title, body: DEFAULT_PAGES[slug].body, updated_at: null };
  try {
    const { data, error } = await createPublicClient().from("site_pages").select("slug, title, body, updated_at").eq("slug", slug).maybeSingle();
    if (error) logFailure(`site page ${slug}`, error);
    const row = data as SitePage | null;
    return row && row.title && row.body ? row : fallback;
  } catch {
    return fallback;
  }
});
