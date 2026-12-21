import "server-only";
import { cache } from "react";
import { atLeast, getSession } from "@/lib/auth";
import { createPublicClient } from "@/lib/supabase/server";
import { effectiveScene, isSceneId, type SceneId, type SceneSetting } from "@/worlds/scenes";

const CLASSIC: SceneSetting = { live: "classic", next: null, at: null };

/** The landing scene setting. Falls back to today's page if the database can't be read or isn't migrated yet. */
export const getSceneSetting = cache(async (): Promise<SceneSetting> => {
  try {
    const { data, error } = await createPublicClient().from("site_settings").select("landing_world, landing_world_next, landing_world_switch_at").eq("id", 1).maybeSingle();
    if (error || !data) {
      if (error) console.error("[landing] scene setting read failed", { code: error.code ?? "unknown" });
      return CLASSIC;
    }
    const row = data as { landing_world: unknown; landing_world_next: unknown; landing_world_switch_at: string | null };
    return {
      live: isSceneId(row.landing_world) ? row.landing_world : "classic",
      next: isSceneId(row.landing_world_next) ? row.landing_world_next : null,
      at: typeof row.landing_world_switch_at === "string" ? row.landing_world_switch_at : null,
    };
  } catch {
    return CLASSIC;
  }
});

/**
 * Which scene to render. `?preview=<scene>` is honoured only for signed-in staff with their second step done;
 * for everyone else it's ignored, so the public always gets the live scene.
 */
export async function resolveLandingScene(previewParam: unknown): Promise<{ scene: SceneId; live: SceneId; preview: boolean }> {
  const live = effectiveScene(await getSceneSetting());
  if (isSceneId(previewParam) && previewParam !== live) {
    try {
      const s = await getSession();
      if (s?.aal2 && s.profile && atLeast(s.profile.role, "viewer")) return { scene: previewParam, live, preview: true };
    } catch {
      /* no session: the live scene */
    }
  }
  return { scene: live, live, preview: false };
}
