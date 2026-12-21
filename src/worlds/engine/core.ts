// @ts-nocheck -- three.js scene code ported from the Blender prototypes; typed at its edges (src/worlds/load.ts).
// The shared engine for the landing page's 3D worlds. Everything that is the same in every world lives here: the
// app sheet, the poem's word reveal, light and dark (following the site's theme), quality tiers, the renderer and
// sky, the mascots' rigs, the scroll story, Look around, labels and the frame loop. Each world (src/worlds/<id>/
// world.ts) supplies its Blender models, its slots, its camera views and how things move.
//
// Safety: product text only ever reaches the page through textContent, attributes set with setAttribute, or the
// server-rendered markup; nothing here builds HTML from strings.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import Lenis from "lenis";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import ASSETS from "../assets.json";

gsap.registerPlugin(ScrollTrigger);

/**
 * Starts a world inside `root` (the server-rendered landing markup). Resolves to a function that stops it and
 * frees the GPU. Throws if WebGL or a model fails, so the caller can fall back to the 2D page.
 */
export async function run(defineWorld, cfg, { root, products: input, derived, signal }) {
  const W = derived;
  const html = document.documentElement;
  const $ = (s) => root.querySelector(s);
  const on = (t, ev, fn, opt) => t.addEventListener(ev, fn, { ...opt, signal });
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let lenis = null, composer = null, bloom = null, progress = 0, mode = "story", rafId = 0, disposed = false;
  const P = (x, y, z) => new THREE.Vector3(x, y, z);
  const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const hex = (v) => (/^#[0-9a-f]{6}$/i.test(v || "") ? v : "#F2B661");
  const ease = (t) => t * t * (3 - 2 * t);
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const wide = () => innerWidth >= 900;
  const is2d = () => html.getAttribute("data-scene") === "2d";

  const PLACES = cfg.places;
  const ORDER = ["read", "home", "work", "money"];
  const OBJECTS = Object.keys(cfg.objects);
  const products = input.slice();
  const placeOf = (p) => (p.section === "also" ? "also" : p.group);
  const objectOf = (p) => {
    const o = cfg.objectFor?.(p);
    return OBJECTS.includes(o) ? o : placeOf(p) === "also" ? cfg.alsoObject : PLACES[placeOf(p)]?.object || OBJECTS[0];
  };
  let theme = html.getAttribute("data-theme") === "light" ? "light" : "dark";

  // ---------------------------------------------------------------- the app sheet (opened from an object or a chip)
  const sheet = $("#w-sheet");
  let lastFocus = null, sheetSlug = null;
  function openSheet(slug) {
    const p = products.find((x) => x.slug === slug);
    if (!p || !sheet) return;
    lastFocus = document.activeElement;
    sheetSlug = slug;
    sheet.style.setProperty("--acc", theme === "dark" ? hex(p.accent) : hex(p.accentLight));
    const logo = $("#w-sh-logo");
    if (p.logo) { logo.setAttribute("src", p.logo); logo.hidden = false; } else logo.hidden = true;
    logo.parentElement.style.background = p.tile && /^#[0-9a-f]{6}$/i.test(p.tile) ? p.tile : "";
    $("#w-sh-name").textContent = p.name;
    const z = placeOf(p);
    $("#w-sh-kind").textContent = `${p.kind} · ${z === "also" ? "Also from the studio" : PLACES[z].group}`;
    const h = $("#w-sh-h");
    h.textContent = p.headline + " ";
    const em = document.createElement("em"); em.textContent = p.em; h.append(em);
    $("#w-sh-desc").textContent = p.description;
    $("#w-sh-status").textContent = p.status;
    const visit = $("#w-sh-visit");
    const ok = typeof p.site === "string" && /^https:\/\//.test(p.site);
    visit.hidden = !ok;
    if (ok) visit.setAttribute("href", p.site);
    visit.textContent = `Visit ${p.name}`;
    $("#w-sh-try").hidden = !p.demo;
    const guides = $("#w-sh-guides");
    guides.hidden = !p.guides;
    guides.setAttribute("href", `/guides?product=${encodeURIComponent(p.slug)}`);
    sheet.showModal();
    lenis?.stop();
  }
  if (sheet) {
    on(sheet, "close", () => { if (mode === "story") lenis?.start(); lastFocus?.focus?.(); });
    on($("#w-sh-close"), "click", () => sheet.close());
    on(sheet, "click", (e) => { if (e.target === sheet) sheet.close(); });
    // "Try it" hands over to the product shelf's demo panel, so there is one demo player on the page.
    on($("#w-sh-try"), "click", () => {
      const slug = sheetSlug;
      sheet.close();
      if (slug) window.dispatchEvent(new CustomEvent("mp-try", { detail: { slug } }));
    });
  }
  // the place chips are links to the app's card (so they work in 2D); with the world running they open the sheet
  on(root, "click", (e) => { const b = e.target.closest?.("a[data-slug]"); if (b && root.contains(b)) { e.preventDefault(); openSheet(b.dataset.slug); } });

  // ---------------------------------------------------------------- the poem: words rise in, slowly
  function revealStep(step) {
    const ws = step?.querySelectorAll(".w");
    if (!ws?.length) return;
    if (reduced) { gsap.set(ws, { opacity: 1, y: 0, filter: "none" }); return; }
    gsap.fromTo(ws, { opacity: 0, y: 10, filter: "blur(5px)" }, { opacity: 1, y: 0, filter: "blur(0px)", duration: 1.2, ease: "power2.out", stagger: 0.08, overwrite: true });
  }

  // ---------------------------------------------------------------- quality tiers
  const TIERS = ["lite", "standard", "high"];
  function autoTier() {
    const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
    const coarse = matchMedia("(pointer: coarse)").matches, small = Math.min(screen.width, screen.height) < 500;
    if (mem <= 2 || cores <= 2) return "lite";
    if (coarse || small || cores < 8) return "standard";
    return "high";
  }
  let tierPref = "auto";
  try { const v = localStorage.getItem("mp-quality"); if (["auto", "high", "standard", "lite"].includes(v)) tierPref = v; } catch {}
  let tier = tierPref === "auto" ? autoTier() : tierPref;
  const slow = { sum: 0, n: 0 };

  // ---------------------------------------------------------------- renderer, scene, camera, sky
  const canvas = $("#w-canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: tier !== "lite", powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 1400);
  const fog = new THREE.FogExp2(0x0b1030, cfg.fog ?? 0.006);
  scene.fog = fog;
  const skyU = { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, bot: { value: new THREE.Color() } };
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: "varying vec3 vP; uniform vec3 top, mid, bot; void main(){ float h = vP.y; vec3 c = h > 0. ? mix(mid, top, smoothstep(0., .55, h)) : mix(mid, bot, smoothstep(0., .3, -h)); gl_FragColor = vec4(c, 1.); }",
  }));
  scene.add(skyDome);
  const starGeo = new THREE.BufferGeometry();
  {
    const n = tier === "lite" ? 600 : 1500, p = new Float32Array(n * 3), lowest = cfg.starsBelow ? -0.9 : 0.08;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, y = lowest + Math.random() * (0.98 - lowest), r = Math.sqrt(1 - y * y);
      p.set([Math.cos(a) * r * 640, y * 640, Math.sin(a) * r * 640], i * 3);
    }
    starGeo.setAttribute("position", new THREE.BufferAttribute(p, 3));
  }
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.5, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 }));
  scene.add(stars);
  function radialTex(stops, size = 128) {
    const c = document.createElement("canvas"); c.width = c.height = size;
    const g = c.getContext("2d"), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(([o, col]) => gr.addColorStop(o, col));
    g.fillStyle = gr; g.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex([[0, "#F6F2E6"], [0.3, "#F1ECDD"], [0.35, "rgba(236,232,221,.22)"], [1, "rgba(0,0,0,0)"]]), fog: false, depthWrite: false }));
  moon.scale.setScalar(70); moon.position.set(60, 150, -380);
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex([[0, "#FFF7DC"], [0.28, "#FFEFC4"], [0.36, "rgba(255,214,140,.35)"], [1, "rgba(0,0,0,0)"]]), fog: false, depthWrite: false }));
  sun.scale.setScalar(120); sun.position.set(150, 120, -360);
  scene.add(moon, sun);
  const hemi = new THREE.HemisphereLight(0x7d8ccc, 0x3a2a20, 0.75);
  const key = new THREE.DirectionalLight(0xa9bcff, 1.2); // the moon, or the sun by day
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03;
  scene.add(hemi, key, key.target);

  // ---------------------------------------------------------------- models (same-origin, hashed file names)
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const url = (k) => { const u = ASSETS[k]; if (!u) throw new Error(`unknown asset ${k}`); return u; };
  const glb = Object.fromEntries(await Promise.all(Object.entries(cfg.glb).map(async ([k, a]) => [k, await loader.loadAsync(url(a))])));
  const tex = Object.fromEntries(await Promise.all(Object.entries(cfg.tex || {}).map(async ([k, a]) => {
    const t = await new THREE.TextureLoader().loadAsync(url(a)); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return [k, t];
  })));
  if (disposed || signal?.aborted) { renderer.dispose(); return () => {}; }
  const glowMats = []; // [material, night strength]
  const collectGlow = (r) => r.traverse((o) => {
    if (!o.isMesh) return;
    [].concat(o.material).forEach((m) => {
      if (m.name === "glint") m.emissiveIntensity = 0.45; // a sparkle in the eye, not a glow
      if (m.emissive && m.emissiveIntensity > 0 && m.emissive.getHex() !== 0 && !glowMats.some(([x]) => x === m)) glowMats.push([m, m.emissiveIntensity]);
    });
  });
  function rig(gltf, scale) {
    const r = gltf.scene; r.scale.setScalar(scale);
    r.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    const mixer = new THREE.AnimationMixer(r);
    const acts = Object.fromEntries(gltf.animations.map((c) => [c.name, mixer.clipAction(c)]));
    let cur = null;
    const play = (name, fade = 0.6, once = false) => {
      const a = acts[name]; if (!a || cur === a) return;
      a.reset(); a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); a.clampWhenFinished = once; a.play();
      if (cur) cur.crossFadeTo(a, reduced ? 0 : fade, false);
      cur = a;
    };
    collectGlow(r);
    return { root: r, mixer, play, get current() { return cur?.getClip().name; } };
  }

  const ctx = { gsap, scene, camera, renderer, glb, tex, W, P, v3, rig, radialTex, collectGlow, hemi, key, stars, moon, sun, skyDome, fog,
    get tier() { return tier; }, get theme() { return theme; }, reduced, wide, ease, clamp01, products, placeOf, objectOf, places: PLACES };
  const world = await defineWorld(ctx);
  const { zetes, zeno } = world;

  // ---------------------------------------------------------------- the apps, each placed in its slot
  const kit = {};
  for (const k of cfg.kits) glb[k].scene.children.forEach((c) => { kit[c.name] = c; });
  const placed = new THREE.Group(); scene.add(placed);
  const pickables = [];
  const items = new Map(); // slug -> { g, accent, cloth, sign, p, holder }
  const logoTex = new Map();
  async function logoTexture(p) {
    if (logoTex.has(p.slug)) return logoTex.get(p.slug);
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const g = c.getContext("2d");
    g.fillStyle = p.tile && /^#[0-9a-f]{6}$/i.test(p.tile) ? p.tile : "#0C1024"; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = hex(p.accent); g.lineWidth = 8; g.strokeRect(4, 4, 248, 248);
    if (p.logo) {
      const img = new Image(); img.crossOrigin = "anonymous"; img.src = p.logo;
      try { await img.decode(); g.drawImage(img, 40, 40, 176, 176); } catch { /* the frame and colour stay */ }
    } else {
      g.fillStyle = hex(p.accent); g.font = "600 150px Geist, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText((p.name[0] || "?").toUpperCase(), 128, 138);
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    t.flipY = !!cfg.logoFlipY; // glTF convention writes v downwards
    logoTex.set(p.slug, t); return t;
  }
  function makeObject(p, style) {
    const g = (kit[cfg.kitPrefix + style] || kit[cfg.kitPrefix + OBJECTS[0]]).clone(true);
    let accent = null, cloth = null, sign = null;
    g.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true; o.userData.slug = p.slug; pickables.push(o);
      const n = o.material.name;
      if (n === "accent") accent = o.material = accent || o.material.clone();
      else if (n === "accentCloth") cloth = o.material = cloth || o.material.clone();
      else if (n === "glass" || n === "glassHouse") o.material = Object.assign(o.material.clone(), { transparent: true, opacity: 0.3, roughness: 0.05, depthWrite: false });
      else if (n === "sign") {
        sign = o.material = new THREE.MeshStandardMaterial({ roughness: 0.55, emissive: 0xffffff, emissiveIntensity: 0.3, side: THREE.DoubleSide });
        const m = o.material;
        logoTexture(p).then((t) => { m.map = t; m.emissiveMap = t; m.needsUpdate = true; });
      }
    });
    return { g, accent, cloth, sign };
  }
  const _q = new THREE.Quaternion();
  function placeAll() {
    placed.clear(); pickables.length = 0; items.clear();
    world.beforePlace?.();
    for (const z of [...ORDER, "also"]) {
      const slots = world.slots(z);
      const mine = products.filter((p) => placeOf(p) === z);
      const show = Math.min(slots.length, Math.max(z === "also" ? 2 : cfg.minShown ?? 8, mine.length));
      for (let i = 0; i < show; i++) {
        const sl = slots[i], p = mine[i];
        const holder = new THREE.Group();
        holder.position.set(sl.x, sl.y, sl.z);
        if (sl.q) holder.quaternion.copy(_q.fromArray(sl.q)); else holder.rotation.y = sl.face || 0;
        holder.scale.setScalar(sl.s ?? 1);
        const base = world.slotBase?.(holder, sl, i, !!p) || {}; // a pad, a stone or a plinth under the slot
        if (p) {
          const b = makeObject(p, objectOf(p));
          if (base.y) b.g.position.y = base.y;
          if (base.s) b.g.scale.setScalar(base.s);
          holder.add(b.g);
          items.set(p.slug, { ...b, p, holder });
        } else if (!sl.wall && cfg.emptyKit && kit[cfg.emptyKit]) holder.add(kit[cfg.emptyKit].clone(true));
        if (!world.adopt?.(z, holder, sl, i)) placed.add(holder); // a world can carry slots on moving parts (pages)
      }
    }
    world.afterPlace?.(items);
  }
  placeAll();

  // ---------------------------------------------------------------- the story: a camera spline with a long pause at each stop
  let KEYS = world.keys(), posCurve, tgtCurve;
  const buildCurves = () => { posCurve = new THREE.CatmullRomCurve3(KEYS.map((k) => k.pos), false, "centripetal"); tgtCurve = new THREE.CatmullRomCurve3(KEYS.map((k) => k.tgt), false, "centripetal"); };
  buildCurves();
  const NIGHT = ["21:10", "21:40", "23:05", "00:30", "02:15", "03:50", "05:20", "06:00"];
  const DAY = ["07:00", "07:30", "09:10", "11:45", "13:20", "15:50", "17:40", "18:30"];
  const hold = (p) => { const i = Math.floor(p), f = p - i; return Math.min(KEYS.length - 1, i + ease(clamp01((f - 0.22) / 0.56))); };
  const camPos = new THREE.Vector3(), camTgt = new THREE.Vector3();
  let tickerFn = null;
  if (!reduced) {
    lenis = new Lenis({ lerp: 0.12, smoothWheel: true, wheelMultiplier: 1.1 }); // touch stays native
    lenis.on("scroll", ScrollTrigger.update);
    tickerFn = (t) => lenis.raf(t * 1000);
    gsap.ticker.add(tickerFn);
    gsap.ticker.lagSmoothing(0);
  }
  const steps = [...root.querySelectorAll(".step")];
  let stepOn = -1;
  const clockEl = $("#w-clock");
  const story = ScrollTrigger.create({
    trigger: $("#w-story"), start: "top top", end: "bottom bottom", scrub: reduced ? false : 0.9,
    onUpdate: (st) => {
      const raw = st.progress * (KEYS.length - 1);
      progress = reduced ? Math.round(raw) : raw;
      const i = Math.round(raw);
      if (clockEl) clockEl.textContent = (theme === "dark" ? NIGHT : DAY)[i];
      if (i !== stepOn) { stepOn = i; steps.forEach((s, k) => s.classList.toggle("on", k === i)); revealStep(steps[i]); }
    },
  });
  // where the page already is (a reload halfway down): sync the story before the first frame
  { const raw = story.progress * (KEYS.length - 1); progress = reduced ? Math.round(raw) : raw; stepOn = Math.round(raw); steps.forEach((s, k) => s.classList.toggle("on", k === stepOn)); }

  // ---------------------------------------------------------------- Look around
  const controls = new OrbitControls(camera, canvas);
  // OrbitControls sets touch-action:none on the canvas, which stops phones scrolling the page. Only Look around takes touch.
  canvas.style.touchAction = "pan-y";
  Object.assign(controls, { enabled: false, enableDamping: true, dampingFactor: 0.08, enablePan: true, screenSpacePanning: true }, world.explore.limits);
  const modeBtn = $("#w-mode");
  const modeLabel = modeBtn?.querySelector("span");
  let flyTo = null;
  function setMode(m) {
    mode = m; html.dataset.mode = m;
    modeBtn?.setAttribute("aria-pressed", String(m === "explore"));
    if (modeLabel) modeLabel.textContent = m === "explore" ? "Back to the story" : cfg.copy.modeLabel;
    controls.enabled = m === "explore";
    canvas.style.touchAction = m === "explore" ? "none" : "pan-y";
    if (m === "explore") {
      camera.up.set(0, 1, 0); controls.object.up.set(0, 1, 0); controls.update();
      controls.target.copy(world.explore.target);
      if (!flyTo) flyTo = { fp: camera.position.clone(), ft: camTgt.clone(), tp: world.explore.from().pos, tt: world.explore.target.clone(), t: reduced ? 1 : 0 };
      lenis?.stop();
    } else lenis?.start();
  }
  if (modeBtn) on(modeBtn, "click", () => setMode(mode === "story" ? "explore" : "story"));
  const endBtn = $("#w-explore-end");
  if (endBtn) on(endBtn, "click", () => setMode("explore"));
  on(document, "keydown", (e) => { if (e.key === "Escape" && mode === "explore" && !sheet?.open) setMode("story"); });
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let down = null;
  const toNdc = (e) => { const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); };
  on(canvas, "pointerdown", (e) => { down = [e.clientX, e.clientY]; });
  on(canvas, "pointerup", (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    toNdc(e);
    const hit = ray.intersectObjects(pickables, false)[0];
    if (hit) return openSheet(hit.object.userData.slug);
    if (ray.intersectObject(zetes.root, true)[0]) return hello("zetes");
    if (ray.intersectObject(zeno.root, true)[0]) return hello("zeno");
  });
  on(canvas, "pointermove", (e) => { if (e.pointerType !== "mouse") return; toNdc(e); canvas.style.cursor = ray.intersectObjects(pickables, false).length ? "pointer" : ""; });
  const STOP = { read: 1, home: 3, work: 4, money: 5, also: 6 };
  const ZONE_AT = [null, "read", null, "home", "work", "money", "also", null];
  function goZone(id) {
    if (mode === "story" && STOP[id] != null) {
      const y = story.start + (STOP[id] / (KEYS.length - 1)) * (story.end - story.start);
      lenis ? lenis.scrollTo(y, { duration: reduced ? 0 : 2.4 }) : scrollTo(0, y); return;
    }
    const v = world.zoneView(id, true);
    flyTo = { fp: camera.position.clone(), ft: controls.target.clone(), tp: v.pos, tt: v.tgt, t: reduced ? 1 : 0 };
  }

  // labels: real buttons over the scene
  const labelWrap = $("#w-labels");
  const count = (z) => products.filter((p) => p.section === "apps" && p.group === z).length;
  const LS = world.labelSpots(count);
  labelWrap.replaceChildren(...LS.map((l) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "lbl"; b.dataset.go = l.id; b.tabIndex = -1;
    const t = document.createElement("b"); t.textContent = l.text;
    const s = document.createElement("span"); s.textContent = l.sub + (l.n != null ? ` · ${l.n} apps` : "");
    b.append(t, s);
    return b;
  }));
  on(labelWrap, "click", (e) => { const b = e.target.closest("[data-go]"); if (b) goZone(b.dataset.go); });

  const bubble = $("#w-bubble");
  let bubbleFor = null, bubbleT = 0;
  function hello(who) {
    bubbleFor = who; bubbleT = 3.6; bubble.hidden = false;
    bubble.textContent = world.bubble(who, theme);
    world.onHello?.(who);
  }
  on($("#w-hello-zetes"), "click", () => hello("zetes"));
  on($("#w-hello-zeno"), "click", () => hello("zeno"));

  // ---------------------------------------------------------------- light and dark (the site's theme switch drives it)
  const NIGHT_SKY = { top: "#03050F", mid: "#1B2458", bot: "#0D1230", fog: "#131A40", hemi: [0x7d8ccc, 0x3a2a20, 0.75], key: [0xa9bcff, 1.25], ...cfg.night };
  const DAWN_SKY = { top: "#1A2050", mid: "#E09A7C", bot: "#3A2C4E", fog: "#5A4466", ...cfg.dawn };
  const DAY_SKY = { top: "#4F8FDA", mid: "#CFE4F6", bot: "#9DB8D8", fog: "#BCD3EA", hemi: [0xdfe8ff, 0x9a8a7a, 1.7], key: [0xfff1dc, 3.2], ...cfg.day };
  const GOLD_SKY = { top: "#6487C8", mid: "#F4C99A", bot: "#C99B86", fog: "#E6C7AC", ...cfg.gold };
  const cA = new THREE.Color(), cB = new THREE.Color();
  const dawnAt = (t) => clamp01((t - (cfg.dawnFrom ?? 0.74)) / (1 - (cfg.dawnFrom ?? 0.74)));
  function skyAt(t) {
    const [a, b] = theme === "dark" ? [NIGHT_SKY, DAWN_SKY] : [DAY_SKY, GOLD_SKY];
    const k = dawnAt(t), mix = (x, y) => cA.set(x).lerp(cB.set(y), k * k).clone();
    skyU.top.value.copy(mix(a.top, b.top)); skyU.mid.value.copy(mix(a.mid, b.mid)); skyU.bot.value.copy(mix(a.bot, b.bot));
    fog.color.copy(mix(a.fog, b.fog)); renderer.setClearColor(fog.color);
    if (theme === "dark") key.color.set(NIGHT_SKY.key[0]).lerp(cB.set(0xffc6a0), k);
    world.sky?.(k);
  }
  const clockLabel = $("#w-clock-l"), live = $("#w-live");
  function applyTheme(announce = true) {
    const s = theme === "dark" ? NIGHT_SKY : DAY_SKY;
    hemi.color.set(s.hemi[0]); hemi.groundColor.set(s.hemi[1]); hemi.intensity = s.hemi[2];
    key.color.set(s.key[0]); key.intensity = s.key[1] * (renderer.shadowMap.enabled ? 1 : (cfg.keyNoShadow ?? 0.55));
    key.position.copy(world.keyFrom(theme)); key.target.position.copy(world.keyTo ?? P(0, 0, 0));
    stars.visible = moon.visible = theme === "dark"; sun.visible = theme === "light";
    for (const [m, n] of glowMats) m.emissiveIntensity = theme === "dark" ? n : m.name === "ember" ? n * 0.5 : n * 0.05;
    for (const { accent, cloth, sign, p } of items.values()) {
      const c = theme === "dark" ? hex(p.accent) : hex(p.accentLight);
      if (accent) { accent.emissive.set(c); accent.color.set(theme === "dark" ? 0x1a1a1a : c); accent.emissiveIntensity = theme === "dark" ? (cfg.accentGlow ?? 1.15) : 0.12; }
      if (cloth) cloth.color.set(c);
      if (sign) sign.emissiveIntensity = theme === "dark" ? 0.32 : 0.0;
    }
    world.applyTheme(theme);
    if (bloom) bloom.strength = theme === "dark" ? (cfg.bloom ?? 0.55) : 0.08;
    renderer.toneMappingExposure = theme === "dark" ? (cfg.exposure?.[0] ?? 1.2) : (cfg.exposure?.[1] ?? 1.1);
    skyAt(progress / (KEYS.length - 1));
    if (clockEl) clockEl.textContent = (theme === "dark" ? NIGHT : DAY)[Math.round(progress)];
    if (clockLabel) clockLabel.textContent = theme === "dark" ? "THE NIGHT SO FAR" : "THE DAY SO FAR";
    if (announce && live) live.textContent = theme === "dark" ? "Night: lamps lit." : "Day: lamps off.";
  }
  const themeWatch = new MutationObserver(() => {
    const t = html.getAttribute("data-theme") === "light" ? "light" : "dark";
    if (t !== theme) { theme = t; applyTheme(); }
  });
  themeWatch.observe(html, { attributes: true, attributeFilter: ["data-theme"] });

  // ---------------------------------------------------------------- tiers
  const tierBtn = $("#w-tier");
  function setupTier() {
    renderer.setPixelRatio(Math.min(devicePixelRatio, { lite: 1, standard: 1.5, high: 2 }[tier]));
    renderer.shadowMap.enabled = key.castShadow = tier === "high" && cfg.shadows !== false;
    world.setTier(tier);
    scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
    composer?.dispose(); composer = null; bloom = null;
    if (tier === "high") {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), cfg.bloom ?? 0.55, 0.5, 0.86);
      composer.addPass(bloom); composer.addPass(new OutputPass());
    }
    if (tierBtn) tierBtn.textContent = { lite: "Lite", standard: "Standard", high: "High" }[tier] + (tierPref === "auto" ? " · Auto" : "");
    resize(); applyTheme(false);
  }
  if (tierBtn) on(tierBtn, "click", () => {
    const order = ["auto", "high", "standard", "lite"];
    tierPref = order[(order.indexOf(tierPref) + 1) % order.length];
    try { localStorage.setItem("mp-quality", tierPref); } catch {}
    tier = tierPref === "auto" ? autoTier() : tierPref; setupTier();
  });
  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false); composer?.setSize(w, h);
    camera.aspect = w / h; camera.fov = w < 700 ? (cfg.fov?.[1] ?? 56) : (cfg.fov?.[0] ?? 40); camera.updateProjectionMatrix();
  }
  on(window, "resize", () => { resize(); KEYS = world.keys(); buildCurves(); });
  setupTier();

  // ---------------------------------------------------------------- the frame loop
  const clock = new THREE.Clock();
  let running = !document.hidden, acc = 0;
  const made = document.getElementById("made");
  const tmp = new THREE.Vector3(), scr = new THREE.Vector3();
  const helloZetes = $("#w-hello-zetes"), helloZeno = $("#w-hello-zeno");
  const toolsEl = $(".w-tools"), clockWrap = $(".w-clock");
  function frame(dt, t) {
    const p = progress;
    if (mode === "story") {
      const u = hold(p) / (KEYS.length - 1);
      camPos.copy(posCurve.getPoint(u)); camTgt.copy(tgtCurve.getPoint(u));
      camera.position.copy(camPos);
      if (world.camUp) camera.up.copy(world.camUp(camPos, camTgt)); // e.g. on a planet, 'up' is away from its centre
      camera.lookAt(camTgt);
    } else {
      if (flyTo) {
        flyTo.t = Math.min(1, flyTo.t + dt / 2.0); const k = ease(flyTo.t);
        camera.position.lerpVectors(flyTo.fp, flyTo.tp, k); controls.target.lerpVectors(flyTo.ft, flyTo.tt, k);
        if (flyTo.t >= 1) flyTo = null;
      }
      controls.update();
    }
    skyAt(mode === "story" ? p / (KEYS.length - 1) : 0.3);
    world.update(dt, t, p, mode, hold(p));

    // labels, bubble, the mascots' hello buttons
    const btns = labelWrap.children;
    const panelBox = mode === "story" ? root.querySelector(".step.on .w-panel")?.getBoundingClientRect() : null;
    const toolsBox = toolsEl?.getBoundingClientRect(), clockBox = clockWrap?.getBoundingClientRect();
    const under = (b, x, y) => b && b.width && x > b.left - 120 && x < b.right + 120 && y > b.top - 10 && y < b.bottom + 60;
    const at = Math.round(p), zoneAt = ZONE_AT[at];
    LS.forEach((l, i) => {
      scr.copy(l.at).project(camera);
      const sx = (scr.x * 0.5 + 0.5) * innerWidth, sy = (-scr.y * 0.5 + 0.5) * innerHeight;
      const storyOK = world.labelVisible ? world.labelVisible(l.id, p, mode) : mode === "explore" || (l.id === zoneAt && Math.abs(p - at) < 0.25);
      const overText = panelBox && sx > panelBox.left - 90 && sx < panelBox.right + 90 && sy > panelBox.top - 20 && sy < panelBox.bottom + 70;
      const show = storyOK && !overText && !under(toolsBox, sx, sy) && !under(clockBox, sx, sy) && scr.z < 1 && Math.abs(scr.x) < 0.9 && sy > 120 && sy < innerHeight - 40;
      const b = btns[i];
      b.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -100%)`;
      b.style.opacity = show ? "1" : "0"; b.style.pointerEvents = show ? "auto" : "none"; b.tabIndex = show ? 0 : -1;
    });
    const heights = world.heights ?? { zetes: [2.9, 1.5], zeno: [1.2, 0.6] };
    if (bubbleFor) {
      bubbleT -= dt;
      const o = bubbleFor === "zetes" ? zetes.root : zeno.root;
      o.getWorldPosition(scr); scr.add(tmp.set(0, heights[bubbleFor][0] * o.scale.y, 0)).project(camera);
      bubble.style.transform = `translate(${(scr.x * 0.5 + 0.5) * innerWidth}px, ${(-scr.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
      if (bubbleT <= 0) { bubbleFor = null; bubble.hidden = true; }
    }
    for (const [el, o, h] of [[helloZetes, zetes.root, heights.zetes[1]], [helloZeno, zeno.root, heights.zeno[1]]]) {
      o.getWorldPosition(scr); scr.add(tmp.set(0, h * o.scale.y, 0)).project(camera);
      const vis = o.visible && scr.z < 1 && Math.abs(scr.x) < 1 && Math.abs(scr.y) < 1;
      el.style.transform = `translate(${(scr.x * 0.5 + 0.5) * innerWidth}px, ${(-scr.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -50%)`;
      el.style.visibility = vis ? "visible" : "hidden";
    }
    if (composer) composer.render(); else renderer.render(scene, camera);
  }
  function loop() {
    if (!running || disposed) return;
    rafId = requestAnimationFrame(loop);
    const dt = Math.min(0.1, clock.getDelta());
    if (is2d()) return; // the visitor switched to 2D: the canvas is hidden, so draw nothing
    const listed = made ? scrollY > made.offsetTop + 80 : false;
    const budget = listed ? 1 / 10 : tier === "lite" ? 1 / 31 : 0;
    acc += dt; if (acc < budget) return;
    const step = acc; acc = 0;
    if (tierPref === "auto" && !listed && step < 1) {
      slow.sum += step; slow.n++;
      if (slow.sum > 3) { if (slow.sum / slow.n > 1 / 28 && tier !== "lite") { tier = TIERS[TIERS.indexOf(tier) - 1]; setupTier(); } slow.sum = 0; slow.n = 0; }
    }
    frame(step, clock.elapsedTime);
  }
  on(document, "visibilitychange", () => { running = !document.hidden; if (running) { clock.getDelta(); cancelAnimationFrame(rafId); loop(); } });
  on(canvas, "webglcontextlost", (e) => { e.preventDefault(); running = false; html.setAttribute("data-webgl", "off"); window.dispatchEvent(new Event("mp-scene")); });

  frame(0.016, 0); // one frame before the canvas fades in
  html.dataset.worldReady = "1";
  if (process.env.NODE_ENV !== "production") window.__mpWorld = { scene, camera, frame, setProgress: (v) => { progress = v; }, setMode, openSheet, goZone, products, zetes, zeno, world, get tier() { return tier; } };
  loop();

  return function dispose() {
    disposed = true;
    cancelAnimationFrame(rafId);
    themeWatch.disconnect();
    story.kill();
    if (tickerFn) gsap.ticker.remove(tickerFn);
    lenis?.destroy();
    controls.dispose();
    composer?.dispose();
    scene.traverse((o) => {
      o.geometry?.dispose?.();
      [].concat(o.material || []).forEach((m) => { Object.values(m).forEach((v) => v?.isTexture && v.dispose()); m.dispose?.(); });
    });
    logoTex.forEach((t) => t.dispose());
    renderer.dispose();
    renderer.forceContextLoss();
    delete html.dataset.worldReady;
    delete html.dataset.mode;
    if (window.__mpWorld) delete window.__mpWorld;
  };
}
