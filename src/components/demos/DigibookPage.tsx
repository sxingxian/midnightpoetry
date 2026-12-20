"use client";

import { useEffect, useState } from "react";
import { useReducedMotion } from "./useReducedMotion";

const SENTENCES = [
  "The lighthouse keeper wrote every evening, whether or not anything had happened.",
  "Most nights it was only the weather: the wind's direction, the height of the swell, the colour of the last light on the water.",
  "Years later his daughter found the notebooks stacked in the store room, and read them in order, one evening at a time.",
  "By the end she knew the sea the way he had, as a long conversation that never quite finished.",
];
const THEMES = {
  Paper: { bg: "#FAFAF7", fg: "#14151B", mark: "rgba(255,85,51,.22)" },
  Sepia: { bg: "#F3E7CF", fg: "#3B2A17", mark: "rgba(184,56,28,.2)" },
  Night: { bg: "#14151B", fg: "#E8E4DA", mark: "rgba(255,122,92,.28)" },
} as const;
type Theme = keyof typeof THEMES;

export default function DigibookPage() {
  const [theme, setTheme] = useState<Theme>("Paper");
  const [size, setSize] = useState(19);
  const [reading, setReading] = useState(false);
  const [at, setAt] = useState(-1);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!reading) return;
    const id = setInterval(() => setAt((i) => (i + 1 >= SENTENCES.length ? (setReading(false), i) : i + 1)), reduced ? 4000 : 2600);
    return () => clearInterval(id);
  }, [reading, reduced]);

  const th = THEMES[theme];
  return (
    <>
      <div style={{ background: th.bg, color: th.fg, borderRadius: 16, padding: "22px 24px", fontFamily: "var(--font-serif)", fontSize: size, lineHeight: 1.55, minHeight: 220 }}>
        <p style={{ margin: "0 0 10px", fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.12em", opacity: 0.7 }}>CHAPTER 3 · 41%</p>
        <p style={{ margin: 0 }} aria-live="polite">
          {SENTENCES.map((s, i) => (
            <span key={i} style={{ background: i === at ? th.mark : "transparent", borderRadius: 4, transition: "background-color 300ms var(--ease-out)" }}>
              {s}{" "}
            </span>
          ))}
        </p>
      </div>
      <div className="demo-row" role="group" aria-label="Page colour">
        {(Object.keys(THEMES) as Theme[]).map((t) => (
          <button key={t} type="button" className="demo-btn" aria-pressed={theme === t} onClick={() => setTheme(t)}>
            {t}
          </button>
        ))}
        <button type="button" className="demo-btn" aria-label="Smaller text" onClick={() => setSize(Math.max(15, size - 2))}>
          A−
        </button>
        <button type="button" className="demo-btn" aria-label="Bigger text" onClick={() => setSize(Math.min(27, size + 2))}>
          A+
        </button>
      </div>
      <div className="demo-row">
        <button
          type="button"
          className="demo-btn solid"
          onClick={() => {
            if (!reading && at >= SENTENCES.length - 1) setAt(-1);
            setReading(!reading);
            if (!reading && at < 0) setAt(0);
          }}
        >
          {reading ? "Pause read-along" : "Start read-along"}
        </button>
        <span className="demo-note">In the app, digibook reads DRM-free books aloud. Here the sentence lights up, without sound.</span>
      </div>
    </>
  );
}
