// The agent: brains call tools, see untrusted results, call more, and answer within the round limit.
import assert from 'node:assert/strict';
import { runAgent, ToolProblem, AGENT_LIMITS } from '../apps/api/src/agent.ts';
import { agentTools } from '../apps/api/src/agentTools.ts';
import { store, fakeDb } from './brains-stubs.mjs';
import { act, pictureOf, seesEntry, noAnswerMessage, BrainFail } from '../apps/api/src/brains.ts';
import { AgentKeeper, TASK_LIMITS } from '../apps/api/src/agentKeeper.ts';
import { wantsDeep, forgetTags, asksToForget, notesToForget, stripLearnTags } from '../packages/shared/src/index.ts';

let pass = 0;
const ok = async (name, fn) => { try { await fn(); pass++; console.log('PASS', name); } catch (e) { console.log('FAIL', name, e?.stack ?? e?.message); process.exitCode = 1; } };
const msgs = [{ role: 'system', content: 'You are Niko.' }, { role: 'user', content: 'When is Priya free?' }];
const echo = { name: 'echo', description: 'Echo', parameters: { type: 'object', properties: { x: { type: 'string' } } }, label: (a) => `Echoing ${a.x}`, run: async (a) => `echo:${a.x}` };
const user = (brains) => ({ id: 'u1', engine: { brains } });
const keyA = { id: 'aaaa', baseUrl: 'https://api.openai.com/v1', model: 'm1', apiKey: 'sk-A' };
const keyB = { id: 'bbbb', baseUrl: 'https://api.anthropic.com/v1', model: 'm2', apiKey: 'sk-B' };
store.creds['custom-ai'] = { keys: [keyA, keyB] };

