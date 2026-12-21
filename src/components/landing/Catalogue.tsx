import Link from "next/link";
import { ProductShelf } from "@/components/landing/ProductShelf";
import { StoryCard } from "@/components/stories/StoryCard";
import type { StoryListItem } from "@/lib/content/queries";
import type { ShelfItem } from "@/lib/content/shelf";

export type GuideDoor = { slug: string; name: string; topics: string; count: number };

/** "Here's what got made" (every app, with its demo), the latest stories and the guide doors: the same on every landing scene. */
export function Catalogue({ apps, also, stories, doors, supabaseUrl }: { apps: ShelfItem[]; also: ShelfItem[]; stories: StoryListItem[]; doors: GuideDoor[]; supabaseUrl: string }) {
  return (
    <>
      <section id="made" aria-labelledby="made-h" className="made wrap">
        <p className="eyebrow glow" data-rv="" style={{ fontSize: 13 }}>
          <span className="when-dark">06:00 · DAWN</span>
          <span className="when-light">18:30 · GOLDEN HOUR</span>
        </p>
        <h2 id="made-h" className="glow" data-rv="" data-d="80" style={{ marginTop: 14 }}>
          <span className="when-dark">
            Morning. Here&apos;s what got made <em className="accent-em">overnight.</em>
          </span>
          <span className="when-light">
            Evening. Here&apos;s what got made <em className="accent-em">today.</em>
          </span>
        </h2>
        {apps.length ? (
          <>
            <p className="glow" data-rv="" data-d="120" style={{ margin: "18px 0 0", maxWidth: 640, fontSize: 17, lineHeight: 1.6, color: "var(--ink-2)" }}>
              {apps.length === 1 ? "One app" : `${apps.length} apps`} from the studio.
              {apps.some((a) => a.demo) ? " Most have a small demo you can try right here, with sample data. Nothing is saved, and nothing leaves the page." : ""}
            </p>
            <ProductShelf items={apps} also={also} />
          </>
        ) : (
          <p className="glow" style={{ marginTop: 40, color: "var(--ink-2)" }}>
            The products are being polished. Come back at dawn.
          </p>
        )}
      </section>

      {stories.length ? (
        <section id="stories" aria-labelledby="stories-h" className="wrap" style={{ position: "relative", zIndex: 1, paddingTop: 90 }}>
          <div className="stories-row-head" data-rv="">
            <h2 id="stories-h" className="serif glow" style={{ margin: 0, fontSize: "clamp(32px, 3.6vw, 48px)", lineHeight: 1.06 }}>
              Stories from the studio, <em className="accent-em">mistakes included.</em>
            </h2>
            <Link href="/stories" className="btn-ghost press" style={{ background: "var(--glass)" }}>
              See all stories
            </Link>
          </div>
          <div className="stories-list even" data-rv="" data-d="80">
            {stories.map((s) => (
              <StoryCard key={s.id} story={s} supabaseUrl={supabaseUrl} look="glass" as="h3" />
            ))}
          </div>
        </section>
      ) : null}

      {doors.length ? (
        <section id="guides" aria-labelledby="guides-h" className="wrap" style={{ position: "relative", zIndex: 1, paddingTop: 90, paddingBottom: 40 }}>
          <h2 id="guides-h" className="serif glow" data-rv="" style={{ margin: 0, fontSize: "clamp(32px, 3.6vw, 48px)", lineHeight: 1.06 }}>
            Need a hand? <em className="accent-em">Every guide lives here.</em>
          </h2>
          <div className="guide-doors" data-count={doors.length}>
            {doors.map((d, i) => (
              <Link key={d.slug} href={`/guides?product=${d.slug}`} className="door lift" data-rv="" data-d={String(i * 80)}>
                <span style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <span className="eyebrow" style={{ fontSize: 11 }}>
                    {d.name} guides · {d.count === 1 ? "1 guide" : `${d.count} guides`}
                  </span>
                  <span className="t">{d.topics}</span>
                </span>
                <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" style={{ flex: "none" }}>
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
