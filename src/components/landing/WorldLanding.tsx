import "@/app/world.css";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { WorldMount } from "@/components/landing/WorldMount";
import { WORLD_CONFIG, type PlaceId, type WorldProduct } from "@/worlds/configs";
import type { WorldId } from "@/worlds/scenes";

const POEM: [string, string][] = [
  ["When the day lets go of me,", "the quiet begins to talk."],
  ["Nobody watches the work at midnight,", "so it has no reason to lie."],
  ["These are the hours the world gave up.", "I took them, and they built me."],
  ["An idea comes like a lit window", "in a city I thought was asleep."],
  ["I am not chasing the sound of a poem.", "I keep the lamp on until it finds me."],
  ["So I build the way a poem speaks:", "slowly, honestly, and after dark."],
];
const STOPS: [string, string, string, string, PlaceId | "interlude" | "also"][] = [
  ["21:40", "Dusk", "07:30", "Morning", "read"],
  ["23:05", "Late", "09:10", "Mid-morning", "interlude"],
  ["00:30", "Midnight", "11:45", "Noon", "home"],
  ["02:15", "Small hours", "13:20", "Afternoon", "work"],
  ["03:50", "Before dawn", "15:50", "Late afternoon", "money"],
  ["05:20", "First light", "17:40", "Golden hour", "also"],
];
const HEX = /^#[0-9a-f]{6}$/i;

