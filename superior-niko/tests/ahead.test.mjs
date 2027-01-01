// One step ahead: what Home says, answers ready before a question is finished, and answering sooner. Fixed rules, so the
// same facts always give the same words; and never a claim from something that couldn't be read.
process.env.TZ = 'Asia/Singapore';
import assert from 'node:assert/strict';
import { asksToday, firstPart, guess, lookAhead, movedEvent, settleMs } from '../packages/shared/src/ahead.ts';
import { LOOK, pickOf } from '../packages/shared/src/look.ts';
import { asksToRest, standbyLook } from '../packages/shared/src/index.ts';
const ok = async (name, fn) => { try { await fn(); console.log('PASS', name); } catch (e) { console.log('FAIL', name, e?.stack ?? e?.message); process.exitCode = 1; } };
const at = (d, t) => Date.parse(`2026-12-${d}T${t}:00+08:00`); // the 23rd is a Wednesday
const ev = (id, title, d, a, b, more = {}) => ({ id, provider: 'google-calendar', time: '', title, source: 'Work', start: at(d, a), end: at(d, b), ...more });
const mail = (id, from, subject) => ({ id, from, subject, source: 'Gmail', provider: 'gmail' });
const facts = (more = {}) => ({ events: [], mail: [], shifts: [], calendar: 'ok', mailbox: 'ok', zyra: 'none', rain: null, until: at(23, '00:00') + 14 * 86400_000, ...more });

