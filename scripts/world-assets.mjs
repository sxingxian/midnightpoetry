// Copies the Blender outputs (blender/out/<world>/…, made by the scripts in blender/ plus gltf-transform meshopt)
// into public/world/ under content-hashed names, and writes src/worlds/assets.json (asset key → URL) and each
// world's derived.json. Hashed names let the files be cached for a year: a rebuilt model gets a new name.
// Usage: node scripts/world-assets.mjs
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const OUT = path.join(ROOT, "blender", "out");
const PUB = path.join(ROOT, "public", "world");

// asset key → file under blender/out
const FILES = {
  zeno: "shared/zeno.opt.glb",
  zetes: "shared/zetes.opt.glb",
  buildings: "shared/buildings.opt.glb",
  objects: "shared/objects.opt.glb",
  "isles-world": "isles/world.opt.glb",
  "isles-kit": "isles/kit.opt.glb",
  "valley-world": "valley/world.opt.glb",
  "studio-room": "studio/room.opt.glb",
  "studio-ao": "studio/room_ao.webp",
  "planet-planet": "planet/planet.opt.glb",
  "train-valley": "train/valley.opt.glb",
  "train-train": "train/train.opt.glb",
  "book-desk": "book/desk.opt.glb",
  "book-popups": "book/popups.opt.glb",
  "sky-hill": "sky/hill.opt.glb",
  "sky-stars": "sky/stars.opt.glb",
};
const DERIVED = ["valley", "studio", "planet", "train", "book", "sky"];

if (existsSync(PUB)) rmSync(PUB, { recursive: true });
mkdirSync(PUB, { recursive: true });
const manifest = {};
for (const [key, rel] of Object.entries(FILES)) {
  const src = path.join(OUT, rel);
  const buf = readFileSync(src);
  const hash = createHash("sha256").update(buf).digest("hex").slice(0, 10);
  const name = `${key}.${hash}${path.extname(rel)}`;
  copyFileSync(src, path.join(PUB, name));
  manifest[key] = `/world/${name}`;
}
writeFileSync(path.join(ROOT, "src", "worlds", "assets.json"), JSON.stringify(manifest, null, 2) + "\n");
for (const w of DERIVED) writeFileSync(path.join(ROOT, "src", "worlds", w, "derived.json"), readFileSync(path.join(OUT, w, "derived.json")));
writeFileSync(path.join(ROOT, "src", "worlds", "isles", "derived.json"), readFileSync(path.join(ROOT, "blender", "isles", "world-layout.json")));
const total = readdirSync(PUB).reduce((n, f) => n + readFileSync(path.join(PUB, f)).length, 0);
console.log(`public/world: ${Object.keys(manifest).length} files, ${Math.round(total / 1024)} KB`);
