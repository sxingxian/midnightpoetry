import { NightSky } from "@/components/landing/NightSky";
import { ScrollFx } from "@/components/landing/ScrollFx";
import SplitText from "@/components/vendor/react-bits/SplitText";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { Catalogue, type GuideDoor } from "@/components/landing/Catalogue";
import { PreviewBar } from "@/components/landing/PreviewBar";
import { WorldLanding } from "@/components/landing/WorldLanding";
import { getCategories, getDemoSteps, getLiveProducts, getPublishedGuides, getPublishedStories } from "@/lib/content/queries";
import type { DemoStep, Product } from "@/lib/content/types";
import { toShelfItem } from "@/lib/content/shelf";
import { publicEnv } from "@/lib/env";
import { resolveLandingScene } from "@/lib/landing";
import type { WorldProduct } from "@/worlds/configs";

export const dynamic = "force-dynamic";

const POEM: [string, string][] = [
  ["When the day lets go of me,", "the quiet begins to talk."],
  ["Nobody watches the work at midnight,", "so it has no reason to lie."],
  ["These are the hours the world gave up.", "I took them, and they built me."],
  ["An idea comes like a lit window", "in a city I thought was asleep."],
  ["I am not chasing the sound of a poem.", "I keep the lamp on until it finds me."],
  ["So I build the way a poem speaks:", "slowly, honestly, and after dark."],
];
const NIGHT_TIMES = ["21:40", "23:05", "00:30", "02:15", "03:50", "05:20"];
const NIGHT_LABELS = ["DUSK", "LATE", "MIDNIGHT", "SMALL HOURS", "BEFORE DAWN", "FIRST LIGHT"];
const DAY_TIMES = ["07:30", "09:10", "11:45", "13:20", "15:50", "17:40"];
const DAY_LABELS = ["MORNING", "MID-MORNING", "NOON", "AFTERNOON", "LATE AFTERNOON", "GOLDEN HOUR"];

async function loadProducts(): Promise<Product[]> {
  try {
    return await getLiveProducts();
  } catch {
    return []; // the poem still renders if the database is unreachable
  }
}

/** One door per live product that has published guides — all of them on this site. */
async function loadGuideDoors(products: Product[]): Promise<GuideDoor[]> {
  try {
    const [guides, categories] = await Promise.all([getPublishedGuides(), getCategories()]);
    const catName = new Map(categories.map((c) => [c.id, c.name]));
    return products
      .map((p) => {
        const mine = guides.filter((g) => g.product_id === p.id);
        const topics = [...new Set(mine.map((g) => catName.get(g.category_id ?? "")).filter(Boolean))].slice(0, 3).join(", ");
        return { slug: p.slug, name: p.name, topics: topics || p.kind, count: mine.length };
      })
      .filter((d) => d.count > 0);
  } catch {
    return [];
  }
}

export default async function Home({ searchParams }: { searchParams: Promise<{ preview?: string | string[] }> }) {
  const [products, stories, { scene, live, preview }] = await Promise.all([loadProducts(), getPublishedStories(), searchParams.then((sp) => resolveLandingScene(sp.preview))]);
  const [doors, steps] = await Promise.all([loadGuideDoors(products), products.some((p) => p.demo_kind === "steps") ? getDemoSteps() : Promise.resolve<DemoStep[]>([])]);
  const supabaseUrl = publicEnv().supabaseUrl;
  const apps = products.filter((p) => p.section === "apps").map((p) => toShelfItem(p, steps, supabaseUrl));
  const also = products.filter((p) => p.section === "also").map((p) => toShelfItem(p, steps, supabaseUrl));
  const catalogue = <Catalogue apps={apps} also={also} stories={stories.filter((s) => s.show_on_landing).slice(0, 3)} doors={doors} supabaseUrl={supabaseUrl} />;

  if (scene !== "classic") {
    const withGuides = new Set(doors.map((d) => d.slug));
    const toWorld = (i: (typeof apps)[number], section: "apps" | "also"): WorldProduct => ({
      slug: i.slug,
      name: i.name,
      kind: i.kind,
      status: i.status,
      headline: i.headline,
      em: i.em,
      description: i.description,
      site: i.visitHref,
      accent: i.colours["pa-d"],
      accentLight: i.colours["pa-l"],
      section,
      group: i.group,
      logo: i.logo,
      tile: i.tile,
      demo: !!i.demo,
      guides: withGuides.has(i.slug),
    });
    return (
      <>
        <WorldLanding world={scene} products={[...apps.map((i) => toWorld(i, "apps")), ...also.map((i) => toWorld(i, "also"))]} catalogue={catalogue} />
        {preview ? <PreviewBar scene={scene} live={live} /> : null}
      </>
    );
  }

  return (
    <div className="landing">
      <a href="#made" className="skip">
        Skip to products
      </a>
      <NightSky />
      <ScrollFx />
      <SiteHeader overlay current="products" sceneToggle />

      <main style={{ position: "relative", zIndex: 1 }}>
        <section id="top" className="hero wrap">
          <p className="eyebrow glow">
            <span className="when-dark">Midnight Poetry Studio · 21:10, lights on</span>
            <span className="when-light">Midnight Poetry Studio · 07:00, lamp off</span>
          </p>
          <h1 className="glow">
            <SplitText tag="span" text="Ideas arrive late." splitType="words" effect="blur" trigger="load" textAlign="left" delay={90} duration={1.1} />{" "}
            <em>
              <SplitText tag="span" text="Stay up with them." splitType="words" effect="blur" trigger="load" textAlign="left" delay={90} duration={1.1} />
            </em>
          </h1>
          <p className="intro glow">
            <span className="when-dark">Scroll and the night goes by — dusk, midnight, the small hours, first light. Whatever got made overnight is waiting at dawn.</span>
            <span className="when-light">Scroll and the day goes by — morning, noon, the long afternoon. Whatever got made is waiting at golden hour.</span>
          </p>
        </section>

        <section aria-label="The poem" className="wrap">
          {POEM.map(([a, b], i) => (
            <article key={i} className="stanza" data-rv="">
              <p className="when glow">
                <span className="when-dark">
                  <time>{NIGHT_TIMES[i]}</time>
                  <small>{NIGHT_LABELS[i]}</small>
                </span>
                <span className="when-light">
                  <time>{DAY_TIMES[i]}</time>
                  <small>{DAY_LABELS[i]}</small>
                </span>
              </p>
              <p className="lines glow">
                {a}
                <em>{b}</em>
              </p>
            </article>
          ))}
        </section>

        {catalogue}
      </main>

      <SiteFooter />
      {preview ? <PreviewBar scene={scene} live={live} /> : null}
    </div>
  );
}
