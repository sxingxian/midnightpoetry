import type { Story } from "@/lib/content/stories";

/** A small number from the address, so each drawn cover differs but never changes. */
const seed = (slug: string) => [...slug].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7);

/** The story's cover. Without a picture it's a drawn night sky, coloured by the type of story. */
export function StoryCover({ story, supabaseUrl, wide = false, eager = false }: { story: Pick<Story, "slug" | "kind" | "cover_path" | "cover_alt">; supabaseUrl: string; wide?: boolean; eager?: boolean }) {
  if (story.cover_path)
    return (
      <span className={`story-cover${wide ? " wide" : ""}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- already re-encoded WebP from our storage */}
        <img src={`${supabaseUrl}/storage/v1/object/public/media/${story.cover_path}`} alt={story.cover_alt} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" />
      </span>
    );
  const n = seed(story.slug);
  const moon = 60 + (n % 200);
  return (
    <span className={`story-cover drawn${wide ? " wide" : ""}`} data-kind={story.kind} aria-hidden="true">
      <svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMax slice">
        {Array.from({ length: 16 }, (_, i) => (
          <circle key={i} cx={(n * (i + 3) * 17) % 320} cy={(n * (i + 5) * 11) % 100 + 12} r={i % 4 === 0 ? 1.2 : 0.7} fill="#fff" opacity={0.75} />
        ))}
        <circle cx={moon} cy={78} r={20} fill="#f6efdc" />
        <path d={`M0 150C60 ${118 + (n % 22)} 110 158 170 136S280 ${116 + (n % 26)} 320 140V200H0z`} fill="#0b1030" opacity={0.42} />
        <path d="M0 172c70-24 130 8 190-6s96-14 130-4v38H0z" fill="#0b1030" opacity={0.72} />
      </svg>
    </span>
  );
}
