"use client";

import { useEffect, useState } from "react";
import { useReducedMotion } from "./useReducedMotion";

const STEPS = [
  ["08:00", "Strategist", "This week: grow the Threads audience for a budgeting app."],
  ["09:10", "Researcher", "Found 4 trends worth riding, with links."],
  ["11:30", "Copywriter", "Wrote 3 drafts in your voice."],
  ["12:05", "Editor", "Picked the best one and checked every claim."],
];
const DRAFT = "Your trip, your currency, your rules. Track every coffee in any currency and settle up with fewer transfers. Free to start.";

export default function ZorixDay() {
  const [shown, setShown] = useState(0);
  const [decision, setDecision] = useState<"" | "edit" | "approved" | "rejected">("");
  const [text, setText] = useState(DRAFT);
  const reduced = useReducedMotion();
  const playing = shown > 0 && shown <= STEPS.length;

  useEffect(() => {
    if (!playing || shown > STEPS.length) return;
    const t = setTimeout(() => setShown(reduced ? STEPS.length + 1 : shown + 1), 900);
    return () => clearTimeout(t);
  }, [shown, playing, reduced]);

  return (
    <>
      {shown === 0 ? (
        <button type="button" className="demo-btn solid" style={{ alignSelf: "flex-start" }} onClick={() => setShown(1)}>
          Play the day
        </button>
      ) : null}
      <ol className="demo-list" aria-live="polite">
        {STEPS.slice(0, Math.min(shown, STEPS.length)).map(([time, who, what]) => (
          <li key={who}>
            <span className="demo-mono" style={{ fontSize: 12, color: "var(--muted)" }}>
              {time}
            </span>
            <span className="grow">
              <b>{who}</b> · {what}
            </span>
          </li>
        ))}
      </ol>
      {shown > STEPS.length ? (
        <div className="demo-chat" aria-live="polite">
          <span className="demo-note">Telegram · Zorix desk</span>
          <span className="demo-bubble">Ready to post on Threads at 18:00. It mentions a free start, which your pricing page confirms. OK to post?</span>
          <span className="demo-bubble" style={{ fontStyle: "italic" }}>“{text}”</span>
          {decision === "approved" ? <span className="demo-bubble me">Approve</span> : null}
          {decision === "approved" ? <span className="demo-bubble">Scheduled. The receipt keeps who approved it, when, and the exact words. (Demo: nothing was posted.)</span> : null}
          {decision === "rejected" ? <span className="demo-bubble me">Reject</span> : null}
          {decision === "rejected" ? <span className="demo-bubble">Rejected. Nothing is posted, and the Copywriter is told why.</span> : null}
        </div>
      ) : null}
      {shown > STEPS.length && (decision === "" || decision === "edit") ? (
        decision === "edit" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setDecision("");
            }}
            style={{ display: "flex", flexDirection: "column", gap: 8 }}
          >
            <label className="demo-field">
              Post text
              <textarea rows={3} maxLength={280} value={text} onChange={(e) => setText(e.target.value)} />
            </label>
            <button className="demo-btn solid" style={{ alignSelf: "flex-start" }}>
              Done
            </button>
          </form>
        ) : (
          <div className="demo-row">
            <button type="button" className="demo-btn solid" onClick={() => setDecision("approved")}>
              Approve
            </button>
            <button type="button" className="demo-btn" onClick={() => setDecision("edit")}>
              Edit
            </button>
            <button type="button" className="demo-btn" onClick={() => setDecision("rejected")}>
              Reject
            </button>
          </div>
        )
      ) : null}
    </>
  );
}
