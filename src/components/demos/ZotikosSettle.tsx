"use client";

import { useState } from "react";

const PEOPLE = ["Ana", "Ben", "Cy"];
// Sample rates to US dollars, fixed for the demo.
const RATE: Record<string, number> = { JPY: 1 / 150, EUR: 1.08, USD: 1 };
type Expense = { what: string; amount: number; cur: "JPY" | "EUR" | "USD"; paid: number; split: number[] };
const EXPENSES: Expense[] = [
  { what: "Ramen", amount: 4800, cur: "JPY", paid: 0, split: [0, 1, 2] },
  { what: "Museum", amount: 36, cur: "EUR", paid: 1, split: [0, 1, 2] },
  { what: "Taxi", amount: 22, cur: "USD", paid: 2, split: [0, 1, 2] },
  { what: "Hotel", amount: 420, cur: "EUR", paid: 0, split: [0, 1, 2] },
  { what: "Dinner for two", amount: 15000, cur: "JPY", paid: 1, split: [0, 1] },
];
const fmt = (n: number, cur: string) => (cur === "JPY" ? `¥${Math.round(n).toLocaleString("en-US")}` : cur === "EUR" ? `€${n.toFixed(2)}` : `$${n.toFixed(2)}`);

/** Pay the biggest debtor to the biggest creditor until everyone is square (fewer transfers; not always the fewest possible). */
function settle(bal: number[]) {
  const b = bal.map((v, i) => ({ i, v: Math.round(v * 100) / 100 }));
  const out: { from: number; to: number; amount: number }[] = [];
  for (let guard = 0; guard < 10; guard++) {
    b.sort((x, y) => x.v - y.v);
    const debtor = b[0];
    const creditor = b[b.length - 1];
    if (!debtor || !creditor) break;
    if (debtor.v > -0.01 || creditor.v < 0.01) break;
    const amount = Math.min(-debtor.v, creditor.v);
    out.push({ from: debtor.i, to: creditor.i, amount });
    debtor.v += amount;
    creditor.v -= amount;
  }
  return out;
}

export default function ZotikosSettle() {
  const [on, setOn] = useState(EXPENSES.map(() => true));
  const [settled, setSettled] = useState(false);
  const bal: number[] = PEOPLE.map(() => 0);
  let pairs = new Set<string>();
  EXPENSES.forEach((e, i) => {
    if (!on[i]) return;
    const usd = e.amount * RATE[e.cur]!;
    bal[e.paid] = (bal[e.paid] ?? 0) + usd;
    e.split.forEach((j) => {
      bal[j] = (bal[j] ?? 0) - usd / e.split.length;
      if (j !== e.paid) pairs = new Set([...pairs, `${j}>${e.paid}`]);
    });
  });
  const transfers = settle(bal);

  return (
    <>
      <ul className="demo-list">
        {EXPENSES.map((e, i) => (
          <li key={e.what}>
            <label className="grow" style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 44, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={on[i]}
                onChange={() => {
                  setOn(on.map((v, k) => (k === i ? !v : v)));
                  setSettled(false);
                }}
                style={{ width: 20, height: 20, accentColor: "var(--pa)" }}
              />
              <span>
                {e.what} <span style={{ color: "var(--muted)", fontSize: 13 }}>· paid by {PEOPLE[e.paid]}</span>
              </span>
            </label>
            <span className="demo-mono">{fmt(e.amount, e.cur)}</span>
          </li>
        ))}
      </ul>
      <div className="demo-row" aria-live="polite">
        {PEOPLE.map((p, i) => (
          <span key={p} className="demo-card" style={{ flex: 1, minWidth: 120 }}>
            <b>{p}</b>
            <br />
            <span className="demo-mono" style={{ color: (bal[i] ?? 0) >= 0 ? "var(--pa)" : "var(--ink-2)" }}>
              {(bal[i] ?? 0) >= 0 ? "is owed " : "owes "}
              {fmt(Math.abs(bal[i] ?? 0), "USD")}
            </span>
          </span>
        ))}
      </div>
      <button type="button" className="demo-btn solid" onClick={() => setSettled(true)} style={{ alignSelf: "flex-start" }}>
        Settle up
      </button>
      {settled ? (
        <div className="demo-card" role="status">
          {transfers.length ? (
            <>
              <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>
                {transfers.map((t) => (
                  <li key={`${t.from}${t.to}`}>
                    {PEOPLE[t.from]} pays {PEOPLE[t.to]} <b className="demo-mono">{fmt(t.amount, "USD")}</b>
                  </li>
                ))}
              </ul>
              <p className="demo-note" style={{ marginTop: 8 }}>
                {transfers.length === 1 ? "1 transfer" : `${transfers.length} transfers`} instead of {pairs.size}, one for each person someone owes. Sample exchange rates.
              </p>
            </>
          ) : (
            <p className="demo-note">Everyone is already square.</p>
          )}
        </div>
      ) : null}
    </>
  );
}
