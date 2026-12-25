// The line a home's hub holds open (apps/api/src/homeLine.ts), in Cloudflare's own local runtime with a stand-in hub.
// With IRORI=<path to an irori checkout>, irori's real hub code answers instead, through the real sentences and cards.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';

const dir = new URL('.', import.meta.url).pathname;
const out = await build({
  stdin: { resolveDir: dir, loader: 'ts', contents: `
    import { askHome, endLine, openLine } from '../apps/api/src/homeLine'; import { askIrori, runIrori } from '../apps/api/src/irori'; import { readPass } from '../apps/api/src/mcpTools';
    import { Hono } from 'hono';
    export { HomeLine } from '../apps/api/src/homeLine';
    // The same layers as the real API (index.ts): a header added after the answer would drop the line.
    const home = new Hono(), api = new Hono().basePath('/api');
    home.get('/line', (c) => (c.req.header('authorization') === 'Bearer ' + 'T'.repeat(43) ? openLine(c.env, 'mei', c.req.raw) : c.json({ error: 'ended' }, 401)));
    api.use('*', async (c, next) => { await next(); if (c.res.status === 101) return; c.header('cache-control', 'no-store'); });
    api.route('/home', home);
    export default { async fetch(req, env) {
      const u = new URL(req.url), who = u.searchParams.get('as') ?? 'mei';
      if (u.pathname === '/api/home/line') return api.fetch(req, env);
      if (u.pathname === '/end') { await endLine(env, 'mei'); return new Response('ok'); }
      const b = await req.json();
      try { return Response.json(u.pathname === '/ask' ? await askHome(env, who, b) : u.pathname === '/say' ? await askIrori(env, who, b) : { say: await runIrori(env, await readPass(env, b.token)) }); } catch (e) { return Response.json({ problem: e.message }); }
    } };` },
  // The signed passes come from a file that brings the mail code along; they have their own tests, so here they are plain.
  plugins: [{ name: 'passes', setup(b) { b.onResolve({ filter: /mcpTools$/ }, () => ({ path: 'passes', namespace: 'x' })); b.onLoad({ filter: /.*/, namespace: 'x' }, () => ({ contents: 'export const PASS_MS = 6e5, signPass = async (_, p) => JSON.stringify(p), readPass = async (_, t) => JSON.parse(t);' })); } }],
  bundle: true, write: false, format: 'esm', external: ['cloudflare:*', 'node:*'], alias: { '@niko/shared': `${dir}../packages/shared/src/index.ts`, '@niko/db': `${dir}../packages/db/src/index.ts` }, logLevel: 'error',
});
const mf = new Miniflare(convertV4MiniflareOptions({ modules: true, script: out.outputFiles[0].text, compatibilityDate: '2025-09-01', compatibilityFlags: ['nodejs_compat'], bindings: { ENCRYPTION_KEY: 'k' }, durableObjects: { HOME_LINE: { className: 'HomeLine', useSQLite: true } } }));
const base = String(await mf.ready).replace(/\/$/, ''), post = async (p, b = {}) => (await fetch(base + p, { method: 'POST', body: JSON.stringify(b) })).json();
const wait = async (f) => { for (let i = 0; i < 100; i++) { const r = await f(); if (r) return r; await new Promise((x) => setTimeout(x, 30)); } throw new Error('never happened'); };
const line = (token = 'T'.repeat(43)) => new WebSocket(base.replace('http', 'ws') + '/api/home/line', { headers: { authorization: `Bearer ${token}` } });
const ok = async (name, fn) => { try { await fn(); console.log(`PASS ${name}`); } catch (e) { console.error(`FAIL ${name}`); console.error(e); process.exitCode = 1; } };

await ok('home line: with no hub on it the answer is “offline”, at once', async () => assert.deepEqual(await post('/ask', { do: 'may' }), { no: 'offline' }));
await ok('home line: questions reach the hub and answers come back to whoever asked, also out of order; nobody else’s line is used', async () => {
  const held = [], w = line(); await new Promise((r, no) => { w.onopen = r; w.onerror = no; });
  w.onmessage = (e) => { if (e.data === 'pong') { held.pong = true; return; } held.push(JSON.parse(e.data)); };
  w.send('ping'); await wait(() => held.pong);
  const a = post('/ask', { do: 'a' }), b = post('/ask', { do: 'b' }); await wait(() => held.length === 2);
  w.send('nonsense'); w.send(JSON.stringify({ id: 'unknown', x: 1 })); for (const m of held.toReversed()) w.send(JSON.stringify({ id: m.id, said: m.do }));
  assert.deepEqual([(await a).said, (await b).said], ['a', 'b']); assert.deepEqual(await post('/ask?as=ben', { do: 'a' }), { no: 'offline' });
  // A newer line takes over, and ending the link hangs up.
  const closed = new Promise((r) => { w.onclose = (e) => r(e.code); }), w2 = line(); await new Promise((r) => { w2.onopen = r; }); assert.equal(await closed, 4000);
  const ended = new Promise((r) => { w2.onclose = (e) => r(e.code); }); await fetch(base + '/end'); assert.equal(await ended, 4001); assert.deepEqual(await post('/ask', { do: 'a' }), { no: 'offline' });
  await new Promise((r) => { const bad = line('x'); bad.onerror = r; });
});
await ok('home line: a hub that never answers is given eight seconds', async () => {
  const w = line(); await new Promise((r) => { w.onopen = r; }); const t = Date.now(); assert.deepEqual(await post('/ask', { do: 'a' }), { no: 'silent' }); assert.ok(Date.now() - t < 11_000); w.close(); await wait(async () => (await post('/ask')).no === 'offline');
});

