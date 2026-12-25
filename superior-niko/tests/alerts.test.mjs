// Alerts while Niko is closed: what is worth saying and in which words, when to look, and that the message can only be
// opened by the browser it is for and only ever goes to a browser maker's delivery service.
import assert from 'node:assert/strict';
import { createDecipheriv, createECDH, createHmac, randomBytes } from 'node:crypto';
import { alertsFor, cleanAlertPrefs, morningDue, nextCheck } from '../packages/shared/src/alerts.ts';
import { readFileSync } from 'node:fs';
import { cleanSub, encryptPush } from '../apps/api/src/push.ts';
const ok = async (name, fn) => { try { await fn(); console.log('PASS', name); } catch (e) { console.log('FAIL', name, e?.stack ?? e?.message); process.exitCode = 1; } };
// The tests' own clock is elsewhere on purpose: every time must come out in the person's zone.
process.env.TZ = 'America/New_York';
const zone = 'Asia/Singapore', at = (d, t) => Date.parse(`2026-12-${d}T${t}:00+08:00`), P = cleanAlertPrefs({ zone, names: true, morning: true });
const ev = (id, title, d, a, b, more = {}) => ({ id, provider: 'google-calendar', time: '', title, source: 'Work', start: at(d, a), end: at(d, b), ...more });
const facts = (more = {}) => ({ events: [], mail: [], shifts: [], calendar: 'ok', mailbox: 'none', zyra: 'none', rain: null, until: at(23, '00:00') + 14 * 86400_000, ...more });
const run = (f, was, now, p = P, summary = false) => alertsFor(f, (id) => was[id], now, p, summary), words = (l) => l.map((a) => [a.title, a.body]);

