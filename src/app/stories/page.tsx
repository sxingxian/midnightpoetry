import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { StoryCard } from "@/components/stories/StoryCard";
import { loadStories } from "@/lib/content/queries";
import { STORY_KINDS, splitLead } from "@/lib/content/stories";
import { supabaseEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

const DESCRIPTION = "Case studies and notes from Midnight Poetry Studio: what we set out to do, what went wrong, and what we kept.";

export async function generateMetadata(): Promise<Metadata> {
  const any = (await loadStories()).length > 0;
  return {
    title: "Stories",
    description: DESCRIPTION,
    alternates: { canonical: "/stories" },
    openGraph: { title: "Stories from the studio", description: DESCRIPTION, url: "/stories" },
    ...(any ? {} : { robots: { index: false, follow: true } }), // nothing to index yet
  };
}

export default async function StoriesPage({ searchParams }: { searchParams: Promise<{ type?: string | string[] }> }) {
  const sp = await searchParams;
  const stories = await loadStories();
  const { supabaseUrl } = supabaseEnv();
  const kinds = STORY_KINDS.map(([id, , plural]) => ({ id, plural, count: stories.filter((s) => s.kind === id).length })).filter((k) => k.count > 0);
  const selected = kinds.find((k) => k.id === sp.type);
  const shown = selected ? stories.filter((s) => s.kind === selected.id) : stories;
  const { lead, rest } = selected ? { lead: null, rest: shown } : splitLead(shown);

  return (
    <div className="page">
      <SiteHeader current="stories" />
      <main id="top" className="wrap" style={{ paddingTop: 28, paddingBottom: 96 }}>
        <nav aria-label="Breadcrumb" className="crumbs">
          <Link href="/">Midnight Poetry</Link> <span aria-hidden="true">›</span> <span aria-current="page">Stories</span>
        </nav>
        <div className="stories-hero">
          <h1>
            How it got made, <em className="accent-em">mistakes included.</em>
          </h1>
          <p>Case studies and notes from the studio: what we set out to do, what went wrong, and what we kept.</p>
        </div>

        {stories.length === 0 ? (
          <div style={{ marginTop: 48, padding: "48px 32px", borderRadius: 20, border: "1px dashed var(--line-2)", textAlign: "center" }}>
            <p className="serif" style={{ margin: 0, fontSize: 30 }}>
              The first story is still being written.
            </p>
            <p style={{ margin: "8px 0 0", fontSize: 15, color: "var(--ink-2)" }}>
              Until then, there are <Link href="/guides">guides to every app</Link>.
            </p>
          </div>
        ) : (
          <>
            {kinds.length > 1 ? (
              <nav aria-label="Filter by type" className="chips stories-filter">
                <Link className="chip press" href="/stories" aria-current={!selected ? "true" : undefined}>
                  All <span className="mono">{stories.length}</span>
                </Link>
                {kinds.map((k) => (
                  <Link key={k.id} className="chip press" href={`/stories?type=${k.id}`} aria-current={selected?.id === k.id ? "true" : undefined}>
                    {k.plural} <span className="mono">{k.count}</span>
                  </Link>
                ))}
              </nav>
            ) : null}
            {lead ? <StoryCard story={lead} supabaseUrl={supabaseUrl} look="lead" /> : null}
            {rest.length ? (
              <div className="stories-list">
                {rest.map((s) => (
                  <StoryCard key={s.id} story={s} supabaseUrl={supabaseUrl} />
                ))}
              </div>
            ) : null}
          </>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
