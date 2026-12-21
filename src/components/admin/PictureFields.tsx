"use client";

import { useState } from "react";
import type { ActionResult } from "@/lib/admin/result";
import { toWebpFit } from "./webp";

export type Picture = { path: string; alt: string; caption: string };
export type Upload = (prev: ActionResult, form: FormData) => Promise<ActionResult>;

/** Upload button with a preview. The file is re-saved as WebP in the browser, which drops location data. */
export function UploadPicture({ path, onPath, supabaseUrl, upload, noun = "image", height = 180 }: { path: string; onPath: (path: string) => void; supabaseUrl: string; upload: Upload; noun?: string; height?: number }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setErr(null);
    try {
      const fd = new FormData();
      fd.set("file", await toWebpFit(file));
      const res = await upload({}, fd);
      if (res.error || !res.path) setErr(res.error ?? "Upload failed.");
      else onPath(res.path);
    } catch {
      setErr("That image couldn't be read. Try a PNG or JPG.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {path ? (
        // eslint-disable-next-line @next/next/no-img-element -- preview of the uploaded image
        <img src={`${supabaseUrl}/storage/v1/object/public/media/${path}`} alt="" style={{ maxHeight: height, width: "auto", borderRadius: 8, alignSelf: "flex-start" }} />
      ) : null}
      <label className="a-btn sm a-upload" style={{ alignSelf: "flex-start" }}>
        {busy ? "Uploading…" : path ? `Replace ${noun}` : `Upload ${noun}`}
        <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} disabled={busy} />
      </label>
      {err ? (
        <p className="a-alert err" role="alert">
          {err}
        </p>
      ) : null}
    </>
  );
}

export function PictureFields({ picture: p, onChange, supabaseUrl, upload }: { picture: Picture; onChange: (p: Partial<Picture>) => void; supabaseUrl: string; upload: Upload }) {
  return (
    <>
      <UploadPicture path={p.path} onPath={(path) => onChange({ path })} supabaseUrl={supabaseUrl} upload={upload} />
      <input aria-label="Alt text (describe the image)" className="a-input" value={p.alt} onChange={(e) => onChange({ alt: e.target.value })} maxLength={200} placeholder="Alt text — describe the image for screen readers" />
      <input aria-label="Caption" className="a-input" value={p.caption} onChange={(e) => onChange({ caption: e.target.value })} maxLength={200} placeholder="Caption (optional)" />
    </>
  );
}
