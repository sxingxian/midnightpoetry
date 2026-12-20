"use client";

import { useState } from "react";

const LOOKS = {
  "Soft film": "sepia(.18) saturate(1.15) contrast(.92) brightness(1.06)",
  Clean: "saturate(1.25) contrast(1.1) brightness(1.03)",
  Moody: "contrast(1.18) brightness(.82) saturate(.75) hue-rotate(-8deg)",
} as const;
type Look = keyof typeof LOOKS;

function Scene() {
  return (
    <svg viewBox="0 0 300 200" preserveAspectRatio="xMidYMid slice" style={{ width: "100%", height: "100%", display: "block" }} aria-hidden="true">
      <defs>
        <linearGradient id="zs" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8b9bb0" />
          <stop offset="1" stopColor="#c9b9a6" />
        </linearGradient>
      </defs>
      <rect width="300" height="200" fill="url(#zs)" />
      <circle cx="215" cy="78" r="22" fill="#e9dcc4" />
      <path d="M0 120 L60 80 L110 115 L170 70 L240 118 L300 95 L300 200 L0 200 Z" fill="#6f7a73" />
      <path d="M0 150 L80 125 L150 150 L230 128 L300 148 L300 200 L0 200 Z" fill="#59625c" />
      <rect y="160" width="300" height="40" fill="#7c8a94" />
      <path d="M0 168 H300 M0 178 H300" stroke="#9aa7ae" strokeOpacity=".5" />
    </svg>
  );
}

export default function ZephyrGrade() {
  const [look, setLook] = useState<Look>("Soft film");
  const [split, setSplit] = useState(50);
  const [code, setCode] = useState<string | null>(null);

  return (
    <>
      <div className="zephyr-photo" role="img" aria-label={`Sample photo: before on the left, ${look} on the right`}>
        <div className="layer">
          <Scene />
        </div>
        <div className="layer" style={{ filter: LOOKS[look], clipPath: `inset(0 0 0 ${split}%)` }}>
          <Scene />
        </div>
        <span className="line" style={{ left: `calc(${split}% - 1px)` }} aria-hidden="true" />
        <span className="demo-mono" style={{ position: "absolute", left: 10, top: 10, fontSize: 11, color: "#fff", textShadow: "0 1px 4px #000" }} aria-hidden="true">
          BEFORE
        </span>
        <span className="demo-mono" style={{ position: "absolute", right: 10, top: 10, fontSize: 11, color: "#fff", textShadow: "0 1px 4px #000" }} aria-hidden="true">
          {look.toUpperCase()}
        </span>
      </div>
      <label className="demo-field">
        Compare
        <input className="demo-range" type="range" min={0} max={100} value={split} onChange={(e) => setSplit(Number(e.target.value))} />
      </label>
      <div className="demo-row" role="group" aria-label="Look">
        {(Object.keys(LOOKS) as Look[]).map((l) => (
          <button key={l} type="button" className="demo-btn" aria-pressed={look === l} onClick={() => setLook(l)}>
            {l}
          </button>
        ))}
      </div>
      <div className="demo-row">
        <button
          type="button"
          className="demo-btn solid"
          onClick={() => {
            const n = new Uint32Array(1);
            crypto.getRandomValues(n);
            setCode(String(n[0]! % 1_000_000).padStart(6, "0"));
          }}
        >
          Share with the client
        </button>
        {code ? (
          <span className="demo-note" role="status">
            Gallery ready. Your client opens it with <b className="demo-mono">{`${code.slice(0, 3)} ${code.slice(3)}`}</b>. (Demo only: no gallery was made.)
          </span>
        ) : null}
      </div>
    </>
  );
}
