import "@/app/stories.css";
import Link from "next/link";
import { BlockRenderer, buildToc } from "@/components/guides/BlockRenderer";
import { productTheme } from "@/components/site/productTheme";
import { readingMinutes, wordCount } from "@/lib/content/blocks";
import { readingDate } from "@/lib/content/dates";
import { safeHref } from "@/lib/content/inline";
import { kindLabel, type Story } from "@/lib/content/stories";
import type { Product } from "@/lib/content/types";
import { StoryCover } from "./StoryCover";

/** A whole story: used by the public page and by the staff preview, so the two can't drift apart. */
export function StoryArticle({ story: s, product, supabaseUrl }: { story: Story; product: Product | null; supabaseUrl: string }) {
  const toc = buildToc(s.blocks);
  const date = s.published_at ?? s.publish_at;
  const app = product ? safeHref(product.site_url ?? product.cta_url ?? "") : null;
  const hasCustomer = s.customer_kind === "named" || (s.customer_kind === "unnamed" && s.customer_about);
  return (
    <div className={product ? "product-theme" : undefined} style={product ? productTheme(product) : undefined}>
      <header className="story-head">
        <div>
          <p className="story-meta">
            <span className="story-kind">{kindLabel(s.kind)}</span>
            {date ? <time dateTime={date}>{readingDate(date)}</time> : null}
            <span>{readingMinutes(wordCount(s.blocks))} min read</span>
          </p>
          <h1>{s.title}</h1>
        </div>
        <div className="story-head-side">
          {s.standfirst ? <p className="story-lede">{s.standfirst}</p> : null}
          <p className="story-by">By {s.author_name}</p>
        </div>
      </header>

      <StoryCover story={s} supabaseUrl={supabaseUrl} wide eager />

      {hasCustomer ? (
        <aside className="story-customer" aria-label="About the customer">
          {s.customer_logo_path ? (
            // eslint-disable-next-line @next/next/no-img-element -- already re-encoded WebP from our storage
            <img src={`${supabaseUrl}/storage/v1/object/public/media/${s.customer_logo_path}`} alt="" loading="lazy" decoding="async" />
          ) : null}
          <p>
            {s.customer_name ? <strong>{s.customer_name}</strong> : null}
            {s.customer_about ? <span>{s.customer_about}</span> : null}
          </p>
          {s.customer_url ? (
            <a href={s.customer_url} rel="noopener noreferrer" target="_blank">
              Visit their website
            </a>
          ) : null}
        </aside>
      ) : null}

      {s.glance.length ? (
        <dl className="story-glance" aria-label="At a glance">
          {s.glance.map((g, i) => (
            <div key={i}>
              <dt>{g.label}</dt>
              <dd>{g.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <div className="article-layout">
        <article className="prose">
          <BlockRenderer blocks={s.blocks} supabaseUrl={supabaseUrl} />
          {product && app ? (
            <aside className="cta-block">
              <span className="t">This story is about {product.name}.</span>
              <a className="btn press" href={app}>
                Visit {product.name}
              </a>
            </aside>
          ) : null}
          <p className="story-foot">
            Written by {s.author_name}. Last updated {readingDate(s.updated_at)}. Spotted something wrong? <Link href="/contact">Tell us</Link> and we&apos;ll fix it.
          </p>
        </article>
        {toc.length > 1 ? (
          <aside className="toc" aria-label="On this page">
            <p style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 600 }}>On this page</p>
            <ul>
              {toc.map((t) => (
                <li key={t.id}>
                  <a href={`#${t.id}`}>{t.text}</a>
                </li>
              ))}
            </ul>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
