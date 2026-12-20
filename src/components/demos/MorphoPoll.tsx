"use client";

import { useEffect, useState } from "react";
import { useReducedMotion } from "./useReducedMotion";

type App = "Telegram" | "Discord" | "Slack";
const APPS: App[] = ["Telegram", "Discord", "Slack"];
// Votes that "arrive" after sending: [app, choice index].
const ARRIVALS: [App, number][] = [
  ["Telegram", 0], ["Slack", 1], ["Discord", 0], ["Telegram", 0], ["Telegram", 1], ["Discord", 2], ["Slack", 0], ["Telegram", 0], ["Discord", 0], ["Slack", 1], ["Telegram", 2], ["Discord", 0],
];

export default function MorphoPoll() {
  const [q, setQ] = useState("Friday dinner: where?");
  const [opts, setOpts] = useState(["Ramen", "Tacos", "Pizza"]);
  const [tab, setTab] = useState<App>("Telegram");
  const [sent, setSent] = useState(0); // how many arrivals have come in; -1 = not sent
  const reduced = useReducedMotion();
  const started = sent > 0;

  useEffect(() => {
    if (!started || sent >= ARRIVALS.length) return;
    const t = setTimeout(() => setSent(reduced ? ARRIVALS.length : sent + 1), 450);
    return () => clearTimeout(t);
  }, [sent, started, reduced]);

  const shown = ARRIVALS.slice(0, sent);
  const tally = opts.map((_, i) => shown.filter(([, c]) => c === i).length);
  const total = shown.length || 1;

  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))", gap: 10 }}>
        <label className="demo-field" style={{ gridColumn: "1 / -1" }}>
          Question
          <input value={q} maxLength={80} onChange={(e) => setQ(e.target.value)} disabled={started} />
        </label>
        {opts.map((o, i) => (
          <label key={i} className="demo-field">
            Choice {i + 1}
            <input value={o} maxLength={24} onChange={(e) => setOpts(opts.map((x, k) => (k === i ? e.target.value : x)))} disabled={started} />
          </label>
        ))}
      </div>
      <div className="demo-row" role="group" aria-label="Preview in">
        {APPS.map((a) => (
          <button key={a} type="button" className="demo-btn" aria-pressed={tab === a} onClick={() => setTab(a)}>
            {a}
          </button>
        ))}
      </div>
      <div className="demo-card" style={{ fontSize: 14, display: "flex", flexDirection: "column", gap: 8, borderRadius: tab === "Telegram" ? 18 : 8, borderLeft: tab === "Slack" ? "4px solid var(--pa)" : undefined }}>
        <b>{q}</b>
        {tab === "Telegram" ? <span style={{ color: "var(--muted)", fontSize: 12 }}>Poll · tap to vote</span> : null}
        {opts.map((o, i) => (
          <div key={i} style={tab === "Telegram" ? { padding: "8px 10px", borderRadius: 10, border: "1px solid var(--line-2)" } : tab === "Discord" ? { padding: "6px 10px", borderRadius: 6, background: "var(--chip)" } : { display: "flex", justifyContent: "space-between" }}>
            {tab === "Slack" ? (
              <>
                <span>{o}</span>
                <span className="demo-btn" style={{ minHeight: 30, padding: "0 10px" }} aria-hidden="true">
                  Vote
                </span>
              </>
            ) : tab === "Discord" ? (
              `${i + 1}. ${o}`
            ) : (
              o
            )}
          </div>
        ))}
      </div>
      {started ? (
        <div className="demo-card" aria-live="polite" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <b>
            One tally: {shown.length} {shown.length === 1 ? "vote" : "votes"} from {new Set(shown.map(([a]) => a)).size} apps
          </b>
          {opts.map((o, i) => (
            <div key={i}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
                <span>{o}</span>
                <span className="demo-mono">{tally[i]}</span>
              </div>
              <div className="demo-bar">
                <span style={{ width: `${(tally[i]! / total) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <button type="button" className="demo-btn solid" style={{ alignSelf: "flex-start" }} onClick={() => setSent(1)} disabled={!q.trim() || opts.some((o) => !o.trim())}>
          Send to all three
        </button>
      )}
    </>
  );
}
