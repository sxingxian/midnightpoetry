/**
 * What each 3D world says and holds, without any 3D code: the places (one per group of apps), the objects an app
 * can be in that world, which models to load, the light, and the words for the story. The landing page reads this
 * on the server to write the story; the world's own code (src/worlds/<id>/world.ts) reads it in the browser.
 */
import type { WorldId } from "./scenes";

export type PlaceId = "read" | "home" | "work" | "money";
export type WorldProduct = {
  slug: string;
  name: string;
  kind: string;
  status: string;
  headline: string;
  em: string;
  description: string;
  site: string | null;
  accent: string;
  accentLight: string;
  section: "apps" | "also";
  group: PlaceId;
  logo: string | null;
  tile: string | null;
  demo: boolean;
  guides: boolean;
};

type Sky = { top?: string; mid?: string; bot?: string; fog?: string; hemi?: [number, number, number]; key?: [number, number] };
export type WorldConfig = {
  places: Record<PlaceId, { name: string; group: string; object: string }>;
  objects: Record<string, string>;
  objectFor?: (p: WorldProduct) => string | undefined;
  alsoObject: string;
  kits: string[];
  kitPrefix: string;
  emptyKit: string | null;
  minShown?: number;
  /** model key in the world code → asset key in src/worlds/assets.json */
  glb: Record<string, string>;
  tex?: Record<string, string>;
  logoFlipY?: boolean;
  fog?: number;
  fov?: [number, number];
  exposure?: [number, number];
  bloom?: number;
  keyNoShadow?: number;
  dawnFrom?: number;
  accentGlow?: number;
  shadows?: boolean;
  starsBelow?: boolean;
  night?: Sky;
  dawn?: Sky;
  day?: Sky;
  gold?: Sky;
  copy: {
    eyebrow: string;
    lead: string;
    modeLabel: string;
    interlude: [string, string, string];
    also: string;
    free: string;
    dawn: string;
    exploreCta: string;
  };
};

const GROUPS: Record<PlaceId, string> = { read: "Read, reflect & create", home: "Home & family", work: "Work & chats", money: "Money & plans" };
const place = (id: PlaceId, name: string, object: string) => ({ name, group: GROUPS[id], object });

// First picks per app; a new app takes its place's own object.
const HOUSE: Record<string, string> = { zeno: "shop", zotikos: "boathouse", zorion: "teahouse", zora: "tower", irori: "cottage", zia: "greenhouse", zyra: "shop", niko: "teahouse", morpho: "workshop", zorix: "tower", metadosi: "cottage", digibook: "tower", astro: "dome", zephyr: "greenhouse", sxingxian: "cottage", theseahfamily: "cottage" };
const OBJECT: Record<string, string> = { zeno: "jar", zotikos: "globe", zorion: "lamp", zora: "clock", irori: "jar", zia: "plant", zyra: "book", niko: "radio", morpho: "frame", zorix: "lamp", metadosi: "clock", digibook: "book", astro: "globe", zephyr: "frame", sxingxian: "frame", theseahfamily: "frame" };
const PAPER: Record<string, string> = { zeno: "lantern", zotikos: "banner", zorion: "star", zora: "star", irori: "lantern", zia: "card", zyra: "card", niko: "banner", morpho: "star", zorix: "lantern", metadosi: "card", digibook: "card", astro: "star", zephyr: "banner", sxingxian: "banner", theseahfamily: "lantern" };
const STAR: Record<string, string> = { digibook: "lantern", astro: "orb", zephyr: "kite", zora: "orb", irori: "lantern", zia: "kite", zyra: "comet", niko: "kite", morpho: "orb", zorix: "lantern", metadosi: "comet", zeno: "lantern", zotikos: "kite", zorion: "orb", sxingxian: "orb", theseahfamily: "lantern" };
const HOUSES = { cottage: "Cottage", tower: "Lamp tower", dome: "Observatory", shop: "Shop", workshop: "Workshop", teahouse: "Teahouse", boathouse: "Boathouse", greenhouse: "Greenhouse" };
const OBJECTS = { book: "Book", globe: "Globe", jar: "Lantern jar", radio: "Radio", clock: "Clock", plant: "Plant", frame: "Frame", lamp: "Table lamp" };
const MASCOTS = { zeno: "zeno", zetes: "zetes" };

