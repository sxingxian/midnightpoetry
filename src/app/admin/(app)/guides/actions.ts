"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireActionRole } from "@/lib/auth";
import { describeIssue, failure, str, type ActionResult } from "@/lib/admin/result";
import { uploadImage } from "@/lib/admin/media";
import { DONE, readBlocks, readIntent, statusFor } from "@/lib/admin/publishing";

const guideSchema = z.object({
  product_id: z.uuid("Choose a product."),
  category_id: z.union([z.uuid(), z.literal("").transform(() => null)]),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Address: lowercase letters, numbers and dashes.").max(80),
  title: z.string().trim().min(1, "Add a title.").max(140),
  standfirst: z.string().trim().max(400),
  start_here: z.boolean(),
  meta_title: z.string().trim().max(70, "Search title: 70 characters at most."),
  meta_description: z.string().trim().max(170, "Search description: 170 characters at most."),
  author_name: z.string().trim().max(80),
  ads_enabled: z.boolean(),
  search_visible: z.boolean(),
  ad_spots: z.array(z.enum(["inline", "end", "side"])).max(3),
});

export async function saveGuide(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const id = str(form.get("id"));
  const intent = readIntent(form);
  if (!intent) return { error: "Unknown action." };
  const content = readBlocks(form, "guide");
  if (content.error !== undefined) return { error: content.error };
  const parsed = guideSchema.safeParse({
    product_id: str(form.get("product_id")),
    category_id: str(form.get("category_id")),
    slug: str(form.get("slug")),
    title: str(form.get("title")),
    standfirst: str(form.get("standfirst")),
    start_here: form.get("start_here") === "on",
    meta_title: str(form.get("meta_title")),
    meta_description: str(form.get("meta_description")),
    author_name: str(form.get("author_name")),
    ads_enabled: form.get("ads_enabled") === "on",
    search_visible: form.get("search_visible") === "on",
    ad_spots: form.getAll("ad_spots").map(String),
  });
  if (!parsed.success) return { error: describeIssue(parsed.error.issues[0]) };

  if (intent === "publish" && !content.blocks.length) return { error: "Add some content before publishing." };
  const step = statusFor(intent, form, !id);
  if (step.error !== undefined) return { error: step.error };
  const row: Record<string, unknown> = { ...parsed.data, blocks: content.blocks, ...step.row };

  let newId = id;
  try {
    const { supabase, user } = await requireActionRole("editor");
    row.updated_by = user.id;
    if (id) {
      if (!z.uuid().safeParse(id).success) return { error: "Unknown guide." };
      const { error } = await supabase.from("guides").update(row).eq("id", id);
      if (error) throw error;
    } else {
      const { data, error } = await supabase.from("guides").insert({ status: "draft", ...row }).select("id").single();
      if (error) throw error;
      newId = data.id;
    }
  } catch (e) {
    return failure(e);
  }
  if (!id) redirect(`/admin/guides/${newId}?saved=1`);
  revalidatePath("/admin", "layout"); // refresh the admin pages with what was just saved
  return { ok: DONE[intent], n: Date.now() };
}

export async function uploadGuideImage(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireActionRole("editor");
    const res = await uploadImage(supabase, form.get("file") as File, "guides");
    return res.error ? { error: res.error } : { ok: "Uploaded.", path: res.path, n: Date.now() };
  } catch (e) {
    return failure(e, "Upload failed.");
  }
}