await ok('a plan that moves: with names, or times only; never one that is only new, gone or far away', () => {
  const f = facts({ events: [ev('a', 'Budget call', 23, '15:00', '16:00')] }), now = at(23, '12:10');
  assert.deepEqual(words(run(f, { a: at(23, '14:00') }, now)), [['Budget call moved to 15:00', 'It was at 14:00. You’re free until then.']]);
  assert.deepEqual(words(run(f, { a: at(23, '14:00') }, now, { ...P, names: false })), [['Your 14:00 moved to 15:00', 'You’re free until then. Open to see what it is.']]);
  assert.equal(run(f, {}, now).length, 0); assert.equal(run(facts(), { a: at(23, '14:00') }, now).length, 0); assert.equal(run(f, { a: at(23, '14:00') }, now, { ...P, moved: false }).length, 0);
  assert.deepEqual(words(run(facts({ events: [ev('a', 'Budget call', 24, '09:00', '10:00')] }), { a: at(23, '14:00') }, now))[0], ['Budget call moved to tomorrow 09:00', 'It was at 14:00.']);
  assert.match(run(facts({ events: [ev('a', 'Call', 30, '09:00', '10:00')] }), { a: at(24, '14:00') }, now, { ...P, names: false })[0].title, /^Tomorrow’s 14:00 moved to Wednesday 30 December 09:00$/);
  const busy = { ...f, events: [ev('b', 'Lunch', 23, '12:30', '13:30'), ...f.events] }; assert.doesNotMatch(run(busy, { a: at(23, '14:00') }, now)[0].body, /free/); assert.doesNotMatch(run({ ...f, zyra: 'failed' }, { a: at(23, '14:00') }, now)[0].body, /free/, 'not when shifts couldn’t be read');
});
await ok('a calendar link’s event is known again after it moves, but a repeating one’s days are never mixed up', () => {
  const ical = (id, d, t, title = 'Call') => ({ ...ev(id, title, d, t, '23:00'), provider: 'ical' }), now = at(23, '08:00');
  assert.equal(run(facts({ events: [ical(`c1~${at(23, '15:00')}~u1`, 23, '15:00')] }), { 'c1~u1': at(23, '14:00') }, now).filter((a) => a.kind === 'moved').length, 1);
  assert.equal(run(facts({ events: [ical(`c1~${at(23, '15:00')}~u1`, 23, '15:00'), ical(`c1~${at(24, '15:00')}~u1`, 24, '15:00')] }), { 'c1~u1': at(23, '14:00') }, now).filter((a) => a.kind === 'moved').length, 0);
});
await ok('overlaps today and tomorrow, and rain just before something', () => {
  const shift = { title: 'Shift', start: at(24, '18:00'), end: at(24, '22:00') }, f = facts({ zyra: 'ok', shifts: [shift], events: [ev('d', 'Dinner', 24, '19:00', '21:00'), ev('x', 'A', 26, '10:00', '12:00'), ev('y', 'B', 26, '11:00', '12:00')] });
  assert.deepEqual(words(run(f, {}, at(23, '10:00'))), [['Your shift and Dinner overlap', 'Tomorrow. Your shift is 18:00 to 22:00, and Dinner starts at 19:00.']]);
  assert.deepEqual(words(run(f, {}, at(23, '10:00'), { ...P, names: false })), [['Two things overlap tomorrow', 'At 18:00 and 19:00. Open to see which.']]);
  const wet = facts({ events: [ev('l', 'Client lunch', 23, '14:00', '15:00')], rain: { place: 'Home', hours: [{ at: at(23, '14:00'), rain: 80 }] } });
  assert.deepEqual(words(run(wet, {}, at(23, '13:00'), { ...P, names: false })), [['Take an umbrella for your 14:00', 'There’s an 80% chance of rain around then.']]); assert.equal(run(wet, {}, at(23, '11:00')).length, 0, 'too early');
});
await ok('the summary comes once, in its two hours, and says nothing when a calendar couldn’t be read', () => {
  const f = facts({ zyra: 'ok', events: [ev('s', 'Stand-up', 23, '09:00', '09:15'), ev('b', 'Budget call', 23, '14:00', '15:00'), ev('t', 'Dentist', 24, '09:00', '10:00')], shifts: [{ title: 'Shift', start: at(23, '18:00'), end: at(23, '22:00') }] }), now = at(23, '07:30');
  assert.deepEqual(words(run(f, {}, now, P, true)), [['Three things today', 'Stand-up is first, at 09:00. The last is your shift, until 22:00.']]); assert.deepEqual(words(run(f, {}, now, { ...P, names: false }, true)), [['Three things today', 'The first is at 09:00, and the last ends at 22:00.']]);
  assert.equal(run({ ...f, zyra: 'failed' }, {}, now, P, true).length, 0); assert.equal(run(facts(), {}, now, P, true)[0].title, 'Nothing at a set time today');
  assert.equal(morningDue(P, now, undefined), true); assert.equal(morningDue(P, now, '2026-12-23'), false); assert.equal(morningDue(P, at(23, '07:29'), undefined), false); assert.equal(morningDue(P, at(23, '09:30'), undefined), false); assert.equal(morningDue({ ...P, morning: false }, now, undefined), false);
});
await ok('it looks every 15 minutes by day, never at night, and at the summary’s own time', () => {
  const next = (d, t, p = {}) => new Date(nextCheck({ ...P, morning: false, ...p }, at(d, t)) + 8 * 3600_000).toISOString().slice(8, 16);
  assert.equal(next(23, '12:00'), '23T12:15'); assert.equal(next(23, '21:50'), '24T07:00'); assert.equal(next(23, '02:00'), '23T07:00'); assert.equal(next(23, '22:30', { morning: true, at: '06:10' }), '24T06:10'); assert.equal(next(23, '07:20', { morning: true, at: '07:30' }), '23T07:30');
});
await ok('choices are cleaned; anything odd falls back', () => {
  assert.deepEqual(cleanAlertPrefs({ at: '25:00', zone: 'Mars/Base', names: 'yes', extra: 1 }), cleanAlertPrefs(null)); assert.equal(cleanAlertPrefs(null).names, false); assert.equal(cleanAlertPrefs(null).morning, false);
});