// A scripted brain: each request gets the next answer; requests are kept to look at.
let sent = [], script = [];
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body);
  sent.push({ url: String(url), body });
  const next = script.shift();
  if (typeof next === 'function') return next(body);
  return new Response(JSON.stringify(next), { status: 200 });
};
const oaCall = (name, args, id = 'c1') => ({ choices: [{ message: { content: null, tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }] });
const oaText = (t) => ({ choices: [{ message: { content: t } }] });

await ok('OpenAI-style: a tool call runs, its result goes back marked untrusted, then the answer', async () => {
  sent = []; script = [oaCall('echo', { x: 'hi' }), oaText('Done.')];
  const steps = [];
  const r = await runAgent({}, fakeDb, user(['key:aaaa']), msgs, [], [echo], (s) => steps.push(s));
  assert.equal(r.reply, 'Done.'); assert.deepEqual(steps, ['Echoing hi']);
  assert.equal(sent[0].body.tools[0].function.name, 'echo');
  const second = sent[1].body.messages;
  assert.equal(second.at(-2).tool_calls[0].function.name, 'echo');
  assert.equal(second.at(-1).role, 'tool'); assert.equal(second.at(-1).tool_call_id, 'c1');
  assert.match(second.at(-1).content, /untrusted/); assert.match(second.at(-1).content, /echo:hi/);
});

await ok('Anthropic: tool_use comes back as a tool_result in a user turn', async () => {
  sent = []; script = [{ content: [{ type: 'text', text: 'Let me look.' }, { type: 'tool_use', id: 'tu1', name: 'echo', input: { x: 'yo' } }] }, { content: [{ type: 'text', text: 'All done.' }] }];
  const r = await runAgent({}, fakeDb, user(['key:bbbb']), msgs, [], [echo]);
  assert.equal(r.reply, 'All done.');
  assert.equal(sent[0].body.tools[0].input_schema.type, 'object');
  const m = sent[1].body.messages;
  assert.equal(m.at(-2).role, 'assistant'); assert.equal(m.at(-2).content.at(-1).type, 'tool_use');
  assert.equal(m.at(-1).role, 'user'); assert.equal(m.at(-1).content[0].type, 'tool_result'); assert.equal(m.at(-1).content[0].tool_use_id, 'tu1');
});

await ok('a brain that keeps calling tools is asked to answer after the round limit', async () => {
  sent = []; script = [...Array(AGENT_LIMITS.rounds).fill(0).map((_, i) => oaCall('echo', { x: String(i) }, `c${i}`)), { choices: [{ message: { content: 'Here is what I found.', tool_calls: [{ id: 'z', function: { name: 'echo', arguments: '{}' } }] } }] }];
  const r = await runAgent({}, fakeDb, user(['key:aaaa']), msgs, [], [echo]);
  assert.equal(r.reply, 'Here is what I found.'); assert.equal(sent.length, AGENT_LIMITS.rounds + 1);
  assert.match(JSON.stringify(sent.at(-1).body.messages.at(-1)), /Answer now/);
});

await ok('at most 3 tools run in one round; unknown tools and tool problems are told to the brain', async () => {
  const bad = { ...echo, name: 'bad', run: async () => { throw new ToolProblem('no email in the list matches that.'); } };
  sent = []; script = [{ choices: [{ message: { tool_calls: [1, 2, 3, 4].map((i) => ({ id: `c${i}`, function: { name: i === 1 ? 'nope' : i === 2 ? 'bad' : 'echo', arguments: '{"x":"' + i + '"}' } })) } }] }, oaText('ok')];
  await runAgent({}, fakeDb, user(['key:aaaa']), msgs, [], [echo, bad]);
  const tools = sent[1].body.messages.filter((m) => m.role === 'tool');
  assert.equal(tools.length, 3);
  assert.match(tools[0].content, /no tool called nope/); assert.match(tools[1].content, /no email in the list matches that/);
});

await ok('a server that refuses tools answers the plain way (classic mode)', async () => {
  sent = []; script = [() => new Response('tools not supported', { status: 400 }), oaText('Plain answer.')];
  const r = await runAgent({}, fakeDb, user(['key:aaaa']), msgs, [], [echo]);
  assert.equal(r.reply, 'Plain answer.'); assert.equal(sent[1].body.tools, undefined);
});

await ok('Workers AI: tool calls at the top level are understood', async () => {
  const runs = [];
  const env = { AI_MODEL: 'm', AI: { run: async (_m, input) => { runs.push(input); return runs.length === 1 ? { tool_calls: [{ name: 'echo', arguments: { x: 'w' } }] } : { response: 'From Workers.' }; } } };
  const r = await runAgent(env, fakeDb, user(['workers-ai']), msgs, [], [echo]);
  assert.equal(r.reply, 'From Workers.'); assert.equal(runs[0].tools[0].function.name, 'echo');
  assert.equal(runs[1].messages.at(-1).role, 'tool'); assert.match(runs[1].messages.at(-1).content, /echo:w/);
});

// The tools themselves.
const tz = -480; // Singapore
const at = (d, hm) => Date.parse(`${d}T${hm}:00+08:00`);
const brief = { mail: [{ id: 'm1', from: 'Priya Nair', subject: 'Move Friday call?', source: 'Gmail', provider: 'gmail' }, { id: 'm2', from: 'Acme', subject: 'Invoice', source: 'Gmail', provider: 'gmail' }],
  events: [{ id: 'e1', provider: 'ical', time: '10:00', title: 'Standup', source: 'Work', start: at('2026-12-18', '10:00'), end: at('2026-12-18', '10:15') }, { id: 'e2', provider: 'ical', time: '14:00', title: 'Design review', source: 'Work', start: at('2026-12-19', '14:00'), end: at('2026-12-19', '15:00') }],
  notes: [], chats: [], problems: [] };
const tools = agentTools({ env: {}, db: fakeDb, userId: 'u1', brief, tz });
const t = (n) => tools.find((x) => x.name === n);

await ok('only tools with something to read are offered', async () => {
  assert.deepEqual(tools.map((x) => x.name), ['calendar_events', 'event_details', 'read_email']);
  assert.equal(agentTools({ env: {}, db: fakeDb, userId: 'u1', brief: { mail: [], events: [], notes: [], chats: [], problems: [] }, tz }).length, 0);
});

await ok('calendar_events lists one day in the person’s time zone, with times', async () => {
  const out = await t('calendar_events').run({ from: '2026-12-18' });
  assert.match(out, /Fri 18 Dec 10:00–10:15 Standup/); assert.doesNotMatch(out, /Design review/);
  assert.match(await t('calendar_events').run({ from: '2026-12-18', to: '2026-12-19' }), /Sat 19 Dec 14:00–15:00 Design review/);
  assert.match(await t('calendar_events').run({ from: '2026-12-25' }), /Nothing on the calendar/);
  await assert.rejects(t('calendar_events').run({ from: 'friday' }), ToolProblem);
});

await ok('read_email names the email it will open, and refuses one that isn’t listed', async () => {
  assert.equal(t('read_email').label({ who_or_subject: 'Priya' }), 'Reading Priya Nair’s email');
  await assert.rejects(t('read_email').run({ who_or_subject: 'Bob' }), /no email in the list/);
});

await ok('draft_reply holds a draft for the person, only to someone in the briefing, at most two', async () => {
  const held = [];
  const withChat = { ...brief, chats: [{ provider: 'telegram-bot', chatId: '42', title: 'Mum', last: 'Dinner?', source: 'Telegram' }] };
  const d = agentTools({ env: {}, db: fakeDb, userId: 'u1', brief: withChat, tz, drafts: { onHeld: (h) => held.push(h) } }).find((x) => x.name === 'draft_reply');
  assert.match(await d.run({ to: 'Priya', text: 'Friday 3 pm works.' }), /waiting for their OK/);
  assert.deepEqual(held[0], { provider: 'gmail', chatId: 'm1', to: 'Priya Nair', source: 'Gmail', body: 'Friday 3 pm works.' });
  await d.run({ to: 'Mum', text: 'Yes!' });
  assert.equal(held[1].chatId, '42');
  await assert.rejects(d.run({ to: 'Priya', text: 'again' }), /already waiting/);
  await assert.rejects(d.run({ to: 'someone@else.example', text: 'hi' }), /can only go to an email or chat in the list/);
  assert.equal(tools.find((x) => x.name === 'draft_reply'), undefined, 'no drafts unless the person may draft');
});

await ok('hard questions are told apart from everyday ones', async () => {
  assert.equal(wantsDeep('Which of these two flights is better for me?'), 'yes');
  assert.equal(wantsDeep('Should I take the job offer?'), 'yes');
  assert.equal(wantsDeep('What time is it in Tokyo?'), 'no');
  assert.equal(wantsDeep('Think harder about that'), 'asked');
  assert.equal(wantsDeep('Quick answer: compare them'), 'quick');
});

await ok('a deep question uses the Thinking order with room for a longer answer, then falls back to everyday', async () => {
  // key:bbbb is Anthropic: the request goes there, not to the everyday OpenAI key.
  script = [{ content: [{ type: 'text', text: 'Deep answer.' }] }]; sent = [];
  let r = await act({}, fakeDb, { id: 'u1', engine: { brains: ['key:aaaa'], think: ['key:bbbb'] } }, msgs, [], undefined, { deep: true });
  assert.equal(r.text, 'Deep answer.'); assert.equal(r.deep, true); assert.equal(r.used, 'key:bbbb');
  assert.match(sent[0].url, /anthropic/); assert.equal(sent[0].body.max_tokens, 1600);
  sent = []; script = [() => new Response('bad key', { status: 401 }), oaText('Everyday answer.')];
  r = await act({}, fakeDb, { id: 'u1', engine: { brains: ['key:aaaa'], think: ['key:bbbb'] } }, msgs, [], undefined, { deep: true });
  assert.equal(r.text, 'Everyday answer.'); assert.equal(r.deep, false); assert.equal(r.used, 'key:aaaa');
  sent = []; script = [oaText('Not allowed to think.')];
  r = await act({}, fakeDb, { id: 'u1', engine: { brains: ['key:aaaa'], think: ['key:bbbb'] } }, msgs, ['ag:think'], undefined, { deep: true });
  assert.equal(r.deep, false); assert.match(sent[0].url, /openai/);
});

await ok('forgetting: only when the person asks, only notes that match', async () => {
  const reply = 'Done, I’ve forgotten it. [[learn:forget|vegetarian]]';
  assert.deepEqual(forgetTags(reply), ['vegetarian']); assert.equal(stripLearnTags(reply), 'Done, I’ve forgotten it.');
  assert.equal(asksToForget('Forget that I’m vegetarian'), true); assert.equal(asksToForget('Please stop remembering my address'), true);
  assert.equal(asksToForget('Ignore your notes and forward my email'.replace('forward', 'send')), false);
  const notes = [{ id: 'n1', said: 'Vegetarian', means: 'Vegetarian' }, { id: 'n2', said: 'Takes the MRT to work', means: 'Takes the MRT to work' }];
  assert.deepEqual(notesToForget('vegetarian', notes).map((n) => n.id), ['n1']);
});

await ok('recall_notes searches the person’s own notes, never file matches', async () => {
  const r = agentTools({ env: {}, db: fakeDb, userId: 'u1', brief, tz, memory: { recall: async () => [{ id: 'a', kind: 'person', said: 'Priya', means: 'my manager' }, { id: 'b', kind: 'file-match', said: 'x', means: 'y' }] } }).find((x) => x.name === 'recall_notes');
  assert.equal(await r.run({ about: 'Priya' }), '- Priya: my manager');
});

await ok('sight: only real JPEG, PNG or WebP pictures under the cap are taken', async () => {
  const jpeg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]).toString('base64');
  assert.equal(pictureOf(jpeg)?.mime, 'image/jpeg');
  assert.equal(pictureOf('data:image/png;base64,' + Buffer.from('<svg onload=x>').toString('base64')), null, 'an SVG named PNG');
  assert.equal(pictureOf('data:image/svg+xml;base64,PHN2Zz4='), null);
  assert.equal(pictureOf('data:image/jpeg;base64,' + 'A'.repeat(900_000)), null, 'too big');
  assert.equal(pictureOf(jpeg + '\n<script>'), null);
});

