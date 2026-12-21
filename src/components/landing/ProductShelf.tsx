"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { DEMOS, preloadDemo } from "@/components/demos/registry";
import StepsDemo from "@/components/demos/StepsDemo";
import type { ShelfItem } from "@/lib/content/shelf";
import type { FilterGroup } from "@/lib/content/types";
import { useScrollLock } from "@/lib/ui/useScrollLock";

const GROUPS: [FilterGroup, string][] = [
  ["money", "Money & plans"],
  ["home", "Home & family"],
  ["work", "Work & chats"],
  ["read", "Read, reflect & create"],
];

function colourVars(p: ShelfItem) {
  return Object.fromEntries(Object.entries(p.colours).map(([k, v]) => [`--${k}`, v])) as CSSProperties;
}

function Logo({ p, size }: { p: ShelfItem; size?: number }) {
  if (!p.logo)
    return (
      <span className="shelf-logo blank" aria-hidden="true" style={size ? { width: size, height: size } : undefined}>
        {p.name[0]}
      </span>
    );
  // eslint-disable-next-line @next/next/no-img-element -- small app icons, shipped with the site or uploaded at a fixed size
  return <img className="shelf-logo" src={p.logo} alt={`${p.name} logo`} width={size ?? 52} height={size ?? 52} loading="lazy" decoding="async" style={p.tile ? { background: p.tile } : undefined} />;
}

function Headline({ p }: { p: ShelfItem }) {
  return (
    <h3 className={p.sans ? "sans" : "serif"}>
      {p.headline} {p.sans ? <span>{p.em}</span> : <em>{p.em}</em>}
    </h3>
  );
}

