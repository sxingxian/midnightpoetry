"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireActionRole } from "@/lib/auth";
import { httpsUrl } from "@/lib/content/blocks";
import { describeIssue, failure, optUrl, str, type ActionResult } from "@/lib/admin/result";
import { uploadImage } from "@/lib/admin/media";
import { DEMO_KEYS } from "@/components/demos/catalog";
import { BUILTIN_LOGOS } from "@/lib/content/logos";

const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes.").max(60);
const hexColour = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Colours look like #A1B2C3.");
const maybeUrl = z.union([z.null(), httpsUrl]);

const productSchema = z.object({
  slug,
  name: z.string().trim().min(1).max(60),
  kind: z.string().trim().max(80),
  headline: z.string().trim().max(120),
  headline_em: z.string().trim().max(120),
  headline_style: z.enum(["serif", "sans"]),
  description: z.string().trim().max(400),
  highlights: z.array(z.object({ label: z.string().trim().min(1).max(30), value: z.string().trim().min(1).max(30) })).max(3),
  cta_label: z.string().trim().min(1).max(40),
  cta_url: maybeUrl,
  site_url: maybeUrl,
  accent_dark: hexColour,
  accent_light: hexColour,
  button_dark: hexColour,
  button_light: hexColour,
  status: z.enum(["draft", "live", "hidden"]),
  sort_order: z.coerce.number().int().min(0).max(999),
  section: z.enum(["apps", "also"]),
  filter_group: z.enum(["money", "home", "work", "read"]),
  status_label: z.string().trim().min(1, "Status label is empty.").max(20),
  logo_path: z.union([
    z.literal("").transform(() => null),
    z.enum(BUILTIN_LOGOS.map((l) => l.path) as [string, ...string[]]),
    z.string().regex(/^products\/[a-z0-9-]+\.(webp|png|jpg)$/, "Upload the logo again."),
  ]),
  logo_tile: z.union([z.literal("").transform(() => null), hexColour]),
  demo_kind: z.enum(["builtin", "steps", "none"]),
  demo_key: z.union([z.literal("").transform(() => null), z.enum(DEMO_KEYS as [string, ...string[]], "Pick a built-in demo.")]),
  demo_copy: z.object({
    button: z.string().trim().max(40, "Try it button text is too long (up to 40 characters)."),
    title: z.string().trim().max(60, "Panel title is too long (up to 60 characters)."),
    intro: z.string().trim().max(140, "Intro line is too long (up to 140 characters)."),
    cta: z.string().trim().max(40, "Panel button text is too long (up to 40 characters)."),
  }),
}).refine((p) => p.demo_kind !== "builtin" || p.demo_key, { message: "Pick which built-in demo to show.", path: ["demo_key"] });

export async function saveProduct(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const id = str(form.get("id"));
  const highlights = [0, 1, 2]
    .map((i) => ({ label: str(form.get(`hl${i}_label`)), value: str(form.get(`hl${i}_value`)) }))
    .filter((h) => h.label.trim() || h.value.trim());
  const parsed = productSchema.safeParse({
    slug: str(form.get("slug")),
    name: str(form.get("name")),
    kind: str(form.get("kind")),
    headline: str(form.get("headline")),
    headline_em: str(form.get("headline_em")),
    headline_style: str(form.get("headline_style")),
    description: str(form.get("description")),
    highlights,
    cta_label: str(form.get("cta_label")) || "Open",
    cta_url: optUrl(str(form.get("cta_url"))),
    site_url: optUrl(str(form.get("site_url"))),
    accent_dark: str(form.get("accent_dark")),
    accent_light: str(form.get("accent_light")),
    button_dark: str(form.get("button_dark")),
    button_light: str(form.get("button_light")),
    status: str(form.get("status")),
    sort_order: str(form.get("sort_order")) || "0",
    section: str(form.get("section")) || "apps",
    filter_group: str(form.get("filter_group")) || "work",
    status_label: str(form.get("status_label")) || "Live",
    logo_path: str(form.get("logo_path")),
    logo_tile: str(form.get("logo_tile")),
    demo_kind: str(form.get("demo_kind")) || "none",
    demo_key: str(form.get("demo_key")),
    demo_copy: {
      button: str(form.get("demo_button")),
      title: str(form.get("demo_title")),
      intro: str(form.get("demo_intro")),
      cta: str(form.get("demo_cta")),
    },
  });
  if (!parsed.success) return { error: describeIssue(parsed.error.issues[0]) };
  // Empty words mean "use the demo's own", so they aren't stored.
  const demoCopy = Object.fromEntries(Object.entries(parsed.data.demo_copy).filter(([, v]) => v));
  let newId = id;
  try {
    const { supabase, user } = await requireActionRole("editor");
    const row = { ...parsed.data, demo_key: parsed.data.demo_kind === "builtin" ? parsed.data.demo_key : null, demo_copy: demoCopy, updated_by: user.id };
    if (id) {
      if (!z.uuid().safeParse(id).success) return { error: "Unknown product." };
      const { error } = await supabase.from("products").update(row).eq("id", id);
      if (error) throw error;
    } else {
      const { data, error } = await supabase.from("products").insert(row).select("id").single();
      if (error) throw error;
      newId = data.id;
    }
  } catch (e) {
    return failure(e);
  }
  if (!id) redirect(`/admin/products/${newId}?saved=1`);
  revalidatePath("/admin", "layout"); // refresh the admin pages with what was just saved
  revalidatePath("/");
  return { ok: "Saved." };
}

