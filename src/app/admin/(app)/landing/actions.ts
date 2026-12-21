"use server";

import { revalidatePath } from "next/cache";
import { requireActionRole } from "@/lib/auth";
import { failure, str, type ActionResult } from "@/lib/admin/result";
import { SCENES, effectiveScene, isSceneId, type SceneSetting } from "@/worlds/scenes";

const YEAR = 365 * 86400_000;

async function current(supabase: Awaited<ReturnType<typeof requireActionRole>>["supabase"]): Promise<SceneSetting> {
  const { data, error } = await supabase.from("site_settings").select("landing_world, landing_world_next, landing_world_switch_at").eq("id", 1).maybeSingle();
  if (error) throw error;
  const r = data as { landing_world: string; landing_world_next: string | null; landing_world_switch_at: string | null } | null;
  return {
    live: isSceneId(r?.landing_world) ? r!.landing_world : "classic",
    next: isSceneId(r?.landing_world_next) ? r!.landing_world_next : null,
    at: r?.landing_world_switch_at ?? null,
  } as SceneSetting;
}

/** Owner only: make a scene live now, or schedule it. One schedule at a time; a new one replaces it. */
export async function setLandingScene(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const scene = str(form.get("scene"));
  const when = str(form.get("when"));
  if (!isSceneId(scene)) return { error: "Unknown scene." };
  if (when !== "now" && when !== "later") return { error: "Choose now or a set time." };
  let at: string | null = null;
  if (when === "later") {
    const t = Date.parse(str(form.get("at")));
    if (!Number.isFinite(t)) return { error: "Pick a date and time for the switch." };
    if (t < Date.now() + 60_000) return { error: "Pick a time at least a minute from now, or choose Now." };
    if (t > Date.now() + YEAR) return { error: "Pick a time within the next year." };
    at = new Date(t).toISOString();
  }
  try {
    const { supabase } = await requireActionRole("owner");
    const s = await current(supabase);
    const live = effectiveScene(s);
    if (when === "now" && scene === live) return { error: `${SCENES[scene].name} is already live.` };
    if (when === "later" && scene === live) return { error: `${SCENES[scene].name} is already live. To switch away and back, make another scene live first.` };
    const patch =
      when === "now"
        ? { landing_world: scene, landing_world_next: null, landing_world_switch_at: null }
        : // a due schedule that nobody saved yet becomes the live scene first, so the record matches what visitors see
          { landing_world: live, landing_world_next: scene, landing_world_switch_at: at };
    const { data, error } = await supabase.from("site_settings").update(patch).eq("id", 1).select("id");
    if (error) throw error;
    if (!data?.length) return { error: "You don't have permission to do that, or the database needs its migration (Actions › Deploy Supabase)." };
    revalidatePath("/");
    revalidatePath("/admin/landing");
    return when === "now"
      ? { ok: `${SCENES[scene].name} is live. Visitors see it on their next visit. Logged in the audit log.`, n: Date.now() }
      : { ok: `${SCENES[scene].name} is scheduled. Logged in the audit log.`, n: Date.now() };
  } catch (e) {
    return failure(e);
  }
}

/** Owner only: drop the scheduled switch. */
export async function cancelLandingSchedule(): Promise<ActionResult> {
  try {
    const { supabase } = await requireActionRole("owner");
    const s = await current(supabase);
    const live = effectiveScene(s);
    if (!s.next) return { error: "Nothing is scheduled." };
    if (live === s.next) return { error: "That switch has already happened." };
    const { data, error } = await supabase.from("site_settings").update({ landing_world_next: null, landing_world_switch_at: null }).eq("id", 1).select("id");
    if (error) throw error;
    if (!data?.length) return { error: "You don't have permission to do that." };
    revalidatePath("/admin/landing");
    return { ok: "Schedule cancelled. Logged in the audit log.", n: Date.now() };
  } catch (e) {
    return failure(e);
  }
}
