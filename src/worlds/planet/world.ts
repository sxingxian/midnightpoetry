// @ts-nocheck -- three.js scene code ported from the Blender prototype; typed at its edges (src/worlds/load.ts).
// Design 4 · Tiny planet. The studio as a small snowy world: each group lives on its own side, the camera circles
// the planet through the night, Zetes flies round it and lands by the lighthouse, Zeno soaks in the hot spring.
import * as THREE from 'three';
import { run } from '../engine/core';
import { WORLD_CONFIG } from '../configs';
import derived from './derived.json';

const config = WORLD_CONFIG.planet;

async function world(ctx) {
  const { scene, glb, W, P, v3, rig, radialTex, wide, ease, reduced } = ctx;
  const R = W.R, S = W.sides;
  const dir = (k) => v3(S[k].c), fwdOf = (k) => v3(S[k].fwd), rightOf = (k) => v3(S[k].right);

  // the planet: terrain (vertex colours), sea, landmarks
  const planet = glb.planet.scene;
  planet.traverse((o) => {
    if (!o.isMesh) return;
    o.receiveShadow = true; o.castShadow = !o.name.includes('sea') && !o.name.includes('terrain');
    if (o.material.name === 'sea') { Object.assign(o.material, { roughness: 0.32, metalness: 0.0 }); o.material.color.set(0x3a5f94); o.material.emissive.set(0x0c1a38); o.material.emissiveIntensity = 1; }
    if (o.name.includes('terrain')) o.castShadow = false;
  });
  scene.add(planet);
  ctx.collectGlow(planet);

  // pines, one instanced mesh from the building kit's pine
  let pineMesh = null;
  glb.buildings.scene.getObjectByName('pine_root').traverse((o) => { if (o.isMesh && !pineMesh) pineMesh = o; });
  const pineMat = pineMesh.material.clone(); pineMat.color.setScalar(1.7); // the valley's pines, a touch lighter for the snow
  const trees = new THREE.InstancedMesh(pineMesh.geometry, pineMat, W.trees.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  W.trees.forEach((t, i) => { m4.compose(P(t[0], t[1], t[2]), q.set(t[3], t[4], t[5], t[6]), sc.setScalar(t[7])); trees.setMatrixAt(i, m4); });
  trees.castShadow = true; trees.receiveShadow = true;
  scene.add(trees);

  // a thin atmosphere: a soft rim of light round the planet
  const atmoU = { c: { value: new THREE.Color(0x5c7bd6) }, k: { value: 1.0 } };
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(R + 2.6, 64, 32), new THREE.ShaderMaterial({
    uniforms: atmoU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'uniform vec3 c; uniform float k; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1. - abs(dot(vN, vV)), 2.2); gl_FragColor = vec4(c * f * k, f); }'
  }));
  scene.add(atmo);

  // clouds drifting round the planet
  const cloudTex = radialTex([[0, 'rgba(255,255,255,.85)'], [0.45, 'rgba(255,255,255,.35)'], [1, 'rgba(255,255,255,0)']], 128);
  const clouds = [];
  for (let i = 0; i < 14; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, depthWrite: false, opacity: 0.5, color: 0xaab6d8 }));
    s.userData = { axis: P(Math.random() - 0.5, 1, Math.random() - 0.5).normalize(), a0: Math.random() * 7, r: R + 3.4 + Math.random() * 1.6, v: 0.02 + Math.random() * 0.03, base: P(Math.random() - 0.5, Math.random() * 0.4 - 0.2, Math.random() - 0.5).normalize() };
    s.scale.set(4.5 + Math.random() * 3, 2.2 + Math.random(), 1);
    scene.add(s); clouds.push(s);
  }

  // the lighthouse beam, the spring's lamp, the market lights
  const beaconAt = v3(W.spots.beacon), alsoUp = dir('also');
  const beaconL = new THREE.PointLight(0xffe2a0, 18, 0, 2); beaconL.position.copy(beaconAt);
  const onsenL = new THREE.PointLight(0xbfe6ff, 5, 0, 2); onsenL.position.copy(v3(W.spots.onsenLamp)).addScaledVector(dir('home'), 0.6);
  const marketL = new THREE.PointLight(0xffd29a, 14, 0, 2); marketL.position.copy(dir('work').multiplyScalar(R + 3.4));
  const readL = new THREE.PointLight(0xffd8a0, 8, 0, 2); readL.position.copy(dir('read').multiplyScalar(R + 3.2)).addScaledVector(fwdOf('read'), 1.5);
  const moneyL = new THREE.PointLight(0xffd29a, 8, 0, 2); moneyL.position.copy(dir('money').multiplyScalar(R + 3.2));
  scene.add(beaconL, onsenL, marketL, readL, moneyL);
  const LAMPS = [[beaconL, 18], [onsenL, 5], [marketL, 14], [readL, 8], [moneyL, 8]];
  ctx.key.shadow.camera.left = ctx.key.shadow.camera.bottom = -22; ctx.key.shadow.camera.right = ctx.key.shadow.camera.top = 22;
  ctx.key.shadow.camera.far = 220;

  // a warm glow that rises behind the planet's edge at dawn
  const dawnGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex([[0, 'rgba(255,214,160,.95)'], [0.25, 'rgba(255,170,120,.45)'], [1, 'rgba(255,140,100,0)']]), transparent: true, depthWrite: false, fog: false, opacity: 0 }));
  dawnGlow.position.set(70, -18, -260); dawnGlow.scale.setScalar(260); scene.add(dawnGlow);

  // the moon rises over the planet's edge, seen from the far side at 23:05
  // camera 2 m above the far side, looking along the ground; the horizon dips ~27 degrees at that height
  function dirLL(lat, lon) { const a = lat * Math.PI / 180, o = lon * Math.PI / 180; return P(Math.cos(a) * Math.sin(o), Math.sin(a), Math.cos(a) * Math.cos(o)); }
  const iCam = dirLL(22, -32).multiplyScalar(R + 2.2);
  const iUp = iCam.clone().normalize(), iLook = P(0, 1, 0).sub(iUp.clone().multiplyScalar(iUp.y)).normalize().negate();
  const iSide = iLook.clone().cross(iUp).normalize();
  const elev = (deg) => iLook.clone().multiplyScalar(Math.cos(deg * Math.PI / 180)).addScaledVector(iUp, Math.sin(deg * Math.PI / 180));
  ctx.moon.position.copy(iCam).addScaledVector(elev(-6), 420);

  // the mascots
  const zeno = rig(glb.zeno, 0.9);
  zeno.root.position.copy(v3(W.spots.zeno.p)); zeno.root.quaternion.fromArray(W.spots.zeno.q);
  scene.add(zeno.root); zeno.play('soak', 0);
  const zetes = rig(glb.zetes, 0.8);
  scene.add(zetes.root); zetes.play('fly', 0);
  const lantern = new THREE.PointLight(0xf2b661, 0.8, 6, 2); lantern.position.set(0, 0.95, 1.0); zetes.root.add(lantern);
  const perchP = v3(W.spots.zetesPerch.p), perchQ = new THREE.Quaternion().fromArray(W.spots.zetesPerch.q);
  // his orbit: a great circle through the lighthouse, so he can drop straight down onto the rock
  const n0 = perchP.clone().normalize(), w0 = P(0, 1, 0).cross(n0).normalize().cross(n0).normalize();
  const ORBIT = R + 5.5, TAU = Math.PI * 2;
  const orbitAt = (th, out) => out.copy(n0).multiplyScalar(Math.cos(th)).addScaledVector(w0, Math.sin(th)).multiplyScalar(ORBIT + Math.sin(th * 3) * 0.6);
  let zState = 'fly', zTheta = 1.2, zBlend = 0, helloT = 0, zenoState = 'soak', zenoT = 0;
  const from = new THREE.Vector3(), op = new THREE.Vector3(), prev = new THREE.Vector3(), mtx = new THREE.Matrix4();
  orbitAt(zTheta, zetes.root.position);

  // camera: each side seen from its camera side; on wide screens the subject sits right of centre
  function view(k, explore = false) {
    const c = dir(k), f = fwdOf(k), r = rightOf(k);
    if (k === 'also') {
      const pos = c.clone().multiplyScalar(R + 6.5).addScaledVector(f, 9.5), tgt = c.clone().multiplyScalar(R + 2.2).addScaledVector(f, -1.5);
      if (wide() && !explore) tgt.addScaledVector(r, -3.2);
      if (!wide()) { pos.addScaledVector(c, 2.5); tgt.addScaledVector(c, -2.2); }
      return { pos, tgt };
    }
    const pos = c.clone().multiplyScalar(R + 9.5).addScaledVector(f, 12.5);
    const tgt = c.clone().multiplyScalar(R + 1.6).addScaledVector(f, -0.8);
    if (k === 'money') { pos.addScaledVector(c, 2.5); tgt.addScaledVector(f, -2.5); } // lift a little to see the sea behind
    if (wide() && !explore) tgt.addScaledVector(r, -4.2);
    if (!wide()) { pos.addScaledVector(f, 3).addScaledVector(c, 3.5); tgt.addScaledVector(c, -3.2).addScaledVector(f, 1.5); }
    return { pos, tgt };
  }
  const keys = () => [
    wide() ? { pos: P(-5, 9, 66), tgt: P(-15, 2, 0) } : { pos: P(0, 2, 110), tgt: P(0, 30, 0) },
    view('read'),
    { pos: iCam.clone(), tgt: iCam.clone().addScaledVector(elev(wide() ? -13 : -8), 30).addScaledVector(iSide, wide() ? -7 : 0) },
    view('home'), view('work'), view('money'), view('also'),
    wide() ? { pos: P(-14, 22, 70), tgt: P(-18, 2, 0) } : { pos: P(0, 16, 92), tgt: P(0, 14, 0) }
  ];

  // near the planet, 'up' for the camera is away from its centre, so horizons stay level; far away it is world up
  const camUp = (pos, tgt) => { const d = pos.length(), w = Math.min(1, Math.max(0, (52 - d) / 22)); return P(0, 1, 0).lerp(tgt.clone().normalize().add(pos.clone().normalize()).normalize(), w).normalize(); };

  return {
    zetes, zeno, camUp,
    heights: { zetes: [2.9, 1.5], zeno: [1.3, 0.7] },
    slots: (z) => W.slots[z],
    keys,
    zoneView: (z, explore) => view(z, explore),
    explore: { target: P(0, 0, 0), from: () => ({ pos: P(0, 10, 58) }), limits: { minDistance: R + 7, maxDistance: 95, enablePan: false, rotateSpeed: 0.6 } },
    labelSpots: (count) => [
      ...['read', 'home', 'work', 'money'].map((z) => ({ id: z, text: config.places[z].name, sub: config.places[z].group, at: dir(z).multiplyScalar(R + 4.6).addScaledVector(fwdOf(z), -2), n: count(z) })),
      { id: 'also', text: 'The lighthouse', sub: 'Also from the studio', at: beaconAt.clone().addScaledVector(alsoUp, 1.4) }
    ],
    keyFrom: (theme) => (theme === 'dark' ? P(-70, 80, 90) : P(80, 70, 70)),
    keyTo: P(0, 0, 0),
    bubble: (who, theme) => who === 'zetes'
      ? (theme === 'dark' ? 'Round we go. I keep the lamp lit so nobody gets lost.' : 'Morning! It only takes a minute to fly round.')
      : 'Zeno here. Best seat on the planet. The receipts can wait.',
    onHello: (who) => {
      if (who === 'zetes' && zState === 'perch') { zetes.play('hello', 0.25, true); helloT = 1.6; }
      if (who === 'zeno') { zeno.play('wave', 0.3); zenoT = 3; }
    },
    sky: (k) => { dawnGlow.material.opacity = ctx.theme === 'dark' ? k * 0.9 : 0; },
    applyTheme: (theme) => {
      for (const [l, n] of LAMPS) l.intensity = theme === 'dark' ? n : 0;
      lantern.intensity = theme === 'dark' ? 0.8 : 0;
      atmoU.c.value.set(theme === 'dark' ? 0x5c7bd6 : 0xbfe2ff); atmoU.k.value = theme === 'dark' ? 0.9 : 0.7;
      clouds.forEach((c) => { c.material.color.set(theme === 'dark' ? 0x8f9cc4 : 0xffffff); c.material.opacity = theme === 'dark' ? 0.38 : 0.75; });
      ctx.renderer.setClearColor(theme === 'dark' ? 0x02030a : 0x8db0d8);
    },
    setTier: (tier) => {
      trees.count = tier === 'lite' ? Math.floor(W.trees.length / 2) : W.trees.length;
      clouds.forEach((c, i) => { c.visible = tier !== 'lite' || i < 6; });
      readL.visible = moneyL.visible = tier !== 'lite';
    },
    update(dt, t, p, mode) {
      atmo.visible = ctx.camera.position.length() > R + 3.2; // from inside the rim it would wash the sky out
      // clouds
      clouds.forEach((c) => { const u = c.userData; c.position.copy(u.base).applyAxisAngle(u.axis, u.a0 + t * (reduced ? 0 : u.v)).multiplyScalar(u.r); });

      // Zetes: flies round the planet; lands on the lighthouse rock at 05:20 and in Look around
      const wantPerch = (mode === 'story' && p > 5.55 && p < 6.6) || mode === 'explore' || reduced;
      prev.copy(zetes.root.position);
      if (zState === 'perch') {
        zetes.root.position.lerp(perchP, Math.min(1, dt * 4)); zetes.root.quaternion.slerp(perchQ, Math.min(1, dt * 3));
        if (helloT <= 0) zetes.play('idle', 0.8);
        if (!wantPerch) { zState = 'lift'; zBlend = 0; zTheta = 0.02; from.copy(perchP); }
      } else {
        zTheta += dt * 0.32;
        orbitAt(zTheta, op);
        if (zState === 'lift') { zBlend = Math.min(1, zBlend + dt / 1.6); if (zBlend >= 1) zState = 'fly'; zetes.root.position.lerpVectors(from, op, ease(zBlend)); }
        else if (zState === 'land') { zBlend = Math.max(0, zBlend - dt / 1.8); zetes.root.position.lerpVectors(perchP, op, ease(zBlend)); if (zBlend <= 0) zState = 'perch'; }
        else {
          zetes.root.position.copy(op);
          const a = ((zTheta % TAU) + TAU) % TAU;
          if (wantPerch && (a > TAU - 0.5 || reduced)) { zState = 'land'; zBlend = 1; }
        }
        zetes.play(zState === 'land' && zBlend < 0.3 ? 'idle' : 'fly', 0.5);
        const vel = op.clone().sub(prev);
        if (vel.lengthSq() > 1e-6) {
          const up = zetes.root.position.clone().normalize(), fw = vel.normalize();
          fw.addScaledVector(up, -fw.dot(up)).normalize();
          const right = up.clone().cross(fw).normalize();
          mtx.makeBasis(right, up, fw);
          zetes.root.quaternion.slerp(q.setFromRotationMatrix(mtx), Math.min(1, dt * 3));
        }
      }
      helloT -= dt;
      zetes.mixer.update(reduced ? 0 : dt);

      // Zeno: soaks in the evening, sleeps in the small hours, wakes and waves at dawn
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
