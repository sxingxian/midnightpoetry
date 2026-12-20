"use client";

import { useState } from "react";

const ITEMS: [string, number][] = [
  ["Margherita pizza", 18],
  ["Truffle fries", 12],
  ["Caesar salad", 14],
  ["Lemonade x2", 9],
  ["Tiramisu to share", 10],
];
const PEOPLE: [string, string][] = [
  ["Ana", "#F0A684"],
  ["Ben", "#A5B0FF"],
  ["Cy", "#A8D0AD"],
];
const START = [[0], [0, 1], [1], [2], [0, 1, 2]];
const money = (n: number) => `$${n.toFixed(2)}`;

export default function ZenoReceipt() {
  const [who, setWho] = useState<number[][]>(START);
  const toggle = (i: number, j: number) => setWho(who.map((row, k) => (k !== i ? row : row.includes(j) ? row.filter((x) => x !== j) : [...row, j])));

  const sub = ITEMS.reduce((s, [, p]) => s + p, 0);
  const svc = sub * 0.1;
  const tax = (sub + svc) * 0.09;
  const total = sub + svc + tax;
  const k = total / sub;
  const owes = PEOPLE.map(() => 0);
  const count = PEOPLE.map(() => 0);
  let unassigned = 0;
  ITEMS.forEach(([, p], i) => {
    const row = who[i] ?? [];
    if (!row.length) return void unassigned++;
    row.forEach((j) => {
      owes[j] = (owes[j] ?? 0) + (p / row.length) * k;
      count[j] = (count[j] ?? 0) + 1;
    });
  });

  return (
    <>
      <div className="demo-paper demo-mono" style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px dashed #cfc6b5", paddingBottom: 8 }}>
          <span>THE LAMPLIGHT CAFE</span>
          <span>TABLE 7</span>
        </div>
        {ITEMS.map(([label, price], i) => (
          <div key={label} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ flex: 1, minWidth: 130 }}>{label}</span>
            <span style={{ width: 60, textAlign: "right" }}>{money(price)}</span>
            <span style={{ display: "flex", gap: 6 }}>
              {PEOPLE.map(([name, colour], j) => {
                const on = who[i]?.includes(j) ?? false;
                return (
                  <button key={name} type="button" className="demo-who" aria-pressed={on} aria-label={`${name} had ${label}`} onClick={() => toggle(i, j)} style={on ? { background: colour, borderColor: colour } : undefined}>
                    {name[0]}
                  </button>
                );
              })}
            </span>
          </div>
        ))}
        <div style={{ borderTop: "1px dashed #cfc6b5", paddingTop: 8, display: "flex", flexDirection: "column", gap: 4, color: "#5b544a" }}>
          {[
            ["Subtotal", sub],
            ["Service charge 10%", svc],
            ["Tax 9%", tax],
          ].map(([l, v]) => (
            <div key={l as string} style={{ display: "flex", justifyContent: "space-between" }}>
              <span>{l}</span>
              <span>{money(v as number)}</span>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", color: "#1f1d1a", fontWeight: 600 }}>
            <span>Total</span>
            <span>{money(total)}</span>
          </div>
        </div>
      </div>
      <ul className="demo-list" aria-live="polite">
        {PEOPLE.map(([name, colour], j) => (
          <li key={name}>
            <span className="demo-dot" style={{ background: colour }} aria-hidden="true">
              {name[0]}
            </span>
            <span className="grow">
              {name} <span style={{ color: "var(--muted)", fontSize: 13 }}>· {count[j] === 1 ? "1 item" : `${count[j]} items`}</span>
            </span>
            <span className="demo-mono" style={{ fontSize: 18 }}>
              {money(owes[j] ?? 0)}
            </span>
          </li>
        ))}
      </ul>
      <p className={unassigned ? "demo-warn" : "demo-note"} role="status">
        {unassigned ? `${unassigned === 1 ? "1 item has" : `${unassigned} items have`} nobody on it yet, so the shares are short of the total.` : `Shares add up to ${money(owes.reduce((s, x) => s + x, 0))}, the whole bill.`}
      </p>
    </>
  );
}
