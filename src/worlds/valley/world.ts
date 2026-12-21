// @ts-nocheck -- three.js scene code ported from the Blender prototype; typed at its edges (src/worlds/load.ts).
// Lantern Valley: one valley flown through the night, from the Sky Observatory over the falls, through the village
// and the night market, to the harbour and the lighthouse. One building per app, in its own style.
import * as THREE from 'three';
import { run } from '../engine/core';
import { WORLD_CONFIG } from '../configs';
import derived from './derived.json';

const config = WORLD_CONFIG.valley;

async function world(ctx) {
  const { scene, glb, W, P, v3, rig, radialTex, wide, ease, reduced, key, camera } = ctx;
  const SP = W.spots, ZONES = W.zones;
  const add = (a, d) => [a[0] + d[0], a[1] + d[1], a[2] + d[2]];
  Object.assign(key.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 260 });
  key.shadow.bias = -0.0008; key.shadow.normalBias = 0.04;
  ctx.moon.scale.setScalar(120); ctx.moon.position.set(-380, 330, -560);
  ctx.sun.scale.setScalar(190); ctx.sun.position.set(420, 240, 620);

  // the sea: a big plane with a scrolling normal map, so the moon or sun draws a glittering path on it
  function noiseNormalTex() {
    const s = 256, c = document.createElement('canvas'); c.width = c.height = s;
    const g = c.getContext('2d'), img = g.createImageData(s, s), h = new Float32Array(s * s);
    for (let k = 0; k < 6; k++) { const f = 2 + k * 3, ax = Math.random() * 6, az = Math.random() * 6; for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) h[y * s + x] += Math.sin((x / s) * Math.PI * 2 * f + ax + Math.sin((y / s) * Math.PI * 2 * (k + 1)) * 1.3) * Math.cos((y / s) * Math.PI * 2 * f + az) / (k + 1); }
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const dx = h[y * s + ((x + 1) % s)] - h[y * s + ((x - 1 + s) % s)], dy = h[((y + 1) % s) * s + x] - h[((y - 1 + s) % s) * s + x];
      const i = (y * s + x) * 4; img.data[i] = 128 + dx * 40; img.data[i + 1] = 128 + dy * 40; img.data[i + 2] = 255; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  const seaNormal = noiseNormalTex();
  seaNormal.repeat.set(60, 60);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0d1838, roughness: 0.18, metalness: 0.4, normalMap: seaNormal, normalScale: new THREE.Vector2(0.6, 0.6) }));
  sea.position.set(0, -0.05, 600);
  scene.add(sea);

  // flowing water on the river and the falls: stripes that move along the strip's UV
  const waterT = { value: 0 };
  function flowing(speed, base, light) {
    const w = new THREE.MeshStandardMaterial({ color: base, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.9, side: THREE.DoubleSide, emissive: new THREE.Color(light), emissiveIntensity: 0.0 });
    w.defines = { USE_UV: '' };
    w.onBeforeCompile = (sh) => {
      sh.uniforms.uT = waterT; sh.uniforms.uLight = { value: new THREE.Color(light) }; sh.uniforms.uSpeed = { value: speed };
      sh.fragmentShader = `uniform float uT; uniform vec3 uLight; uniform float uSpeed;
        float wh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float wn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
          return mix(mix(wh(i), wh(i + vec2(1, 0)), f.x), mix(wh(i + vec2(0, 1)), wh(i + vec2(1, 1)), f.x), f.y); }\n` + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec2 q = vec2(vUv.x * 7., vUv.y * 2.2 - uT * uSpeed);
        float st = wn(q) * .6 + wn(q * 2.3 + 4.) * .4;
        st = smoothstep(.55, .95, st) * smoothstep(.0, .2, vUv.x) * smoothstep(1., .8, vUv.x);
        totalEmissiveRadiance += uLight * st * .35;`);
    };
    return w;
  }
  glb.world.scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material.name === 'river') o.material = flowing(0.5, 0x163454, '#8FB6E0');
    if (o.material.name === 'falls') o.material = flowing(1.6, 0x8FA8C8, '#F2F7FF');
    if (o.name === 'world_terrain' || o.material.name === 'terrain') { o.receiveShadow = true; o.material.vertexColors = true; }
    else o.castShadow = true;
  });
  scene.add(glb.world.scene);
  ctx.collectGlow(glb.world.scene);
  const kit = {};
  glb.buildings.scene.children.forEach((c) => { kit[c.name] = c; });

  // trees: one InstancedMesh of the Blender pine for the whole valley
  const pineMesh = kit.pine_root.getObjectByProperty('isMesh', true);
  const trees = new THREE.InstancedMesh(pineMesh.geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), W.trees.length);
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = P(0, 1, 0);
    W.trees.forEach(([x, y, z, sc, r], i) => { q.setFromAxisAngle(up, r); s.setScalar(sc); p.set(x, y, z); trees.setMatrixAt(i, m.compose(p, q, s)); });
    trees.castShadow = true;
  }
  scene.add(trees);

  // the mascots
  const zetes = rig(glb.zetes, 1.05);
  scene.add(zetes.root); zetes.play('idle', 0);
  const lantern = new THREE.PointLight(0xf2b661, 0.5, 4, 2); lantern.position.set(0, 0.95, 1.0); zetes.root.add(lantern);
  const zeno = rig(glb.zeno, 1.25);
  zeno.root.position.copy(v3(SP.zenoOnsen)).add(P(0.3, -0.34, 0)); zeno.root.rotation.y = 0.9;
  scene.add(zeno.root); zeno.play('soak', 0);
  const onsenLight = new THREE.PointLight(0xfff2e2, 3, 9, 1.8); onsenLight.position.copy(v3(SP.zenoOnsen)).add(P(1.6, 2.2, 1.8)); scene.add(onsenLight);
  const steamTex = radialTex([[0, 'rgba(255,255,255,.7)'], [1, 'rgba(255,255,255,0)']], 64);
  const steam = [];
  for (let i = 0; i < 7; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, depthWrite: false, opacity: 0 })); s.userData.phase = i / 7; scene.add(s); steam.push(s); }

  // a river of lanterns, clouds round the summit, fireflies, snow
  const RIV = W.river.map(v3);
  const rivLen = [0]; for (let i = 1; i < RIV.length; i++) rivLen.push(rivLen[i - 1] + RIV[i].distanceTo(RIV[i - 1]));
  const RL = rivLen[rivLen.length - 1];
  function riverAt(s, out) {
    if (s >= RL) { const a = RIV[RIV.length - 2], b = RIV[RIV.length - 1]; return out.copy(b).addScaledVector(b.clone().sub(a).normalize(), s - RL).setY(-0.02); }
    let i = 1; while (rivLen[i] < s) i++;
    const t = (s - rivLen[i - 1]) / (rivLen[i] - rivLen[i - 1]);
    return out.lerpVectors(RIV[i - 1], RIV[i], t);
  }
  const LN = 70;
  const lanternMesh = kit.river_lantern_root.getObjectByProperty('isMesh', true);
  const lanterns = new THREE.InstancedMesh(lanternMesh.geometry, lanternMesh.material, LN);
  const lanS = Float32Array.from({ length: LN }, () => Math.random() * (RL + 60));
  const lanOff = Float32Array.from({ length: LN }, () => (Math.random() - 0.5) * 3.4);
  const lanSp = Float32Array.from({ length: LN }, () => 0.9 + Math.random() * 0.8);
  scene.add(lanterns); ctx.collectGlow(lanterns);
  const cloudTex = radialTex([[0, 'rgba(255,255,255,.85)'], [0.5, 'rgba(255,255,255,.35)'], [1, 'rgba(255,255,255,0)']], 128);
  const clouds = [];
  for (let i = 0; i < 34; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, depthWrite: false, opacity: 0.55, fog: true }));
    const a = Math.random() * Math.PI * 2, r = 26 + Math.random() * 60;
    s.position.set(SP.observatory[0] + Math.cos(a) * r, 26 + Math.random() * 9, SP.observatory[2] + 4 + Math.sin(a) * r * 0.8);
    s.scale.set(26 + Math.random() * 30, 9 + Math.random() * 8, 1); s.userData.a = a; s.userData.r = r;
    scene.add(s); clouds.push(s);
  }
  const FLY = 160, flyGeo = new THREE.BufferGeometry(), flyPos = new Float32Array(FLY * 3), flyBase = [];
  for (let i = 0; i < FLY; i++) {
    const zz = i % 2 ? ZONES.home.at : ZONES.work.at;
    const b = [zz[0] + (Math.random() - 0.5) * 50, zz[1] + 1 + Math.random() * 5, zz[2] + (Math.random() - 0.5) * 50];
    flyBase.push(b); flyPos.set(b, i * 3);
  }
  flyGeo.setAttribute('position', new THREE.BufferAttribute(flyPos, 3));
  const fireflies = new THREE.Points(flyGeo, new THREE.PointsMaterial({ color: 0xffd98a, size: 0.22, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(fireflies);
  const SNOW = 1500, snowGeo = new THREE.BufferGeometry(), snowPos = new Float32Array(SNOW * 3);
  for (let i = 0; i < SNOW; i++) snowPos.set([(Math.random() - 0.5) * 120, Math.random() * 50 - 10, (Math.random() - 0.5) * 120], i * 3);
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.13, transparent: true, opacity: 0.8, depthWrite: false }));
  scene.add(snow);
  let flyN = FLY, snowN = SNOW, lanN = LN;

  // ground height from Blender's heightmap (4 m grid), so cameras and Zetes stay above the hills
  const HM = W.hmap;
  function groundAt(x, z) {
    const fx = Math.min(HM.nx - 1.001, Math.max(0, (x - HM.x0) / HM.step)), fz = Math.min(HM.nz - 1.001, Math.max(0, (z - HM.z0) / HM.step));
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, h = (a, b) => HM.h[b * HM.nx + a];
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
  }
  const aboveGround = (p, clear) => { const g = Math.max(0, groundAt(p.x, p.z)) + clear; if (p.y < g) p.y = g; return p; };
  // each place is framed from the side its buildings face: (camera offset from the place, look offset)
  const VIEW = { read: [[30, 16, 30], [-4, 2, -2]], home: [[-6, 15, -30], [2, 0, 6]], work: [[-36, 12, 6], [0, 3, 2]], money: [[6, 10, 34], [0, 2, -4]], also: [[-18, 7, 24], [0, 4, 0]] };
  function zoneView(z, explore = false) {
    const at = ZONES[z]?.at || SP.lighthouse, [o, t] = VIEW[z];
    const pos = aboveGround(v3(add(at, o)), 6), tgt = v3(add(at, t));
    if (wide() && !explore) { const d = tgt.clone().sub(pos).applyAxisAngle(P(0, 1, 0), 0.3); return { pos, tgt: pos.clone().add(d) }; }
    return { pos, tgt };
  }
  function heroView(zc) {
    const cam = v3(add(zc, [4.6, 1.7, 5.6])), at = v3(add(zc, [0, 1.6, 0]));
    const d = at.clone().sub(cam).applyAxisAngle(P(0, 1, 0), 0.36);
    return { pos: cam, tgt: cam.clone().add(d) };
  }
  const keys = () => {
    const zc = SP.zetesCliff, ff = SP.fallsFoot, ft = SP.fallsTop;
    return [
      wide() ? heroView(zc) : { pos: v3(add(zc, [2.2, 1.7, 10.5])), tgt: v3(add(zc, [-0.2, 3.6, -1])) },
      zoneView('read'),
      { pos: v3(add(ff, [22, 12, 30])), tgt: v3([(ff[0] + ft[0]) / 2 - (wide() ? 8 : 0), (ff[1] + ft[1]) / 2, (ff[2] + ft[2]) / 2]) },
      zoneView('home'), zoneView('work'), zoneView('money'), zoneView('also'),
      { pos: v3([18, 46, 210]), tgt: v3([wide() ? -26 : -4, 16, -40]) },
    ];
  };

  // floating stones bob under the plots that have them
  const stones = [];
  const UP = P(0, 1, 0);
  const tmp = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3();
  const zPos = v3(SP.zetesCliff), zPrev = new THREE.Vector3(), zCliff = v3(SP.zetesCliff), zLand = v3(SP.zetesLighthouse);
  const cA = new THREE.Color(), cB = new THREE.Color();
  let zFlying = 0, helloT = 0, zenoT = 0, zenoState = 'soak';
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s4 = new THREE.Vector3(), pos4 = new THREE.Vector3(), nxt4 = new THREE.Vector3();

  return {
    zetes, zeno,
    heights: { zetes: [3.0, 1.4], zeno: [1.4, 0.7] },
    slots: (z) => W.plots[z],
    beforePlace: () => { stones.length = 0; },
    slotBase: (holder, sl, i, filled) => {
      if (sl.stone) {
        const st = kit.stone_isle.clone(true); st.position.y = -0.32; st.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
        holder.add(st); holder.userData.base = sl.y; holder.userData.phase = i * 1.7; stones.push(holder);
        return { y: 0.06, s: filled ? 0.82 : 1 };
      }
      holder.add(kit.pad.clone(true));
      return { y: 0.06 };
    },
    keys,
    zoneView,
    explore: { target: v3(ZONES.home.at), from: () => ({ pos: v3(add(ZONES.home.at, [40, 60, 90])) }), limits: { minDistance: 6, maxDistance: 220, maxPolarAngle: 1.42 } },
    labelSpots: (count) => [
      ...['read', 'home', 'work', 'money'].map((z) => ({ id: z, text: config.places[z].name, sub: config.places[z].group, at: v3(add(ZONES[z].at, [0, z === 'read' ? 14 : 9, 0])), n: count(z) })),
      { id: 'also', text: 'The lighthouse', sub: 'Also from the studio', at: v3(add(SP.lighthouse, [0, 5, 0])) },
    ],
    labelVisible: (id, p, mode) => { const at = Math.round(p); return mode === 'explore' || at === 7 || id === [null, 'read', null, 'home', 'work', 'money', 'also', null][at]; },
    keyFrom: (theme) => (theme === 'dark' ? P(-60, 90, -70) : P(80, 110, 90)),
    bubble: (who, theme) => who === 'zetes'
      ? (theme === 'dark' ? 'I keep the lamp on. Follow me — the valley is this way.' : 'Morning! The lamps are off, but everyone’s in.')
      : 'Zeno here. The water’s warm. The receipts can wait.',
    onHello: (who) => {
      if (who === 'zetes' && zFlying < 0.2) { zetes.play('hello', 0.25, true); helloT = 1.6; }
      if (who === 'zeno') { zeno.play('wave', 0.3); zenoT = 3; }
    },
    sky: (k) => {
      const dark = ctx.theme === 'dark';
      sea.material.color.set(dark ? 0x0d1838 : 0x2e6a9e).lerp(cB.set(dark ? 0x2a2c52 : 0x5a6a8e), k * k);
      cA.set(dark ? 0x5c67a0 : 0xffffff).lerp(cB.set(dark ? 0xf2b49a : 0xfff0dc), k * k);
      clouds.forEach((c) => c.material.color.copy(cA));
    },
    applyTheme: (theme) => {
      const dark = theme === 'dark';
      ctx.fog.density = dark ? 0.0062 : 0.0042;
      lanterns.visible = dark && lanN > 0; fireflies.visible = dark && flyN > 0;
      snow.material.opacity = dark ? 0.8 : 0.55;
      lantern.intensity = dark ? 0.5 : 0; onsenLight.intensity = dark ? 3 : 0;
    },
    setTier: (tier) => {
      trees.count = tier === 'lite' ? Math.floor(W.trees.length / 3) : W.trees.length;
      flyN = { lite: 0, standard: 90, high: 160 }[tier]; flyGeo.setDrawRange(0, flyN);
      snowN = { lite: 0, standard: 700, high: 1500 }[tier]; snowGeo.setDrawRange(0, snowN);
      lanN = tier === 'lite' ? 28 : LN; lanterns.count = lanN;
      clouds.forEach((c, i) => { c.visible = tier !== 'lite' || i < 14; });
      snow.visible = snowN > 0 && !reduced;
      fireflies.visible = flyN > 0 && ctx.theme === 'dark';
    },
    update(dt, t, p, mode) {
      const dark = ctx.theme === 'dark';
      waterT.value = reduced ? 0 : t;
      seaNormal.offset.set(reduced ? 0 : t * 0.004, reduced ? 0 : t * 0.002);
      if (mode === 'story') aboveGround(camera.position, 3);
      // the moon (or sun) is the shadow light: keep its shadow box on what we're looking at
      camera.getWorldDirection(fwd);
      const look = tmp.copy(camera.position).addScaledVector(fwd, 30);
      key.target.position.copy(look);
      key.position.copy(look).add(dark ? P(-60, 90, -70) : P(80, 110, 90));

      // Zetes: on the cliff for the hero, takes off, flies beside you, lands by the lighthouse at dawn
      right.crossVectors(fwd, UP).normalize();
      const takeoff = mode === 'story' ? ease(Math.min(1, Math.max(0, (p - 0.55) / 0.6))) : 1;
      const landing = mode === 'story' ? ease(Math.min(1, Math.max(0, (p - 6.35) / 0.6))) : 0;
      let goal;
      if (mode === 'story') {
        goal = new THREE.Vector3().copy(camera.position).addScaledVector(fwd, wide() ? 14 : 11).addScaledVector(right, wide() ? 5.6 : 1.4).add(P(0, wide() ? -2.0 : -2.6, 0));
        goal.lerpVectors(zCliff, goal, takeoff).lerp(zLand, landing);
      } else {
        const a = t * 0.1; goal = P(Math.cos(a) * 46, 34 + Math.sin(t * 0.6) * 2, -40 + Math.sin(a) * 70);
      }
      zFlying = mode === 'explore' ? 1 : takeoff * (1 - landing);
      zPrev.copy(zPos);
      zPos.lerp(goal, reduced ? 1 : 1 - Math.pow(0.015, dt));
      if (zFlying > 0.25) aboveGround(zPos, 3);
      zetes.root.position.copy(zPos);
      if (helloT <= 0) zetes.play(zFlying > 0.25 ? 'fly' : 'idle', 0.45);
      helloT -= dt;
      const vel = zPos.clone().sub(zPrev);
      const heading = vel.lengthSq() > 2e-3 && zFlying > 0.25 ? Math.atan2(vel.x, vel.z) - 0.75
        : zFlying > 0.25 ? Math.atan2(fwd.x, fwd.z) - 0.75 : Math.atan2(camera.position.x - zPos.x, camera.position.z - zPos.z) - 0.2;
      const dh = ((heading - zetes.root.rotation.y + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      zetes.root.rotation.y += dh * Math.min(1, dt * 2.5);
      zetes.root.rotation.z = THREE.MathUtils.lerp(zetes.root.rotation.z, zFlying > 0.25 ? -dh * 0.6 : 0, Math.min(1, dt * 3));
      zetes.mixer.update(reduced ? 0 : dt);

      // Zeno: soaks in the evening, dozes in the small hours, wakes at dawn and waves
      zenoT -= dt;
      const want = !dark ? 'soak' : mode === 'explore' ? 'soak' : p > 6.55 ? 'wave' : p > 3.6 ? 'sleep' : 'soak';
      if (zenoT <= 0) {
        if (want === 'wave' && zenoState === 'sleep') { zeno.play('wake', 0.4, true); zenoState = 'waking'; zenoT = 1.4; }
        else if (want !== zenoState) { zeno.play(want, 0.6); zenoState = want; }
      }
      zeno.mixer.update(reduced ? 0 : dt);
      steam.forEach((s) => {
        const k = (t * 0.12 + s.userData.phase) % 1;
        s.position.set(SP.zenoOnsen[0] + Math.sin(k * 6 + s.userData.phase * 9) * 1.2, SP.zenoOnsen[1] + 0.6 + k * 4, SP.zenoOnsen[2] + Math.cos(s.userData.phase * 11) * 0.9);
        s.scale.setScalar(1.3 + k * 2.6); s.material.opacity = (reduced ? 0.15 : Math.sin(k * Math.PI) * 0.33) * (dark ? 0.7 : 1);
      });

      // lanterns drift downstream and out to sea; stones bob; clouds drift; fireflies wander
      if (lanterns.visible) {
        for (let i = 0; i < lanN; i++) {
          if (!reduced) lanS[i] += dt * lanSp[i] * 1.6;
          if (lanS[i] > RL + 70) lanS[i] = Math.random() * 6;
          riverAt(lanS[i], pos4); riverAt(lanS[i] + 1, nxt4);
          const side = nxt4.clone().sub(pos4).normalize().cross(UP);
          pos4.addScaledVector(side, lanOff[i] * Math.min(1, (lanS[i] + 4) / 40) * (lanS[i] > RL ? 3 : 1));
          pos4.y += 0.06 + Math.sin(t * 2 + i) * 0.03;
          const fade = lanS[i] > RL ? Math.max(0, 1 - (lanS[i] - RL) / 70) : Math.min(1, lanS[i] / 4);
          s4.setScalar(0.5 * fade + 0.0001); q4.setFromAxisAngle(UP, i + t * 0.1);
          lanterns.setMatrixAt(i, m4.compose(pos4, q4, s4));
        }
        lanterns.instanceMatrix.needsUpdate = true;
      }
      for (const st of stones) st.position.y = st.userData.base + (reduced ? 0 : Math.sin(t * 0.6 + st.userData.phase) * 0.22);
      if (!reduced) clouds.forEach((c, i) => { c.userData.a += dt * 0.004 * (i % 2 ? 1 : -1); c.position.x = SP.observatory[0] + Math.cos(c.userData.a) * c.userData.r; c.position.z = SP.observatory[2] + 4 + Math.sin(c.userData.a) * c.userData.r * 0.8; });
      if (fireflies.visible && !reduced) {
        for (let i = 0; i < flyN; i++) { const b = flyBase[i]; flyPos[i * 3] = b[0] + Math.sin(t * 0.5 + i) * 1.6; flyPos[i * 3 + 1] = b[1] + Math.sin(t * 0.9 + i * 2) * 0.8; flyPos[i * 3 + 2] = b[2] + Math.cos(t * 0.4 + i) * 1.6; }
        flyGeo.attributes.position.needsUpdate = true;
        fireflies.material.opacity = 0.55 + Math.sin(t * 3) * 0.3;
      }
      if (snow.visible) {
        const a = snowGeo.attributes.position.array;
        for (let i = 0; i < snowN; i++) { a[i * 3 + 1] -= dt * (0.8 + (i % 5) * 0.15); a[i * 3] += Math.sin(t + i) * dt * 0.2; if (a[i * 3 + 1] < -10) a[i * 3 + 1] += 50; }
        snowGeo.attributes.position.needsUpdate = true;
        snow.position.set(camera.position.x, camera.position.y - 12, camera.position.z);
      }
    },
  };
}

export function start(opts) {
  return run(world, config, { ...opts, derived });
}
