"use client";

import Link from "next/link";
import { useState } from "react";
import { saveStory, uploadStoryImage } from "@/app/admin/(app)/stories/actions";
import { useKeptForm } from "@/components/admin/useKeptForm";
import { isEmptyBlock } from "@/lib/content/blocks";
import { GLANCE_STARTERS, STORY_BLOCKS, STORY_KINDS, STUDIO_NAME, outline, publishBlocker, type CustomerKind, type Glance, type StaffStory, type StoryKind } from "@/lib/content/stories";
import { slugify } from "@/lib/content/slug";
import type { Product } from "@/lib/content/types";
import { BlockListEditor, picturesDescribed, toItems, useBlocks } from "./BlockListEditor";
import { Checks } from "./Checks";
import { UploadPicture } from "./PictureFields";
import { toLocalInput } from "./localTime";
import { Result, StatusPill } from "./ui";

type Props = {
  story?: StaffStory;
  products: Pick<Product, "id" | "name">[];
  canEdit: boolean;
  siteUrl: string;
  supabaseUrl: string;
  /** The signed-in person's name, offered as a byline beside the studio's. */
  myName: string;
};

const CUSTOMERS: [CustomerKind, string, string][] = [
  ["none", "No customer", "It’s about the studio or an app."],
  ["named", "Named customer", "Shows their name, and a logo and link if you add them."],
  ["unnamed", "Unnamed customer", "Shows only a description, such as “A café with 12 staff”."],
];

const column = { display: "flex", flexDirection: "column", gap: 12 } as const;
const bare = { border: 0, padding: 0, margin: 0 } as const;
const heading = { margin: 0, fontSize: 13 } as const;

const starterGlance = (customer: CustomerKind): Glance[] => GLANCE_STARTERS[customer === "none" ? "studio" : "customer"].map((label) => ({ label, value: "" }));