export const WORLD_CONFIG: Record<WorldId, WorldConfig> = {
  isles: {
    places: { read: place("read", "The library isle", "pavilion"), home: place("home", "The hearth isle", "pavilion"), work: place("work", "The market isle", "pavilion"), money: place("money", "The harbour isle", "pavilion") },
    objects: { pavilion: "Pavilion" },
    alsoObject: "pavilion",
    kits: ["kit"], kitPrefix: "", emptyKit: "plot_empty", minShown: 8,
    glb: { world: "isles-world", kit: "isles-kit", ...MASCOTS },
    logoFlipY: true,
    fog: 0.0085, fov: [42, 55], exposure: [1.0, 0.95], bloom: 0.75, keyNoShadow: 1, shadows: false,
    night: { top: "#03050F", mid: "#1B2458", bot: "#0D1230", fog: "#0F1538", hemi: [0x8796d8, 0x161a35, 0.75], key: [0xb9c8ff, 0.9] },
    dawn: { top: "#0E1438", mid: "#C77A6A", bot: "#2A2346", fog: "#4A3A5E" },
    day: { top: "#5E9BE0", mid: "#CFE4F6", bot: "#9DB8D8", fog: "#BBD3EC", hemi: [0xdbe8ff, 0x8a8f9e, 1.35], key: [0xfff1dc, 2.2] },
    dawnFrom: 0.7,
    copy: {
      eyebrow: "Lantern Isles",
      lead: "Every app the studio makes has a lamp on these isles. Scroll and Zetes flies you between them through the night; at dawn, wander on your own.",
      modeLabel: "Explore the isles",
      interlude: ["The hub", "The tower lamp", "Zeno soaks in the onsen under the tower lamp while Zetes circles the isles."],
      also: "The little isle", free: "plots open",
      dawn: "{n} apps on four isles, and open plots waiting for the next idea. Explore on your own, or see every app as a list.",
      exploreCta: "Explore the isles",
    },
  },
  valley: {
    places: { read: place("read", "Sky Observatory", "dome"), home: place("home", "Lantern Valley", "cottage"), work: place("work", "Night Market Town", "shop"), money: place("money", "Moonlit Harbour", "boathouse") },
    objects: HOUSES,
    objectFor: (p) => HOUSE[p.slug],
    alsoObject: "cottage",
    kits: ["buildings"], kitPrefix: "style_", emptyKit: "plot_empty", minShown: 8,
    glb: { world: "valley-world", buildings: "buildings", ...MASCOTS },
    fog: 0.0062, fov: [45, 58], exposure: [1.15, 1.05], bloom: 0.7, keyNoShadow: 0.8, dawnFrom: 0.72,
    night: { hemi: [0x7f8ed0, 0x12152c, 0.55], key: [0xb9c8ff, 0.85] },
    dawn: { top: "#121A44", mid: "#D98872", bot: "#3A2C4E", fog: "#5A4466" },
    day: { hemi: [0xdbe8ff, 0x8a8f9e, 1.3], key: [0xfff1dc, 2.4] },
    copy: {
      eyebrow: "Lantern Valley",
      lead: "Every app the studio makes has a lamp in this valley. Scroll and Zetes flies you down it through the night, from the observatory to the sea. At dawn, wander on your own.",
      modeLabel: "Explore the valley",
      interlude: ["The falls", "Lanterns on the river", "The river starts at the observatory and drops into the valley. Every lantern on it is a night's work."],
      also: "The lighthouse", free: "plots open",
      dawn: "{n} apps in four places, and open plots waiting for the next idea. Wander the valley on your own, or see every app as a list.",
      exploreCta: "Explore the valley",
    },
  },
  studio: {
    places: { read: place("read", "The library loft", "book"), home: place("home", "The hearth", "clock"), work: place("work", "The workbench", "radio"), money: place("money", "The counter", "lamp") },
    objects: OBJECTS,
    objectFor: (p) => OBJECT[p.slug],
    alsoObject: "frame",
    kits: ["objects"], kitPrefix: "obj_", emptyKit: "slot_empty", minShown: 8,
    glb: { room: "studio-room", objects: "objects", ...MASCOTS },
    tex: { ao: "studio-ao" },
    fog: 0.006, fov: [40, 56], exposure: [1.25, 1.12], bloom: 0.55, keyNoShadow: 0.55,
    copy: {
      eyebrow: "After dark",
      lead: "This is the studio at night. Every app has a place on its shelves, lit in its own colour. Scroll through the night with Zetes and Zeno; at dawn, look around on your own.",
      modeLabel: "Look around",
      interlude: ["The window", "Snow on the sill", "Zetes takes a turn round the house while the work settles. Everything that glows in here is an app."],
      also: "By the door", free: "places free",
      dawn: "{n} apps on the shelves, and room for the next idea. Look around the studio on your own, or see every app as a list.",
      exploreCta: "Look around the studio",
    },
  },
  planet: {
    places: { read: place("read", "The observatory hill", "dome"), home: place("home", "The hot spring", "cottage"), work: place("work", "The market square", "shop"), money: place("money", "The harbour", "boathouse") },
    objects: HOUSES,
    objectFor: (p) => HOUSE[p.slug],
    alsoObject: "cottage",
    kits: ["buildings"], kitPrefix: "style_", emptyKit: "plot_empty", minShown: 8,
    glb: { planet: "planet-planet", buildings: "buildings", ...MASCOTS },
    fog: 0.0012, starsBelow: true, fov: [40, 52], exposure: [1.2, 1.05], bloom: 0.6, keyNoShadow: 0.8,
    night: { hemi: [0x7d8ccc, 0x4a5584, 0.85], bot: "#05081A", mid: "#0E1438", top: "#02030A", fog: "#0A0F28" },
    dawn: { top: "#141A42", mid: "#D99478", bot: "#24203E", fog: "#3A3050" },
    day: { hemi: [0xdfe8ff, 0xb8c4dc, 1.5], top: "#3D7FD0", mid: "#BFDDF5", bot: "#8DB0D8", fog: "#A9C8E8" },
    copy: {
      eyebrow: "A tiny planet",
      lead: "The studio is a small snowy world, and every app is a house on it, lit in its own colour. Scroll and the planet turns through the night with Zetes and Zeno; at dawn, spin it yourself.",
      modeLabel: "Spin the planet",
      interlude: ["The far side", "Moonrise", "Zetes circles the planet while the moon comes up over its edge. Every lit window is an app."],
      also: "The lighthouse", free: "plots free",
      dawn: "{n} apps on one small planet, and plots waiting for the next idea. Spin it yourself, or see every app as a list.",
      exploreCta: "Spin the planet",
    },
  },
  train: {
    places: { read: place("read", "Starlight Halt", "book"), home: place("home", "Hearthside", "clock"), work: place("work", "Market Junction", "radio"), money: place("money", "Ledger Lane", "lamp") },
    objects: OBJECTS,
    objectFor: (p) => OBJECT[p.slug],
    alsoObject: "frame",
    kits: ["objects"], kitPrefix: "obj_", emptyKit: "slot_empty", minShown: 8,
    glb: { valley: "train-valley", train: "train-train", objects: "objects", buildings: "buildings", ...MASCOTS },
    fog: 0.0045, fov: [40, 54], exposure: [1.25, 1.08], bloom: 0.6, keyNoShadow: 0.7, dawnFrom: 0.8,
    night: { hemi: [0x7d8ccc, 0x3a3a50, 0.55] },
    copy: {
      eyebrow: "The midnight train",
      lead: "A night train runs round the studio’s valley. Every station is a group of apps, set out on lit plinths along the platform. Ride it through the night with Zetes and Zeno; at dawn, look around on your own.",
      modeLabel: "Look around",
      interlude: ["The viaduct", "Over the frozen river", "The train crosses the viaduct under the moon, and Zetes keeps pace alongside."],
      also: "The terminus", free: "plinths free",
      dawn: "{n} apps along one line, and empty plinths waiting for the next idea. Look around the valley, or see every app as a list.",
      exploreCta: "Look around the valley",
    },
  },
  book: {
    places: { read: place("read", "Chapter one: The observatory", "card"), home: place("home", "Chapter three: The hearth", "lantern"), work: place("work", "Chapter four: The market", "card"), money: place("money", "Chapter five: The harbour", "banner") },
    objects: { card: "Paper card", banner: "Banner", lantern: "Paper lantern", star: "Paper star" },
    objectFor: (p) => PAPER[p.slug],
    alsoObject: "banner",
    kits: ["popups"], kitPrefix: "pop_", emptyKit: "pop_empty", minShown: 8,
    glb: { desk: "book-desk", popups: "book-popups", ...MASCOTS },
    fog: 0.02, fov: [40, 52], exposure: [1.3, 1.05], bloom: 0.5, keyNoShadow: 0.6, dawnFrom: 0.8, accentGlow: 0.9,
    night: { top: "#0B0A12", mid: "#14111C", bot: "#0B0A12", fog: "#0F0D16", hemi: [0x6f7fc0, 0x2a1f1a, 0.4], key: [0xa9bcff, 0.9] },
    dawn: { top: "#2A1E2A", mid: "#4A3036", bot: "#2A1E2A", fog: "#3A2A30" },
    day: { top: "#EDE5D8", mid: "#E9E1D4", bot: "#D9CFC0", fog: "#E6DDCF", hemi: [0xfff4e6, 0xb8a58e, 1.3], key: [0xfff1dc, 2.6] },
    gold: { top: "#F0D2B4", mid: "#EBC6A4", bot: "#D9B595", fog: "#E8C7A6" },
    copy: {
      eyebrow: "A pop-up storybook",
      lead: "The studio’s night, told as a pop-up book on the desk. Scroll and the pages turn; each chapter unfolds a group of apps in paper. Zeno reads along and Zetes flies over the pages. At dawn, look around the desk on your own.",
      modeLabel: "Look around",
      interlude: ["Chapter two", "Moonrise", "A paper moon comes up over the page, and Zetes flies across it."],
      also: "Chapter six: The lighthouse", free: "places free",
      dawn: "{n} apps in one book, and pages waiting for the next idea. Look around the desk, or see every app as a list.",
      exploreCta: "Look around the desk",
    },
  },
  sky: {
    places: { read: place("read", "The Reader", "orb"), home: place("home", "The Lantern", "lantern"), work: place("work", "The Bell", "comet"), money: place("money", "The Ship", "kite") },
    objects: { orb: "Star orb", lantern: "Sky lantern", kite: "Kite", comet: "Comet" },
    objectFor: (p) => STAR[p.slug],
    alsoObject: "orb",
    kits: ["stars"], kitPrefix: "sky_", emptyKit: "sky_empty", minShown: 8,
    glb: { hill: "sky-hill", stars: "sky-stars", buildings: "buildings", ...MASCOTS },
    fog: 0.0016, fov: [42, 56], exposure: [1.2, 1.05], bloom: 0.8, keyNoShadow: 0.8, dawnFrom: 0.78, accentGlow: 1.5, shadows: true,
    night: { top: "#02030C", mid: "#101A44", bot: "#0A1030", fog: "#0C1234", hemi: [0x6f80c8, 0x2a2a40, 0.6], key: [0xa9bcff, 1.0] },
    copy: {
      eyebrow: "A night sky map",
      lead: "Look up from the studio’s hill: every group is a constellation, and every app is a star, lit in its own colour. Scroll through the night while Zetes flies the lines and Zeno keeps watch from the bench; at dawn, look around the sky on your own.",
      modeLabel: "Look around",
      interlude: ["Over the valley", "Moonrise", "The moon comes up over the valley, and Zetes crosses in front of it."],
      also: "The Twins", free: "stars free",
      dawn: "{n} apps across one sky, and room for new stars. Look around the sky on your own, or see every app as a list.",
      exploreCta: "Look around the sky",
    },
  },
};
