"use client";

import { useState } from "react";

type Who = { name: string; note: string; result: "ok" | "warn" | "block" };
const PEOPLE: Who[] = [
  { name: "Priya", note: "Free on Tuesday", result: "ok" },
  { name: "Ana", note: "Marked herself away that week", result: "warn" },
  { name: "Dee", note: "Already on Tue 17:30–19:30", result: "block" },
];
const DAYS = ["Mon", "Tue", "Wed", "Thu"];
const START: Record<string, string> = { "Mon 09:00": "Ana", "Mon 18:00": "Dee", "Tue 09:00": "Cy", "Tue 18:00": "Ben", "Wed 09:00": "Priya", "Wed 18:00": "Ana", "Thu 09:00": "Ben", "Thu 18:00": "Cy" };

export default function ZyraSwap() {
  const [roster, setRoster] = useState(START);
  const [picked, setPicked] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  function swap(p: Who) {
    if (!picked) return;
    if (p.result === "block") return setMsg(`Can't swap: ${p.name} is already on Tue 17:30–19:30. Zyra blocks double bookings.`);
    setRoster({ ...roster, [picked]: p.name });
    setMsg(p.result === "warn" ? `Swapped, with a warning: ${p.name} marked herself away that week. You decide.` : `Swapped. ${p.name} takes ${picked} and gets a reminder before it starts.`);
    setPicked(null);
  }

  return (
    <>
      <div aria-label="Sample roster" role="group" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}>
        {DAYS.map((d) => (
          <div key={d} style={{ display: "contents" }}>
            {["09:00", "18:00"].map((t) => {
              const k = `${d} ${t}`;
              const isPicked = picked === k;
              return (
                <button
                  key={k}
                  type="button"
                  className="demo-btn"
                  aria-pressed={isPicked}
                  onClick={() => {
                    setPicked(isPicked ? null : k);
                    setMsg("");
                  }}
                  style={{ flexDirection: "column", alignItems: "flex-start", borderRadius: 12, padding: "8px 10px", minHeight: 64, order: t === "09:00" ? 0 : 1 }}
                >
                  <span className="demo-mono" style={{ fontSize: 11, opacity: 0.8 }}>
                    {k}
                  </span>
                  <span>{roster[k]}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {picked ? (
        <div className="demo-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <p className="demo-note">
            Swap <b>{roster[picked]}</b> on {picked} with:
          </p>
          <ul className="demo-list">
            {PEOPLE.filter((p) => p.name !== roster[picked]).map((p) => (
              <li key={p.name}>
                <span className="grow">
                  <b>{p.name}</b>
                  <br />
                  <span style={{ fontSize: 13, color: "var(--muted)" }}>{p.note}</span>
                </span>
                <button type="button" className="demo-btn" onClick={() => swap(p)}>
                  Swap
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="demo-note">Tap any session to swap it.</p>
      )}
      <p className="demo-warn" role="status">
        {msg}
      </p>
    </>
  );
}
