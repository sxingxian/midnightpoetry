import { z } from "zod";

/**
 * Guides are stored as a list of typed blocks. Every block is validated on save
 * and rendered by React — there is no path for raw HTML into a page.
 */

const str = (min: number, max: number) => z.string().trim().min(min).max(max);

export const httpsUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === "https:" && !!u.hostname && !u.username && !u.password;
    } catch {
      return false;
    }
  }, "Must be a full https:// link");

export const headingBlock = z.object({ type: z.literal("heading"), text: str(1, 120) });
export const paragraphBlock = z.object({ type: z.literal("paragraph"), text: str(1, 4000) });
export const listBlock = z.object({ type: z.literal("list"), ordered: z.boolean(), items: z.array(str(1, 400)).min(1).max(30) });
export const calloutBlock = z.object({ type: z.literal("callout"), title: str(0, 60), text: str(1, 1000) });
export const tableBlock = z
  .object({
    type: z.literal("table"),
    caption: str(0, 200),
    header: z.array(str(1, 60)).min(1).max(6),
    rows: z.array(z.array(str(0, 200)).max(6)).min(1).max(40),
  })
  .refine((t) => t.rows.every((r) => r.length === t.header.length), "Every row needs one cell per column");
export const faqBlock = z.object({
  type: z.literal("faq"),
  items: z.array(z.object({ q: str(1, 200), a: str(1, 1500) })).min(1).max(15),
});
const picture = z.object({
  path: z.string().regex(/^(guides|stories)\/[a-z0-9-]+\.(webp|png|jpg)$/, "Upload the image first"),
  alt: str(1, 200),
  caption: str(0, 200),
});
export const imageBlock = picture.extend({ type: z.literal("image") });
export const galleryBlock = z.object({ type: z.literal("gallery"), items: z.array(picture).min(2, "A picture row needs at least 2 pictures.").max(8) });
export const numbersBlock = z.object({ type: z.literal("numbers"), items: z.array(z.object({ value: str(1, 16), label: str(1, 120) })).min(1).max(4) });
export const quoteBlock = z.object({ type: z.literal("quote"), text: str(1, 400), who: str(0, 80), role: str(0, 120) });
export const ctaBlock = z.object({
  type: z.literal("cta"),
  title: str(1, 80),
  text: str(0, 200),
  label: str(1, 30),
  url: httpsUrl,
});

export const blockSchema = z.union([headingBlock, paragraphBlock, listBlock, calloutBlock, tableBlock, faqBlock, imageBlock, galleryBlock, numbersBlock, quoteBlock, ctaBlock]);
export const blocksSchema = z.array(blockSchema).max(120);

export type Block = z.infer<typeof blockSchema>;
export type BlockType = Block["type"];

export const BLOCK_LABELS: Record<BlockType, string> = {
  heading: "Heading",
  paragraph: "Paragraph",
  list: "List",
  callout: "Callout",
  table: "Table",
  faq: "FAQ",
  image: "Image",
  gallery: "Picture row",
  numbers: "Numbers",
  quote: "Quote",
  cta: "Product call-to-action",
};

export function emptyBlock(type: BlockType): Block {
  switch (type) {
    case "heading":
      return { type, text: "" };
    case "paragraph":
      return { type, text: "" };
    case "list":
      return { type, ordered: false, items: [""] };
    case "callout":
      return { type, title: "The short version", text: "" };
    case "table":
      return { type, caption: "", header: ["", ""], rows: [["", ""]] };
    case "faq":
      return { type, items: [{ q: "", a: "" }] };
    case "image":
      return { type, path: "", alt: "", caption: "" } as Block;
    case "gallery":
      return { type, items: [{ path: "", alt: "", caption: "" }, { path: "", alt: "", caption: "" }] };
    case "numbers":
      return { type, items: [{ value: "", label: "" }] };
    case "quote":
      return { type, text: "", who: "", role: "" };
    case "cta":
      return { type, title: "", text: "", label: "", url: "https://" };
  }
}

const STARTING_WORDS = ["", "https://", "The short version"]; // what emptyBlock() fills in

/** Nothing written in it yet (a new block's own starting words don't count). */
export function isEmptyBlock(block: Block): boolean {
  const blank = (v: unknown): boolean => (typeof v === "string" ? STARTING_WORDS.includes(v.trim()) : v && typeof v === "object" ? Object.values(v).every(blank) : true);
  return Object.entries(block).every(([key, v]) => key === "type" || blank(v));
}

/** URL-safe id for a heading, used for the "On this page" links. */
export function headingId(text: string, used: Set<string>): string {
  let base = text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60) || "section";
  let id = base;
  let n = 2;
  while (used.has(id)) id = `${base}-${n++}`;
  used.add(id);
  base = id;
  return base;
}

/** Words a visitor reads: sets the reading time and, on guides, how many ads a page may carry. */
export function wordCount(blocks: Block[]): number {
  let text = "";
  for (const b of blocks) {
    if (b.type === "callout") text += " " + b.title;
    if ("text" in b) text += " " + b.text;
    if (b.type === "list") text += " " + b.items.join(" ");
    if (b.type === "faq") text += " " + b.items.map((i) => i.q + " " + i.a).join(" ");
    if (b.type === "table") text += " " + b.rows.flat().join(" ");
    if (b.type === "numbers") text += " " + b.items.map((i) => i.value + " " + i.label).join(" ");
  }
  return text.split(/\s+/).filter(Boolean).length;
}

export const readingMinutes = (words: number) => Math.max(1, Math.round(words / 220));