/** Each word in its own span, so the engine can let the words rise in one by one. */
function Words({ text }: { text: string }) {
  const words = text.split(" ");
  return (
    <>
      {words.map((w, i) => (
        <span key={i}>
          <i className="w">{w}</i>
          {i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </>
  );
}

function Chip({ p }: { p: WorldProduct }) {
  return (
    <a className="pchip" href={`#p-${p.slug}`} data-slug={p.slug} style={{ ["--acc" as string]: HEX.test(p.accent) ? p.accent : "#F2B661" }}>
      <span className="pl" style={p.tile && HEX.test(p.tile) ? { background: p.tile } : undefined}>
        {p.logo ? <img src={p.logo} alt="" width={24} height={24} /> : null}
      </span>
      {p.name}
    </a>
  );
}

/**
 * The landing page when an owner has switched on a 3D world. The words, places and apps are all real HTML from
 * the server, so the page reads in full before (or without) the 3D. The product list, demos and guides below are
 * the same as on today's landing page.
 */
export function WorldLanding({ world, products, catalogue }: { world: WorldId; products: WorldProduct[]; catalogue: React.ReactNode }) {
  const cfg = WORLD_CONFIG[world];
  const C = cfg.copy;
  const apps = products.filter((p) => p.section === "apps");
  const also = products.filter((p) => p.section === "also");

  const panel = (z: PlaceId | "interlude" | "also") => {
    if (z === "interlude")
      return (
        <div className="isle">
          <span className="zone-tag">{C.interlude[0]}</span>
          <h2>{C.interlude[1]}</h2>
          <p>{C.interlude[2]}</p>
        </div>
      );
    if (z === "also")
      return also.length ? (
        <div className="isle">
          <span className="zone-tag">{C.also}</span>
          <h2>Also from the studio</h2>
          <p>{also.length === 1 ? "One personal site" : `${also.length} personal sites`}</p>
          <div className="row">
            {also.map((p) => (
              <Chip key={p.slug} p={p} />
            ))}
          </div>
        </div>
      ) : null;
    const place = cfg.places[z];
    const mine = apps.filter((p) => p.group === z);
    return (
      <div className="isle">
        <span className="zone-tag">{place.name}</span>
        <h2>{place.group}</h2>
        <p>
          {mine.length === 1 ? "1 app" : `${mine.length} apps`}
          {mine.length < 8 ? ` · ${8 - mine.length} ${C.free}` : ""}
        </p>
        {mine.length ? (
          <div className="row">
            {mine.map((p) => (
              <Chip key={p.slug} p={p} />
            ))}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="landing world-landing" data-world={world}>
      <a href="#made" className="skip">
        Skip to products
      </a>
      <div className="w-sky" aria-hidden="true" />
      <canvas id="w-canvas" aria-hidden="true" />
      <div id="w-labels" />
      <button type="button" className="w-hello" id="w-hello-zetes" aria-label="Zetes the horse. Say hello." />
      <button type="button" className="w-hello" id="w-hello-zeno" aria-label="Zeno the snow monkey. Say hello." />
      <div id="w-bubble" role="status" hidden />
      <p id="w-live" className="sr-only" aria-live="polite" />

      <SiteHeader overlay current="products" sceneToggle />
      <div className="w-clock" aria-hidden="true">
        <small id="w-clock-l">THE NIGHT SO FAR</small>
        <b id="w-clock">21:10</b>
      </div>
      <div className="w-tools">
        <button type="button" className="w-chip" id="w-mode" aria-pressed="false">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <path d="m15.5 8.5-2 5-5 2 2-5z" />
          </svg>
          <span>{C.modeLabel}</span>
        </button>
        <button type="button" className="w-chip" id="w-tier" title="3D quality on this device">
          Auto
        </button>
      </div>

      <main id="top" style={{ position: "relative", zIndex: 1 }}>
        <div id="w-story">
          <section className="step on">
            <div className="w-panel">
              <p className="eyebrow">Midnight Poetry Studio · {C.eyebrow}</p>
              <h1 className="w-h1">
                Ideas arrive late. <em>Stay up with them.</em>
              </h1>
              <p className="lead">{C.lead}</p>
              <p className="hint">
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  <path d="M12 5v14M6 13l6 6 6-6" />
                </svg>
                Scroll to begin
              </p>
            </div>
          </section>
          {STOPS.map(([t, l, td, ld, z], i) => (
            <section key={t} className="step">
              <div className="w-panel">
                <p className="eyebrow">
                  <span className="when-dark">
                    {t} · {l}
                  </span>
                  <span className="when-light">
                    {td} · {ld}
                  </span>
                </p>
                <p className="poem">
                  <span>
                    <Words text={POEM[i]![0]} />
                  </span>
                  <em>
                    <Words text={POEM[i]![1]} />
                  </em>
                </p>
                {panel(z)}
              </div>
            </section>
          ))}
          <section className="step">
            <div className="w-panel">
              <p className="eyebrow">
                <span className="when-dark">06:00 · Dawn</span>
                <span className="when-light">18:30 · Golden hour</span>
              </p>
              <h2 className="w-h1" style={{ fontSize: "clamp(46px, 6.4vw, 84px)" }}>
                Here’s what got made{" "}
                <em>
                  <span className="when-dark">overnight.</span>
                  <span className="when-light">today.</span>
                </em>
              </h2>
              <p className="lead">{C.dawn.replace("{n}", String(apps.length))}</p>
              <div className="w-cta">
                <button type="button" className="w-btn primary" id="w-explore-end">
                  {C.exploreCta}
                </button>
                <a className="w-btn" href="#made">
                  See every app
                </a>
              </div>
            </div>
          </section>
        </div>

        <div className="w-after">{catalogue}</div>
      </main>
      <div className="w-after">
        <SiteFooter />
      </div>

      <dialog id="w-sheet" aria-labelledby="w-sh-name">
        <div className="sh">
          <div className="sh-top">
            <span className="sh-logo">
              <img id="w-sh-logo" alt="" width={42} height={42} />
            </span>
            <div>
              <h2 id="w-sh-name" />
              <p id="w-sh-kind" />
            </div>
            <button type="button" id="w-sh-close" aria-label="Close">
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <span id="w-sh-status" />
          <p id="w-sh-h" />
          <p id="w-sh-desc" />
          <div className="w-cta">
            <button type="button" className="w-btn primary" id="w-sh-try">
              Try it
            </button>
            <a className="w-btn" id="w-sh-visit" href="#made" rel="noopener">
              Visit
            </a>
            <a className="w-btn" id="w-sh-guides" href="#guides">
              Guides
            </a>
          </div>
        </div>
      </dialog>

      <WorldMount world={world} products={products} />
    </div>
  );
}
