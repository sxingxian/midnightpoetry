import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { SavedVersion } from "@/components/admin/SavedVersion";
import { LandingSceneForm } from "@/components/admin/LandingSceneForm";
import { fmtDate } from "@/components/admin/ui";
import { SCENES, effectiveScene, isSceneId, type SceneSetting } from "@/worlds/scenes";

export const dynamic = "force-dynamic";
export const metadata = { title: "Landing scene" };

type Row = { landing_world: string; landing_world_next: string | null; landing_world_switch_at: string | null; updated_at: string };

export default async function LandingScenePage() {
  const { supabase, profile } = await requireAdmin("viewer", "/admin/landing");
  const isOwner = profile.role === "owner";
  const { data, error } = await supabase.from("site_settings").select("landing_world, landing_world_next, landing_world_switch_at, updated_at").eq("id", 1).maybeSingle();
  let row = data as Row | null;

  // A schedule that has come due is already what visitors see; an owner's visit writes it down (and logs it).
  if (row && isOwner && row.landing_world_next && row.landing_world_switch_at && Date.parse(row.landing_world_switch_at) <= Date.now()) {
    const { data: done } = await supabase
      .from("site_settings")
      .update({ landing_world: row.landing_world_next, landing_world_next: null, landing_world_switch_at: null })
      .eq("id", 1)
      .select("landing_world, landing_world_next, landing_world_switch_at, updated_at")
      .maybeSingle();
    if (done) row = done as Row;
  }

  const setting: SceneSetting | null = row
    ? { live: isSceneId(row.landing_world) ? row.landing_world : "classic", next: isSceneId(row.landing_world_next) ? row.landing_world_next : null, at: row.landing_world_switch_at }
    : null;
  const live = setting ? effectiveScene(setting) : "classic";
  const pendingNext = setting && setting.next && effectiveScene(setting) !== setting.next ? setting.next : null;

  // Recent switches, from the audit log (owners only can read it).
  const { data: log } = isOwner
    ? await supabase.from("audit_events").select("id, actor_email, summary, created_at").eq("entity", "site_settings").like("summary", "landing scene%").order("created_at", { ascending: false }).limit(5)
    : { data: null };
  const events = ((log ?? []) as { id: number; actor_email: string | null; summary: string; created_at: string }[]).filter((e) => e.summary.startsWith("landing scene")).slice(0, 5);
  const since = events.find((e) => e.summary.endsWith(`→ ${live}`))?.created_at ?? null;
  const say = (s: string) =>
    s
      .replace(/^landing scene /, "")
      .replace(/\b(classic|isles|valley|studio|planet|train|book|sky)\b/g, (id) => (isSceneId(id) ? SCENES[id].name : id))
      .replace(/^(.+) → (.+)$/, "$2 made live (was $1)")
      .replace(/^schedule cancelled$/, "Schedule cancelled");

  return (
    <>
      <div className="a-top">
        <div className="a-row">
          <h1>Landing scene</h1>
          <span className="pill ok">Live: {SCENES[live].name}</span>
        </div>
        <Link href="/" className="a-btn" target="_blank">
          View site
        </Link>
      </div>
      <div className="a-layout">
        <div className="main">
          {setting ? (
            <SavedVersion version={row!.updated_at}>
              <LandingSceneForm live={live} next={pendingNext} at={pendingNext ? setting.at : null} since={since} isOwner={isOwner} />
            </SavedVersion>
          ) : (
            <p className="a-alert err">{error ? "The landing scene setting is missing — run the database migration (Actions › Deploy Supabase)." : "Site settings are missing."}</p>
          )}
        </div>
        <div className="aside">
          <section className="a-panel" aria-labelledby="how-h">
            <h2 id="how-h" style={{ margin: "0 0 10px", fontSize: 14 }}>
              How switching works
            </h2>
            <ol style={{ margin: 0, padding: "0 0 0 18px", display: "flex", flexDirection: "column", gap: 8, fontSize: 13, lineHeight: 1.5, color: "var(--a-ink2)" }}>
              <li>
                <strong style={{ color: "var(--a-ink)" }}>Preview</strong> opens the site with that scene for you alone, in a new tab. Visitors keep seeing the live one.
              </li>
              <li>
                <strong style={{ color: "var(--a-ink)" }}>Make live</strong> asks you to confirm, now or at a set time. Visitors see the change on their next visit.
              </li>
              <li>Phones that can&apos;t run 3D, and visitors who choose 2D, get the scene&apos;s light 2D version: the poem, the places and every app.</li>
            </ol>
            <p className="a-notice" style={{ marginTop: 12 }}>
              Only owners can make a scene live. Editors and viewers can preview. Every switch is in the audit log.
            </p>
          </section>
          {isOwner ? (
            <section className="a-panel" aria-labelledby="log-h" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <h2 id="log-h" style={{ margin: 0, fontSize: 14 }}>
                Recent changes
              </h2>
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {events.map((e) => (
                  <li key={e.id} style={{ padding: "10px 0", borderTop: "1px solid var(--a-line)" }}>
                    {say(e.summary)}
                    <span className="a-sub">
                      {fmtDate(e.created_at)}
                      {e.actor_email ? ` · ${e.actor_email}` : ""}
                    </span>
                  </li>
                ))}
                {!events.length ? <li className="a-help">No switches yet. Today&apos;s landing page has been live from the start.</li> : null}
              </ul>
              <Link href="/admin/audit" style={{ fontSize: 13 }}>
                Full audit log
              </Link>
            </section>
          ) : null}
        </div>
      </div>
    </>
  );
}
