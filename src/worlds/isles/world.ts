// @ts-nocheck -- three.js scene code ported from the Blender prototype; typed at its edges (src/worlds/load.ts).
// Lantern Isles: four floating isles over a sea of cloud, one per group of apps, round a hub with the tower lamp and
// Zeno's onsen. Every app is a pavilion with its lamp lit in its own colour; Zetes flies you from isle to isle.
import * as THREE from 'three';
import { run } from '../engine/core';
import { WORLD_CONFIG } from '../configs';
import derived from './derived.json';

const config = WORLD_CONFIG.isles;

async function world(ctx) {
  const { scene, glb, W, P, rig, wide, ease, reduced, camera } = ctx;
  const hub = W.hub, AL = W.also;
  const D = Object.fromEntries(W.districts.map((d) => [d.id, d]));
  ctx.moon.position.set(-150, 200, -380);
  ctx.sun.scale.setScalar(110); ctx.sun.position.set(180, 160, -360);

  scene.add(glb.world.scene);
  ctx.collectGlow(glb.world.scene);
  const towerLight = new THREE.PointLight(0xf2b661, 30, 26, 1.6);
  towerLight.position.set(0, 9.2, -3);
  scene.add(towerLight);

  // the sea of cloud under the isles
  const cloudU = { t: { value: 0 }, lit: { value: new THREE.Color() }, shade: { value: new THREE.Color() }, detail: { value: 1 } };
  const clouds = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400, 1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, uniforms: cloudU,
    vertexShader: 'varying vec2 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xz; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: `varying vec2 vW; uniform float t, detail; uniform vec3 lit, shade;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ if(float(i)>=detail*5.) break; v+=a*n(p); p*=2.03; a*=.5; } return v; }
      void main(){ vec2 p = vW*.012 + vec2(t*.012, t*.004);
        float c = fbm(p + fbm(p*1.7 - t*.006));
        float a = smoothstep(.3, .7, c) * (1. - smoothstep(380., 680., length(vW)));
        gl_FragColor = vec4(mix(shade, lit, smoothstep(.45, .85, c)), a*.92); }`,
  }));
  clouds.position.y = -17;
  scene.add(clouds);
  const CLOUD = {
    dark: [['#5D68A8', '#1C2350'], ['#F3B391', '#5B4470']],
    light: [['#FFFFFF', '#B7C7DE'], ['#FFF1DE', '#C9A391']],
  };

  // snow drifts round the camera
  const SNOW = 1600, snowGeo = new THREE.BufferGeometry(), snowPos = new Float32Array(SNOW * 3);
  for (let i = 0; i < SNOW; i++) snowPos.set([(Math.random() - 0.5) * 160, Math.random() * 50 - 5, (Math.random() - 0.5) * 160], i * 3);
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.14, transparent: true, opacity: 0.8, depthWrite: false }));
  scene.add(snow);
  let snowN = SNOW;

  // the mascots
  const zeno = rig(glb.zeno, 1.2);
  zeno.root.position.set(hub.onsen[0], -0.25, hub.onsen[1]); zeno.root.rotation.y = -0.5;
  scene.add(zeno.root); zeno.play('soak', 0);
  const zetes = rig(glb.zetes, 0.95);
  scene.add(zetes.root); zetes.play('idle', 0);
  const lantern = new THREE.PointLight(0xf2b661, 1.2, 4, 2); lantern.position.set(0, 0.95, 1.0); zetes.root.add(lantern);
  const stand = P(hub.zetes[0], 0.35, hub.zetes[1]);
  const steamTex = ctx.radialTex([[0, 'rgba(255,255,255,.7)'], [1, 'rgba(255,255,255,0)']], 64);
  const steam = [];
  for (let i = 0; i < 7; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, depthWrite: false, opacity: 0 })); s.userData.phase = i / 7; scene.add(s); steam.push(s); }

  // slots: each plot sits on its isle's gently domed top, facing the isle's middle
  const topAt = (cx, cz, top, r, x, z) => { const k = Math.min(1, Math.hypot(x - cx, z - cz) / r); return top + 0.35 * (1 - k * k) + 0.05; };
  const slotsOf = (c, top, r, list, s = 1) => list.map((sl) => ({ x: sl.x, y: topAt(c[0], c[1], top, r, sl.x, sl.z) + 0.15, z: sl.z, face: Math.atan2(c[0] - sl.x, c[1] - sl.z), s }));
  const SLOTS = {
    ...Object.fromEntries(W.districts.map((d) => [d.id, slotsOf(d.c, d.y, d.r, d.slots)])),
    also: AL.slots.map((sl) => ({ x: sl.x, y: topAt(AL.c[0], AL.c[1], AL.y, AL.r, sl.x, sl.z) + 0.15, z: sl.z, face: Math.atan2(-sl.x, -sl.z), s: 0.8 })),
  };

  // the story
  function isleView(c, y, k = 1) {
    const cv = P(c[0], y, c[1]);
    const dir = cv.clone().setY(0).normalize(), perp = P(-dir.z, 0, dir.x);
    return k < 1
      ? { pos: cv.clone().addScaledVector(dir, -19).addScaledVector(perp, 8).add(P(0, 21, 0)), tgt: cv.clone().addScaledVector(dir, 1.5).add(P(0, 0.5, 0)) }
      : { pos: cv.clone().addScaledVector(dir, -24).addScaledVector(perp, 10).add(P(0, 13, 0)), tgt: cv.clone().addScaledVector(perp, wide() ? -10 : 0).add(P(0, 1.2, 0)) };
  }
  const zoneView = (z, explore = false) => {
    if (z === 'also') { const v = isleView(AL.c, AL.y); if (explore) v.tgt = P(AL.c[0], AL.y + 1, AL.c[1]); return v; }
    const v = isleView(D[z].c, D[z].y); if (explore) v.tgt = P(D[z].c[0], D[z].y + 1, D[z].c[1]); return v;
  };
  const keys = () => [
    wide() ? { pos: P(3.2, 2.9, 14.5), tgt: P(-9.5, 3.6, 0.5) } : { pos: P(-4.4, 2.3, 16.8), tgt: P(-4.6, 5.6, 4.2) },
    zoneView('read'),
    { pos: P(15, 5.5, 15), tgt: P(wide() ? 1.5 : 5.5, 1.2, 4) },
    zoneView('home'), zoneView('work'), zoneView('money'), zoneView('also'),
    { pos: P(34, 66, 96), tgt: P(wide() ? -12 : 0, -6, -16) },
  ];

  const tmp = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3(), zPos = stand.clone(), zPrev = new THREE.Vector3();
  const cA = new THREE.Color(), cB = new THREE.Color();
  let helloT = 0, zenoT = 0, zenoState = 'soak', flying = 0;

  return {
    zetes, zeno,
    heights: { zetes: [3.0, 1.4], zeno: [1.4, 0.7] },
    slots: (z) => SLOTS[z],
    keys,
    zoneView,
    explore: { target: P(0, 2, 0), from: () => ({ pos: P(40, 46, 86) }), limits: { minDistance: 8, maxDistance: 150, maxPolarAngle: 1.38 } },
    labelSpots: (count) => [
      ...['read', 'home', 'work', 'money'].map((z) => ({ id: z, text: config.places[z].name, sub: config.places[z].group, at: P(D[z].c[0], D[z].y + 6.2, D[z].c[1]), n: count(z) })),
      { id: 'also', text: 'The little isle', sub: 'Also from the studio', at: P(AL.c[0], AL.y + 5, AL.c[1]) },
    ],
    labelVisible: (id, p, mode) => { const at = Math.round(p); return mode === 'explore' || at === 7 || (id === [null, 'read', null, 'home', 'work', 'money', 'also', null][at] && Math.abs(p - at) < 0.3); },
    keyFrom: (theme) => (theme === 'dark' ? P(-60, 80, -40) : P(90, 120, -60)),
    bubble: (who, theme) => who === 'zetes'
      ? (theme === 'dark' ? 'I keep the lamp on. Follow me — the isles are this way.' : 'Morning! The lamps are off, but everyone’s in.')
      : 'Zeno here. The water’s warm. The receipts can wait.',
    onHello: (who) => {
      if (who === 'zetes' && flying < 0.2) { zetes.play('hello', 0.25, true); helloT = 1.6; }
      if (who === 'zeno') { zeno.play('wave', 0.3); zenoT = 3; }
    },
    sky: (k) => {
      const [[l0, s0], [l1, s1]] = CLOUD[ctx.theme];
      cloudU.lit.value.copy(cA.set(l0).lerp(cB.set(l1), k * k));
      cloudU.shade.value.copy(cA.set(s0).lerp(cB.set(s1), k * k));
    },
    applyTheme: (theme) => {
      const dark = theme === 'dark';
      ctx.fog.density = dark ? 0.0085 : 0.0055;
      towerLight.intensity = dark ? 30 : 0; lantern.intensity = dark ? 1.2 : 0;
      snow.material.opacity = dark ? 0.8 : 0.5;
    },
    setTier: (tier) => {
      cloudU.detail.value = tier === 'lite' ? 0.6 : 1;
      snowN = { lite: 0, standard: 700, high: 1600 }[tier]; snowGeo.setDrawRange(0, snowN);
      snow.visible = snowN > 0 && !reduced;
    },
    update(dt, t, p, mode) {
      cloudU.t.value = reduced ? 0 : t;
      // Zetes: stands by the tower for the hero, takes off and flies beside you, lands by the tower at dawn
      camera.getWorldDirection(fwd); right.crossVectors(fwd, camera.up).normalize();
      const takeoff = mode === 'story' ? ease(Math.min(1, Math.max(0, (p - 0.55) / 0.6))) : 1;
      const landing = mode === 'story' ? ease(Math.min(1, Math.max(0, (p - 6.35) / 0.6))) : 0;
      let goal;
      if (mode === 'story') {
        goal = tmp.copy(camera.position).addScaledVector(fwd, 20).addScaledVector(right, innerWidth < 700 ? 2.6 : 8).add(P(0, innerWidth < 700 ? 1.6 : 2.2, 0));
        goal.lerpVectors(stand, goal, takeoff).lerp(stand, landing);
      } else {
        const a = t * 0.12; goal = tmp.set(Math.cos(a) * 24, 13 + Math.sin(t * 0.7) * 1.2, Math.sin(a) * 24);
      }
      flying = mode === 'explore' ? 1 : takeoff * (1 - landing);
      zPrev.copy(zPos);
      zPos.lerp(goal, reduced ? 1 : 1 - Math.pow(0.02, dt));
      zetes.root.position.copy(zPos);
      if (helloT <= 0) zetes.play(flying > 0.25 ? 'fly' : 'idle', 0.45);
      helloT -= dt;
      const vel = zPos.clone().sub(zPrev);
      const heading = vel.lengthSq() > 1e-5 && flying > 0.25 ? Math.atan2(vel.x, vel.z) : flying > 0.25 ? Math.atan2(fwd.x, fwd.z) : 0.95;
      const dh = ((heading - zetes.root.rotation.y + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      zetes.root.rotation.y += dh * Math.min(1, dt * 3);
      zetes.root.rotation.z = THREE.MathUtils.lerp(zetes.root.rotation.z, flying > 0.25 ? -dh * 0.6 : 0, Math.min(1, dt * 3));
      zetes.mixer.update(reduced ? 0 : dt);

      // Zeno soaks, sleeps in the small hours, wakes and waves at dawn
      zenoT -= dt;
      const want = ctx.theme !== 'dark' || mode === 'explore' ? 'soak' : p > 6.55 ? 'wave' : p > 3.6 ? 'sleep' : 'soak';
      if (zenoT <= 0) {
        if (want === 'wave' && zenoState === 'sleep') { zeno.play('wake', 0.4, true); zenoState = 'waking'; zenoT = 1.4; }
        else if (want !== zenoState) { zeno.play(want, 0.6); zenoState = want; }
      }
      zeno.mixer.update(reduced ? 0 : dt);
      steam.forEach((s) => {
        const k = (t * 0.12 + s.userData.phase) % 1;
        s.position.set(hub.onsen[0] + Math.sin(k * 6 + s.userData.phase * 9) * 1.2, 0.6 + k * 4, hub.onsen[1] + Math.cos(s.userData.phase * 11) * 0.9);
        s.scale.setScalar(1.2 + k * 2.6); s.material.opacity = (reduced ? 0.15 : Math.sin(k * Math.PI) * 0.35) * (ctx.theme === 'dark' ? 0.7 : 1);
      });
      if (snow.visible) {
        const a = snowGeo.attributes.position.array;
        for (let i = 0; i < snowN; i++) { a[i * 3 + 1] -= dt * (0.8 + (i % 5) * 0.15); a[i * 3] += Math.sin(t + i) * dt * 0.2; if (a[i * 3 + 1] < -6) a[i * 3 + 1] += 52; }
        snowGeo.attributes.position.needsUpdate = true;
        snow.position.set(camera.position.x, 0, camera.position.z);
      }
    },
  };
}

export function start(opts) {
  return run(world, config, { ...opts, derived });
}