const categorySchema = z.object({ product_id: z.uuid(), name: z.string().trim().min(1).max(60), slug, sort_order: z.coerce.number().int().min(0).max(999) });

export async function saveCategory(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const id = str(form.get("id"));
  const name = str(form.get("name"));
  const parsed = categorySchema.safeParse({
    product_id: str(form.get("product_id")),
    name,
    slug: str(form.get("slug")) || name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
    sort_order: str(form.get("sort_order")) || "0",
  });
  if (!parsed.success) return { error: describeIssue(parsed.error.issues[0]) };
  try {
    const { supabase } = await requireActionRole("editor");
    const q = id ? supabase.from("categories").update(parsed.data).eq("id", id) : supabase.from("categories").insert(parsed.data);
    const { error } = await q;
    if (error) throw error;
    revalidatePath("/admin", "layout"); // refresh the admin pages with what was just saved
    return { ok: "Category saved.", n: Date.now() };
  } catch (e) {
    return failure(e);
  }
}

export async function deleteCategory(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const id = z.uuid().safeParse(str(form.get("id")));
  if (!id.success) return { error: "Unknown category." };
  try {
    const { supabase } = await requireActionRole("editor");
    const { error } = await supabase.from("categories").delete().eq("id", id.data);
    if (error) throw error;
    revalidatePath("/admin", "layout"); // refresh the admin pages with what was just saved
    return { ok: "Category removed. Its guides are now uncategorised.", n: Date.now() };
  } catch (e) {
    return failure(e);
  }
}

/** Logo or demo screen, already re-encoded to WebP in the browser; the server checks the bytes again. */
export async function uploadProductImage(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const folder = str(form.get("folder"));
  if (folder !== "products" && folder !== "demos") return { error: "Unknown upload." };
  try {
    const { supabase } = await requireActionRole("editor");
    const res = await uploadImage(supabase, form.get("file") as File, folder);
    return res.error ? { error: res.error } : { ok: "Uploaded.", path: res.path, n: Date.now() };
  } catch (e) {
    return failure(e, "Upload failed.");
  }
}

const tap = z.union([z.literal("").transform(() => null), z.coerce.number().int().min(0).max(100)]);
const demoStepSchema = z
  .object({
    product_id: z.uuid(),
    position: z.coerce.number().int().min(1).max(6),
    image_path: z.string().regex(/^demos\/[a-z0-9-]+\.(webp|png|jpg)$/, "Upload a picture for this screen."),
    alt: z.string().trim().min(1, "Describe the picture, for people who can't see it.").max(200),
    caption: z.string().trim().max(140),
    tap_x: tap,
    tap_y: tap,
    tap_label: z.string().trim().max(40),
  })
  .refine((s) => (s.tap_x === null) === (s.tap_y === null), { message: "Give both tap spot numbers, or neither.", path: ["tap_x"] });

export async function saveDemoStep(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const id = str(form.get("id"));
  const parsed = demoStepSchema.safeParse({
    product_id: str(form.get("product_id")),
    position: str(form.get("position")),
    image_path: str(form.get("image_path")),
    alt: str(form.get("alt")),
    caption: str(form.get("caption")),
    tap_x: str(form.get("tap_x")),
    tap_y: str(form.get("tap_y")),
    tap_label: str(form.get("tap_label")),
  });
  if (!parsed.success) return { error: describeIssue(parsed.error.issues[0]) };
  try {
    const { supabase } = await requireActionRole("editor");
    if (id) {
      if (!z.uuid().safeParse(id).success) return { error: "Unknown screen." };
      const { error } = await supabase.from("product_demo_steps").update(parsed.data).eq("id", id);
      if (error) throw error;
    } else {
      const { error } = await supabase.from("product_demo_steps").insert(parsed.data);
      if (error) throw error;
    }
    revalidatePath("/admin", "layout");
    revalidatePath("/");
    return { ok: "Screen saved.", n: Date.now() };
  } catch (e) {
    if (e && typeof e === "object" && "code" in e && (e as { code: string }).code === "23505") return { error: "Another screen already has that number. Pick a different one." };
    return failure(e);
  }
}

export async function deleteDemoStep(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const id = z.uuid().safeParse(str(form.get("id")));
  if (!id.success) return { error: "Unknown screen." };
  try {
    const { supabase } = await requireActionRole("editor");
    const { error } = await supabase.from("product_demo_steps").delete().eq("id", id.data);
    if (error) throw error;
    revalidatePath("/admin", "layout");
    revalidatePath("/");
    return { ok: "Screen removed.", n: Date.now() };
  } catch (e) {
    return failure(e);
  }
}
