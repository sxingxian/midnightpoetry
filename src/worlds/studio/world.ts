// @ts-nocheck -- three.js scene code ported from the Blender prototype; typed at its edges (src/worlds/load.ts).
// The Studio at Night: a cutaway of the studio, each app an object on its shelves. Zetes waits on the porch and takes
// a turn round the house at 23:05 and at dawn; Zeno warms himself by the fire and falls asleep in the small hours.
import * as THREE from 'three';
import { run } from '../engine/core';
import { WORLD_CONFIG } from '../configs';
import derived from './derived.json';

const config = WORLD_CONFIG.studio;

async function world(ctx) {
  const { scene, glb, tex, W, P, v3, rig, radialTex, wide, ease, reduced, key } = ctx;
  const SP = W.spots, R = W.room, PL = W.places;

  // the room, with the Cycles AO bake as soft contact shadows
  glb.room.scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.name.startsWith('room_')) { o.material.map = tex.ao; o.material.needsUpdate = true; o.castShadow = o.receiveShadow = true; }
    else o.receiveShadow = true;
  });
  scene.add(glb.room.scene);
  ctx.collectGlow(glb.room.scene);
  Object.assign(key.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 80 });

  // the fire, the desk lamp, the pendant and the wall lights
  const fire = new THREE.PointLight(0xff8a3d, 6, 0, 2); fire.position.copy(v3(SP.hearth)).add(P(0.6, 0.3, 0));
  const desk = new THREE.SpotLight(0xffd9a0, 14, 0, 0.75, 0.6, 2); desk.position.copy(v3(SP.desklamp)); desk.target.position.set(SP.desklamp[0] + 0.6, 0.85, SP.desklamp[2] - 0.15);
  const pend = new THREE.PointLight(0xffd29a, 12, 0, 2); pend.position.copy(v3(SP.pendant));
  const loftL = new THREE.PointLight(0xffd29a, 3.5, 0, 2); loftL.position.copy(v3(SP.loftLamp));
  const porchL = new THREE.PointLight(0xffc47a, 2.5, 0, 2); porchL.position.copy(v3(SP.porchLantern));
  const shelfL = new THREE.PointLight(0xffd8a0, 3.5, 0, 2); shelfL.position.copy(v3(SP.shelfLight)).add(P(0, -0.2, 0.5));
  const sconce = new THREE.PointLight(0xffd29a, 3, 0, 2); sconce.position.copy(v3(SP.sconce));
  scene.add(fire, desk, desk.target, pend, loftL, porchL, shelfL, sconce);
  const LAMPS = [[fire, 6], [desk, 14], [pend, 12], [loftL, 3.5], [porchL, 2.5], [shelfL, 3.5], [sconce, 3]];

  // the mascots
  const zetes = rig(glb.zetes, 1.0);
  scene.add(zetes.root); zetes.play('idle', 0);
  const lantern = new THREE.PointLight(0xf2b661, 0.6, 5, 2); lantern.position.set(0, 0.95, 1.0); zetes.root.add(lantern);
  const zeno = rig(glb.zeno, 0.82);
  zeno.root.position.copy(v3(SP.zeno)).add(P(-0.25, -0.02, -0.15)); zeno.root.rotation.y = 0.85;
  scene.add(zeno.root); zeno.play('soak', 0);

  // steam from the mug on the sill; dust in the lamplight; snow outside
  const steamTex = radialTex([[0, 'rgba(255,255,255,.6)'], [1, 'rgba(255,255,255,0)']], 64);
  const steam = [];
  const mugAt = P(SP.window[0] - 1.95, 1.12, SP.window[2] + 0.2);
  for (let i = 0; i < 4; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, depthWrite: false, opacity: 0 })); s.userData.phase = i / 4; scene.add(s); steam.push(s); }
  const DUST = 80, dustGeo = new THREE.BufferGeometry(), dustPos = new Float32Array(DUST * 3), dustBase = [];
  for (let i = 0; i < DUST; i++) {
    const b = i % 2 ? [SP.desklamp[0] + Math.random() * 1.6, 0.95 + Math.random() * 0.8, SP.desklamp[2] - Math.random() * 0.8] : [-0.2 + Math.random() * 4.4, 1.2 + Math.random() * 4, -4.2 + Math.random() * 3.5];
    dustBase.push(b); dustPos.set(b, i * 3);
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xffe2b0, size: 0.018, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(dust);
  const SNOW = 900, snowGeo = new THREE.BufferGeometry(), snowPos = new Float32Array(SNOW * 3);
  for (let i = 0; i < SNOW; i++) {
    let x, y, z;
    do { x = (Math.random() - 0.5) * 70; y = Math.random() * 26 - 1; z = -40 + Math.random() * 56; } while (Math.abs(x) < R.hw + 0.6 && z > -R.hd - 0.6 && y < R.peak + 0.5);
    snowPos.set([x, y, z], i * 3);
  }
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.07, transparent: true, opacity: 0.8, depthWrite: false }));
  scene.add(snow);
  let dustN = DUST, snowN = SNOW;

  // the story: on wide screens the words sit left, so each view turns to put its subject right of centre
  const turnRight = (v, a) => { const d = v.tgt.clone().sub(v.pos).applyAxisAngle(P(0, 1, 0), a); return { pos: v.pos, tgt: v.pos.clone().add(d) }; };
  const VIEWS = {
    read: () => wide() ? { pos: P(-2.4, 4.6, -0.4), tgt: P(-4.9, 4.4, -4.3) } : { pos: P(-5.15, 4.3, 2.2), tgt: P(-5.15, 3.9, -4.3) },
    window: () => wide() ? { pos: P(1.8, 2.0, 1.6), tgt: P(2.6, 4.6, -12) } : { pos: P(2.0, 2.4, 1.8), tgt: P(2.0, 3.6, -12) },
    home: () => wide() ? { pos: P(-2.5, 1.85, 3.4), tgt: P(-7.0, 1.25, -0.5) } : { pos: P(-3.0, 2.6, 3.8), tgt: P(-6.9, -0.6, -0.4) },
    work: () => wide() ? { pos: P(3.4, 2.05, 0.4), tgt: P(1.9, 1.05, -4.0) } : { pos: P(2.2, 2.4, 1.0), tgt: P(2.1, 0.45, -4.0) },
    money: () => wide() ? { pos: P(5.1, 1.9, 0.9), tgt: P(7.9, 1.2, -2.2) } : { pos: P(5.4, 2.3, 1.2), tgt: P(7.9, 0.6, -1.8) },
    also: () => wide() ? { pos: P(3.2, 1.85, 0.9), tgt: P(8.6, 1.7, 3.0) } : { pos: P(3.6, 2.2, 0.4), tgt: P(8.6, 0.9, 2.8) },
  };
  const zoneView = (z, explore = false) => (wide() && !explore ? turnRight(VIEWS[z](), 0.22) : VIEWS[z]());
  const keys = () => [
    wide() ? { pos: P(-1.4, 6.2, 32), tgt: P(-2.6, 3.3, 0) } : { pos: P(11.2, 2.6, 15), tgt: P(10.6, 4.3, 0) },
    zoneView('read'), zoneView('window'), zoneView('home'), zoneView('work'), zoneView('money'), zoneView('also'),
    wide() ? { pos: P(-5.5, 10.5, 29), tgt: P(-6.5, 4.6, 0) } : { pos: P(2.5, 9.0, 30), tgt: P(1.6, 4.4, 0) },
  ];

  // Zetes: waits on the porch, takes a turn round the house at 23:05 and at dawn
  const porch = v3(SP.zetesPorch);
  let zState = 'porch', zTheta = 0, zBlend = 0, helloT = 0, zenoT = 0, zenoState = 'soak';
  const loopAt = (th, high, out) => out.set(Math.cos(th) * (high ? 19 : 16.5), (high ? 11.5 : 7.4) + Math.sin(th * 2) * 0.8, -3 + Math.sin(th) * (high ? 17 : 14.5));
  const TAU = Math.PI * 2;
  const liftAt = new THREE.Vector3(), zPrev = new THREE.Vector3(), loopP = new THREE.Vector3(), tmp = new THREE.Vector3();
  zetes.root.position.copy(porch);

  return {
    zetes, zeno,
    heights: { zetes: [2.9, 1.5], zeno: [1.5, 0.75] },
    slots: (z) => W.slots[z],
    keys,
    zoneView,
    explore: { target: P(0, 2.6, -0.5), from: () => ({ pos: P(1.5, 5.2, 19) }), limits: { minDistance: 2.5, maxDistance: 36, maxPolarAngle: 1.5, minAzimuthAngle: -1.25, maxAzimuthAngle: 1.25 } },
    labelSpots: (count) => [
      ...['read', 'home', 'work', 'money'].map((z) => ({ id: z, text: config.places[z].name, sub: config.places[z].group, at: v3(PL[z].at).add(P(0, z === 'read' ? 1.2 : 0.75, 0)), n: count(z) })),
      { id: 'also', text: 'By the door', sub: 'Also from the studio', at: P(R.hw - 0.1, 2.75, 3.65) },
    ],
    keyFrom: (theme) => (theme === 'dark' ? P(-10, 22, -26) : P(12, 20, -24)),
    keyTo: P(1, 1, 0),
    bubble: (who, theme) => who === 'zetes'
      ? (theme === 'dark' ? 'I keep the lamp on out here. Go on in — everyone’s still working.' : 'Morning! The lamps are off, but the work is all here.')
      : 'Zeno here. The fire’s warm. The receipts can wait.',
    onHello: (who) => {
      if (who === 'zetes' && zState === 'porch') { zetes.play('hello', 0.25, true); helloT = 1.6; }
      if (who === 'zeno') { zeno.play('wave', 0.3); zenoT = 3; }
    },
    applyTheme: (theme) => {
      for (const [l, n] of LAMPS) l.intensity = theme === 'dark' ? n : l === fire ? n * 0.25 : 0;
      lantern.intensity = theme === 'dark' ? 0.6 : 0;
      snow.material.opacity = theme === 'dark' ? 0.8 : 0.6;
      dust.visible = theme === 'dark' && dustN > 0;
    },
    setTier: (tier) => {
      dustN = { lite: 0, standard: 40, high: 80 }[tier];
      snowN = { lite: 0, standard: 500, high: 900 }[tier];
      dustGeo.setDrawRange(0, dustN); snowGeo.setDrawRange(0, snowN);
      snow.visible = snowN > 0 && !reduced;
      dust.visible = dustN > 0 && ctx.theme === 'dark';
      loftL.visible = porchL.visible = sconce.visible = tier !== 'lite';
    },
    update(dt, t, p, mode) {
      const dark = ctx.theme === 'dark';
      if (dark) fire.intensity = 6 * (reduced ? 1 : 0.86 + Math.sin(t * 7.3) * 0.06 + Math.sin(t * 13.1 + 1) * 0.05 + Math.sin(t * 2.1) * 0.04);

      // Zetes
      const wantFly = mode === 'story' && !reduced && ((p > 1.45 && p < 2.6) || p > 6.62);
      const high = p > 6.3;
      zPrev.copy(zetes.root.position);
      if (wantFly && zState === 'porch') { zState = 'lift'; zBlend = 0; zTheta = 0.15; liftAt.copy(zetes.root.position); }
      if (zState !== 'porch') {
        zTheta -= dt * (high ? 0.26 : 0.32);
        loopAt(zTheta, high, loopP);
        if (zState === 'lift') { zBlend = Math.min(1, zBlend + dt / 1.6); if (zBlend >= 1) zState = 'fly'; }
        const a = ((zTheta % TAU) + TAU) % TAU;
        if (zState === 'fly' && !wantFly && a < 0.5 && a > 0.05) { zState = 'land'; zBlend = 1; liftAt.copy(porch); }
        if (zState === 'land') { zBlend = Math.max(0, zBlend - dt / 1.8); if (zBlend <= 0) { zState = 'porch'; zTheta = 0; } }
        zetes.root.position.lerpVectors(zState === 'land' ? porch : liftAt, loopP, ease(zBlend));
        if (zState !== 'lift' || zBlend > 0.2) zetes.play('fly', 0.45);
      } else {
        zetes.root.position.lerp(porch, reduced ? 1 : Math.min(1, dt * 3));
        if (helloT <= 0) zetes.play(dark && mode === 'story' && p > 4.5 && p < 5.6 ? 'doze' : 'idle', 0.8);
      }
      helloT -= dt;
      const vel = tmp.copy(zetes.root.position).sub(zPrev);
      const flying = zState !== 'porch';
      const cam = ctx.camera.position;
      const heading = flying && vel.lengthSq() > 1e-5 ? Math.atan2(vel.x, vel.z)
        : Math.atan2(cam.x - zetes.root.position.x, cam.z - zetes.root.position.z) * 0.6 - Math.PI / 2 * 0.4 - 0.25;
      const dh = ((heading - zetes.root.rotation.y + Math.PI) % TAU + TAU) % TAU - Math.PI;
      zetes.root.rotation.y += dh * Math.min(1, dt * 2.2);
      zetes.root.rotation.z = THREE.MathUtils.lerp(zetes.root.rotation.z, flying ? -dh * 0.5 : 0, Math.min(1, dt * 3));
      zetes.mixer.update(reduced ? 0 : dt);

      // Zeno: warm by the fire in the evening, asleep in the small hours, wakes and waves at dawn
      zenoT -= dt;
      const want = mode === 'explore' ? (dark ? 'sleep' : 'soak') : p > 6.55 ? 'wave' : dark && p > 3.55 ? 'sleep' : 'soak';
      if (zenoT <= 0) {
        if (want === 'wave' && zenoState === 'sleep') { zeno.play('wake', 0.5, true); zenoState = 'waking'; zenoT = 1.4; }
        else if (want !== zenoState) { zeno.play(want, 0.8); zenoState = want; }
      }
      zeno.mixer.update(reduced ? 0 : dt);

      // steam, dust and snow
      steam.forEach((s) => {
        const k = (t * 0.16 + s.userData.phase) % 1;
        s.position.set(mugAt.x + Math.sin(k * 5 + s.userData.phase * 9) * 0.05, mugAt.y + k * 0.5, mugAt.z);
        s.scale.setScalar(0.08 + k * 0.22); s.material.opacity = reduced ? 0.12 : Math.sin(k * Math.PI) * 0.28;
      });
      if (dust.visible && !reduced) {
        for (let i = 0; i < dustN; i++) { const b = dustBase[i]; dustPos[i * 3] = b[0] + Math.sin(t * 0.11 + i) * 0.12; dustPos[i * 3 + 1] = b[1] + Math.sin(t * 0.07 + i * 2) * 0.15; dustPos[i * 3 + 2] = b[2] + Math.cos(t * 0.09 + i) * 0.12; }
        dustGeo.attributes.position.needsUpdate = true;
      }
      if (snow.visible) {
        const a = snowGeo.attributes.position.array;
        for (let i = 0; i < snowN; i++) { a[i * 3 + 1] -= dt * (0.6 + (i % 5) * 0.12); a[i * 3] += Math.sin(t * 0.7 + i) * dt * 0.15; if (a[i * 3 + 1] < -1) a[i * 3 + 1] += 27; }
        snowGeo.attributes.position.needsUpdate = true;
      }
    },
  };
}

export function start(opts) {
  return run(world, config, { ...opts, derived });
}
