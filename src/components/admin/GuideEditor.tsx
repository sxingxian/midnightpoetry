"use client";

import { useKeptForm } from "@/components/admin/useKeptForm";
import Link from "next/link";
import { useMemo, useState } from "react";
import { saveGuide, uploadGuideImage } from "@/app/admin/(app)/guides/actions";
import { emptyBlock } from "@/lib/content/blocks";
import { slugify } from "@/lib/content/slug";
import type { Category, Guide, Product } from "@/lib/content/types";
import { BlockListEditor, picturesDescribed, useBlocks } from "./BlockListEditor";
import { Checks } from "./Checks";
import { toLocalInput } from "./localTime";
import { Result, StatusPill } from "./ui";

type Props = {
  guide?: Guide;
  products: Pick<Product, "id" | "name" | "slug">[];
  categories: Category[];
  canEdit: boolean;
  siteUrl: string;
  supabaseUrl: string;
  defaultAuthor: string;
};

export function GuideEditor({ guide, products, categories, canEdit, siteUrl, supabaseUrl, defaultAuthor }: Props) {
  const [state, action, pending, discard] = useKeptForm(saveGuide, {});
  const [items, setItems, blocks] = useBlocks(guide?.blocks ?? [emptyBlock("callout"), emptyBlock("heading"), emptyBlock("paragraph")]);
  const [productId, setProductId] = useState(guide?.product_id ?? products[0]?.id ?? "");
  const [title, setTitle] = useState(guide?.title ?? "");
  const [slug, setSlug] = useState(guide?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(!!guide);
  const [metaTitle, setMetaTitle] = useState(guide?.meta_title ?? "");
  const [metaDesc, setMetaDesc] = useState(guide?.meta_description ?? "");
  const [adsEnabled, setAdsEnabled] = useState(guide?.ads_enabled ?? true);
  const [searchVisible, setSearchVisible] = useState(guide?.search_visible ?? true);
  const [spots, setSpots] = useState<string[]>(guide?.ad_spots ?? ["inline", "side"]);
  const [publishAt, setPublishAt] = useState(toLocalInput(guide?.publish_at));

  const product = products.find((p) => p.id === productId);
  const cats = categories.filter((c) => c.product_id === productId);
  const status = guide?.status ?? "draft";

  const checks = useMemo(
    () => [
      { ok: title.trim().length > 0, label: "Title set" },
      { ok: blocks.length > 0, label: "Has content" },
      { ok: metaTitle.length > 0 && metaTitle.length <= 60, label: "Search title is 1–60 characters" },
      { ok: metaDesc.length >= 70 && metaDesc.length <= 160, label: "Search description is 70–160 characters" },
      { ok: picturesDescribed(blocks), label: "Every image has alt text" },
    ],
    [title, blocks, metaTitle, metaDesc],
  );

  const showAdMarker = adsEnabled && spots.includes("inline");

  return (
    <form onSubmit={action}>
      {guide ? <input type="hidden" name="id" value={guide.id} /> : null}
      <input type="hidden" name="blocks" value={JSON.stringify(blocks)} />
      <input type="hidden" name="publish_at" value={publishAt ? new Date(publishAt).toISOString() : ""} />

      <div className="a-top">
        <div className="a-row">
          <h1>{guide ? "Edit guide" : "New guide"}</h1>
          <StatusPill status={status} />
          {guide ? <span style={{ fontSize: 12, color: "var(--a-muted)" }}>Version {guide.version}</span> : null}
        </div>
        <div className="a-row">
          {guide ? (
            <Link href={`/admin/guides/${guide.id}/preview`} className="a-btn" target="_blank">
              Preview
            </Link>
          ) : null}
          {canEdit ? (
            <>
              <button className="a-btn" name="intent" value="draft" disabled={pending}>
                {status === "published" ? "Save changes (live)" : "Save draft"}
              </button>
              {status === "published" ? (
                <button className="a-btn" name="intent" value="unpublish" disabled={pending}>
                  Unpublish
                </button>
              ) : (
                <button className="a-btn primary" name="intent" value="publish" disabled={pending || !checks[0]!.ok || !checks[1]!.ok}>
                  Publish
                </button>
              )}
            </>
          ) : null}
        </div>
      </div>

      <div className="a-layout">
        <fieldset className="main" disabled={!canEdit} style={{ border: 0, padding: 0, margin: 0 }}>
          <Result state={state} onDiscard={discard} />
          <div className="a-field">
            <label htmlFor="title">Title</label>
            <input
              id="title"
              name="title"
              className="a-input"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (!slugTouched) setSlug(slugify(e.target.value));
              }}
              maxLength={140}
              required
              style={{ fontFamily: "var(--font-serif)", fontSize: 32, minHeight: 56 }}
            />
          </div>
          <div className="a-field">
            <label htmlFor="standfirst">Standfirst (the line under the title)</label>
            <textarea id="standfirst" name="standfirst" className="a-textarea" defaultValue={guide?.standfirst} maxLength={400} rows={2} />
          </div>

          <BlockListEditor
            items={items}
            setItems={setItems}
            supabaseUrl={supabaseUrl}
            upload={uploadGuideImage}
            label="Guide content"
            help="Guides are built from these blocks only, so every article matches the house layout. In text, use **bold**, *italic* and [link text](https://…)."
            markerBeforeThirdHeading={showAdMarker ? "Ad slot · the in-article ad appears here, after the 2nd section. Added automatically." : undefined}
          />
        </fieldset>

        <fieldset className="aside" disabled={!canEdit} style={{ border: 0, padding: 0, margin: 0 }}>
          <section className="a-panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 13 }}>Placement</h2>
            <div className="a-two">
              <div className="a-field">
                <label htmlFor="product_id">Product</label>
                <select id="product_id" name="product_id" className="a-select" value={productId} onChange={(e) => setProductId(e.target.value)}>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="a-field">
                <label htmlFor="category_id">Category</label>
                <select id="category_id" name="category_id" className="a-select" defaultValue={guide?.category_id ?? ""} key={productId}>
                  <option value="">None</option>
                  {cats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="a-field">
              <label htmlFor="slug">Address</label>
              <div className="a-row" style={{ flexWrap: "nowrap", gap: 0, border: "1px solid var(--a-line2)", borderRadius: 8, background: "var(--a-panel)" }}>
                <span className="mono" style={{ padding: "0 0 0 10px", fontSize: 12, color: "var(--a-faint)", whiteSpace: "nowrap" }}>
                  /guides/{product?.slug ?? "…"}/
                </span>
                <input
                  id="slug"
                  name="slug"
                  className="a-input mono"
                  style={{ border: 0, paddingLeft: 2 }}
                  value={slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSlug(e.target.value.toLowerCase());
                  }}
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  maxLength={80}
                  required
                />
              </div>
              <span className="a-help">
                Publishes to {siteUrl.replace(/^https?:\/\//, "")}/guides/{product?.slug ?? "…"}/{slug || "…"}
              </span>
            </div>
            <label className="a-check">
              <input type="checkbox" name="start_here" defaultChecked={guide?.start_here ?? false} />
              Pin under “Start here”
            </label>
          </section>

          <section className="a-panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 13 }}>Search and sharing</h2>
            <label className="a-check">
              <input type="checkbox" name="search_visible" checked={searchVisible} onChange={(e) => setSearchVisible(e.target.checked)} />
              Show in search engines
            </label>
            {searchVisible ? null : (
              <p role="status" className="a-notice">
                Hidden from search. Google won’t list this guide, it’s left out of the sitemap, and ads are off. Visitors can still open it from the guides page and from links.
              </p>
            )}
            <div className="a-field">
              <span className="a-row" style={{ justifyContent: "space-between" }}>
                <label htmlFor="meta_title" className="a-label">
                  Search title
                </label>
                <span className="mono" style={{ fontSize: 11, color: metaTitle.length > 60 ? "var(--a-warn)" : "var(--a-muted)" }}>
                  {metaTitle.length}/60
                </span>
              </span>
              <input id="meta_title" name="meta_title" className="a-input" value={metaTitle} onChange={(e) => setMetaTitle(e.target.value)} maxLength={70} />
            </div>
            <div className="a-field">
              <span className="a-row" style={{ justifyContent: "space-between" }}>
                <label htmlFor="meta_description" className="a-label">
                  Search description
                </label>
                <span className="mono" style={{ fontSize: 11, color: metaDesc.length > 160 || (metaDesc.length > 0 && metaDesc.length < 70) ? "var(--a-warn)" : "var(--a-muted)" }}>
                  {metaDesc.length}/160
                </span>
              </span>
              <textarea id="meta_description" name="meta_description" className="a-textarea" value={metaDesc} onChange={(e) => setMetaDesc(e.target.value)} maxLength={170} rows={3} />
            </div>
            <div style={{ padding: 12, borderRadius: 8, background: "#F4F2EC", color: "#1F1F1F", fontFamily: "Arial, sans-serif", opacity: searchVisible ? 1 : 0.4 }}>
              <p style={{ margin: 0, fontSize: 12, color: "#4D5156" }}>
                {siteUrl.replace(/^https?:\/\//, "")} › guides › {product?.slug}
              </p>
              <p style={{ margin: "4px 0 0", fontSize: 16, color: "#1A0DAB" }}>{metaTitle || title || "Search title"}</p>
              <p style={{ margin: "4px 0 0", fontSize: 13, lineHeight: 1.45, color: "#4D5156" }}>{metaDesc || "Search engines will pick a sentence from the page until you write one."}</p>
            </div>
          </section>

          <section className="a-panel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="a-row" style={{ justifyContent: "space-between" }}>
              <h2 style={{ margin: 0, fontSize: 13 }}>Ads on this guide</h2>
              <Link href="/admin/ads" style={{ fontSize: 12 }}>
                Ad settings
              </Link>
            </div>
            <label className="a-check" style={searchVisible ? undefined : { color: "var(--a-faint)", cursor: "not-allowed" }}>
              <input type="checkbox" name="ads_enabled" checked={adsEnabled && searchVisible} disabled={!searchVisible} onChange={(e) => setAdsEnabled(e.target.checked)} />
              Show ads on this guide
            </label>
            {searchVisible ? null : (
              <>
                {/* A disabled box isn't sent: keep the saved choice for when the guide is shown in search again. */}
                {adsEnabled ? <input type="hidden" name="ads_enabled" value="on" /> : null}
                <span className="a-help" style={{ color: "var(--a-warn)" }}>
                  Off while this guide is hidden from search. Show it in search to turn ads back on.
                </span>
              </>
            )}
            {adsEnabled && searchVisible ? (
              <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className="a-label" style={{ marginBottom: 4 }}>
                  Where (from the site&apos;s allowed spots)
                </legend>
                {(
                  [
                    ["inline", "In the article, after the 2nd section"],
                    ["end", "End of the article"],
                    ["side", "Sidebar (wide screens only)"],
                  ] as const
                ).map(([k, label]) => (
                  <label key={k} className="a-check">
                    <input type="checkbox" name="ad_spots" value={k} checked={spots.includes(k)} onChange={(e) => setSpots((s) => (e.target.checked ? [...s, k] : s.filter((x) => x !== k)))} />
                    {label}
                  </label>
                ))}
              </fieldset>
            ) : (
              spots.map((s) => <input key={s} type="hidden" name="ad_spots" value={s} />)
            )}
            <span className="a-help">Ads are labelled “Advertisement” and never appear above the first heading. Turn them off for guides about privacy, money trouble or safety.</span>
          </section>

          <section className="a-panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 13 }}>Publishing</h2>
            <div className="a-field">
              <label htmlFor="author_name">Author</label>
              <input id="author_name" name="author_name" className="a-input" defaultValue={guide?.author_name ?? defaultAuthor} maxLength={80} />
            </div>
            <div className="a-field">
              <label htmlFor="when">Publish on (optional)</label>
              <input id="when" type="datetime-local" className="a-input" value={publishAt} onChange={(e) => setPublishAt(e.target.value)} style={{ colorScheme: "dark" }} />
            </div>
            {canEdit ? (
              <div className="a-row">
                <button className="a-btn sm" name="intent" value="schedule" disabled={pending || !publishAt}>
                  Schedule
                </button>
                {guide && status !== "archived" ? (
                  <button className="a-btn sm danger" name="intent" value="archive" disabled={pending}>
                    Archive
                  </button>
                ) : null}
              </div>
            ) : null}
          </section>

          <Checks checks={checks} />
        </fieldset>
      </div>
    </form>
  );
}
