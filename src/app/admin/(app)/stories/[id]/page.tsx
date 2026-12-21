import { notFound } from "next/navigation";
import { z } from "zod";
import { atLeast, requireAdmin } from "@/lib/auth";
import { publicEnv } from "@/lib/env";
import { normaliseStory, type StaffStory } from "@/lib/content/stories";
import { SavedVersion } from "@/components/admin/SavedVersion";
import { StoryEditor } from "@/components/admin/StoryEditor";
import { fmtDate } from "@/components/admin/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit story" };

export default async function EditStoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { supabase, profile } = await requireAdmin("viewer", `/admin/stories/${id}`);
  const [{ data }, { data: products }, { data: revisions }] = await Promise.all([
    supabase.from("stories").select("*").eq("id", id).maybeSingle(),
    supabase.from("products").select("id, name").order("sort_order"),
    supabase.from("story_revisions").select("version, created_at").eq("story_id", id).order("version", { ascending: false }).limit(10),
  ]);
  if (!data) notFound();
  const env = publicEnv();
  return (
    <>
      <SavedVersion version={String(data.updated_at)}>
        <StoryEditor story={normaliseStory<StaffStory>(data)} products={products ?? []} canEdit={atLeast(profile.role, "editor")} siteUrl={env.siteUrl} supabaseUrl={env.supabaseUrl} myName={profile.display_name} />
      </SavedVersion>
      {revisions?.length ? (
        <section className="a-section a-panel" aria-labelledby="hist-h">
          <h2 id="hist-h" style={{ margin: "0 0 8px", fontSize: 13 }}>
            History
          </h2>
          <ul style={{ margin: 0, paddingLeft: 18, color: "var(--a-ink2)", fontSize: 13, lineHeight: 1.8 }}>
            {revisions.map((r) => (
              <li key={r.version}>
                Version {r.version} · saved {fmtDate(r.created_at)}
              </li>
            ))}
          </ul>
          <p className="a-help" style={{ margin: "8px 0 0" }}>
            Every save keeps the previous version in the database, so nothing is lost.
          </p>
        </section>
      ) : null}
    </>
  );
}
