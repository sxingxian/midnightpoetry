"use client";

import { useState } from "react";

const ROOMS = [
  { id: "living", name: "Living room", area: "1 / 1 / 3 / 3" },
  { id: "kitchen", name: "Kitchen", area: "1 / 3 / 2 / 4" },
  { id: "mia", name: "Mia's room", area: "2 / 3 / 3 / 4" },
  { id: "hall", name: "Hallway", area: "3 / 1 / 4 / 4" },
];

export default function IroriHouse() {
  const [lights, setLights] = useState<Record<string, boolean>>({ living: true, kitchen: false, mia: true, hall: false });
  const [online, setOnline] = useState(true);
  const count = Object.values(lights).filter(Boolean).length;

  return (
    <>
      <div role="group" aria-label="Sample floor plan" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gridTemplateRows: "70px 70px 50px", gap: 6 }}>
        {ROOMS.map((r) => (
          <button
            key={r.id}
            type="button"
            aria-pressed={lights[r.id]}
            onClick={() => setLights({ ...lights, [r.id]: !lights[r.id] })}
            style={{ gridArea: r.area, borderRadius: 12, border: "1px solid var(--line-2)", padding: 10, textAlign: "left", font: "inherit", fontSize: 14, cursor: "pointer", color: lights[r.id] ? "#2a1d00" : "var(--ink)", background: lights[r.id] ? "#FFCF70" : "var(--chip)", transition: "background-color 200ms var(--ease-out)" }}
          >
            {r.name}
            <br />
            <span style={{ fontSize: 12, opacity: 0.8 }}>{lights[r.id] ? "Light on" : "Light off"}</span>
          </button>
        ))}
      </div>
      <div className="demo-row">
        <button type="button" className="demo-btn" aria-pressed={!online} onClick={() => setOnline(!online)}>
          {online ? "Pull the plug on the internet" : "Plug the internet back in"}
        </button>
      </div>
      <div className="demo-card" aria-live="polite">
        <b>{online ? "Online" : "Internet down"}</b> · {count} {count === 1 ? "light" : "lights"} on
        <p className="demo-note" style={{ marginTop: 6 }}>
          {online ? "Lights, locks and routines run on the hub at home, not in a cloud." : "Still working: switches, routines and the family screen all run on the hub at home. Only outside things, like the weather forecast, wait for the internet to come back."}
        </p>
      </div>
      <p className="demo-note">
        Want the full tour? irori has its own <a href="https://irori.midnightpoetry.studio/app/">live demo house</a>.
      </p>
    </>
  );
}