await ok('Home says what is happening, and the best step with its reason', () => {
  const f = facts({ events: [ev('a', 'Budget call', 23, '14:00', '15:00'), ev('b', 'Dentist', 24, '09:30', '10:00')], mail: [mail('1', 'Mei', 'Saturday dinner')] });
  let a = lookAhead(f, at(23, '12:10'));
  assert.equal(a.hi, 'You’re free until 14:00.'); assert.equal(a.next.text, 'Answer Mei.'); assert.equal(a.next.why, 'It’s waiting for a reply, and you’re free until 14:00.'); assert.equal(a.next.about, '“Saturday dinner”, in Gmail.');
  assert.deepEqual(a.next.go.do, { to: 'inbox', title: 'Saturday dinner' }); assert.deepEqual(a.then.map((x) => [x.at, x.sub]), [['14:00', 'Today, Work'], ['09:30', 'Tomorrow, Work']]);
  assert.equal(lookAhead(f, at(23, '12:10'), new Set(['m1'])).next, null, 'Later puts it off');
  a = lookAhead(f, at(23, '13:20')); assert.equal(a.hi, 'Budget call starts in 40 minutes.'); assert.equal(a.next.text, 'Get ready for Budget call.');
  a = lookAhead(f, at(23, '14:20')); assert.equal(a.hi, 'Budget call is on until 15:00.'); assert.equal(a.next, null, 'no mail in a meeting');
  a = lookAhead(f, at(23, '22:30'), new Set(), true); assert.equal(a.hi, 'That’s everything for today.'); assert.match(a.next.text, /story/); assert.equal(a.next.why, 'Nothing is left today, and tomorrow starts at 09:30.');
});
await ok('overlaps and rain come first; the same shift in both places is one thing', () => {
  const shift = { title: 'Evening', start: at(23, '18:00'), end: at(23, '22:00') };
  let a = lookAhead(facts({ zyra: 'ok', shifts: [shift], events: [ev('d', 'Dinner', 23, '19:00', '21:00')], mail: [mail('1', 'Mei', 'x')] }), at(23, '12:00'));
  assert.equal(a.next.text, 'Sort out today: two things overlap.'); assert.equal(a.next.own, true); assert.match(a.next.why, /Your shift \(Evening\) is 18:00 to 22:00, and Dinner starts at 19:00/);
  a = lookAhead(facts({ zyra: 'ok', shifts: [shift], events: [ev('d', 'Work at the café', 23, '18:00', '22:00')] }), at(23, '12:00')); assert.equal(a.next, null);
  const rain = { place: 'Singapore', hours: [{ at: at(23, '17:00'), rain: 80 }] };
  assert.match(lookAhead(facts({ zyra: 'ok', shifts: [shift], rain }), at(23, '16:30')).next.why, /80% chance of rain in Singapore/); assert.equal(lookAhead(facts({ rain }), at(23, '16:30')).next, null, 'nowhere to go');
});
await ok('what couldn’t be read is never called free', () => {
  for (const f of [facts({ calendar: 'failed' }), facts({ zyra: 'failed' }), facts({ calendar: 'none' })]) {
    const a = lookAhead({ ...f, mail: [mail('1', 'Mei', 'x')] }, at(23, '12:00')); assert.equal(a.hi, 'Good afternoon.'); assert.doesNotMatch(a.next.why, /free|nothing/i);
    assert.equal(guess('am i free on saturday', f, at(23, '12:00')), null);
  }
  assert.equal(guess('am i free on saturday', facts({ until: at(25, '00:00') }), at(23, '12:00')), null, 'past what was read'); assert.equal(guess('am i free on saturday', null, at(23, '12:00')), null);
  assert.equal(guess('am i working tomorrow', facts(), at(23, '12:00')), null, 'shifts need Zyra'); assert.equal(guess('any new mail', facts({ mailbox: 'failed' }), at(23, '12:00')), null);
});
await ok('a day is answered as soon as it is said, and only when all of it is understood', () => {
  const f = facts({ zyra: 'ok', events: [ev('d', 'Dinner', 26, '19:00', '21:00'), { ...ev('b', 'Mei’s birthday', 27, '08:00', '08:00'), start: Date.UTC(2026, 11, 27), end: Date.UTC(2026, 11, 28), allDay: true }], shifts: [{ title: 'Shift', start: at(24, '22:00'), end: at(25, '06:00') }] }), now = at(23, '12:00');
  const g = (q, last) => guess(q, f, now, last), say = (q, last) => g(q, last)?.answer?.text;
  assert.equal(say('Am I free on Sat'), 'Not all of Saturday: Dinner, 19:00 to 21:00.'); assert.equal(say('am i free saturday afternoon?'), 'You’re free on Saturday afternoon. I checked your calendar and Zyra.');
  assert.equal(say('am I free on Sunday'), 'You’re free on Sunday. I checked your calendar and Zyra. All day: Mei’s birthday.'); assert.equal(say('am i free monday'), 'You’re free on Monday. I checked your calendar and Zyra.', 'an all-day event is only on its own day');
  assert.equal(say('am i working tomorrow'), 'Yes, you’re working tomorrow: 22:00 to 06:00.'); assert.match(say('am i working friday'), /^Yes/, 'a night shift runs into Friday'); assert.equal(say('am i working on saturday'), 'You’re not working on Saturday. I checked Zyra.');
  assert.equal(say('what’s on tonight'), 'Nothing is on tonight. I checked your calendar and Zyra.'); assert.equal(g('what about sunday'), null); assert.match(say('what about sunday', 'free'), /^You’re free on Sunday/);
  assert.equal(g('am i free on saturday').answer.own, true); assert.equal(guess('am i free on saturday', facts(), now).answer.own, false);
  for (const q of ['am i', 'am i free', 'am i free on satu', 'am i free on saturday at', 'am i free on saturday to meet mei', 'am i free next saturday', 'who won on saturday']) if (q !== 'am i free') assert.equal(g(q), null, q);
});
await ok('next, mail and rain; a wish to change something is only ever noted', () => {
  const f = facts({ zyra: 'ok', events: [ev('d', 'Dinner', 23, '19:00', '21:00')], mail: [mail('1', 'Mei', 'Hi'), mail('2', 'Jon', 'Yo')], shifts: [{ title: 'Shift', start: at(25, '09:00'), end: at(25, '12:00') }], rain: { place: 'Singapore', hours: [{ at: at(23, '15:00'), rain: 70 }, { at: at(24, '01:00'), rain: 99 }] } }), say = (q) => guess(q, f, at(23, '12:00')).answer.text;
  assert.equal(say("what's next"), 'Dinner is next, today at 19:00.'); assert.equal(say('when is my next shift'), 'Your next shift is Friday at 09:00.'); assert.equal(say('do I have any new emails?'), '2 emails are waiting. The first is from Mei: Hi.');
  assert.equal(say('will it rain today'), 'Rain is likely in Singapore from about 15:00. The highest chance is 70%, around 15:00.');
  for (const q of ['can you swap my shift on tuesday with', 'send mei', 'delete the', 'pay jon']) { const g = guess(q, f, at(23, '12:00')); assert.equal(g.kind, 'change', q); assert.equal('answer' in g, false); }
  assert.equal(guess('move my shift', null, 0).tap, true);
});
await ok('a moved event is noticed; one that is gone is not called cancelled', () => {
  const a = facts({ events: [ev('a', 'Call', 23, '14:00', '15:00'), ev('b', 'Lunch', 23, '12:30', '13:00')] }), b = facts({ events: [ev('a', 'Call', 23, '15:00', '16:00')] });
  assert.equal(movedEvent(a, b, at(23, '12:00')).text, 'Call just moved from 14:00 to 15:00.'); assert.equal(movedEvent(a, a, at(23, '12:00')), null); assert.equal(movedEvent(b, facts(), at(23, '12:00')), null);
});
await ok('a finished sentence is taken sooner, a trailing one later', () => {
  for (const q of ['what is the weather in tokyo', 'read me the news please', 'Is Mei coming to dinner?']) assert.equal(settleMs(q), 600, q);
  for (const q of ['tell mei that', 'am I free on', 'remind me to', 'what is my', 'book a table,']) assert.equal(settleMs(q), 1800, q);
  for (const q of ['open zotikos', 'what can you do', 'who is this from', 'Mei']) assert.equal(settleMs(q), 1200, q);
});
await ok('the first sentence is split off only when there is enough after it', () => {
  const [a, b] = firstPart('You have three things on today, starting at nine. The first is a call with Priya about the budget, then lunch with Mei.');
  assert.equal(a, 'You have three things on today, starting at nine.'); assert.match(b, /^The first is/); assert.equal(firstPart('You’re free on Saturday. Enjoy it.').length, 1);
  assert.equal(firstPart('It costs 3.5 dollars and then some more words that go on without ever really stopping for a breath at all').length, 1);
});
await ok('several things today are for the AI to judge; one thing, another day or a shift is answered at once', () => {
  const two = facts({ events: [ev('a', 'Review', 23, '15:00', '16:00'), ev('b', 'Dentist', 23, '15:30', '16:15'), ev('c', 'Call', 24, '10:00', '11:00'), ev('d', 'Lunch', 24, '12:00', '13:00')] }), now = at(23, '09:00');
  assert.equal(guess('what’s on today?', two, now).answer.judge, true); assert.equal(guess('what’s on tomorrow', two, now).answer.judge, undefined); assert.equal(guess('am i free today', two, now).answer.judge, undefined);
  assert.equal(guess('what’s on today', facts({ events: two.events.slice(0, 1) }), now).answer.judge, undefined); assert.equal(guess('what’s on today', two, at(23, '18:00')).answer.judge, undefined, 'all of it is over');
  assert.equal(guess('what’s on today', { ...two, zyra: 'ok', shifts: [{ title: 'Shift', start: at(23, '18:00'), end: at(23, '20:00') }] }, now).answer.judge, undefined, 'the AI may not know the shift');
  assert.ok(asksToday('What’s on?')); assert.ok(!asksToday('what is on tomorrow'));
});
await ok('what waits in an app comes as one thing to do, with a reason that is more than its name', () => {
  const say = 'Waiting for you in Zorix: 1 post, 1 campaign and 1 engineering item.', post = ['Split the bill', 'Post for Zephyr on Instagram'], line = ['Spring', 'Marketing line'], ask = ['Which login?', 'Engineering has a question'];
  let p = pickOf('zorix', say, [post, line, ask]); assert.equal(p.text, 'Answer Engineering’s question.'); assert.equal(p.about, '“Which login?”'); assert.equal(p.why, `Engineering has stopped on this until you answer. That’s why I’d begin here. In all, 1 post, 1 campaign and 1 engineering item are waiting.`);
  p = pickOf('zorix', say, [line, post]); assert.equal(p.text, 'Decide on the post for Zephyr on Instagram.');
  p = pickOf('zorix', say, [line]); assert.equal(p.why, 'Marketing can’t go on with it without you.');
  assert.deepEqual(pickOf('zorix', say, [['x', 'Something new']]), { text: say, why: LOOK.zorix.soon.why });
  for (const [slug, a] of Object.entries(LOOK)) if (a.soon) assert.doesNotMatch(pickOf(slug, 'Two.', [['a', 'b']]).why, /^From /);
});
await ok('told to rest, it rests; a question about sleep is still a question', () => {
  for (const p of ['go to sleep', 'sleep', 'stand by', 'standby', 'enter standby mode', 'take a rest', 'please go to sleep now', 'chill']) assert.ok(asksToRest(p), p);
  for (const p of ['how did i sleep', 'sleep better', 'rest of my day', 'remind me to go to sleep at ten', 'what is on standby', 'take the rest']) assert.ok(!asksToRest(p), p);
  assert.equal(standbyLook(undefined), 'afloat'); assert.equal(standbyLook('drift'), 'drift'); assert.equal(standbyLook('nebula'), 'afloat');
});
