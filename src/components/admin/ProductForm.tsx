"use client";

import { useState } from "react";
import { useKeptForm } from "@/components/admin/useKeptForm";
import { saveProduct, uploadProductImage } from "@/app/admin/(app)/products/actions";
import { BUILTIN_DEMOS } from "@/components/demos/catalog";
import { BUILTIN_LOGOS } from "@/lib/content/logos";
import { FILTER_GROUPS, logoSrc, type Product } from "@/lib/content/types";
import { Result } from "./ui";
import { toWebpSquare } from "./webp";

const DEFAULTS: Partial<Product> = {
  headline_style: "serif",
  cta_label: "Open",
  accent_dark: "#F0A684",
  accent_light: "#A04A2A",
  button_dark: "#F8F0E1",
  button_light: "#1F1D1A",
  status: "draft",
  sort_order: 10,
  highlights: [],
  section: "apps",
  filter_group: "work",
  status_label: "New",
  logo_path: null,
  logo_tile: null,
  demo_kind: "none",
  demo_key: null,
  demo_copy: {},
};

const STATUS_LABELS = ["Live", "New", "Invite only", "Coming soon", "Open source", "Run your own", "Private bot", "Personal site"];

export function ProductForm({ product, canEdit, supabaseUrl }: { product?: Product; canEdit: boolean; supabaseUrl: string }) {
  const p = { ...DEFAULTS, ...product } as Product;
  const [state, action, pending, discard] = useKeptForm(saveProduct, {});
  const [logo, setLogo] = useState(p.logo_path ?? "");
  const [tile, setTile] = useState(p.logo_tile ?? "");
  const [demoKind, setDemoKind] = useState(p.demo_kind);
  const [busy, setBusy] = useState(false);
  const [uploadErr, setUploadErr] = useState<string | null>(null);
  const preview = logoSrc(logo || null, supabaseUrl);
  const onLogo = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    setUploadErr(null);
    try {
      const fd = new FormData();
      fd.set("folder", "products");
      fd.set("file", await toWebpSquare(f, 512));
      const res = await uploadProductImage({}, fd);
      if (res.path) setLogo(res.path);
      else setUploadErr(res.error ?? "Upload failed.");
    } catch {
      setUploadErr("That image couldn't be read. Use a PNG, JPG or WebP.");
    } finally {
      setBusy(false);
    }
  };
  const hl = [0, 1, 2].map((i) => p.highlights?.[i] ?? { label: "", value: "" });
  return (
    <form onSubmit={action} className="a-panel" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <fieldset disabled={!canEdit} style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 16 }}>
        {product ? <input type="hidden" name="id" value={product.id} /> : null}
        <Result state={state} onDiscard={discard} />
        <div className="a-two">
          <div className="a-field">
            <label htmlFor="name">Name</label>
            <input id="name" name="name" className="a-input" defaultValue={p.name} required maxLength={60} />
          </div>
          <div className="a-field">
            <label htmlFor="slug">Short name (in links)</label>
            <input id="slug" name="slug" className="a-input mono" defaultValue={p.slug} required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={60} />
          </div>
          <div className="a-field">
            <label htmlFor="kind">What it is</label>
            <input id="kind" name="kind" className="a-input" defaultValue={p.kind} maxLength={80} placeholder="e.g. Split the bill, item by item" />
          </div>
          <div className="a-field">
            <label htmlFor="status">Status</label>
            <select id="status" name="status" className="a-select" defaultValue={p.status}>
              <option value="draft">Draft — not on the site</option>
              <option value="live">Live — on the landing page</option>
              <option value="hidden">Hidden</option>
            </select>
          </div>
          <div className="a-field">
            <label htmlFor="headline">Headline</label>
            <input id="headline" name="headline" className="a-input" defaultValue={p.headline} maxLength={120} />
          </div>
          <div className="a-field">
            <label htmlFor="headline_em">Headline, coloured part</label>
            <input id="headline_em" name="headline_em" className="a-input" defaultValue={p.headline_em} maxLength={120} />
          </div>
          <div className="a-field">
            <label htmlFor="headline_style">Headline style</label>
            <select id="headline_style" name="headline_style" className="a-select" defaultValue={p.headline_style}>
              <option value="serif">Serif (poetic)</option>
              <option value="sans">Bold sans</option>
            </select>
          </div>
          <div className="a-field">
            <label htmlFor="sort_order">Order on the page</label>
            <input id="sort_order" name="sort_order" type="number" min={0} max={999} className="a-input" defaultValue={p.sort_order} />
          </div>
        </div>
        <div className="a-field">
          <label htmlFor="description">Description</label>
          <textarea id="description" name="description" className="a-textarea" defaultValue={p.description} maxLength={400} rows={3} />
        </div>
        <div className="a-field">
          <span className="a-label">Three facts (optional)</span>
          {hl.map((h, i) => (
            <div key={i} className="a-two">
              <input aria-label={`Fact ${i + 1} label`} name={`hl${i}_label`} className="a-input" defaultValue={h.label} maxLength={30} placeholder="Label, e.g. Split" />
              <input aria-label={`Fact ${i + 1} value`} name={`hl${i}_value`} className="a-input" defaultValue={h.value} maxLength={30} placeholder="Value, e.g. By item" />
            </div>
          ))}
        </div>
        <div className="a-two">
          <div className="a-field">
            <label htmlFor="cta_label">Button text</label>
            <input id="cta_label" name="cta_label" className="a-input" defaultValue={p.cta_label} maxLength={40} />
          </div>
          <div className="a-field">
            <label htmlFor="cta_url">Button link</label>
            <input id="cta_url" name="cta_url" type="url" className="a-input mono" defaultValue={p.cta_url ?? ""} placeholder="https://" />
          </div>
          <div className="a-field">
            <label htmlFor="site_url">Product website</label>
            <input id="site_url" name="site_url" type="url" className="a-input mono" defaultValue={p.site_url ?? ""} placeholder="https://" />
          </div>
        </div>
        <fieldset className="a-panel" style={{ display: "flex", flexDirection: "column", gap: 14, background: "transparent" }}>
          <legend className="a-label" style={{ padding: "0 6px" }}>
            Logo and placement
          </legend>
          <input type="hidden" name="logo_path" value={logo} />
          <div className="a-row" style={{ alignItems: "flex-start", gap: 18 }}>
            <div className="a-row" style={{ gap: 8 }}>
              {(["#070A18", "#F6F1E7"] as const).map((bg) => (
                <span key={bg} style={{ width: 84, height: 84, borderRadius: 14, background: bg, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                  {preview ? (
                    // eslint-disable-next-line @next/next/no-img-element -- logo preview
                    <img src={preview} alt={bg === "#070A18" ? "Logo on the dark page" : "Logo on the light page"} width={56} height={56} style={{ borderRadius: 12, background: tile || undefined }} />
                  ) : (
                    <span style={{ color: bg === "#070A18" ? "#ECE8DD" : "#1F1D1A", fontSize: 12 }}>No logo</span>
                  )}
                </span>
              ))}
            </div>
            <div style={{ flex: 1, minWidth: 220, display: "flex", flexDirection: "column", gap: 8 }}>
              <div className="a-field">
                <label htmlFor="logo_pick">Logo</label>
                <select id="logo_pick" className="a-select" value={logo.startsWith("products/") ? "__uploaded" : logo} onChange={(e) => e.target.value !== "__uploaded" && setLogo(e.target.value)}>
                  <option value="">No logo (shows the first letter)</option>
                  {logo.startsWith("products/") ? <option value="__uploaded">Uploaded logo</option> : null}
                  {BUILTIN_LOGOS.map((l) => (
                    <option key={l.path} value={l.path}>
                      Built-in: {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="a-row">
                <label className="a-btn sm">
                  {busy ? "Uploading…" : "Upload a logo"}
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => void onLogo(e.target.files?.[0])} disabled={busy || !canEdit} />
                </label>
              </div>
              <span className="a-help">Square PNG, JPG or WebP, at least 256 × 256. It&apos;s re-saved as WebP in your browser, which also removes location data. SVG isn&apos;t accepted. Built-in logos come from each app&apos;s own repo.</span>
              {uploadErr ? (
                <p className="a-alert err" role="alert">
                  {uploadErr}
                </p>
              ) : null}
            </div>
          </div>
          <div className="a-two">
            <div className="a-field">
              <label htmlFor="logo_tile">Tile behind the logo (optional)</label>
              <input id="logo_tile" name="logo_tile" className="a-input mono" value={tile} onChange={(e) => setTile(e.target.value)} pattern="#[0-9A-Fa-f]{6}" placeholder="#F4F1EC" />
              <span className="a-help">For a dark logo on a see-through background, which would vanish on the night sky.</span>
            </div>
            <div className="a-field">
              <label htmlFor="section">Where it shows</label>
              <select id="section" name="section" className="a-select" defaultValue={p.section}>
                <option value="apps">Apps (full card, with Try it)</option>
                <option value="also">Also from the studio (small link)</option>
              </select>
            </div>
            <div className="a-field">
              <label htmlFor="filter_group">Filter group</label>
              <select id="filter_group" name="filter_group" className="a-select" defaultValue={p.filter_group}>
                {FILTER_GROUPS.map(([g, label]) => (
                  <option key={g} value={g}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="a-field">
              <label htmlFor="status_label">Status label on the card</label>
              <input id="status_label" name="status_label" className="a-input" defaultValue={p.status_label} maxLength={20} list="status-labels" required />
              <datalist id="status-labels">
                {STATUS_LABELS.map((l) => (
                  <option key={l} value={l} />
                ))}
              </datalist>
            </div>
          </div>
        </fieldset>

        <fieldset className="a-panel" style={{ display: "flex", flexDirection: "column", gap: 14, background: "transparent" }}>
          <legend className="a-label" style={{ padding: "0 6px" }}>
            Try it demo
          </legend>
          <div role="radiogroup" aria-label="Kind of demo" className="a-two">
            {(
              [
                ["builtin", "Built-in interactive", "Made in code for this app. Pick one, then reword it below if you like."],
                ["steps", "Step-through, made here", "Up to 6 screens: a picture, a caption and one tap spot each. Add them below the form once saved."],
                ["none", "No demo", "The card shows the Visit button only."],
              ] as const
            ).map(([k, title, help]) => (
              <label key={k} className="a-check" style={{ alignItems: "flex-start", padding: 12, borderRadius: 10, border: `1px solid ${demoKind === k ? "var(--a-amber)" : "var(--a-line2)"}` }}>
                <input type="radio" name="demo_kind" value={k} checked={demoKind === k} onChange={() => setDemoKind(k)} style={{ marginTop: 2 }} />
                <span>
                  <b style={{ color: "var(--a-ink)" }}>{title}</b>
                  <br />
                  <span className="a-help">{help}</span>
                </span>
              </label>
            ))}
          </div>
          {demoKind === "builtin" ? (
            <div className="a-field">
              <label htmlFor="demo_key">Built-in demo</label>
              <select id="demo_key" name="demo_key" className="a-select" defaultValue={p.demo_key ?? ""} required>
                <option value="">Choose…</option>
                {BUILTIN_DEMOS.map((d) => (
                  <option key={d.key} value={d.key}>
                    {d.product} · {d.label}
                  </option>
                ))}
              </select>
              <span className="a-help">A brand-new interactive demo needs a code change (adding one is a small component in the site&apos;s repo). Everything around it is edited here.</span>
            </div>
          ) : (
            <input type="hidden" name="demo_key" value="" />
          )}
          {demoKind !== "none" ? (
            <div className="a-two">
              <div className="a-field">
                <label htmlFor="demo_button">Try it button (optional, up to 40)</label>
                <input id="demo_button" name="demo_button" className="a-input" defaultValue={p.demo_copy.button ?? ""} maxLength={40} placeholder="Try it · Split a receipt" />
              </div>
              <div className="a-field">
                <label htmlFor="demo_title">Panel title (optional, up to 60)</label>
                <input id="demo_title" name="demo_title" className="a-input" defaultValue={p.demo_copy.title ?? ""} maxLength={60} placeholder={`Try ${p.name || "the app"} · …`} />
              </div>
              <div className="a-field">
                <label htmlFor="demo_intro">Intro line (optional, up to 140)</label>
                <input id="demo_intro" name="demo_intro" className="a-input" defaultValue={p.demo_copy.intro ?? ""} maxLength={140} />
              </div>
              <div className="a-field">
                <label htmlFor="demo_cta">Button in the panel (optional, up to 40)</label>
                <input id="demo_cta" name="demo_cta" className="a-input" defaultValue={p.demo_copy.cta ?? ""} maxLength={40} placeholder={p.cta_label} />
              </div>
            </div>
          ) : null}
          <span className="a-help">Leave a box empty to use the demo&apos;s own words. Every demo is labelled “Sample data · nothing is saved or sent”: demos make no network calls and never ask for the camera, microphone or location.</span>
        </fieldset>

        <div className="a-two">
          {(
            [
              ["accent_dark", "Accent, dark mode"],
              ["accent_light", "Accent, light mode"],
              ["button_dark", "Button, dark mode"],
              ["button_light", "Button, light mode"],
            ] as const
          ).map(([k, label]) => (
            <div key={k} className="a-field">
              <label htmlFor={k}>{label}</label>
              <div className="a-row" style={{ flexWrap: "nowrap" }}>
                <input aria-hidden="true" tabIndex={-1} type="color" defaultValue={p[k]} onChange={(e) => ((document.getElementById(k) as HTMLInputElement).value = e.target.value.toUpperCase())} style={{ width: 40, height: 40, padding: 0, border: 0, background: "none" }} />
                <input id={k} name={k} className="a-input mono" defaultValue={p[k]} pattern="#[0-9A-Fa-f]{6}" required />
              </div>
            </div>
          ))}
        </div>
        <div className="a-row" style={{ justifyContent: "flex-end" }}>
          <button className="a-btn primary" disabled={pending}>
            {pending ? "Saving…" : product ? "Save product" : "Create product"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
