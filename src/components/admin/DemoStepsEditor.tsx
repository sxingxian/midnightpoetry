"use client";

import { useState } from "react";
import { useKeptForm } from "@/components/admin/useKeptForm";
import { SavedVersion } from "@/components/admin/SavedVersion";
import { deleteDemoStep, saveDemoStep, uploadProductImage } from "@/app/admin/(app)/products/actions";
import type { DemoStep } from "@/lib/content/types";
import { Result } from "./ui";
import { toWebpFit } from "./webp";

/** One screen of a step-through demo: picture, description, caption and an optional tap spot. */
function StepForm({ step, productId, position, canEdit, supabaseUrl }: { step?: DemoStep; productId: string; position: number; canEdit: boolean; supabaseUrl: string }) {
  const [state, save, saving, discard] = useKeptForm(saveDemoStep, {});
  const [delState, del, deleting] = useKeptForm(deleteDemoStep, {});
  const [image, setImage] = useState(step?.image_path ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const onFile = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    setErr(null);
    try {
      const fd = new FormData();
      fd.set("folder", "demos");
      fd.set("file", await toWebpFit(f, 1600));
      const res = await uploadProductImage({}, fd);
      if (res.path) setImage(res.path);
      else setErr(res.error ?? "Upload failed.");
    } catch {
      setErr("That image couldn't be read. Use a PNG, JPG or WebP.");
    } finally {
      setBusy(false);
    }
  };
  const id = step?.id ?? `new-${position}`;
  return (
    <li className="a-panel" style={{ display: "flex", flexDirection: "column", gap: 10, background: "transparent" }}>
      <form onSubmit={save} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {step ? <input type="hidden" name="id" value={step.id} /> : null}
        <input type="hidden" name="product_id" value={productId} />
        <input type="hidden" name="image_path" value={image} />
        <fieldset disabled={!canEdit} style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="a-row" style={{ alignItems: "flex-start" }}>
            {image ? (
              // eslint-disable-next-line @next/next/no-img-element -- uploaded preview
              <img src={`${supabaseUrl}/storage/v1/object/public/media/${image}`} alt="" width={140} style={{ borderRadius: 8, height: "auto" }} />
            ) : (
              <span style={{ width: 140, aspectRatio: "16 / 10", borderRadius: 8, background: "rgba(236,232,221,.06)", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 12, color: "var(--a-faint)" }}>No picture</span>
            )}
            <div style={{ flex: 1, minWidth: 200, display: "flex", flexDirection: "column", gap: 8 }}>
              <div className="a-row">
                <label className="a-field" style={{ width: 90 }}>
                  <span className="a-label">Screen</span>
                  <input name="position" type="number" min={1} max={6} className="a-input" defaultValue={step?.position ?? position} required aria-label={`Screen number for ${id}`} />
                </label>
                <label className="a-btn sm" style={{ alignSelf: "flex-end" }}>
                  {busy ? "Uploading…" : image ? "Replace picture" : "Upload picture"}
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} disabled={busy} />
                </label>
              </div>
              <label className="a-field">
                <span className="a-label">Picture description (required, read out to people who can&apos;t see it)</span>
                <input name="alt" className="a-input" defaultValue={step?.alt} maxLength={200} required />
              </label>
              <label className="a-field">
                <span className="a-label">Caption (up to 140)</span>
                <input name="caption" className="a-input" defaultValue={step?.caption} maxLength={140} />
              </label>
              <div className="a-row">
                <label className="a-field" style={{ width: 110 }}>
                  <span className="a-label">Tap spot, across %</span>
                  <input name="tap_x" type="number" min={0} max={100} className="a-input" defaultValue={step?.tap_x ?? ""} />
                </label>
                <label className="a-field" style={{ width: 110 }}>
                  <span className="a-label">Tap spot, down %</span>
                  <input name="tap_y" type="number" min={0} max={100} className="a-input" defaultValue={step?.tap_y ?? ""} />
                </label>
                <label className="a-field" style={{ flex: 1, minWidth: 140 }}>
                  <span className="a-label">Tap spot label (up to 40)</span>
                  <input name="tap_label" className="a-input" defaultValue={step?.tap_label} maxLength={40} placeholder="Tap" />
                </label>
              </div>
            </div>
          </div>
          {err ? (
            <p className="a-alert err" role="alert">
              {err}
            </p>
          ) : null}
          {canEdit ? (
            <div className="a-row">
              <button className="a-btn sm primary" disabled={saving || busy}>
                {step ? "Save screen" : "Add screen"}
              </button>
            </div>
          ) : null}
        </fieldset>
      </form>
      {step && canEdit ? (
        <form onSubmit={del}>
          <input type="hidden" name="id" value={step.id} />
          <button className="a-btn sm danger" disabled={deleting}>
            Remove screen
          </button>
        </form>
      ) : null}
      <Result state={state.error || state.ok ? state : delState} onDiscard={state.error ? discard : undefined} />
    </li>
  );
}

export function DemoStepsEditor({ productId, steps, canEdit, supabaseUrl, active }: { productId: string; steps: DemoStep[]; canEdit: boolean; supabaseUrl: string; active: boolean }) {
  const next = steps.length ? Math.max(...steps.map((s) => s.position)) + 1 : 1;
  return (
    <section className="a-panel" aria-labelledby="steps-h" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <h2 id="steps-h" style={{ margin: 0, fontSize: 14 }}>
        Step-through demo screens
      </h2>
      <p className="a-help" style={{ margin: 0 }}>
        {active ? "These show in the Try it panel, in order." : "Used when the product's Try it demo is set to “Step-through, made here”."} Pictures are re-saved as WebP in your browser (no SVG). The tap spot is a button placed on the picture; tapping it moves to the next screen.
      </p>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>
        {steps.map((s) => (
          <SavedVersion key={s.id} version={`${s.position}|${s.image_path}|${s.alt}|${s.caption}|${s.tap_x}|${s.tap_y}|${s.tap_label}`}>
            <StepForm step={s} productId={productId} position={s.position} canEdit={canEdit} supabaseUrl={supabaseUrl} />
          </SavedVersion>
        ))}
        {canEdit && next <= 6 ? <StepForm key={`new-${next}`} productId={productId} position={next} canEdit={canEdit} supabaseUrl={supabaseUrl} /> : null}
      </ul>
    </section>
  );
}
