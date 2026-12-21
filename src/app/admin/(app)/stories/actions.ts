"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireActionRole } from "@/lib/auth";
import { uploadImage } from "@/lib/admin/media";
import { DONE, readBlocks, readIntent, statusFor } from "@/lib/admin/publishing";
import { describeIssue, failure, str, type ActionResult } from "@/lib/admin/result";
import { publishBlocker, storySchema } from "@/lib/content/stories";

const TEXT_FIELDS = ["slug", "kind", "product_id", "title", "standfirst", "cover_path", "cover_alt", "meta_title", "meta_description", "author_name", "customer_kind", "customer_name", "customer_about", "customer_url", "customer_logo_path", "customer_agreed_note"];
const SWITCHES = ["is_lead", "show_on_landing", "search_visible", "customer_agreed"];

function readGlance(form: FormData): unknown {
  try {
    const rows: unknown = JSON.parse(str(form.get("glance")) || "[]");
    // A line left empty is simply not shown.
    return Array.isArray(rows) ? rows.filter((r) => typeof r?.value === "string" && r.value.trim()) : rows;
  } catch {
    return null;
  }
}

export async function saveStory(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const id = str(form.get("id"));
  const intent = readIntent(form);
  if (!intent) return { error: "Unknown action." };
  const content = readBlocks(form, "story");
  if (content.error !== undefined) return { error: content.error };
  const parsed = storySchema.safeParse({
    ...Object.fromEntries(TEXT_FIELDS.map((f) => [f, str(form.get(f))])),
    ...Object.fromEntries(SWITCHES.map((f) => [f, form.get(f) === "on"])),
    glance: readGlance(form),
  });
  if (!parsed.success) return { error: describeIssue(parsed.error.issues[0]) };

  if (intent === "publish" || intent === "schedule") {
    const blocker = publishBlocker(parsed.data, content.blocks);
    if (blocker) return { error: blocker };
  }
  const step = statusFor(intent, form, !id);
  if (step.error !== undefined) return { error: step.error };

  let newId = id;
  try {
    const { supabase, user } = await requireActionRole("editor");
    const row = { ...parsed.data, blocks: content.blocks, ...step.row, updated_by: user.id };
    if (id) {
      if (!z.uuid().safeParse(id).success) return { error: "Unknown story." };
      const { error } = await supabase.from("stories").update(row).eq("id", id);
      if (error) throw error;
    } else {
      const { data, error } = await supabase.from("stories").insert(row).select("id").single();
      if (error) throw error;
      newId = data.id;
    }
  } catch (e) {
    // Saving a live story ("Save changes") can't break the rules for being live either; the database checks them.
    const rule = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : "";
    if (rule.includes("stories_customer_agreed")) return { error: "This story is live and about a customer, so it needs their written agreement. Confirm it, or unpublish the story first." };
    if (rule.includes("stories_cover_described")) return { error: "This story is live, so its cover picture needs a description." };
    return failure(e);
  }
  if (!id) redirect(`/admin/stories/${newId}?saved=1`);
  revalidatePath("/admin", "layout"); // refresh the admin pages with what was just saved
  return { ok: DONE[intent], n: Date.now() };
}

export async function uploadStoryImage(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireActionRole("editor");
    const res = await uploadImage(supabase, form.get("file") as File, "stories");
    return res.error ? { error: res.error } : { ok: "Uploaded.", path: res.path, n: Date.now() };
  } catch (e) {
    return failure(e, "Upload failed.");
  }
}