const me = createECDH('prime256v1'); me.generateKeys(); const auth = randomBytes(16), b64 = (b) => Buffer.from(b).toString('base64url');
const sub = (endpoint) => ({ endpoint, keys: { p256dh: b64(me.getPublicKey()), auth: b64(auth) } });
await ok('only the browser it is for can open the message (RFC 8291, opened here with Node’s own crypto)', async () => {
  const body = Buffer.from(await encryptPush(cleanSub(sub('https://web.push.apple.com/abc')), '{"title":"Your 14:00 moved to 15:00"}'));
  const salt = body.subarray(0, 16), theirs = body.subarray(21, 86), data = body.subarray(86), h = (k, ...d) => createHmac('sha256', k).update(Buffer.concat(d.map((x) => Buffer.from(x)))).digest();
  const open = (secret) => { const ikm = h(h(auth, secret), 'WebPush: info\0', me.getPublicKey(), theirs, [1]), prk = h(salt, ikm), d = createDecipheriv('aes-128-gcm', h(prk, 'Content-Encoding: aes128gcm\0', [1]).subarray(0, 16), h(prk, 'Content-Encoding: nonce\0', [1]).subarray(0, 12)); d.setAuthTag(data.subarray(-16)); return Buffer.concat([d.update(data.subarray(0, -16)), d.final()]); };
  const text = open(me.computeSecret(theirs)); assert.equal(text.at(-1), 2); assert.equal(text.subarray(0, -1).toString(), '{"title":"Your 14:00 moved to 15:00"}');
  assert.ok(!body.includes('14:00')); assert.throws(() => open(randomBytes(32)));
});
await ok('it can only be sent to a browser maker’s delivery service', () => {
  for (const good of ['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-par02p.notify.windows.com/w/?token=x']) assert.ok(cleanSub(sub(good)), good);
  for (const bad of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'https://evil.example/x', 'https://fcm.googleapis.com.evil.example/x', 'https://u:p@web.push.apple.com/x', 'https://127.0.0.1/x', 'https://evilpush.apple.com/x', 'https://169.254.169.254/latest', 'nope', 5]) assert.equal(cleanSub(sub(bad)), null, String(bad));
  assert.equal(cleanSub({ endpoint: 'https://web.push.apple.com/x', keys: { p256dh: 'AAAA', auth: b64(auth) } }), null); assert.equal(cleanSub(null), null);
});
await ok('the service worker shows every message and a tap only opens Niko', async () => {
  const on = {}, shown = [], opened = []; let tabs = [];
  const self = { addEventListener: (k, f) => { on[k] = f; }, registration: { showNotification: async (t, o) => { shown.push([t, o.body, o.tag]); } }, clients: { matchAll: async () => tabs, openWindow: async (u) => opened.push(u), claim: async () => {} }, skipWaiting() {} };
  new Function('self', readFileSync(new URL('../apps/app/public/sw.js', import.meta.url), 'utf8'))(self);
  const fire = async (k, e) => { let p; on[k]({ waitUntil: (x) => { p = x; }, ...e }); await p; };
  await fire('push', { data: { json: () => ({ title: 'Your 14:00 moved to 15:00', body: 'Open to see what it is.', tag: 'moved', url: 'https://evil.example' }) } }); await fire('push', { data: null });
  assert.deepEqual(shown, [['Your 14:00 moved to 15:00', 'Open to see what it is.', 'moved'], ['Superior Niko', 'Open Niko for what’s next.', 'niko']]);
  await fire('notificationclick', { notification: { close() {} } }); assert.deepEqual(opened, ['/']);
  const got = []; tabs = [{ url: 'https://app.midnightpoetry.studio/admin', postMessage: () => got.push('admin'), focus: async () => {} }, { url: 'https://app.midnightpoetry.studio/apps', postMessage: (m) => got.push(m), focus: async () => got.push('focus') }];
  await fire('notificationclick', { notification: { close() {} } }); assert.deepEqual(got, [{ niko: 'home' }, 'focus']); assert.equal(opened.length, 1);
});