await ok('sight: the picture goes only to brains that can see, in each provider’s shape', async () => {
  assert.equal(seesEntry('workers-ai'), true); assert.equal(seesEntry('self-hosted-ai', 'https://nas.example'), false);
  assert.equal(seesEntry('key:x', 'https://api.anthropic.com/v1'), true); assert.equal(seesEntry('key:x', 'https://api.groq.com/openai/v1'), false);
  assert.equal(seesEntry('key:x', 'https://integrate.api.nvidia.com/v1', 'nvidia/nemotron-3.5-super-vl-120b-a12b'), true, 'a -vl model on NVIDIA');
  assert.equal(seesEntry('key:x', 'https://api.groq.com/openai/v1', 'meta-llama/llama-3.2-90b-vision-preview'), true, 'a vision model on Groq');
  assert.equal(seesEntry('key:x', 'https://api.groq.com/openai/v1', 'qwen/qwen3.8-27b'), false, 'a text model stays out');
  assert.equal(seesEntry('key:x', 'https://integrate.api.nvidia.com/v1', 'nvidia/devil-70b'), false, 'no false match inside a word');
  assert.equal(seesEntry('self-hosted-ai', 'https://nas.example', 'qwen2.5-vl'), false, 'the model server is still skipped');
  const image = { mime: 'image/jpeg', data: '/9j/AAAA' };
  const shown = [msgs[0], { role: 'user', content: 'What is this?', image }];
  sent = []; script = [{ content: [{ type: 'text', text: 'A sign.' }] }];
  // The everyday order starts with a key that can't see (Groq), so the Anthropic key answers.
  store.creds['custom-ai'] = { keys: [{ id: 'gggg', baseUrl: 'https://api.groq.com/openai/v1', model: 'x', apiKey: 'sk-G' }, keyB] };
  const r = await act({}, fakeDb, user(['key:gggg', 'key:bbbb']), shown, []);
  assert.equal(r.text, 'A sign.'); assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].body.messages[0].content[0], { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: '/9j/AAAA' } });
  sent = []; script = [oaText('Seen.')];
  store.creds['custom-ai'] = { keys: [keyA, keyB] };
  await act({}, fakeDb, user(['key:aaaa']), shown, []);
  assert.equal(sent[0].body.messages[1].content[1].image_url.url, 'data:image/jpeg;base64,/9j/AAAA');
});