export function ProductShelf({ items, also }: { items: ShelfItem[]; also: ShelfItem[] }) {
  const [group, setGroup] = useState<FilterGroup | "all">("all");
  const [open, setOpen] = useState<string | null>(null);
  const [run, setRun] = useState(0); // bump to restart the open demo
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  useScrollLock(open !== null);

  const usedGroups = new Set(items.map((p) => p.group)).size;
  const visible = useMemo(() => items.filter((p) => group === "all" || p.group === group), [items, group]);
  const withDemo = visible.filter((p) => p.demo);
  const current = items.find((p) => p.slug === open) ?? null;
  const nextDemo = current ? withDemo[(withDemo.findIndex((p) => p.slug === current.slug) + 1) % withDemo.length] : null;

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  useEffect(() => () => void (closeTimer.current && clearTimeout(closeTimer.current)), []);
  // A 3D landing scene's app sheet asks for a demo with an "mp-try" event; play it here, in the one demo panel.
  useEffect(() => {
    const onTry = (e: Event) => {
      const slug = (e as CustomEvent<{ slug?: string }>).detail?.slug;
      if (!slug || !items.some((p) => p.slug === slug && p.demo)) return;
      opener.current = document.getElementById(`p-${slug}`)?.closest("article")?.querySelector<HTMLElement>(".shelf-try") ?? null;
      if (closeTimer.current) clearTimeout(closeTimer.current);
      setClosing(false);
      setRun((n) => n + 1);
      setOpen(slug);
    };
    window.addEventListener("mp-try", onTry);
    return () => window.removeEventListener("mp-try", onTry);
  }, [items]);

  function show(slug: string, from?: HTMLElement) {
    if (from) opener.current = from;
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setClosing(false);
    setRun((n) => n + 1);
    setOpen(slug);
  }
  function onClose() {
    setOpen(null);
    setClosing(false);
    opener.current?.focus();
  }
  /** Play the panel's exit (a fade, or a slide down on phones) before it closes. */
  function requestClose() {
    if (closing || !open) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setClosing(true);
    closeTimer.current = setTimeout(() => setOpen(null), reduced ? 0 : 200);
  }

  const Demo = current?.demo?.kind === "builtin" && current.demo.key ? DEMOS[current.demo.key] : null;

  return (
    <>
      {usedGroups > 1 ? (
      <div className="shelf-filters" role="group" aria-label="Show apps for">
        <button type="button" aria-pressed={group === "all"} onClick={() => setGroup("all")}>
          All {items.length}
        </button>
        {GROUPS.map(([g, label]) => {
          const n = items.filter((p) => p.group === g).length;
          return n ? (
            <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(g)}>
              {label} · {n}
            </button>
          ) : null;
        })}
      </div>
      ) : null}

      <div className="shelf-grid" data-rv="">
        {items.map((p) => (
          <article key={p.slug} className="shelf-card" style={colourVars(p)} hidden={group !== "all" && p.group !== group} aria-labelledby={`p-${p.slug}`}>
            <div className="shelf-head">
              <Logo p={p} />
              <div className="shelf-name">
                <b id={`p-${p.slug}`}>{p.name}</b>
                <span>{p.kind}</span>
              </div>
              <span className="shelf-status">{p.status}</span>
            </div>
            <Headline p={p} />
            <p>{p.description}</p>
            {p.facts ? <p className="facts">{p.facts}</p> : null}
            <div className="shelf-actions">
              {p.demo ? (
                <button
                  type="button"
                  className="shelf-try press"
                  aria-haspopup="dialog"
                  onPointerEnter={() => preloadDemo(p.demo?.key)}
                  onFocus={() => preloadDemo(p.demo?.key)}
                  onTouchStart={() => preloadDemo(p.demo?.key)}
                  onClick={(e) => show(p.slug, e.currentTarget)}
                >
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M7 4.5v15l12.5-7.5z" />
                  </svg>
                  {p.demo.button}
                </button>
              ) : null}
              {p.visitHref ? (
                <a className="shelf-visit press" href={p.visitHref}>
                  {p.visitLabel}
                </a>
              ) : null}
            </div>
          </article>
        ))}
      </div>
      {visible.length === 0 ? <p className="shelf-empty">Nothing in this group yet.</p> : null}

      {also.length ? (
        <section className="shelf-also" aria-labelledby="also-h">
          <h2 id="also-h" className="glow">
            Also from <em className="accent-em">the studio</em>
          </h2>
          <ul>
            {also.map((p) => (
              <li key={p.slug}>
                <a href={p.visitHref ?? "#"} style={colourVars(p)}>
                  <Logo p={p} size={44} />
                  <span className="t">
                    <b>{p.name}</b>
                    <span>{p.kind && p.kind !== p.status ? p.kind : p.description}</span>
                  </span>
                  <span className="tag">{p.status} ↗</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <dialog ref={dialog} className="demo-dialog" aria-labelledby="demo-title" onClose={onClose}
        onCancel={(e) => {
          e.preventDefault();
          requestClose();
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) requestClose(); // a click on the backdrop
        }}
        data-closing={closing ? "" : undefined}
        data-lenis-prevent="" style={current ? colourVars(current) : undefined}>
        {current?.demo ? (
          <>
            <header className="demo-top">
              <Logo p={current} size={40} />
              <span className="t">
                <h2 id="demo-title">{current.demo.title}</h2>
                <small>Sample data · nothing is saved or sent</small>
              </span>
              <button type="button" className="btn-ghost" onClick={() => setRun((n) => n + 1)} style={{ borderRadius: 999 }}>
                Start over
              </button>
              <button type="button" className="icon-btn" aria-label="Close demo" onClick={requestClose}>
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </header>
            <div className="demo-body">
              <div className="demo-stage demo-enter" key={`${current.slug}-${run}`}>
                <p className="demo-note">{current.demo.intro}</p>
                {Demo ? <Demo /> : <StepsDemo steps={current.demo.screens} />}
              </div>
              <aside className="demo-side demo-enter late" key={`side-${current.slug}`} aria-label={`About ${current.name}`}>
                <h3>
                  {current.headline} <em style={{ color: "var(--pa)" }}>{current.em}</em>
                </h3>
                <p className="demo-note">{current.description}</p>
                {current.demo.steps.length ? (
                  <ol>
                    {current.demo.steps.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ol>
                ) : null}
                <div className="go">
                  {current.ctaUrl ? (
                    <a className="primary press" href={current.ctaUrl}>
                      {current.demo.cta}
                    </a>
                  ) : null}
                  <div className="links">
                    {current.visitHref && current.visitHref !== current.ctaUrl ? <a href={current.visitHref}>{current.visitLabel}</a> : <span />}
                    {nextDemo && nextDemo.slug !== current.slug ? (
                      <button type="button" onPointerEnter={() => preloadDemo(nextDemo.demo?.key)} onFocus={() => preloadDemo(nextDemo.demo?.key)} onClick={() => show(nextDemo.slug)}>
                        Next demo: {nextDemo.name} →
                      </button>
                    ) : null}
                  </div>
                </div>
              </aside>
            </div>
          </>
        ) : null}
      </dialog>
    </>
  );
}
