"use client";

import { useState } from "react";

type P = { x: number; y: number };
const FRIENDS: (P & { name: string; colour: string })[] = [
  { name: "Ana", x: 60, y: 60, colour: "#FF9EC4" },
  { name: "Ben", x: 100, y: 150, colour: "#A5B0FF" },
  { name: "Cy", x: 150, y: 80, colour: "#A8D0AD" },
  { name: "Dee", x: 330, y: 170, colour: "#FFD27A" },
];
const PLACES = ["Noodle bar", "Corner bistro", "Dumpling house"];

const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
function circleFrom3(a: P, b: P, c: P) {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-9) return null;
  const ux = ((a.x ** 2 + a.y ** 2) * (b.y - c.y) + (b.x ** 2 + b.y ** 2) * (c.y - a.y) + (c.x ** 2 + c.y ** 2) * (a.y - b.y)) / d;
  const uy = ((a.x ** 2 + a.y ** 2) * (c.x - b.x) + (b.x ** 2 + b.y ** 2) * (a.x - c.x) + (c.x ** 2 + c.y ** 2) * (b.x - a.x)) / d;
  return { x: ux, y: uy, r: dist({ x: ux, y: uy }, a) };
}
/** Smallest circle around up to four points, by trying every pair and triple (tiny inputs only). */
export function smallestCircle(pts: P[]) {
  const ps = pts;
  const at = (i: number) => ps[i]!;
  const cands: { x: number; y: number; r: number }[] = [];
  for (let i = 0; i < ps.length; i++)
    for (let j = i + 1; j < ps.length; j++) {
      const c = { x: (at(i).x + at(j).x) / 2, y: (at(i).y + at(j).y) / 2 };
      cands.push({ ...c, r: dist(c, at(i)) });
      for (let k = j + 1; k < ps.length; k++) {
        const t = circleFrom3(at(i), at(j), at(k));
        if (t) cands.push(t);
      }
    }
  const ok = cands.filter((c) => ps.every((p) => dist(c, p) <= c.r + 1e-6)).sort((a, b) => a.r - b.r);
  return ok[0] ?? { x: pts[0]?.x ?? 0, y: pts[0]?.y ?? 0, r: 0 };
}

export default function ZorionMiddle() {
  const [withDee, setWithDee] = useState(false);
  const [votes, setVotes] = useState([2, 1, 0]);
  const [mine, setMine] = useState<number | null>(null);
  const crew = FRIENDS.slice(0, withDee ? 4 : 3);
  const mid = smallestCircle(crew);
  const avg = { x: crew.reduce((s, p) => s + p.x, 0) / crew.length, y: crew.reduce((s, p) => s + p.y, 0) / crew.length };
  const longestMid = Math.max(...crew.map((p) => dist(p, mid)));
  const longestAvg = Math.max(...crew.map((p) => dist(p, avg)));
  const km = (u: number) => (u / 40).toFixed(1); // 40 map units ≈ 1 km in this sample

  return (
    <>
      <svg className="demo-svg" viewBox="0 0 400 220" role="img" aria-label={`Map with ${crew.length} friends and the fair middle`} style={{ background: "#1b2236" }}>
        <g stroke="rgba(236,232,221,.08)">
          {[40, 80, 120, 160, 200].map((y) => <line key={`h${y}`} x1="0" x2="400" y1={y} y2={y} />)}
          {[50, 100, 150, 200, 250, 300, 350].map((x) => <line key={`v${x}`} y1="0" y2="220" x1={x} x2={x} />)}
        </g>
        <circle cx={mid.x} cy={mid.y} r={mid.r} fill="rgba(255,210,122,.08)" stroke="#FFD27A" strokeDasharray="4 5" />
        {crew.map((p) => (
          <g key={p.name}>
            <line x1={p.x} y1={p.y} x2={mid.x} y2={mid.y} stroke={p.colour} strokeOpacity=".5" />
            <circle cx={p.x} cy={p.y} r="7" fill={p.colour} />
            <text x={p.x + 10} y={p.y - 8} fill="#ECE8DD" fontSize="12">
              {p.name}
            </text>
          </g>
        ))}
        <circle cx={mid.x} cy={mid.y} r="9" fill="none" stroke="#FFD27A" strokeWidth="3" />
      </svg>
      <div className="demo-row">
        <button type="button" className="demo-btn" aria-pressed={withDee} onClick={() => setWithDee(!withDee)}>
          {withDee ? "Remove Dee" : "Add Dee, who lives further out"}
        </button>
      </div>
      <p className="demo-note" aria-live="polite">
        Longest trip to the fair middle: <b>{km(longestMid)} km</b>. Meeting at the plain average instead, the furthest person would travel {km(longestAvg)} km.
      </p>
      <ul className="demo-list" aria-label="Vote for a place near the middle">
        {PLACES.map((pl, i) => (
          <li key={pl}>
            <span className="grow">
              {pl}
              <div className="demo-bar" style={{ marginTop: 6 }}>
                <span style={{ width: `${(votes[i]! / 4) * 100}%` }} />
              </div>
            </span>
            <button
              type="button"
              className="demo-btn"
              aria-pressed={mine === i}
              onClick={() => {
                const v = [2, 1, 0];
                v[i] = (v[i] ?? 0) + 1;
                setVotes(v);
                setMine(i);
              }}
            >
              {mine === i ? "Your vote" : "Vote"}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
