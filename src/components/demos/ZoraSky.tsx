"use client";

import { useState } from "react";

type Weather = "clear" | "cloud" | "rain";
// Sky colours through the evening and night (hour → top, bottom).
const SKY: [number, string, string][] = [
  [17, "#6FA4D8", "#F3C79A"],
  [19, "#3B4F8C", "#E9926A"],
  [21, "#16204A", "#3B3361"],
  [24, "#070A18", "#141B3A"],
  [27, "#0B1230", "#3A3552"],
  [29, "#4C5F9E", "#F2B07A"],
  [31, "#7DB3E3", "#F6E2B8"],
];
function mix(a: string, b: string, t: number) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i]! - v) * t)).join(",")})`;
}
function sky(h: number): [string, string] {
  for (let i = 0; i < SKY.length - 1; i++) {
    const [h0, t0, b0] = SKY[i]!;
    const [h1, t1, b1] = SKY[i + 1]!;
    if (h >= h0 && h <= h1) {
      const t = (h - h0) / (h1 - h0);
      return [mix(t0, t1, t), mix(b0, b1, t)];
    }
  }
  return [SKY[0]![1], SKY[0]![2]];
}

export default function ZoraSky() {
  const [hour, setHour] = useState(19.5); // 17:00 → 07:00 next morning, as 17–31
  const [weather, setWeather] = useState<Weather>("clear");
  const [top, bottom] = sky(hour);
  const h = Math.floor(hour) % 24;
  const m = Math.round((hour % 1) * 60) % 60;
  const time = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  const isDay = hour < 19 || hour > 29.5;
  const arc = isDay ? (hour < 19 ? (hour - 17) / 2 : (hour - 29.5) / 1.5) : (hour - 19) / 10.5;
  const left = isDay && hour < 19 ? 55 + arc * 30 : 10 + arc * 80;
  const topPct = 18 + Math.abs(arc - 0.5) * 70;
  const grey = weather === "clear" ? 0 : weather === "cloud" ? 0.35 : 0.5;

  return (
    <>
      <div className="zora-screen" role="img" aria-label={`Zora showing ${time}, ${weather === "clear" ? "clear" : weather === "cloud" ? "cloudy" : "rainy"} sky`} style={{ background: `linear-gradient(180deg, ${top}, ${bottom})` }}>
        <span aria-hidden="true" className="orb" style={{ left: `${left}%`, top: `${topPct}%`, background: isDay ? "#FFE3A3" : "#ECE8DD", boxShadow: isDay ? "0 0 40px #FFD27A" : "0 0 24px rgba(236,232,221,.5)", opacity: weather === "clear" ? 1 : 0.35 }} />
        {grey ? <span aria-hidden="true" style={{ position: "absolute", inset: 0, background: `rgba(120,128,150,${grey})` }} /> : null}
        {weather === "rain" ? <span aria-hidden="true" className="zora-rain" /> : null}
        <span className="time" aria-hidden="true">
          {time}
        </span>
      </div>
      <label className="demo-field">
        Time: {time}
        <input className="demo-range" type="range" min={17} max={31} step={0.25} value={hour} onChange={(e) => setHour(Number(e.target.value))} />
      </label>
      <div className="demo-row" role="group" aria-label="Weather">
        {(["clear", "cloud", "rain"] as Weather[]).map((w) => (
          <button key={w} type="button" className="demo-btn" aria-pressed={weather === w} onClick={() => setWeather(w)}>
            {w === "clear" ? "Clear" : w === "cloud" ? "Cloud" : "Rain"}
          </button>
        ))}
      </div>
      <p className="demo-note">In the car, Zora fetches the real weather for where you are. This demo uses none of that.</p>
    </>
  );
}