export function StoryEditor({ story, products, canEdit, siteUrl, supabaseUrl, myName }: Props) {
  const [state, action, pending, discard] = useKeptForm(saveStory, {});
  const [items, setItems, allBlocks] = useBlocks(story?.blocks ?? []);
  const blocks = allBlocks.filter((b) => !isEmptyBlock(b)); // a half-used outline can be saved: untouched blocks are left out
  const [kind, setKind] = useState<StoryKind>(story?.kind ?? "case-study");
  const [title, setTitle] = useState(story?.title ?? "");
  const [slug, setSlug] = useState(story?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(!!story);
  const [cover, setCover] = useState(story?.cover_path ?? "");
  const [coverAlt, setCoverAlt] = useState(story?.cover_alt ?? "");
  const [glance, setGlance] = useState<Glance[]>(story?.glance.length ? story.glance : starterGlance(story?.customer_kind ?? "none"));
  const [customer, setCustomer] = useState<CustomerKind>(story?.customer_kind ?? "none");
  const [customerName, setCustomerName] = useState(story?.customer_name ?? "");
  const [logo, setLogo] = useState(story?.customer_logo_path ?? "");
  const [agreed, setAgreed] = useState(story?.customer_agreed ?? false);
  const [author, setAuthor] = useState(story?.author_name ?? STUDIO_NAME);
  const [metaTitle, setMetaTitle] = useState(story?.meta_title ?? "");
  const [metaDesc, setMetaDesc] = useState(story?.meta_description ?? "");
  const [searchVisible, setSearchVisible] = useState(story?.search_visible ?? true);
  const [publishAt, setPublishAt] = useState(toLocalInput(story?.publish_at));

  const status = story?.status ?? "draft";
  const host = siteUrl.replace(/^https?:\/\//, "");
  const blocker = publishBlocker({ customer_kind: customer, customer_agreed: agreed, cover_path: cover || null, cover_alt: coverAlt.trim() }, blocks);
  const canGoLive = !!title.trim() && !blocker;
  const bareHeading = blocks.some((b, i) => b.type === "heading" && (!blocks[i + 1] || blocks[i + 1]!.type === "heading"));
  const quotesSomeone = customer === "none" && blocks.some((b) => b.type === "quote" && b.who.trim());

  const pickCustomer = (c: CustomerKind) => {
    setCustomer(c);
    // Swap the starter labels too, unless someone has already written in them.
    if (glance.every((g) => !g.value.trim())) setGlance(starterGlance(c));
  };

  const checks = [
    { ok: title.trim().length > 0, label: "Title set" },
    { ok: blocks.length > 0, label: "Has content" },
    { ok: !bareHeading, label: bareHeading ? "A heading has nothing under it" : "Every heading has something under it" },
    { ok: !!cover && !!coverAlt.trim(), label: cover ? "Cover picture is described" : "No cover picture yet, so a drawn one shows" },
    { ok: picturesDescribed(blocks), label: "Every picture has alt text" },
    { ok: metaTitle.length > 0 && metaTitle.length <= 60, label: "Search title is 1–60 characters" },
    { ok: metaDesc.length >= 70 && metaDesc.length <= 160, label: "Search description is 70–160 characters" },
    customer === "none"
      ? { ok: !quotesSomeone, label: quotesSomeone ? "Someone is quoted by name. If they’re a customer, say so under Customer" : "Not about a customer" }
      : { ok: agreed, label: agreed ? "Customer has agreed in writing" : "Customer’s written agreement is still needed" },
  ];

  return (
    <form onSubmit={action}>
      {story ? <input type="hidden" name="id" value={story.id} /> : null}
      <input type="hidden" name="blocks" value={JSON.stringify(blocks)} />
      <input type="hidden" name="glance" value={JSON.stringify(kind === "case-study" ? glance : [])} />
      <input type="hidden" name="cover_path" value={cover} />
      <input type="hidden" name="customer_logo_path" value={customer === "named" ? logo : ""} />
      <input type="hidden" name="publish_at" value={publishAt ? new Date(publishAt).toISOString() : ""} />

      <div className="a-top">
        <div className="a-row">
          <h1>{story ? "Edit story" : "New story"}</h1>
          <StatusPill status={status} />
          {story ? <span style={{ fontSize: 12, color: "var(--a-muted)" }}>Version {story.version}</span> : null}
        </div>
        <div className="a-row">
          {story ? (
            <Link href={`/admin/stories/${story.id}/preview`} className="a-btn" target="_blank">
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
                <button className="a-btn primary" name="intent" value="publish" disabled={pending || !canGoLive}>
                  Publish
                </button>
              )}
            </>
          ) : null}
        </div>
      </div>

      <div className="a-layout">
        <fieldset className="main" disabled={!canEdit} style={bare}>
          <Result state={state} onDiscard={discard} />

          <fieldset style={bare}>
            <legend className="a-label" style={{ marginBottom: 8 }}>
              Story type
            </legend>
            <div className="a-choices">
              {STORY_KINDS.map(([k, label, , hint]) => (
                <label key={k} className="a-choice">
                  <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
                  <strong>{label}</strong>
                  <span>{hint}</span>
                </label>
              ))}
            </div>
          </fieldset>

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
            <textarea id="standfirst" name="standfirst" className="a-textarea" defaultValue={story?.standfirst} maxLength={400} rows={2} />
          </div>

          <section className="a-panel" style={column} aria-labelledby="cover-h">
            <h2 id="cover-h" style={heading}>
              Cover picture
            </h2>
            <UploadPicture path={cover} onPath={setCover} supabaseUrl={supabaseUrl} upload={uploadStoryImage} noun="picture" />
            {cover ? (
              <button type="button" className="a-btn sm danger" style={{ alignSelf: "flex-start" }} onClick={() => setCover("")}>
                Remove picture
              </button>
            ) : null}
            <div className="a-field">
              <label htmlFor="cover_alt">Describe the picture</label>
              <input id="cover_alt" name="cover_alt" className="a-input" value={coverAlt} onChange={(e) => setCoverAlt(e.target.value)} maxLength={200} />
            </div>
            <span className="a-help">Wide pictures work best (at least 1600 pixels). It’s also used when the story is shared. Without one, the story gets a drawn night sky.</span>
          </section>

          {kind === "case-study" ? (
            <section className="a-panel" style={column} aria-labelledby="glance-h">
              <h2 id="glance-h" style={heading}>
                At a glance
              </h2>
              <div className="a-two">
                {glance.map((g, i) => (
                  <div key={i} className="a-field">
                    <input aria-label={`Label ${i + 1}`} className="a-input" value={g.label} onChange={(e) => setGlance((all) => all.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} maxLength={40} style={{ fontWeight: 600 }} />
                    <textarea aria-label={g.label || `Line ${i + 1}`} className="a-textarea" value={g.value} onChange={(e) => setGlance((all) => all.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} maxLength={200} rows={2} style={{ minHeight: 64 }} />
                  </div>
                ))}
              </div>
              <span className="a-help">Shown under the cover. You can reword the labels; a line left empty isn’t shown.</span>
            </section>
          ) : null}

          {allBlocks.length === 0 && canEdit ? (
            <div className="a-panel a-row" style={{ justifyContent: "space-between" }}>
              <span style={{ color: "var(--a-ink2)" }}>Start from an outline, or add blocks one at a time.</span>
              <button type="button" className="a-btn" onClick={() => setItems(toItems(outline(kind, customer)))}>
                Use the {kind === "case-study" ? (customer === "none" ? "case study" : "customer case study") : kind === "build" ? "behind the build" : "studio note"} outline
              </button>
            </div>
          ) : null}
          <BlockListEditor
            items={items}
            setItems={setItems}
            supabaseUrl={supabaseUrl}
            upload={uploadStoryImage}
            label="Story content"
            help="Stories are built from these blocks only, so every one matches the house layout. In text, use **bold**, *italic* and [link text](https://…). Empty blocks are left out when you save."
            types={STORY_BLOCKS}
          />
        </fieldset>

        <fieldset className="aside" disabled={!canEdit} style={bare}>
          <Checks checks={checks} />

          <section className="a-panel" style={column} aria-labelledby="customer-h">
            <h2 id="customer-h" style={heading}>
              Customer
            </h2>
            <fieldset style={bare}>
              <legend className="sr-only">Who is this story about?</legend>
              <div className="a-choices stacked">
                {CUSTOMERS.map(([k, label, hint]) => (
                  <label key={k} className="a-choice">
                    <input type="radio" name="customer_kind" value={k} checked={customer === k} onChange={() => pickCustomer(k)} className="sr-only" />
                    <strong>{label}</strong>
                    <span>{hint}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            {customer === "named" ? (
              <>
                <div className="a-field">
                  <label htmlFor="customer_name">Name</label>
                  <input id="customer_name" name="customer_name" className="a-input" value={customerName} onChange={(e) => setCustomerName(e.target.value)} maxLength={80} required />
                </div>
                <div className="a-field">
                  <label htmlFor="customer_url">Website (optional)</label>
                  <input id="customer_url" name="customer_url" type="url" className="a-input mono" defaultValue={story?.customer_url ?? ""} maxLength={500} placeholder="https://" />
                </div>
                <div className="a-field">
                  <span className="a-label">Logo or photo (optional)</span>
                  <UploadPicture path={logo} onPath={setLogo} supabaseUrl={supabaseUrl} upload={uploadStoryImage} noun="logo" height={56} />
                  {logo ? (
                    <button type="button" className="a-btn sm danger" style={{ alignSelf: "flex-start" }} onClick={() => setLogo("")}>
                      Remove logo
                    </button>
                  ) : null}
                </div>
              </>
            ) : null}
            {customer !== "none" ? (
              <>
                <div className="a-field">
                  <label htmlFor="customer_about">{customer === "named" ? "About them (optional)" : "Describe them without naming them"}</label>
                  <input id="customer_about" name="customer_about" className="a-input" defaultValue={story?.customer_about} maxLength={120} placeholder="e.g. A café with 12 staff" />
                </div>
                <div className="a-notice" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <span>
                    {customer === "named" ? "You can’t publish until they’ve agreed in writing to their name, words and pictures being used." : "You can’t publish until they’ve agreed in writing to their story being told. Check that the text and pictures don’t give them away."}
                  </span>
                  <label className="a-check" style={{ color: "var(--a-ink)" }}>
                    <input type="checkbox" name="customer_agreed" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                    They’ve agreed in writing
                  </label>
                  <div className="a-field">
                    <label htmlFor="customer_agreed_note">How they agreed (only staff see this)</label>
                    <input id="customer_agreed_note" name="customer_agreed_note" className="a-input" defaultValue={story?.customer_agreed_note} maxLength={200} placeholder="e.g. Email from the owner, 5 January" />
                  </div>
                </div>
              </>
            ) : null}
            <span className="a-help">Confirming or withdrawing their agreement is written to the Audit log.</span>
          </section>

          <section className="a-panel" style={column} aria-labelledby="place-h">
            <h2 id="place-h" style={heading}>
              Placement
            </h2>
            <div className="a-field">
              <label htmlFor="product_id">About an app (optional)</label>
              <select id="product_id" name="product_id" className="a-select" defaultValue={story?.product_id ?? ""}>
                <option value="">None, it’s about the studio</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <span className="a-help">Adds a link to the app at the end of the story, in the app’s own colour.</span>
            </div>
            <div className="a-field">
              <label htmlFor="slug">Address</label>
              <div className="a-row" style={{ flexWrap: "nowrap", gap: 0, border: "1px solid var(--a-line2)", borderRadius: 8, background: "var(--a-panel)" }}>
                <span className="mono" style={{ padding: "0 0 0 10px", fontSize: 12, color: "var(--a-faint)", whiteSpace: "nowrap" }}>
                  /stories/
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
              {status === "published" && slug !== story?.slug ? <span className="a-help" style={{ color: "var(--a-warn)" }}>This story is live. Changing its address breaks links people already have.</span> : null}
            </div>
            <label className="a-check">
              <input type="checkbox" name="is_lead" defaultChecked={story?.is_lead ?? false} />
              Lead story at the top of the page
            </label>
            <label className="a-check">
              <input type="checkbox" name="show_on_landing" defaultChecked={story?.show_on_landing ?? true} />
              Can show on the landing page
            </label>
            <span className="a-help">If several are marked as lead, the newest wins. The landing page shows the three newest.</span>
          </section>

          <section className="a-panel" style={column} aria-labelledby="search-h">
            <h2 id="search-h" style={heading}>
              Search and sharing
            </h2>
            <label className="a-check">
              <input type="checkbox" name="search_visible" checked={searchVisible} onChange={(e) => setSearchVisible(e.target.checked)} />
              Show in search engines
            </label>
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
            <span className="a-help">
              Publishes to {host}/stories/{slug || "…"}
            </span>
          </section>

          <section className="a-panel" style={column} aria-labelledby="publish-h">
            <h2 id="publish-h" style={heading}>
              Publishing
            </h2>
            <div className="a-field">
              <label htmlFor="author_name">Byline</label>
              <input id="author_name" name="author_name" className="a-input" value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={80} placeholder={STUDIO_NAME} />
              <div className="a-row">
                {[STUDIO_NAME, myName]
                  .filter((n, i, all) => n && n !== author && all.indexOf(n) === i)
                  .map((n) => (
                    <button key={n} type="button" className="a-btn sm" onClick={() => setAuthor(n)}>
                      Use “{n}”
                    </button>
                  ))}
              </div>
              <span className="a-help">Signed by the studio unless you change it. Any name works.</span>
            </div>
            <div className="a-field">
              <label htmlFor="when">Publish on (optional)</label>
              <input id="when" type="datetime-local" className="a-input" value={publishAt} onChange={(e) => setPublishAt(e.target.value)} style={{ colorScheme: "dark" }} />
            </div>
            {canEdit ? (
              <div className="a-row">
                <button className="a-btn sm" name="intent" value="schedule" disabled={pending || !publishAt || !canGoLive}>
                  Schedule
                </button>
                {story && status !== "archived" ? (
                  <button className="a-btn sm danger" name="intent" value="archive" disabled={pending}>
                    Archive
                  </button>
                ) : null}
              </div>
            ) : null}
          </section>
        </fieldset>
      </div>
    </form>
  );
}
