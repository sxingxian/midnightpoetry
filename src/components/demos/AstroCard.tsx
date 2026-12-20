"use client";

import { useEffect, useState } from "react";

const DECK: [string, string, string][] = [
  ["XVII", "The Star", "A quiet hope is enough to steer by. Rest, then take the next small step."],
  ["XVIII", "The Moon", "Not everything is clear yet. Move slowly and trust what you can check."],
  ["VIII", "Strength", "Gentleness gets further than force today. Stay steady with yourself."],
  ["IX", "The Hermit", "Step back from the noise. The answer you want is easier to hear alone."],
  ["XIV", "Temperance", "Mix a little of both sides. Patience turns two halves into one plan."],
  ["XIX", "The Sun", "Say the plain, warm thing. Today rewards being seen."],
  ["X", "Wheel of Fortune", "Something is turning. Notice it, and choose what you carry forward."],
];
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

async function fingerprint(order: number[], salt: string) {
  const data = new TextEncoder().encode(`${order.join(",")}|${order.map(() => "u").join(",")}:${salt}`);
  const h = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", data))).slice(0, 32);
  return h.match(/.{4}/g)!.join(" ");
}
function shuffle() {
  const order = DECK.map((_, i) => i);
  const r = new Uint32Array(order.length);
  crypto.getRandomValues(r);
  for (let i = order.length - 1; i > 0; i--) {
    const j = r[i]! % (i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const s = new Uint8Array(16);
  crypto.getRandomValues(s);
  return { order, salt: hex(s) };
}

export default function AstroCard() {
  const [deal, setDeal] = useState<{ order: number[]; salt: string; fp: string } | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [check, setCheck] = useState<string | null>(null);

  async function newDeal() {
    const d = shuffle();
    setDeal({ ...d, fp: await fingerprint(d.order, d.salt) });
    setPick(null);
    setCheck(null);
  }
  useEffect(() => {
    void newDeal();
  }, []);

  if (!deal) return <p className="demo-note">Shuffling…</p>;
  const card = pick === null ? null : DECK[deal.order[pick]!]!;

  return (
    <>
      <div className="demo-card" style={{ borderColor: "color-mix(in srgb, var(--pa) 35%, transparent)" }}>
        <span className="demo-note">Shuffled before you pick. Fingerprint:</span>
        <p className="demo-mono" style={{ margin: "4px 0 0", fontSize: 14, letterSpacing: "0.04em" }}>
          {deal.fp}
        </p>
      </div>
      {card ? (
        <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }} aria-live="polite">
          <div aria-hidden="true" style={{ width: 96, height: 156, flex: "none", borderRadius: 12, background: "linear-gradient(180deg, #16203a, #0e1424)", border: "1px solid #e9b44c", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, color: "#e9b44c" }}>
            <span className="demo-mono">{card[0]}</span>
            <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4">
              <path d="M12 3l2.2 5.6L20 9.3l-4.5 3.9 1.4 5.8L12 16l-4.9 3 1.4-5.8L4 9.3l5.8-.7z" />
            </svg>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <h4 style={{ margin: 0, fontFamily: "var(--font-serif)", fontWeight: 400, fontSize: 30, color: "var(--pa)" }}>{card[1]}</h4>
            <p className="demo-note">{card[2]}</p>
          </div>
        </div>
      ) : (
        <>
          <p className="demo-note">Take a breath, then pick one card.</p>
          <div className="astro-fan">
            {deal.order.map((_, i) => (
              <button key={i} type="button" aria-label={`Face-down card ${i + 1} of 7`} onClick={() => setPick(i)} style={{ transform: `translateX(${(i - 3) * 34}px) rotate(${(i - 3) * 8}deg)` }}>
                <span />
              </button>
            ))}
          </div>
        </>
      )}
      {card ? (
        <div className="demo-row">
          <button type="button" className="demo-btn" onClick={async () => setCheck(await fingerprint(deal.order, deal.salt))}>
            Check the shuffle
          </button>
          <button type="button" className="demo-btn" onClick={() => void newDeal()}>
            Shuffle again
          </button>
        </div>
      ) : null}
      {check ? (
        <div className="demo-card" role="status" style={{ fontSize: 13, lineHeight: 1.5 }}>
          <b style={{ color: "var(--pa)" }}>{check === deal.fp ? "Fingerprint matches: the order didn't change after you picked." : "Fingerprint doesn't match."}</b>
          <p className="demo-mono" style={{ margin: "4px 0 0", color: "var(--muted)", wordBreak: "break-all" }}>
            Order {deal.order.map((i) => DECK[i]![0]).join(", ")} · salt {deal.salt}
          </p>
        </div>
      ) : null}
    </>
  );
}
