"use client";

import { useEffect, useState } from "react";
import { useReducedMotion } from "./useReducedMotion";

type Stage = "idle" | "listening" | "summary" | "edit" | "approved";
const DRAFT = "Friday works for me. Shall we say 7pm at the usual place?";

export default function NikoMorning() {
  const [stage, setStage] = useState<Stage>("idle");
  const [reply, setReply] = useState(DRAFT);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (stage !== "listening") return;
    const t = setTimeout(() => setStage("summary"), reduced ? 0 : 1100);
    return () => clearTimeout(t);
  }, [stage, reduced]);

  return (
    <>
      <div className="demo-row" style={{ justifyContent: "center", padding: "10px 0" }}>
        <button
          type="button"
          onClick={() => setStage("listening")}
          disabled={stage === "listening"}
          aria-label="Niko"
          style={{ width: 120, height: 120, borderRadius: "50%", border: "1px solid var(--line-2)", cursor: "pointer", background: "radial-gradient(circle, var(--pa) 0 18%, transparent 19% 34%, color-mix(in srgb, var(--pa) 40%, transparent) 35% 37%, transparent 38%)", color: "var(--ink)", font: "inherit", fontFamily: "var(--font-mono)", fontSize: 12, letterSpacing: "0.12em" }}
        >
          <span style={{ position: "relative", top: 46 }}>{stage === "idle" ? "STANDING BY" : stage === "listening" ? "LISTENING" : "SPEAKING"}</span>
        </button>
      </div>
      <div className="demo-chat" aria-live="polite">
        {stage === "idle" ? <p className="demo-note">Tap Niko to start, as if you had said “Niko, what needs me?”</p> : null}
        {stage !== "idle" ? <span className="demo-bubble me">Niko, what needs me?</span> : null}
        {stage === "summary" || stage === "edit" || stage === "approved" ? (
          <>
            <span className="demo-bubble">Three things. Sam asked whether Friday dinner still works. The plumber comes tomorrow at 10. And rent is due on Monday.</span>
            <span className="demo-bubble">Here&apos;s a reply to Sam: “{reply}”</span>
          </>
        ) : null}
        {stage === "approved" ? <span className="demo-bubble">Done. In the real app it would go to Sam now. In this demo, nothing left the page.</span> : null}
      </div>
      {stage === "summary" ? (
        <div className="demo-row">
          <button type="button" className="demo-btn solid" onClick={() => setStage("approved")}>
            Approve reply
          </button>
          <button type="button" className="demo-btn" onClick={() => setStage("edit")}>
            Edit
          </button>
        </div>
      ) : null}
      {stage === "edit" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setStage("summary");
          }}
          style={{ display: "flex", flexDirection: "column", gap: 8 }}
        >
          <label className="demo-field">
            Your reply to Sam
            <textarea rows={3} maxLength={200} value={reply} onChange={(e) => setReply(e.target.value)} />
          </label>
          <button className="demo-btn solid" style={{ alignSelf: "flex-start" }}>
            Done
          </button>
        </form>
      ) : null}
    </>
  );
}
