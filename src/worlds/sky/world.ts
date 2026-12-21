// @ts-nocheck -- three.js scene code ported from the Blender prototype; typed at its edges (src/worlds/load.ts).
// Design 7 · Night sky map. From a snowy hilltop, every group is a constellation and every app a star you can tap.
// The camera looks up at one constellation per stop; Zetes flies its lines, Zeno keeps watch from the bench.
import * as THREE from 'three';
import { run } from '../engine/core';
import { WORLD_CONFIG } from '../configs';
import derived from './derived.json';

const config = WORLD_CONFIG.sky;

async function world(ctx) {
  const { scene, glb, W, P, v3, rig, radialTex, wide, reduced } = ctx;
  const EYE = v3(W.eye), G = W.groups, SP = W.spots, UP = P(0, 1, 0);

  const hill = glb.hill.scene;
  hill.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = !o.name.includes('terrain') && !o.name.includes('land'); } });
  scene.add(hill); ctx.collectGlow(hill);

  // pines, instanced
  let pineMesh = null;
  glb.buildings.scene.getObjectByName('pine_root').traverse((o) => { if (o.isMesh && !pineMesh) pineMesh = o; });
  const pineMat = pineMesh.material.clone(); pineMat.color.setScalar(1.4);
  const trees = new THREE.InstancedMesh(pineMesh.geometry, pineMat, W.trees.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  W.trees.forEach((t, i) => { m4.compose(P(t[0], t[1], t[2]), q.setFromAxisAngle(UP, t[3]), sc.setScalar(t[4])); trees.setMatrixAt(i, m4); });
  trees.receiveShadow = true; scene.add(trees);

  // the Milky Way: a soft band of faint stars across the sky
  {
    const n = ctx.tier === 'lite' ? 1200 : 3200, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const nrm = P(0.55, 0.35, 0.76).normalize(), a = P(0, 1, 0).cross(nrm).normalize(), b = nrm.clone().cross(a);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const t = Math.random() * Math.PI * 2, off = (Math.random() + Math.random() + Math.random() - 1.5) * 0.16;
      const d = a.clone().multiplyScalar(Math.cos(t)).addScaledVector(b, Math.sin(t)).addScaledVector(nrm, off).normalize();
      if (d.y < -0.05) { i--; continue; }
      pos.set([d.x * 620, d.y * 620, d.z * 620], i * 3);
      c.setHSL(0.6 + Math.random() * 0.08, 0.5, 0.75 + Math.random() * 0.25); col.set([c.r, c.g, c.b], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    var milky = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.2, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.55, fog: false, depthWrite: false }));
    scene.add(milky);
  }

  // constellation lines, rebuilt whenever the apps change
  const lineMat = new THREE.LineBasicMaterial({ color: 0xf2d9a0, transparent: true, opacity: 0.45, depthWrite: false, fog: false });
  const lines = new THREE.Group(); scene.add(lines);
  function buildLines(shown) {
    lines.clear();
    for (const [z, g] of Object.entries(G)) {
      const s = W.slots[z], n = shown[z], pts = [];
      for (const [i, j] of g.edges) if (i < n && j < n) pts.push(P(s[i].x, s[i].y + 0.95, s[i].z), P(s[j].x, s[j].y + 0.95, s[j].z));
      if (pts.length) lines.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), lineMat));
    }
  }
  // a soft halo behind each star
  const haloTex = radialTex([[0, 'rgba(255,255,255,.55)'], [0.25, 'rgba(255,255,255,.18)'], [1, 'rgba(255,255,255,0)']], 64);
  const halos = new THREE.Group(); scene.add(halos);

  // lights: the lantern by the bench; the moon is the key light
  const lampL = new THREE.PointLight(0xffc47a, 7, 0, 2); lampL.position.copy(v3(SP.lamp));
  scene.add(lampL);
  const LAMPS = [[lampL, 7]];
  Object.assign(ctx.key.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 200 });

  // the moon rises low over the valley at 23:05
  const skyDir = (az, el) => { const a = az * Math.PI / 180, e = el * Math.PI / 180; return P(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); };
  ctx.moon.position.copy(EYE).addScaledVector(skyDir(-4, 12), 420);

  // the mascots
  const zeno = rig(glb.zeno, 0.7);
  zeno.root.position.copy(v3(SP.bench)); zeno.root.rotation.y = Math.PI + 0.5;
  scene.add(zeno.root); zeno.play('soak', 0);
  const zetes = rig(glb.zetes, 1.0);
  scene.add(zetes.root); zetes.play('idle', 0);
  const lantern = new THREE.PointLight(0xf2b661, 0.8, 8, 2); lantern.position.set(0, 0.95, 1.0); zetes.root.add(lantern);
  const perch = v3(SP.perch);
  zetes.root.position.copy(perch);
  let zState = 'perch', helloT = 0, zenoState = 'soak', zenoT = 0, starI = 0, starT = 0;
  const prev = new THREE.Vector3(), tgt = new THREE.Vector3();

  // camera: from the hill, looking up at one constellation; on wide screens it sits right of the words
  function groupView(z, explore = false) {
    const c = v3(G[z].c);
    const pos = EYE.clone().add(P(0, 0.4, 0));
    const tgtP = c.clone().add(P(0, wide() ? -5 : -13, 0));
    if (wide() && !explore) { const right = tgtP.clone().sub(pos).cross(UP).normalize(); tgtP.addScaledVector(right, -14); }
    return { pos, tgt: tgtP };
  }
  const moonView = () => { const pos = EYE.clone().add(P(0, 0.3, 0)), t = EYE.clone().addScaledVector(skyDir(wide() ? -18 : -4, wide() ? 9 : 3), 60); return { pos, tgt: t }; };
  const keys = () => [
    wide() ? { pos: P(9, 10.6, 17), tgt: P(-14, 11, -30) } : { pos: P(4.5, 9.6, 15), tgt: P(-1, 16, -30) },
    groupView('read'), moonView(), groupView('home'), groupView('work'), groupView('money'), groupView('also'),
    wide() ? { pos: P(4, 24, 58), tgt: P(-14, 20, -40) } : { pos: P(10, 20, 70), tgt: P(10, 30, -40) }
  ];
  const STOP_Z = [null, 'read', null, 'home', 'work', 'money', 'also', null];

  return {
    zetes, zeno,
    heights: { zetes: [2.9, 1.5], zeno: [1.4, 0.7] },
    slots: (z) => W.slots[z],
    afterPlace: (items) => {
      const shown = {};
      for (const z of Object.keys(G)) {
        const mine = ctx.products.filter((p) => ctx.placeOf(p) === z).length;
        shown[z] = Math.min(W.slots[z].length, Math.max(z === 'also' ? 2 : 8, mine));
      }
      buildLines(shown);
      halos.clear();
      for (const it of items.values()) {
        const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: it.p.accent, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
        h.position.copy(it.holder.position).add(P(0, 0.9, 0)); h.scale.setScalar(7); h.userData.p = it.p; halos.add(h);
      }
    },
    keys,
    zoneView: (z, explore) => groupView(z, explore),
    explore: { target: P(0, 16, -20), from: () => ({ pos: P(0, 14, 26) }), limits: { minDistance: 4, maxDistance: 140, maxPolarAngle: 1.62 } },
    labelSpots: (count) => [
      ...['read', 'home', 'work', 'money'].map((z) => ({ id: z, text: config.places[z].name, sub: config.places[z].group, at: v3(G[z].c).add(P(0, 12, 0)), n: count(z) })),
      { id: 'also', text: 'The Twins', sub: 'Also from the studio', at: v3(G.also.c).add(P(0, 7, 0)) }
    ],
    keyFrom: (theme) => (theme === 'dark' ? EYE.clone().addScaledVector(skyDir(-4, 30), 60) : P(60, 80, -40)),
    keyTo: P(0, 6, 0),
    bubble: (who, theme) => who === 'zetes'
      ? (theme === 'dark' ? 'Every star up there is something the studio made. I fly the lines.' : 'Morning! The stars are still there, just hiding.')
      : 'Zeno here. Best seat on the hill. The receipts can wait.',
    onHello: (who) => {
      if (who === 'zetes' && zState === 'perch') { zetes.play('hello', 0.25, true); helloT = 1.6; }
      if (who === 'zeno') { zeno.play('wave', 0.3); zenoT = 3; }
    },
    sky: (k) => { lineMat.opacity = ctx.theme === 'dark' ? 0.45 * (1 - k * 0.6) : 0.3; milky.material.opacity = ctx.theme === 'dark' ? 0.55 * (1 - k) : 0; },
    applyTheme: (theme) => {
      for (const [l, n] of LAMPS) l.intensity = theme === 'dark' ? n : 0;
      lantern.intensity = theme === 'dark' ? 0.8 : 0;
      lineMat.color.set(theme === 'dark' ? 0xf2d9a0 : 0xffffff); lineMat.blending = theme === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending;
      halos.children.forEach((h) => { h.visible = theme === 'dark'; });
    },
    setTier: (tier) => { trees.count = tier === 'lite' ? Math.floor(W.trees.length / 2) : W.trees.length; },
    update(dt, t, p, mode) {
      // Zetes: flies the lines of the constellation in view; crosses the moon at 23:05; lands by the hill at 05:20
      const at = Math.round(p), z = mode === 'story' ? STOP_Z[at] : null;
      const wantPerch = (mode === 'story' && (p < 0.6 || (p > 5.55 && p < 6.6))) || mode === 'explore' || reduced;
      prev.copy(zetes.root.position);
      let s = zetes.root.scale.x;
      if (wantPerch) {
        zetes.root.position.lerp(perch, Math.min(1, dt * (reduced ? 60 : 1.2)));
        zState = zetes.root.position.distanceTo(perch) < 0.2 ? 'perch' : 'land';
        s += (1.0 - s) * Math.min(1, dt * 2);
        if (zState === 'perch' && helloT <= 0) zetes.play('idle', 0.8); else if (zState === 'land') zetes.play('fly', 0.4);
      } else {
        zState = 'fly';
        if (z && z !== 'also') {
          starT -= dt;
          const sl = W.slots[z], n = Math.min(8, sl.length);
          if (starT <= 0) { starI = (starI + 1) % n; starT = 3.6; }
          tgt.set(sl[starI].x, sl[starI].y - 2.6, sl[starI].z).lerp(EYE, 0.12);
        } else if (at === 2) tgt.copy(EYE).addScaledVector(skyDir(-4 + Math.sin(t * 0.25) * 22, 11), 34);
        else tgt.copy(EYE).add(P(Math.cos(t * 0.3) * 18, 16 + Math.sin(t * 0.6) * 2, -12 + Math.sin(t * 0.3) * 14));
        zetes.root.position.lerp(tgt, Math.min(1, dt * 0.9));
        s += (1.7 - s) * Math.min(1, dt * 1.5);
        zetes.play('fly', 0.5);
      }
      zetes.root.scale.setScalar(s);
      const vel = zetes.root.position.clone().sub(prev);
      const heading = vel.lengthSq() > 1e-5 ? Math.atan2(vel.x, vel.z) : zState === 'perch' ? Math.PI * 0.85 : zetes.root.rotation.y;
      const dh = ((heading - zetes.root.rotation.y + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      zetes.root.rotation.y += dh * Math.min(1, dt * 2.2);
      helloT -= dt;
      zetes.mixer.update(reduced ? 0 : dt);

      // the stars twinkle a little
      if (!reduced) halos.children.forEach((h, i) => { h.material.opacity = 0.75 + Math.sin(t * 1.3 + i * 1.7) * 0.2; });

      // Zeno keeps watch from the bench
      zenoT -= dt;
      const want = mode === 'explore' ? 'soak' : p > 6.55 ? 'wave' : ctx.theme === 'dark' && p > 3.55 ? 'sleep' : 'soak';
      if (zenoT <= 0) {
        if (want === 'wave' && zenoState === 'sleep') { zeno.play('wake', 0.5, true); zenoState = 'waking'; zenoT = 1.4; }
        else if (want !== zenoState) { zeno.play(want, 0.8); zenoState = want; }
      }
      zeno.mixer.update(reduced ? 0 : dt);
    }
  };
}
export function start(opts) {
  return run(world, config, { ...opts, derived });
}
