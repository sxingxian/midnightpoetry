// @ts-nocheck -- three.js scene code ported from the Blender prototype; typed at its edges (src/worlds/load.ts).
// Design 5 · Midnight train. A night train runs round the studio's valley; each station is a group of apps on
// lit plinths. The train pulls in as the camera arrives at each stop; Zeno rides on the observation car and
// Zetes flies alongside, landing at the terminus.
import * as THREE from 'three';
import { run } from '../engine/core';
import { WORLD_CONFIG } from '../configs';
import derived from './derived.json';

const config = WORLD_CONFIG.train;

async function world(ctx) {
  const { scene, glb, W, P, v3, rig, radialTex, wide, ease, reduced, camera } = ctx;
  const ST = W.stations, UP = P(0, 1, 0);

  // the valley: terrain, ice, track, viaduct, stations
  const valley = glb.valley.scene;
  valley.traverse((o) => {
    if (!o.isMesh) return;
    o.receiveShadow = true; o.castShadow = !o.name.includes('terrain') && !o.name.includes('ice') && !o.name.includes('ballast');
    if (o.material.name === 'ice') Object.assign(o.material, { roughness: 0.12, metalness: 0.15 });
  });
  scene.add(valley); ctx.collectGlow(valley);

  // pines, instanced
  let pineMesh = null;
  glb.buildings.scene.getObjectByName('pine_root').traverse((o) => { if (o.isMesh && !pineMesh) pineMesh = o; });
  const pineMat = pineMesh.material.clone(); pineMat.color.setScalar(1.5);
  const trees = new THREE.InstancedMesh(pineMesh.geometry, pineMat, W.trees.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  W.trees.forEach((t, i) => { m4.compose(P(t[0], t[1], t[2]), q.setFromAxisAngle(UP, t[3]), sc.setScalar(t[4])); trees.setMatrixAt(i, m4); });
  trees.castShadow = true; trees.receiveShadow = true; scene.add(trees);

  // the track as arc length → point and heading
  const TR = W.track.map(v3), n = TR.length, cum = [0];
  for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + TR[i % n].distanceTo(TR[i - 1]));
  const L = cum[n];
  function trackAt(s, outP, outT) {
    s = ((s % L) + L) % L;
    let lo = 0, hi = n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
    const a = TR[lo], b = TR[(lo + 1) % n], f = (s - cum[lo]) / (cum[lo + 1] - cum[lo]);
    outP.lerpVectors(a, b, f); if (outT) outT.subVectors(b, a).setY(0).normalize();
    return outP;
  }

  // the train: vehicles from Blender, placed along the track behind the locomotive's front
  const vehicles = {};
  glb.train.scene.children.forEach((c) => { vehicles[c.name] = c; });
  const cars = W.cars.map(([kind, off, len]) => {
    const g = vehicles['veh_' + kind].clone(true);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(g);
    return { g, off, len, kind };
  });
  cars.forEach((c) => ctx.collectGlow(c.g));
  const loco = cars[0].g, obsCar = cars[cars.length - 1].g;
  const headlamp = new THREE.SpotLight(0xfff0c8, 40, 70, 0.42, 0.6, 1.6);
  headlamp.position.set(0, 2.0, 4.3); headlamp.target.position.set(0, 0.5, 20);
  loco.add(headlamp, headlamp.target);
  const tp = new THREE.Vector3(), tt = new THREE.Vector3(), tq = new THREE.Vector3();
  function placeTrain(S) {
    for (const c of cars) {
      const sf = S - c.off, sb = sf - c.len;
      trackAt(sf - 0.8, tp); trackAt(sb + 0.8, tq);
      c.g.position.addVectors(tp, tq).multiplyScalar(0.5);
      tt.subVectors(tp, tq);
      c.g.rotation.set(0, Math.atan2(tt.x, tt.z), 0);
    }
  }

  // steam from the chimney
  const steamTex = radialTex([[0, 'rgba(255,255,255,.75)'], [0.5, 'rgba(255,255,255,.3)'], [1, 'rgba(255,255,255,0)']], 64);
  const puffs = [];
  for (let i = 0; i < 16; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, depthWrite: false, opacity: 0, color: 0xc9d2ea }));
    s.userData = { age: i / 16 * 3, from: new THREE.Vector3() }; scene.add(s); puffs.push(s);
  }
  const chimney = new THREE.Object3D(); chimney.position.set(0, 3.7, 3.2); loco.add(chimney);

  // one warm light that sits at whichever station the camera is nearest
  const stationL = new THREE.PointLight(0xffd29a, 9, 0, 2);
  scene.add(stationL);
  const LAMPS = [[stationL, 9], [headlamp, 40]];

  // snow round the camera
  const snowN = { lite: 0, standard: 500, high: 900 }[ctx.tier];
  const snowGeo = new THREE.BufferGeometry(), snowPos = new Float32Array(snowN * 3);
  for (let i = 0; i < snowN; i++) snowPos.set([(Math.random() - 0.5) * 60, Math.random() * 30, (Math.random() - 0.5) * 60], i * 3);
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.09, transparent: true, opacity: 0.8, depthWrite: false }));
  if (snowN) scene.add(snow);

  // the mascots
  const zeno = rig(glb.zeno, 0.72);
  zeno.root.position.set(0, 0.94, -2.75); zeno.root.rotation.y = Math.PI / 2;
  obsCar.add(zeno.root); zeno.play('soak', 0);
  const zetes = rig(glb.zetes, 0.95);
  scene.add(zetes.root); zetes.play('fly', 0);
  const lantern = new THREE.PointLight(0xf2b661, 0.8, 6, 2); lantern.position.set(0, 0.95, 1.0); zetes.root.add(lantern);

  // where the train's front stands at each stop: the carriages along the platform
  const viaMid = (W.viaduct[0] + W.viaduct[1]) / 2;
  // at each station the observation car (Zeno's) stops behind the middle of the platform
  const SK = [ST.read.s - 34, ST.read.s + 41, viaMid + 18, ST.home.s + 41, ST.work.s + 41, ST.money.s + 41, ST.also.s + 41, ST.also.s + 80];
  const trainS = (h) => { const i = Math.min(SK.length - 2, Math.floor(h)), f = h - i; return SK[i] + (SK[i + 1] - SK[i]) * f; };
  const also = ST.also, perch = v3(also.p).addScaledVector(v3(also.t), -8.5).addScaledVector(v3(also.o), 3.2).setY(also.top);

  // camera views
  // each station from a slightly different angle: along the platform, from its far end, or from higher up
  const ANGLE = { read: [-3.5, 0], home: [5, 0.4], work: [-1, 1.6], money: [4, 0], also: [7.5, 0.3] };
  function stationView(k, explore = false) {
    const s = ST[k], p = v3(s.p), t = v3(s.t), o = v3(s.o), [along, up] = ANGLE[k];
    const pos = p.clone().addScaledVector(o, wide() ? 10 : 13).addScaledVector(t, along).add(P(0, (wide() ? 3.0 : 3.4) + up, 0));
    const tgt = p.clone().addScaledVector(o, 3.6).add(P(0, wide() ? 2.0 : 0.5, 0));
    if (wide() && !explore) { const right = tgt.clone().sub(pos).cross(UP).normalize(); tgt.addScaledVector(right, -3.4); }
    return { pos, tgt };
  }
  const iP = v3(ST.interlude.p), riverOut = iP.clone().setY(0).normalize();
  ctx.moon.position.copy(iP).addScaledVector(riverOut, -420).add(P(0, 110, 0));
  const interView = () => {
    const pos = iP.clone().addScaledVector(riverOut, 30).setY(0.6), tgt = iP.clone().add(P(0, wide() ? 4.5 : 6.5, 0));
    if (wide()) { const right = tgt.clone().sub(pos).cross(UP).normalize(); tgt.addScaledVector(right, -9); }
    return { pos, tgt };
  };
  const keys = () => [
    wide() ? { pos: P(30, 78, 150), tgt: P(-30, 0, 6) } : { pos: P(30, 60, 175), tgt: P(10, 32, 0) },
    stationView('read'), interView(), stationView('home'), stationView('work'), stationView('money'), stationView('also'),
    wide() ? { pos: P(-70, 62, 96), tgt: P(-14, 0, 4) } : { pos: P(-60, 60, 110), tgt: P(-6, 26, 0) }
  ];

  let zState = 'fly', helloT = 0, zenoState = 'soak', zenoT = 0, lastS = null, speed = 0;
  const zTarget = new THREE.Vector3(), prev = new THREE.Vector3(), near = new THREE.Vector3();
  zetes.root.position.set(0, 20, 0);
  return {
    zetes, zeno,
    heights: { zetes: [2.9, 1.5], zeno: [1.4, 0.7] },
    slots: (z) => W.slots[z],
    keys,
    zoneView: (z, explore) => stationView(z, explore),
    explore: { target: P(0, 0, 0), from: () => ({ pos: P(20, 70, 160) }), limits: { minDistance: 8, maxDistance: 230, maxPolarAngle: 1.45 } },
    labelSpots: (count) => [
      ...['read', 'home', 'work', 'money'].map((z) => ({ id: z, text: config.places[z].name, sub: config.places[z].group, at: v3(ST[z].p).addScaledVector(v3(ST[z].o), 4.4).setY(ST[z].top + 3.4), n: count(z) })),
      { id: 'also', text: 'The terminus', sub: 'Also from the studio', at: v3(also.p).addScaledVector(v3(also.o), 4.4).setY(also.top + 3.0) }
    ],
    keyFrom: (theme) => (theme === 'dark' ? P(-60, 90, -80) : P(80, 90, 60)),
    keyTo: P(0, 0, 0),
    bubble: (who, theme) => who === 'zetes'
      ? (theme === 'dark' ? 'All aboard! I fly ahead and light the line.' : 'Morning! First train of the day, right on time.')
      : 'Zeno here. Best seat on the train. The receipts can wait.',
    onHello: (who) => {
      if (who === 'zetes' && zState === 'perch') { zetes.play('hello', 0.25, true); helloT = 1.6; }
      if (who === 'zeno') { zeno.play('wave', 0.3); zenoT = 3; }
    },
    applyTheme: (theme) => {
      for (const [l, n] of LAMPS) l.intensity = theme === 'dark' ? n : 0;
      lantern.intensity = theme === 'dark' ? 0.8 : 0;
      snow.material.opacity = theme === 'dark' ? 0.8 : 0.6;
      puffs.forEach((s) => s.material.color.set(theme === 'dark' ? 0xaab4d4 : 0xffffff));
    },
    setTier: (tier) => {
      trees.count = tier === 'lite' ? Math.floor(W.trees.length / 2) : W.trees.length;
      snow.visible = snowN > 0 && !reduced;
      headlamp.castShadow = false;
      const k = ctx.key; Object.assign(k.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 260 });
    },
    update(dt, t, p, mode, h) {
      // the train
      const S = mode === 'story' ? trainS(h) : SK[7] + t * (reduced ? 0 : 4);
      speed = lastS == null ? 0 : Math.abs(S - lastS) / Math.max(dt, 1e-3); lastS = S;
      placeTrain(S);
      loco.updateMatrixWorld(true);

      // steam: more of it while moving
      const pf = chimney.getWorldPosition(near);
      puffs.forEach((s) => {
        const u = s.userData; u.age += dt;
        if (u.age > 3) { u.age -= 3; u.from.copy(pf); }
        const k = u.age / 3;
        s.position.copy(u.from).add(P(Math.sin(u.age * 2 + s.id) * 0.4, k * 4.5, 0));
        s.scale.setScalar(0.8 + k * 3.2);
        s.material.opacity = (reduced ? 0.15 : Math.sin(k * Math.PI) * (0.18 + Math.min(1, speed / 6) * 0.3));
      });

      // the station light follows the stop nearest the camera; the moon's shadows follow the view
      let best = null, bd = 1e9;
      for (const k of ['read', 'home', 'work', 'money', 'also']) { const d = camera.position.distanceTo(v3(ST[k].p)); if (d < bd) { bd = d; best = k; } }
      stationL.position.copy(v3(ST[best].p)).addScaledVector(v3(ST[best].o), 3.2).setY(ST[best].top + 3.2);
      if (ctx.renderer.shadowMap.enabled) {
        const c = v3(ST[best].p);
        ctx.key.target.position.copy(c); ctx.key.position.copy(c).add(ctx.theme === 'dark' ? P(-40, 60, -50) : P(50, 60, 40));
      }
      if (snow.visible) {
        const a = snowGeo.attributes.position.array, cp = camera.position;
        for (let i = 0; i < snowN; i++) {
          a[i * 3 + 1] -= dt * (0.8 + (i % 5) * 0.15); a[i * 3] += Math.sin(t * 0.6 + i) * dt * 0.2;
          if (a[i * 3 + 1] < cp.y - 12) a[i * 3 + 1] += 30;
          for (const ax of [0, 2]) { const d = a[i * 3 + ax] - cp.getComponent(ax); if (d > 30) a[i * 3 + ax] -= 60; else if (d < -30) a[i * 3 + ax] += 60; }
        }
        snowGeo.attributes.position.needsUpdate = true;
      }

      // Zetes: flies alongside the locomotive; lands on the terminus platform at 05:20 and in Look around
      const wantPerch = (mode === 'story' && p > 5.55 && p < 6.6) || mode === 'explore' || reduced;
      prev.copy(zetes.root.position);
      if (wantPerch) {
        zState = zetes.root.position.distanceTo(perch) < 0.4 ? 'perch' : 'land';
        zetes.root.position.lerp(perch, Math.min(1, dt * (reduced ? 60 : 1.6)));
        if (zState === 'perch' && helloT <= 0) zetes.play('idle', 0.8); else if (zState === 'land') zetes.play('fly', 0.4);
      } else {
        zState = 'fly';
        trackAt(S + 4, tp, tt);
        const side = P(0, 0, 0).crossVectors(UP, tt).normalize();
        zTarget.copy(tp).addScaledVector(side, 6.5).add(P(0, 6.5 + Math.sin(t * 0.9) * 0.6, 0)).addScaledVector(tt, Math.sin(t * 0.5) * 2);
        zetes.root.position.lerp(zTarget, Math.min(1, dt * 1.8));
        zetes.play('fly', 0.5);
      }
      const vel = zetes.root.position.clone().sub(prev);
      const heading = vel.lengthSq() > 1e-4 ? Math.atan2(vel.x, vel.z) : zState === 'perch' ? Math.atan2(v3(also.o).x, v3(also.o).z) : zetes.root.rotation.y;
      const dh = ((heading - zetes.root.rotation.y + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      zetes.root.rotation.y += dh * Math.min(1, dt * 2.5);
      helloT -= dt;
      zetes.mixer.update(reduced ? 0 : dt);

      // Zeno on the observation car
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
