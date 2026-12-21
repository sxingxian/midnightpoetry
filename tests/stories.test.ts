import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { statusFor } from "@/lib/admin/publishing";
import { BLOCK_LABELS, blocksSchema, emptyBlock, isEmptyBlock, wordCount, type BlockType } from "@/lib/content/blocks";
import { slugify } from "@/lib/content/slug";
import { STORY_KIND_IDS, STUDIO_NAME, glanceSchema, normaliseStory, outline, publishBlocker, splitLead, storySchema } from "@/lib/content/stories";

const form = {
  slug: "a-story", kind: "case-study", product_id: "", title: "A story", standfirst: "", cover_path: "", cover_alt: "", glance: [], is_lead: false, show_on_landing: true, search_visible: true,
  meta_title: "", meta_description: "", author_name: "", customer_kind: "none", customer_name: "", customer_about: "", customer_url: "", customer_logo_path: "", customer_agreed: false, customer_agreed_note: "",
};
const text = [{ type: "paragraph" as const, text: "Hello" }];

describe("story form", () => {
  it("signs with the studio's name unless another is given", () => {
    expect(storySchema.parse(form).author_name).toBe(STUDIO_NAME);
    expect(storySchema.parse({ ...form, author_name: " A. Writer " }).author_name).toBe("A. Writer");
  });

  it("never keeps a customer's details that the choice says shouldn't be there", () => {
    const filled = { ...form, customer_name: "Test Café", customer_about: "A café", customer_url: "https://example.com", customer_logo_path: "stories/a.webp", customer_agreed: true, customer_agreed_note: "Email" };
    expect(storySchema.parse(filled)).toMatchObject({ customer_name: "", customer_about: "", customer_url: null, customer_logo_path: null, customer_agreed: false, customer_agreed_note: "" });
    expect(storySchema.parse({ ...filled, customer_kind: "unnamed" })).toMatchObject({ customer_name: "", customer_about: "A café", customer_url: null, customer_logo_path: null, customer_agreed: true });
    expect(storySchema.parse({ ...filled, customer_kind: "named" })).toMatchObject({ customer_name: "Test Café", customer_url: "https://example.com" });
    expect(storySchema.safeParse({ ...form, customer_kind: "named" }).success).toBe(false);
  });

  it("refuses unsafe links and pictures from elsewhere", () => {
    const named = { ...form, customer_kind: "named", customer_name: "X" };
    expect(storySchema.safeParse({ ...named, customer_url: "javascript:alert(1)" }).success).toBe(false);
    expect(storySchema.safeParse({ ...form, cover_path: "https://evil.example/x.png" }).success).toBe(false);
    expect(storySchema.safeParse({ ...form, cover_path: "stories/../x.png" }).success).toBe(false);
  });

  it("says why a story can't go live", () => {
    const s = storySchema.parse(form);
    expect(publishBlocker(s, text)).toBeNull();
    expect(publishBlocker(s, [])).toMatch(/content/);
    expect(publishBlocker({ ...s, customer_kind: "unnamed" }, text)).toMatch(/agreed in writing/);
    expect(publishBlocker({ ...s, customer_kind: "named", customer_agreed: true }, text)).toBeNull();
    expect(publishBlocker({ ...s, cover_path: "stories/a.webp" }, text)).toMatch(/cover/);
  });

  it("saving a live page keeps it live; schedules must be in the future", () => {
    const f = new FormData();
    expect(statusFor("draft", f, false)).toEqual({ row: {} });
    expect(statusFor("draft", f, true)).toEqual({ row: { status: "draft" } });
    f.set("publish_at", "2020-01-01T00:00:00Z");
    expect(statusFor("schedule", f, false)).toHaveProperty("error");
  });
});

describe("addresses", () => {
  it("keep accented letters readable and never start or end with a dash", () => {
    expect(slugify("How a café plans, in 7 steps!")).toBe("how-a-cafe-plans-in-7-steps");
    expect(slugify(`${"a".repeat(79)} b`)).toBe("a".repeat(79));
  });
});

describe("story content", () => {
  it("checks the new blocks", () => {
    const ok = (b: unknown) => blocksSchema.safeParse([b]).success;
    const pic = { path: "stories/a.webp", alt: "A", caption: "" };
    expect(ok({ type: "gallery", items: [pic, pic] })).toBe(true);
    expect(ok({ type: "gallery", items: [pic] })).toBe(false);
    expect(ok({ type: "gallery", items: [pic, { ...pic, path: "ads/a.webp" }] })).toBe(false);
    expect(ok({ type: "gallery", items: [pic, { ...pic, alt: "" }] })).toBe(false);
    expect(ok({ type: "numbers", items: [{ value: "7", label: "worlds" }] })).toBe(true);
    expect(ok({ type: "numbers", items: [] })).toBe(false);
    expect(ok({ type: "quote", text: "Hi", who: "", role: "" })).toBe(true);
    expect(wordCount([{ type: "numbers", items: [{ value: "7", label: "worlds built" }] }, { type: "quote", text: "one two", who: "", role: "" }])).toBe(5);
  });

  it("outlines give headings to write under, for every type", () => {
    for (const k of STORY_KIND_IDS) for (const c of ["none", "named", "unnamed"] as const) expect(outline(k, c).length).toBeGreaterThan(1);
    expect(outline("case-study", "named").some((b) => b.type === "quote")).toBe(true);
  });

  it("knows an untouched block from one with words in it", () => {
    for (const t of Object.keys(BLOCK_LABELS) as BlockType[]) expect(isEmptyBlock(emptyBlock(t)), t).toBe(true);
    expect(isEmptyBlock({ type: "paragraph", text: "Hi" })).toBe(false);
    expect(isEmptyBlock({ type: "paragraph", text: "paragraph" })).toBe(false);
    expect(isEmptyBlock({ type: "numbers", items: [{ value: "", label: "" }, { value: "7", label: "" }] })).toBe(false);
    expect(isEmptyBlock({ type: "image", path: "stories/a.webp", alt: "", caption: "" })).toBe(false);
  });

  it("puts one lead first and never repeats it", () => {
    const [a, b, c] = [{ id: 1, is_lead: false }, { id: 2, is_lead: true }, { id: 3, is_lead: true }];
    expect(splitLead([a!, b!, c!])).toEqual({ lead: b, rest: [a, c] });
    expect(splitLead([a!])).toEqual({ lead: a, rest: [] });
    expect(splitLead([])).toEqual({ lead: null, rest: [] });
  });

  it("a damaged row shows less, never something unsafe", () => {
    const s = normaliseStory({ slug: "x", kind: "??", blocks: [{ type: "html" }], glance: "no", cover_path: "https://evil.example/x.png", customer_url: "javascript:alert(1)", author_name: "" });
    expect(s).toMatchObject({ kind: "note", blocks: [], glance: [], cover_path: null, customer_url: null, author_name: STUDIO_NAME });
  });

  it("the shipped draft is valid", () => {
    const sql = readFileSync("supabase/migrations/20261221000200_stories.sql", "utf8");
    const [glance, blocks] = [...sql.matchAll(/\$json\$([\s\S]*?)\$json\$/g)].map((m) => JSON.parse(m[1]!));
    expect(glanceSchema.safeParse(glance).success).toBe(true);
    expect(blocksSchema.safeParse(blocks).success).toBe(true);
  });
});
