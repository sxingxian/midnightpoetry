// @ts-nocheck -- three.js scene code ported from the Blender prototype; typed at its edges (src/worlds/load.ts).
// Design 6 · Pop-up storybook. A big book lies open on a desk by candlelight; scrolling turns its pages. Each
// spread is a stop of the night, and its paper pop-ups (and the apps, as paper cards, banners, lanterns and stars)
// stand up as the page opens and fold flat as it turns. Zeno reads along beside the book; Zetes flies over it.
import * as THREE from 'three';
import { run } from '../engine/core';
import { WORLD_CONFIG } from '../configs';
import derived from './derived.json';

const config = WORLD_CONFIG.book;

async function world(ctx) {
  const { scene, glb, W, P, v3, rig, wide, reduced, camera } = ctx;
  const [PW, PH] = W.page, BASE = W.base, LEAVES = 7, HALF = Math.PI / 2;
  const clamp01 = (v) => Math.min(1, Math.max(0, v));

  scene.add(glb.desk.scene);
  glb.desk.scene.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = !o.name.includes('desk_desk'); } });
  ctx.collectGlow(glb.desk.scene);
  const kit = {};
  glb.popups.scene.children.forEach((c) => { kit[c.name] = c; });

  // ---------------------------------------------------------------- page art, drawn on canvases
  // the site's own fonts, by the names next/font gave them
  const css = getComputedStyle(document.documentElement);
  const SERIF = css.getPropertyValue('--font-serif').trim() || 'Georgia, serif';
  const MONO = css.getPropertyValue('--font-mono').trim() || 'monospace';
  await document.fonts.load(`64px ${SERIF}`).catch(() => {});
  await document.fonts.load(`italic 64px ${SERIF}`).catch(() => {});
  await document.fonts.load(`500 20px ${MONO}`).catch(() => {});
  const CH = [
    { t: '21:10', title: 'Midnight Poetry Studio', sub: 'Ideas arrive late. Stay up with them.', cover: true },
    { t: '21:40 · Dusk', title: 'The observatory', sub: 'Read, reflect & create' },
    { t: '23:05 · Late', title: 'Moonrise', sub: 'Zetes flies across the page' },
    { t: '00:30 · Midnight', title: 'The hearth', sub: 'Home & family' },
    { t: '02:15 · Small hours', title: 'The market', sub: 'Work & chats' },
    { t: '03:50 · Before dawn', title: 'The harbour', sub: 'Money & plans' },
    { t: '05:20 · First light', title: 'The lighthouse', sub: 'Also from the studio' },
    { t: '06:00 · Dawn', title: 'The end of the night', sub: 'Here’s what got made overnight.' }
  ];
  function pageTex(k, side) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 700;
    const g = c.getContext('2d');
    g.fillStyle = '#F3EBDD'; g.fillRect(0, 0, 512, 700);
    for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(120,96,70,${Math.random() * 0.05})`; g.fillRect(Math.random() * 512, Math.random() * 700, 1.4, 1.4); }
    const grd = side === 'left' ? g.createLinearGradient(512, 0, 440, 0) : g.createLinearGradient(0, 0, 72, 0);
    grd.addColorStop(0, 'rgba(90,70,50,.22)'); grd.addColorStop(1, 'rgba(90,70,50,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 512, 700);
    g.strokeStyle = 'rgba(43,53,102,.35)'; g.lineWidth = 1.5; g.strokeRect(28, 28, 456, 644);
    const ch = CH[k];
    g.fillStyle = '#2B3566'; g.textAlign = 'center';
    if (side === 'left') {
      g.font = `500 15px ${MONO}`; g.fillText(ch.t.toUpperCase(), 256, 84);
      g.font = (ch.cover ? '52px' : '58px') + ` ${SERIF}`; g.fillText(ch.title, 256, 150);
      g.font = `italic 30px ${SERIF}`; g.fillStyle = '#A0662A'; g.fillText(ch.sub, 256, 196);
      g.fillStyle = 'rgba(43,53,102,.45)'; g.fillRect(206, 222, 100, 1.5);
    } else {
      g.font = `italic 22px ${SERIF}`; g.fillStyle = 'rgba(43,53,102,.6)';
      g.fillText(String(k * 2 + 1), 256, 660);
    }
    if (side === 'left') { g.font = `italic 22px ${SERIF}`; g.fillStyle = 'rgba(43,53,102,.6)'; g.fillText(String(k * 2), 256, 660); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  const paperMat = (tex) => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, side: THREE.FrontSide });
  function pagePlane(tex, back) {
    const geo = new THREE.PlaneGeometry(PW, PH);
    if (back) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 1 - uv.getX(i), 1 - uv.getY(i)); geo.rotateX(HALF); }
    else geo.rotateX(-HALF);
    geo.translate(PW / 2, 0, 0);
    const m = new THREE.Mesh(geo, paperMat(tex)); m.receiveShadow = true; m.castShadow = true; return m;
  }

  // ---------------------------------------------------------------- the leaves: leaf j carries the right page of spread j-1 and the left page of spread j
  const leaves = [];
  for (let j = 1; j <= LEAVES; j++) {
    const pivot = new THREE.Group();
    pivot.add(pagePlane(pageTex(j - 1, 'right'), false), pagePlane(pageTex(j, 'left'), true));
    const front = new THREE.Group(), back = new THREE.Group();
    back.rotation.z = Math.PI; // pieces on the back stand up from the page's other side
    pivot.add(front, back);
    scene.add(pivot);
    leaves.push({ pivot, front, back });
  }
  const baseL = pagePlane(pageTex(0, 'left'), true); baseL.rotation.z = Math.PI; baseL.position.y = BASE - 0.002;
  const baseR = pagePlane(pageTex(7, 'right'), false); baseR.position.y = BASE - 0.002;
  const baseLeft = new THREE.Group(); baseLeft.position.y = BASE;
  const baseRight = new THREE.Group(); baseRight.position.y = BASE;
  scene.add(baseL, baseR, baseLeft, baseRight);

  // pop-up pieces: an anchor on the page, a hinge that folds the piece flat about its base
  const pieces = []; // { hinge, owner: 'front'|'back'|'baseL'|'baseR', j }
  function addPiece(owner, j, name, x, z, s = 1, ry = 0, holder = null) {
    const parent = owner === 'front' ? leaves[j - 1].front : owner === 'back' ? leaves[j - 1].back : owner === 'baseL' ? baseLeft : baseRight;
    // left-hand pages are seen after their leaf has turned over, so their pieces sit mirrored across the spine
    const anchor = new THREE.Group(); anchor.position.set(owner === 'back' || owner === 'baseL' ? -x : x, 0.002, z); anchor.rotation.y = ry;
    const hinge = new THREE.Group(); anchor.add(hinge);
    const piece = holder || kit['pop_' + name].clone(true);
    if (!holder) piece.scale.setScalar(s);
    piece.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.material.side = THREE.DoubleSide; } });
    hinge.add(piece); parent.add(anchor);
    const rec = { hinge, owner, j, anchor };
    pieces.push(rec); return rec;
  }
  // where each spread's pages live: right page of spread k → leaf k+1 front (spread 7 → the base); left page of spread k → leaf k back (spread 0 → the base)
  const R_ = (k) => (k === 7 ? ['baseR', 0] : ['front', k + 1]);
  const L_ = (k) => (k === 0 ? ['baseL', 0] : ['back', k]);
  const scenery = [
    { L: [['moon', 0.66, -0.05, 1.6], ['starDeco', 0.3, 0.1, 1.2], ['starDeco', 0.82, 0.25, 0.9], ['cloud', 0.42, 0.32, 1.1]],
      R: [['hillFar', 0.48, -0.28, 0.95], ['pineSnow', 0.16, -0.12, 1.4], ['pine', 0.82, -0.1, 1.6], ['hill', 0.48, 0.02, 0.95], ['cottage', 0.47, 0.1, 1.5], ['lamppost', 0.72, 0.22, 1.3], ['pineSnow', 0.24, 0.3, 1.1], ['pine', 0.86, 0.36, 1.0]] },
    { L: [['hillFar', 0.48, -0.05, 0.95], ['observatory', 0.5, 0.12, 1.8], ['starDeco', 0.2, 0.0, 1.3], ['starDeco', 0.8, 0.05, 1.0], ['pineSnow', 0.83, 0.38, 1.1]], R: [['hillFar', 0.48, -0.33, 0.95]] },
    { L: [['moon', 0.5, 0.05, 2.4], ['cloud', 0.24, 0.24, 1.3], ['cloud', 0.75, 0.32, 1.0], ['hill', 0.48, 0.42, 0.95]],
      R: [['hillFar', 0.48, -0.3, 0.95], ['pine', 0.2, -0.05, 1.5], ['pineSnow', 0.42, 0.0, 1.2], ['pine', 0.7, 0.08, 1.7], ['hill', 0.48, 0.25, 0.95], ['pineSnow', 0.85, 0.38, 1.0]] },
    { L: [['hillFar', 0.48, -0.05, 0.95], ['cottage', 0.45, 0.12, 2.0], ['spring', 0.55, 0.38, 1.3], ['pine', 0.15, 0.2, 1.3], ['pineSnow', 0.85, 0.2, 1.3]], R: [['hillFar', 0.48, -0.33, 0.95]] },
    { L: [['festoon', 0.48, -0.02, 1.25], ['stall', 0.28, 0.14, 1.3], ['stall', 0.68, 0.2, 1.3], ['lamppost', 0.08, 0.34, 1.2], ['lamppost', 0.88, 0.36, 1.2]], R: [['hillFar', 0.48, -0.33, 0.95]] },
    { L: [['lighthouse', 0.2, -0.08, 1.0], ['waves', 0.48, 0.05, 1.0], ['boat', 0.55, 0.12, 1.4], ['waves', 0.48, 0.22, 1.0], ['boat', 0.25, 0.3, 1.0], ['waves', 0.48, 0.4, 1.0]], R: [['hillFar', 0.48, -0.33, 0.95]] },
    { L: [['waves', 0.48, 0.1, 1.0], ['lighthouse', 0.5, 0.18, 1.7], ['waves', 0.48, 0.34, 1.0], ['cloud', 0.2, 0.0, 1.0]], R: [['hillFar', 0.48, -0.33, 0.95], ['waves', 0.48, 0.42, 1.0]] },
    { L: [['sun', 0.5, 0.05, 2.0], ['cloud', 0.2, 0.22, 1.2], ['hill', 0.48, 0.38, 0.95]],
      R: [['hillFar', 0.48, -0.25, 0.95], ['pine', 0.18, -0.05, 1.4], ['cottage', 0.5, 0.05, 1.5], ['pineSnow', 0.82, 0.02, 1.3], ['hill', 0.48, 0.25, 0.95]] }
  ];
  scenery.forEach((sp, k) => {
    sp.L.forEach(([n, x, z, s]) => addPiece(L_(k)[0], L_(k)[1], n, x, z, s));
    sp.R.forEach(([n, x, z, s]) => addPiece(R_(k)[0], R_(k)[1], n, x, z, s));
  });
  const SPREAD = { read: 1, home: 3, work: 4, money: 5, also: 6 };
  let appPieces = [];

  // ---------------------------------------------------------------- lights: candle, reading lamp, moon through a window behind
  const candle = new THREE.PointLight(0xffa860, 3.2, 0, 2); candle.position.copy(v3(W.spots.candle)).add(P(0, 0.05, 0));
  const lamp = new THREE.SpotLight(0xffd9a0, 5, 0, 0.9, 0.7, 2); lamp.position.copy(v3(W.spots.lamp)); lamp.target.position.set(0.4, 0, 0);
  const fill = new THREE.PointLight(0xffc890, 2.4, 0, 2); fill.position.set(0.4, 1.7, 2.0); // warm light from the reader's side, so the paper faces read
  scene.add(candle, lamp, lamp.target, fill);
  const LAMPS = [[candle, 3.2], [lamp, 5], [fill, 2.4]];
  Object.assign(ctx.key.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 0.5, far: 20 });
  ctx.key.shadow.mapSize.set(2048, 2048); ctx.key.shadow.bias = -0.0004; ctx.key.shadow.normalBias = 0.01;

  // ---------------------------------------------------------------- the mascots, as little figures on the desk
  const zeno = rig(glb.zeno, 0.3);
  zeno.root.position.set(1.12, 0, 0.72); zeno.root.rotation.y = -0.35; // on the desk by the book's front corner
  scene.add(zeno.root); zeno.play('soak', 0);
  const zetes = rig(glb.zetes, 0.15);
  scene.add(zetes.root); zetes.play('fly', 0);
  const perch = v3(W.spots.zetesPerch);
  let zState = 'fly', helloT = 0, zenoState = 'soak', zenoT = 0, a = 0;
  const prev = new THREE.Vector3(), tgt = new THREE.Vector3();

  // ---------------------------------------------------------------- camera
  const views = {
    spread: () => (wide() ? { pos: P(-0.62, 2.1, 2.55), tgt: P(-0.66, 0.1, 0.02) } : { pos: P(0.42, 1.75, 1.85), tgt: P(0.42, -0.22, 0.05) }),
    low: () => (wide() ? { pos: P(-0.5, 1.3, 2.75), tgt: P(-0.6, 0.2, -0.05) } : { pos: P(0.42, 1.2, 2.0), tgt: P(0.42, 0.0, 0.0) }),
    moon: () => (wide() ? { pos: P(-0.7, 0.7, 1.7), tgt: P(-1.0, 0.38, -0.3) } : { pos: P(-0.35, 0.8, 1.65), tgt: P(-0.45, 0.25, -0.1) })
  };
  let exploreH = null;
  const STOP = { read: 1, home: 3, work: 4, money: 5, also: 6 };
  const keys = () => [
    wide() ? { pos: P(-0.9, 2.7, 3.3), tgt: P(-1.25, 0.0, 0.0) } : { pos: P(0.1, 3.1, 3.2), tgt: P(0.1, 1.4, 0.0) },
    views.spread(), views.moon(), views.low(), views.spread(), views.low(), views.spread(),
    wide() ? { pos: P(-1.1, 3.1, 3.6), tgt: P(-1.45, 0.0, 0.0) } : { pos: P(0.0, 3.4, 3.6), tgt: P(0.0, -0.9, 0.0) }
  ];

  return {
    zetes, zeno,
    heights: { zetes: [2.9, 1.5], zeno: [1.6, 0.8] },
    slots: (z) => W.slots[z],
    beforePlace: () => { appPieces.forEach((r) => { r.anchor.parent?.remove(r.anchor); pieces.splice(pieces.indexOf(r), 1); }); appPieces = []; },
    adopt: (z, holder, sl) => {
      const [owner, j] = R_(SPREAD[z]);
      holder.position.set(0, 0, 0);
      appPieces.push(addPiece(owner, j, null, sl.x, sl.z, 1, 0, holder));
      return true;
    },
    keys,
    zoneView: (z, explore) => { if (explore) exploreH = STOP[z] ?? null; return (STOP[z] === 3 || STOP[z] === 5) ? views.low() : views.spread(); },
    explore: { target: P(0, 0.1, 0), from: () => ({ pos: P(0, 2.2, 2.6) }), limits: { minDistance: 0.8, maxDistance: 6, maxPolarAngle: 1.35, minAzimuthAngle: -1.2, maxAzimuthAngle: 1.2 } },
    labelSpots: (count) => [
      ...['read', 'home', 'work', 'money'].map((z) => ({ id: z, text: config.places[z].name, sub: config.places[z].group, at: P(0.48, BASE + 0.6, -0.5), n: count(z) })),
      { id: 'also', text: 'Chapter six: The lighthouse', sub: 'Also from the studio', at: P(0.48, BASE + 0.6, -0.5) }
    ],
    labelVisible: (id, p, mode) => { const h = mode === 'explore' ? exploreH ?? Math.round(p) : Math.round(p); return STOP[id] === h && (mode === 'explore' || Math.abs(p - h) < 0.25); },
    keyFrom: (theme) => (theme === 'dark' ? P(-3, 6, -4) : P(-4, 7, 3)),
    keyTo: P(0, 0, 0),
    bubble: (who, theme) => who === 'zetes'
      ? (theme === 'dark' ? 'Turn the page. I’ll fly ahead and light the way.' : 'Morning! The book’s still open on the desk.')
      : 'Zeno here. I’m reading along. The receipts can wait.',
    onHello: (who) => {
      if (who === 'zetes' && zState === 'perch') { zetes.play('hello', 0.25, true); helloT = 1.6; }
      if (who === 'zeno') { zeno.play('wave', 0.3); zenoT = 3; }
    },
    applyTheme: (theme) => {
      for (const [l, n] of LAMPS) l.intensity = theme === 'dark' ? n : 0;
      ctx.skyDome.visible = false; ctx.stars.visible = false; ctx.moon.visible = false; ctx.sun.visible = false;
    },
    setTier: (tier) => { lamp.visible = tier !== 'lite'; },
    update(dt, t, p, mode, h) {
      if (mode === 'explore' && exploreH != null) h = exploreH;
      else if (mode === 'explore') h = Math.round(p);
      // the leaves
      const th = [Math.PI];
      for (let j = 1; j <= LEAVES; j++) th.push(Math.PI * clamp01(h - (j - 1)));
      th.push(0);
      leaves.forEach((l, i) => {
        const j = i + 1, a2 = th[j];
        l.pivot.rotation.z = a2;
        l.pivot.position.y = BASE + 0.0016 * ((8 - j) * (1 - a2 / Math.PI) + j * (a2 / Math.PI)) + Math.sin(a2) * 0.002;
      });
      // pop-ups stand when their page is open, fold flat as it turns
      for (const r of pieces) {
        let f;
        if (r.owner === 'front') f = clamp01((th[r.j - 1] - HALF) / HALF) * clamp01(1 - th[r.j] / HALF);
        else if (r.owner === 'back') f = clamp01((th[r.j] - HALF) / HALF) * clamp01((Math.PI - th[r.j + 1]) / HALF);
        else if (r.owner === 'baseL') f = clamp01((Math.PI - th[1]) / HALF);
        else f = clamp01((th[7] - HALF) / HALF);
        const e = f * f * (3 - 2 * f);
        r.hinge.rotation.x = -(1 - e) * HALF;
        r.hinge.visible = f > 0.001;
      }
      // the candle flickers
      if (ctx.theme === 'dark') candle.intensity = 3.2 * (reduced ? 1 : 0.85 + Math.sin(t * 9.1) * 0.06 + Math.sin(t * 15.7 + 1) * 0.05 + Math.sin(t * 2.3) * 0.04);

      // Zetes flies a slow loop over the book; lands on the desk at 05:20 and in Look around
      const wantPerch = (mode === 'story' && p > 5.55 && p < 6.6) || mode === 'explore' || reduced;
      prev.copy(zetes.root.position);
      if (wantPerch) {
        zetes.root.position.lerp(perch, Math.min(1, dt * (reduced ? 60 : 2)));
        zState = zetes.root.position.distanceTo(perch) < 0.05 ? 'perch' : 'land';
        if (zState === 'perch' && helloT <= 0) zetes.play('idle', 0.8); else if (zState === 'land') zetes.play('fly', 0.4);
      } else {
        zState = 'fly';
        a += dt * 0.45;
        tgt.set(Math.cos(a) * 1.25, 0.85 + Math.sin(a * 2) * 0.12, -0.15 + Math.sin(a) * 0.75);
        if (p > 1.6 && p < 2.4) tgt.set(-0.55 + Math.sin(t * 0.4) * 0.3, 0.62, -0.35); // across the paper moon
        zetes.root.position.lerp(tgt, Math.min(1, dt * 1.5));
        zetes.play('fly', 0.5);
      }
      const vel = zetes.root.position.clone().sub(prev);
      const heading = vel.lengthSq() > 1e-7 ? Math.atan2(vel.x, vel.z) : zState === 'perch' ? 0.6 : zetes.root.rotation.y;
      const dh = ((heading - zetes.root.rotation.y + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      zetes.root.rotation.y += dh * Math.min(1, dt * 2.5);
      helloT -= dt;
      zetes.mixer.update(reduced ? 0 : dt);

      // Zeno reads along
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