if (process.env.IRORI) await ok('home line: irori’s real hub code, end to end', async () => {
  const at = (f) => import(`${process.env.IRORI}/src/${f}.js`), { randomBytes } = await import('node:crypto');
  const [{ openDb }, { createVault }, { addMember }, { createMemory }, { createSuperior }, { createOutside }, { addList, addTodo }] = await Promise.all(['db', 'vault', 'members', 'memory', 'superior', 'outside', 'todos'].map(at));
  const db = openDb(':memory:'), calls = [], e = (id, state, room, a) => ({ id, state, room, attributes: a, changed: 0 }), sam = { kind: 'member', ...addMember(db, { name: 'Sam', role: 'adult' }).member };
  const things = [e('light.k', 'on', 'Kitchen', { friendly_name: 'Ceiling' }), e('climate.l', 'cool', 'Living room', { friendly_name: 'Daikin', temperature: 24, current_temperature: 27, min_temp: 16, max_temp: 30 }), e('lock.f', 'locked', 'Hall', { friendly_name: 'Front door' })];
  const ha = { entities: () => things, health: () => 'ok', call: async (...a) => { calls.push(a); } };
  addTodo(db, sam, addList(db, sam, { name: 'Shopping' }).list.id, { text: 'Rice' });
  const answer = createOutside({ db, ha, profile: () => sam, may: (id) => hub.mayOf(id) });
  const hub = createSuperior(db, createVault(db, randomBytes(32)), { memory: createMemory(db), allowed: () => true, answer, site: base, fetch: async (u) => Response.json(u.endsWith('/exchange') ? { token: 'T'.repeat(43) } : {}) });
  await hub.link(sam.id, 'ABCDEFGH', { rooms: true, lists: true }); await wait(async () => (await post('/ask', { do: 'may' })).may);
  assert.deepEqual((await post('/ask', { do: 'may' })).may, { rooms: true, lists: true, doors: false, change: false });
  const say = (b) => post('/say', b); assert.equal((await say({ look: 'rooms' })).say, 'Lights are on in Kitchen. Living room is at 27 degrees, set to 24.'); assert.deepEqual((await say({ look: 'lists', list: 'shopping' })).rows, [['Rice', '']]);
  assert.match((await say({ look: 'doors' })).problem, /haven’t let me see that/); assert.match((await say({ act: 'off', what: 'kitchen' })).problem, /not change anything/);
  hub.setMay(sam.id, { rooms: true, lists: true, doors: true, change: true }); assert.equal((await say({ look: 'doors' })).say, 'Front door is locked.');
  const run = (r) => post('/run', { token: r.change.token }), off = await say({ act: 'off', what: 'the kitchen lights' }); assert.equal(off.change.title, 'Turn off Ceiling, Kitchen'); assert.equal(calls.length, 0);
  assert.equal((await run(off)).say, 'Done. Ceiling, Kitchen is off.'); assert.deepEqual(calls, [['light', 'turn_off', {}, ['light.k']]]); assert.match((await run(off)).problem, /changed at home/);
  assert.equal((await run(await say({ act: 'temp', what: 'living room', to: 21 }))).say, 'Done. Daikin, Living room is set to 21 degrees.'); assert.match((await say({ act: 'temp', what: 'living room', to: 99 })).problem, /16 to 30 degrees/);
  assert.equal((await run(await say({ act: 'add', item: 'Milk', list: 'shopping' }))).say, 'Milk is on the list Shopping.'); assert.deepEqual((await say({ look: 'lists', list: 'shopping' })).rows.map((r) => r[0]), ['Milk', 'Rice']);
  for (const act of ['unlock', 'open']) assert.deepEqual(await post('/ask', { do: 'plan', act, what: 'front door' }).then(({ id, ...r }) => r), { no: 'never' });
  hub.unlink(sam.id); await wait(async () => (await post('/ask')).no === 'offline'); hub.stop();
});
await mf.dispose();
