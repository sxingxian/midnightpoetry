"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "./useReducedMotion";

const HOME = { x: 200, y: 115 };
const FAMILY = [
  { name: "Mum", x: 40, y: 40, colour: "#5EE6C8", speed: 1.4 },
  { name: "Dad", x: 360, y: 50, colour: "#FFB86B", speed: 1 },
  { name: "Mia", x: 70, y: 195, colour: "#A5B0FF", speed: 1.8 },
  { name: "Leo", x: 345, y: 190, colour: "#FF9EC4", speed: 0.75 },
];

export default function ZiaHome() {
  const [t, setT] = useState(0);
  const [running, setRunning] = useState(false);
  const [sos, setSos] = useState<"idle" | "holding" | "sent">("idle");
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!running) return;
    if (reduced) {
      setT(1);
      setRunning(false);
      return;
    }
    const id = setInterval(() => setT((v) => Math.min(1, v + 0.02)), 80);
    return () => clearInterval(id);
  }, [running, reduced]);
  useEffect(() => {
    if (t >= 1) setRunning(false);
  }, [t]);
  useEffect(() => () => void (hold.current && clearTimeout(hold.current)), []);

  const pos = FAMILY.map((p) => {
    const k = Math.min(1, t * p.speed);
    return { ...p, cx: p.x + (HOME.x - p.x) * k, cy: p.y + (HOME.y - p.y) * k, home: k >= 1 };
  });
  const home = pos.filter((p) => p.home).length;

  const startHold = () => {
    if (sos === "sent" || hold.current) return;
    setSos("holding");
    hold.current = setTimeout(() => {
      setSos("sent");
      hold.current = null;
    }, 2000);
  };
  const stopHold = () => {
    if (hold.current) clearTimeout(hold.current);
    hold.current = null;
    setSos((s) => (s === "holding" ? "idle" : s));
  };

  return (
    <>
      <svg className="demo-svg" viewBox="0 0 400 230" role="img" aria-label={`Sample family map: ${home} of 4 home`} style={{ background: "#11231f" }}>
        <path d="M0 150 C80 120 150 180 230 140 S360 120 400 150" stroke="rgba(94,230,200,.15)" strokeWidth="16" fill="none" />
        <path d="M120 0 C140 80 110 150 160 230" stroke="rgba(236,232,221,.08)" strokeWidth="10" fill="none" />
        <rect x={HOME.x - 22} y={HOME.y - 18} width="44" height="36" rx="8" fill={home === 4 ? "#FFB86B" : "#3a4a44"} />
        <path d={`M${HOME.x - 28} ${HOME.y - 14} L${HOME.x} ${HOME.y - 36} L${HOME.x + 28} ${HOME.y - 14}`} fill="none" stroke="#ECE8DD" strokeWidth="3" strokeLinejoin="round" />
        {pos.map((p) => (
          <g key={p.name} opacity={p.home && !(sos === "sent" && p.name === "Leo") ? 0 : 1}>
            <circle cx={p.cx} cy={p.cy} r="14" fill={sos === "sent" && p.name === "Leo" ? "#FF5A4E" : p.colour} opacity=".25" />
            <circle cx={p.cx} cy={p.cy} r="7" fill={sos === "sent" && p.name === "Leo" ? "#FF5A4E" : p.colour} />
            <text x={p.cx + 12} y={p.cy - 10} fill="#ECE8DD" fontSize="12">
              {p.name}
            </text>
          </g>
        ))}
      </svg>
      <div className="demo-row">
        <button type="button" className="demo-btn solid" disabled={running || t >= 1} onClick={() => setRunning(true)}>
          {t >= 1 ? "Everyone's home" : running ? "On their way…" : "Start the evening"}
        </button>
        <span className="demo-note" aria-live="polite">
          {home} of 4 home
        </span>
      </div>
      <div className="demo-card" style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        <button
          type="button"
          onPointerDown={startHold}
          onPointerUp={stopHold}
          onPointerLeave={stopHold}
          onPointerCancel={stopHold}
          onKeyDown={(e) => {
            if ((e.key === " " || e.key === "Enter") && !e.repeat) {
              e.preventDefault();
              startHold();
            }
          }}
          onKeyUp={stopHold}
          onContextMenu={(e) => e.preventDefault()}
          style={{ width: 72, height: 72, borderRadius: "50%", border: 0, background: sos === "idle" ? "#B4232A" : "#FF5A4E", color: "#fff", fontWeight: 700, fontSize: 16, cursor: "pointer", touchAction: "none", transform: sos === "holding" ? "scale(0.94)" : undefined, transition: "transform 2s linear" }}
        >
          SOS
        </button>
        <p className="demo-note" style={{ flex: 1, minWidth: 180 }} aria-live="polite">
          {sos === "sent" ? "Leo's light turns red for the whole family, with where he is. In the demo nobody is called or messaged." : sos === "holding" ? "Keep holding…" : "Hold for 2 seconds (as Leo). A tap alone does nothing, so it can't go off by accident."}
        </p>
      </div>
    </>
  );
}