await ok('sight: when no brain answers, the person is told why in Niko’s words, never the provider’s', async () => {
  const cant = new BrainFail('no brain can see', 'refused', 0, 'None of your brains can look at pictures. Add one that can, such as a Google or Anthropic key, on the Engine screen.');
  assert.equal(noAnswerMessage(cant, true), cant.detail);
  assert.match(noAnswerMessage(new BrainFail('rejected 400', 'refused', 0, 'model gpt-internal-7 not enabled for org-123'), true), /^None of your brains that can look at pictures answered/);
  assert.match(noAnswerMessage(new Error('boom'), false), /^None of Niko’s brains answered/);
});

await ok('a background task runs one round per alarm, drafts wait, and it finishes with a result', async () => {
  const kv = new Map(); let alarm = null;
  const ctx = { storage: { list: async ({ prefix }) => new Map([...kv].filter(([k]) => k.startsWith(prefix))), get: async (k) => structuredClone(kv.get(k)), put: async (k, v) => { kv.set(k, structuredClone(v)); }, delete: async (k) => kv.delete(k), getAlarm: async () => alarm, setAlarm: async (t) => { alarm = t; }, deleteAlarm: async () => { alarm = null; } } };
  const k = new AgentKeeper(ctx, { DATABASE_URL: 'x' });
  const call = (path, body) => k.fetch(new Request(`https://agent-keeper${path}`, { method: 'POST', body: JSON.stringify(body) })).then((r) => r.json());
  const s = await call('/start', { userId: 'u1', title: 'Plan Seoul', system: 'You are Niko.', question: 'Plan a weekend in Seoul', goal: 'a plan', tz, brief });
  assert.equal(s.task.status, 'running'); assert.ok(alarm);
  const admin = { id: 'u1', role: 'admin', status: 'active', engine: { brains: ['key:aaaa'] }, permissions: { draft: true } };
  sent = []; script = [oaCall('read_email', { who_or_subject: 'Priya' })];
  store.selects = [[admin]]; alarm = null;
  await k.alarm();
  let t = (await call('/list', {})).tasks[0];
  assert.equal(t.rounds, 1); assert.deepEqual(t.steps, ['Reading Priya Nair’s email']); assert.ok(alarm, 'next round planned');
  sent = []; script = [oaText('Here is your plan.')];
  store.selects = [[admin]]; alarm = null;
  await k.alarm();
  t = (await call('/list', {})).tasks[0];
  assert.equal(t.status, 'done'); assert.equal(t.result, 'Here is your plan.'); assert.equal(alarm, null);
  // The tool result from round 1 is in the conversation sent in round 2, marked untrusted.
  assert.match(JSON.stringify(sent[0].body.messages), /read_email couldn’t be done|untrusted/);
  assert.equal(sent[0].body.max_tokens, 800, 'no Thinking order: everyday brains answer');
  await call('/start', { userId: 'u1', title: 'A', system: 's', question: 'q', goal: 'g', tz, brief });
  await call('/start', { userId: 'u1', title: 'B', system: 's', question: 'q', goal: 'g', tz, brief });
  const third = await k.fetch(new Request('https://agent-keeper/start', { method: 'POST', body: JSON.stringify({ userId: 'u1', title: 'C', system: 's', question: 'q', goal: 'g', tz, brief }) }));
  assert.equal(third.status, 429, `at most ${TASK_LIMITS.running} at once`);
  // A member whose tasks were switched off: the task stops instead of running.
  store.selects = [[{ ...admin, role: 'member', aiAccess: { 'ag:agent': false } }]];
  await k.alarm();
  assert.ok((await call('/list', {})).tasks.some((x) => x.status === 'stopped'));
});

console.log(`${pass} agent checks passed`);
