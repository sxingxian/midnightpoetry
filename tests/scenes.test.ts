import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { strictCsp } from "@/lib/csp";
import { SCENE_IDS, effectiveScene, isSceneId } from "@/worlds/scenes";
import { WORLD_CONFIG } from "@/worlds/configs";
import assets from "@/worlds/assets.json";

describe("landing scenes", () => {
  it("knows exactly the scenes the database allows", () => {
    const sql = readFileSync("supabase/migrations/20261221000100_landing_scenes.sql", "utf8");
    const allowed = sql.match(/landing_world in \(([^)]*)\)/)![1]!.match(/'(\w+)'/g)!.map((s) => s.slice(1, -1));
    expect(allowed).toEqual([...SCENE_IDS]);
    expect(isSceneId("planet")).toBe(true);
    expect(isSceneId("../etc")).toBe(false);
    expect(isSceneId(undefined)).toBe(false);
  });

  it("treats a schedule that has come due as live", () => {
    const s = { live: "classic", next: "book", at: "2026-12-24T12:00:00Z" } as const;
    expect(effectiveScene(s, Date.parse("2026-12-24T11:59:00Z"))).toBe("classic");
    expect(effectiveScene(s, Date.parse("2026-12-24T12:00:00Z"))).toBe("book");
    expect(effectiveScene({ live: "studio", next: null, at: null })).toBe("studio");
  });

  it("every world's models exist, under content-hashed names", () => {
    for (const cfg of Object.values(WORLD_CONFIG)) {
      for (const key of [...Object.values(cfg.glb), ...Object.values(cfg.tex ?? {})]) {
        const url = (assets as Record<string, string>)[key];
        expect(url, key).toMatch(/^\/world\/[a-z-]+\.[0-9a-f]{10}\.(glb|webp)$/);
        expect(existsSync(`public${url}`), url).toBe(true);
      }
    }
  });

  it("allows WebAssembly (the model decoder) only where asked, never eval", () => {
    expect(strictCsp({ nonce: "n", wasm: true })).toContain("'wasm-unsafe-eval'");
    expect(strictCsp({ nonce: "n", wasm: true })).not.toContain("'unsafe-eval'");
    expect(strictCsp({ nonce: "n" })).not.toContain("wasm-unsafe-eval");
  });
});
