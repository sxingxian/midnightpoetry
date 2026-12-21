import { z } from "zod";
import { blocksSchema, httpsUrl, type Block, type BlockType } from "./blocks";

/** Stories: case studies, behind-the-build pieces and studio notes. Shared by the pages and the admin. */

export const STUDIO_NAME = "Midnight Poetry Studio";

/** Kind in the database, label for one, label for many, and the hint in the editor. */
export const STORY_KINDS = [
  ["case-study", "Case study", "Case studies", "A goal, a catch and a result. Adds “At a glance”."],
  ["build", "Behind the build", "Behind the build", "How something was made, step by step."],
  ["note", "Studio note", "Studio notes", "A short opinion or update."],
] as const;
export type StoryKind = (typeof STORY_KINDS)[number][0];
export const STORY_KIND_IDS = STORY_KINDS.map(([k]) => k) as [StoryKind, ...StoryKind[]];
export const kindLabel = (kind: StoryKind) => STORY_KINDS.find(([k]) => k === kind)?.[1] ?? "Story";

export const CUSTOMER_KINDS = ["none", "named", "unnamed"] as const;
export type CustomerKind = (typeof CUSTOMER_KINDS)[number];

export type StoryStatus = "draft" | "scheduled" | "published" | "archived";
export type Glance = { label: string; value: string };

/** What visitors can read. */
export type Story = {
  id: string;
  slug: string;
  kind: StoryKind;
  product_id: string | null;
  title: string;
  standfirst: string;
  cover_path: string | null;
  cover_alt: string;
  glance: Glance[];
  blocks: Block[];
  is_lead: boolean;
  show_on_landing: boolean;
  search_visible: boolean;
  meta_title: string;
  meta_description: string;
  author_name: string;
  customer_kind: CustomerKind;
  customer_name: string;
  customer_about: string;
  customer_url: string | null;
  customer_logo_path: string | null;
  status: StoryStatus;
  publish_at: string | null;
  published_at: string | null;
  version: number;
  updated_at: string;
};
/** Staff also see who agreed. The public role can't read these two columns. */
export type StaffStory = Story & { customer_agreed: boolean; customer_agreed_note: string };

const text = (max: number) => z.string().trim().max(max);
export const STORY_IMAGE = /^stories\/[a-z0-9-]+\.(webp|png|jpg)$/;
const image = z.union([z.literal("").transform(() => null), z.string().regex(STORY_IMAGE, "Upload the picture first.")]);

export const glanceSchema = z.array(z.object({ label: text(40).min(1), value: text(200).min(1) })).max(4);

/** Everything the editor sends, apart from the blocks and the publishing step. */
export const storySchema = z
  .object({
    slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Address: lowercase letters, numbers and dashes.").max(80),
    kind: z.enum(STORY_KIND_IDS),
    product_id: z.union([z.literal("").transform(() => null), z.uuid()]),
    title: text(140).min(1, "Add a title."),
    standfirst: text(400),
    cover_path: image,
    cover_alt: text(200),
    glance: glanceSchema,
    is_lead: z.boolean(),
    show_on_landing: z.boolean(),
    search_visible: z.boolean(),
    meta_title: text(70),
    meta_description: text(170),
    author_name: text(80).transform((v) => v || STUDIO_NAME),
    customer_kind: z.enum(CUSTOMER_KINDS),
    customer_name: text(80),
    customer_about: text(120),
    customer_url: z.union([z.literal("").transform(() => null), httpsUrl]),
    customer_logo_path: image,
    customer_agreed: z.boolean(),
    customer_agreed_note: text(200),
  })
  .refine((s) => s.customer_kind !== "named" || s.customer_name, { path: ["customer_name"], message: "Add the customer’s name, or choose “Unnamed customer”." })
  // Nothing about a customer is stored where the choice says it shouldn't be: published rows can be read by anyone.
  .transform((s) => ({
    ...s,
    ...(s.customer_kind === "named" ? {} : { customer_name: "", customer_url: null, customer_logo_path: null }),
    ...(s.customer_kind === "none" ? { customer_about: "", customer_agreed: false, customer_agreed_note: "" } : {}),
  }));
export type StoryInput = z.infer<typeof storySchema>;

/** Why a story can't go live yet, or null. The database refuses the same cases. */
export function publishBlocker(s: Pick<StoryInput, "customer_kind" | "customer_agreed" | "cover_path" | "cover_alt">, blocks: Block[]): string | null {
  if (!blocks.length) return "Add some content before publishing.";
  if (s.cover_path && !s.cover_alt) return "Describe the cover picture before publishing.";
  if (s.customer_kind !== "none" && !s.customer_agreed) return "This story is about a customer. Confirm they’ve agreed in writing before it goes live.";
  return null;
}

/** Rows come from our own database, but are checked again so a bad row can't break a page. */
export function normaliseStory<T extends Story = Story>(row: Record<string, unknown>): T {
  const blocks = blocksSchema.safeParse(row.blocks);
  const glance = glanceSchema.safeParse(row.glance);
  const img = (v: unknown) => (typeof v === "string" && STORY_IMAGE.test(v) ? v : null);
  const url = httpsUrl.safeParse(row.customer_url);
  return {
    ...(row as unknown as T),
    kind: STORY_KIND_IDS.includes(row.kind as StoryKind) ? (row.kind as StoryKind) : "note",
    blocks: blocks.success ? blocks.data : [],
    glance: glance.success ? glance.data : [],
    cover_path: img(row.cover_path),
    customer_logo_path: img(row.customer_logo_path),
    customer_url: url.success ? url.data : null,
    author_name: (row.author_name as string) || STUDIO_NAME,
  };
}

/** Hub order: the newest story marked "lead" (or simply the newest) first, then the rest, newest first. */
export function splitLead<T extends { is_lead: boolean }>(stories: T[]): { lead: T | null; rest: T[] } {
  const lead = stories.find((s) => s.is_lead) ?? stories[0] ?? null;
  return { lead, rest: stories.filter((s) => s !== lead) };
}

export const GLANCE_STARTERS: Record<"studio" | "customer", string[]> = {
  studio: ["The aim", "The catch", "What we did", "Where it stands"],
  customer: ["Who they are", "What they needed", "What they use", "What changed"],
};

const h = (t: string): Block => ({ type: "heading", text: t });
const p = (): Block => ({ type: "paragraph", text: "" });
/** Headings to write under, for a story that has no content yet. */
export function outline(kind: StoryKind, customer: CustomerKind): Block[] {
  if (kind === "case-study" && customer !== "none")
    return [h("Before"), p(), h("What they were looking for"), p(), h("How they use it"), p(), { type: "quote", text: "", who: "", role: "" }, h("What changed"), p(), h("What they’d still like"), p()];
  if (kind === "case-study") return [h("The brief"), p(), h("What we tried"), p(), h("What went wrong"), p(), h("What we shipped"), p(), { type: "numbers", items: [{ value: "", label: "" }] }, h("What we still don’t know"), p()];
  if (kind === "build") return [h("Where it started"), p(), h("The first version"), p(), h("What we changed"), p(), h("Where it is now"), p()];
  return [p(), p()];
}

/** The order the editor offers blocks in. */
export const STORY_BLOCKS: BlockType[] = ["heading", "paragraph", "image", "gallery", "quote", "numbers", "list", "callout", "table", "faq", "cta"];
