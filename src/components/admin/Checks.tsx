export type Check = { ok: boolean; label: string };

/** "Before publishing" list, shown beside the guide and story editors. */
export function Checks({ checks }: { checks: Check[] }) {
  return (
    <section className="a-panel" aria-labelledby="checks-h">
      <h2 id="checks-h" style={{ margin: "0 0 8px", fontSize: 13 }}>
        Before publishing
      </h2>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
        {checks.map((c) => (
          <li key={c.label} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, color: c.ok ? "var(--a-ink2)" : "var(--a-warn)" }}>
            <span aria-hidden="true" style={{ flex: "none", display: "inline-flex", alignItems: "center", justifyContent: "center", width: 18, height: 18, borderRadius: "50%", background: c.ok ? "var(--a-ok)" : "var(--a-amber)", color: "#0A0D1C", fontSize: 11, fontWeight: 700 }}>
              {c.ok ? "✓" : "!"}
            </span>
            {c.label}
            <span className="sr-only">{c.ok ? "passed" : "needs attention"}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
