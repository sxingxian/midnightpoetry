"use client";

import { useState } from "react";

export type ShelfStep = { src: string; alt: string; caption: string; tapX: number | null; tapY: number | null; tapLabel: string };

/** A step-through demo made in the admin: one screen at a time, with an optional spot to tap. */
export default function StepsDemo({ steps }: { steps: ShelfStep[] }) {
  const [i, setI] = useState(0);
  if (!steps.length) return <p className="demo-note">This demo has no screens yet.</p>;
  const s = steps[Math.min(i, steps.length - 1)]!;
  const last = i >= steps.length - 1;
  const next = () => setI(last ? 0 : i + 1);
  return (
    <>
      <div className="steps-screen">
        {/* eslint-disable-next-line @next/next/no-img-element -- uploaded screens come from storage at their own size */}
        <img src={s.src} alt={s.alt} />
        {s.tapX !== null && s.tapY !== null ? (
          <button type="button" className="steps-tap" style={{ left: `${s.tapX}%`, top: `${s.tapY}%` }} onClick={next}>
            {s.tapLabel || "Tap"}
          </button>
        ) : null}
      </div>
      <p className="demo-note" aria-live="polite">
        <span className="demo-mono" style={{ color: "var(--muted)" }}>
          {i + 1}/{steps.length}
        </span>{" "}
        {s.caption}
      </p>
      <div className="demo-row">
        <button type="button" className="demo-btn" disabled={i === 0} onClick={() => setI(i - 1)}>
          Back
        </button>
        <button type="button" className="demo-btn solid" onClick={next}>
          {last ? "Start again" : "Next"}
        </button>
      </div>
    </>
  );
}
