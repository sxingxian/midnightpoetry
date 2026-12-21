/**
 * The landing scenes an owner can switch between in Admin › Landing scene.
 * "classic" is today's landing page and always the default; the others are the 3D worlds.
 * Keep this list in step with the check constraint in supabase/migrations/20261221000100_landing_scenes.sql.
 */
export const SCENE_IDS = ["classic", "isles", "valley", "studio", "planet", "train", "book", "sky"] as const;
export type SceneId = (typeof SCENE_IDS)[number];
export type WorldId = Exclude<SceneId, "classic">;

export const SCENES: Record<SceneId, { name: string; kind: "2D" | "3D"; blurb: string; thumb: string }> = {
  classic: { name: "Today's landing page", kind: "2D", blurb: "Dusk to Dawn: the poem, the sky and Zeno. Light on every device.", thumb: "/scenes/classic.webp" },
  isles: { name: "Lantern Isles", kind: "3D", blurb: "Snowy islands where each app keeps a lamp. Zetes flies you between them.", thumb: "/scenes/isles.webp" },
  valley: { name: "Lantern Valley", kind: "3D", blurb: "A winter valley village, one building per app, waterfall at the end.", thumb: "/scenes/valley.webp" },
  studio: { name: "The Studio at Night", kind: "3D", blurb: "A calm cutaway studio. Each app is an object on the shelves.", thumb: "/scenes/studio.webp" },
  planet: { name: "Tiny Planet", kind: "3D", blurb: "A small round world to spin, with a hot spring, market and harbour.", thumb: "/scenes/planet.webp" },
  train: { name: "Midnight Train", kind: "3D", blurb: "An observation car through the night, one station per group of apps.", thumb: "/scenes/train.webp" },
  book: { name: "Pop-up Storybook", kind: "3D", blurb: "A book on the desk whose pages fold up into scenes as you scroll.", thumb: "/scenes/book.webp" },
  sky: { name: "Night Sky Map", kind: "3D", blurb: "Each app is a star; each group of apps draws a constellation.", thumb: "/scenes/sky.webp" },
};

export function isSceneId(v: unknown): v is SceneId {
  return typeof v === "string" && (SCENE_IDS as readonly string[]).includes(v);
}

export type SceneSetting = { live: SceneId; next: SceneId | null; at: string | null };

/** The scene visitors see now: a schedule that is due counts as switched, even before anyone saves it. */
export function effectiveScene(s: SceneSetting, now = Date.now()): SceneId {
  if (s.next && s.at && Date.parse(s.at) <= now) return s.next;
  return s.live;
}
