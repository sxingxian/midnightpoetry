import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { StoryArticle } from "@/components/stories/StoryArticle";
import { StoryCard } from "@/components/stories/StoryCard";
import { getLiveProducts, getPublishedStories, getStory, storyDate } from "@/lib/content/queries";
import { STUDIO_NAME, type Story } from "@/lib/content/stories";
import { publicEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;

const coverUrl = (s: Story) => (s.cover_path ? `${publicEnv().supabaseUrl}/storage/v1/object/public/media/${s.cover_path}` : null);

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const story = await getStory(slug);
  if (!story) return { title: "Story not found" };
  const title = story.meta_title || story.title;
  const description = story.meta_description || story.standfirst;
  const image = coverUrl(story);
  const images = image ? [{ url: image, alt: story.cover_alt }] : undefined;
  return {
    title,
    description,
    alternates: { canonical: `/stories/${slug}` },
    ...(story.search_visible ? {} : { robots: { index: false, follow: true } }),
    openGraph: { type: "article", title, description, url: `/stories/${slug}`, publishedTime: storyDate(story), modifiedTime: story.updated_at, images },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, images: image ? [image] : undefined },
  };
}

export default async function StoryPage({ params }: { params: Params }) {
  const { slug } = await params;
  const story = await getStory(slug);
  if (!story) notFound();
  const [all, products] = await Promise.all([getPublishedStories(), story.product_id ? getLiveProducts().catch(() => []) : []]);
  const product = products.find((p) => p.id === story.product_id) ?? null;
  // Same type first, then the newest others.
  const others = all.filter((s) => s.id !== story.id);
  const more = [...others.filter((s) => s.kind === story.kind), ...others.filter((s) => s.kind !== story.kind)].slice(0, 3);

  const env = publicEnv();
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const url = `${env.siteUrl}/stories/${story.slug}`;
  const image = coverUrl(story);
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: story.title,
      description: story.meta_description || story.standfirst,
      datePublished: storyDate(story),
      dateModified: story.updated_at,
      author: { "@type": story.author_name === STUDIO_NAME ? "Organization" : "Person", name: story.author_name },
      publisher: { "@type": "Organization", name: STUDIO_NAME },
      mainEntityOfPage: url,
      ...(image ? { image } : {}),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Midnight Poetry", item: env.siteUrl },
        { "@type": "ListItem", position: 2, name: "Stories", item: `${env.siteUrl}/stories` },
        { "@type": "ListItem", position: 3, name: story.title, item: url },
      ],
    },
  ];
  // JSON.stringify + escaping "<" keeps this inert even if a title contains "</script>".
  const ldJson = JSON.stringify(jsonLd).replace(/</g, "\\u003c");

  return (
    <div className="page">
      <SiteHeader current="stories" />
      <main id="top" className="wrap" style={{ paddingTop: 28, paddingBottom: 96 }}>
        <nav aria-label="Breadcrumb" className="crumbs">
          <Link href="/">Midnight Poetry</Link> <span aria-hidden="true">›</span> <Link href="/stories">Stories</Link> <span aria-hidden="true">›</span> <span aria-current="page">{story.title}</span>
        </nav>
        <StoryArticle story={story} product={product} supabaseUrl={env.supabaseUrl} />
        {more.length ? (
          <section aria-labelledby="more-h" className="stories-more">
            <h2 id="more-h">More stories</h2>
            <div className="stories-list even">
              {more.map((s) => (
                <StoryCard key={s.id} story={s} supabaseUrl={env.supabaseUrl} as="h3" />
              ))}
            </div>
          </section>
        ) : null}
      </main>
      <SiteFooter />
      {/* eslint-disable-next-line react/no-danger -- escaped JSON-LD */}
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: ldJson }} />
    </div>
  );
}
