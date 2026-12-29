// One step ahead: what is happening, the one best next step, and answers ready before a question is finished. All of it
// is worked out here from times and names, never by AI, so it is instant, costs nothing, and only ever looks things up.
import type { EventItem, MailItem } from './index';
import type { Begin } from './look';

export interface AheadShift { title: string; start: number; end: number; allDay?: boolean; /** An event in one of their spaces, not a shift. */ space?: boolean }
/** 'none': not connected. 'failed': it couldn't be read just now, so nothing is claimed from it. */
export type AheadState = 'ok' | 'none' | 'failed';
export interface AheadFacts {
  events: EventItem[]; mail: MailItem[]; shifts: AheadShift[];
  calendar: AheadState; mailbox: AheadState; zyra: AheadState;
  /** The chance of rain for each hour at the person's home place. */
  rain: { place: string; hours: { at: number; rain: number }[] } | null;
  /** Everything before this moment is known; days after it are left to a full look-up. */
  until: number;
  /** What waits in the linked apps, in each app's own words, and the one to begin with. The most pressing app comes first. */
  apps?: { slug: string; text: string; pick?: Begin }[];
  /** Events an alert has said moved in the last few hours, with the time they were at. */
  moved?: { id: string; from: number }[];
  /** What Niko noticed by itself, while it still holds. */
  noticed?: Noticed;
}
/** Something Niko's AI found worth saying unasked (apps/api/src/notice.ts). `own`: it rests on what an app said. */
export interface Noticed { key: string; text: string; why: string; /** A reply it has ready. */ draft?: string; go: { label: string; do: AheadGo }; own: boolean }
export type AheadGo = { to: 'inbox' | 'calendar'; title: string } | { ask: string };
export interface AheadStep { key: string; text: string; about?: string; why: string; go: { label: string; do: AheadGo }; own: boolean }
export interface Ahead { hi: string; next: AheadStep | null; then: { at: string; title: string; sub: string }[]; own: boolean }
export interface AheadAnswer { text: string; rows: [string, string][]; own: boolean; /** Several things today: the AI says which one matters, while this shows. */ judge?: true; next?: { label: string; do: AheadGo } }

const MIN = 60_000, HOUR = 60 * MIN;
const clock = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const midnight = (ms: number, plus = 0) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + plus).getTime(); };
const weekday = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { weekday: 'long' });
const dayName = (ms: number, now: number) => (midnight(ms) === midnight(now) ? 'today' : midnight(ms) === midnight(now, 1) ? 'tomorrow' : weekday(ms));
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const mins = (ms: number) => { const m = Math.max(1, Math.round(ms / MIN)); return m === 1 ? '1 minute' : m < 60 ? `${m} minutes` : m < 90 ? 'an hour' : `${Math.round(m / 60)} hours`; };
const names = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);

export type Item = { id: string; title: string; start: number; end: number; from: string; allDay: boolean; shift: boolean; own: boolean };
/** Calendar and shifts as one list in time order. An event with no end is taken to last an hour. */
export function items(f: AheadFacts): Item[] {
  // Calendars give an all-day event as a date, read as midnight UTC: it belongs to that date here.
  const date = (ms: number) => { const d = new Date(ms); return ms % (24 * HOUR) ? ms : new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime(); };
  return [
    ...f.events.map((e) => { const end = e.end && e.end > e.start ? e.end : e.start + (e.allDay ? 24 * HOUR : HOUR); return { id: e.id, title: e.title, start: e.allDay ? date(e.start) : e.start, end: e.allDay ? date(end) : end, from: e.source, allDay: !!e.allDay, shift: false, own: false }; }),
    ...f.shifts.map((s) => ({ id: `z${s.start}${s.title}`, title: s.title, start: s.start, end: s.end, from: 'Zyra', allDay: !!s.allDay, shift: !s.space, own: true })),
  ].sort((a, b) => a.start - b.start);
}
/** Two things at once that start by `until`. A shift that is also in their calendar is one thing, not two. */
export function* overlaps(timed: Item[], now: number, until: number): Generator<[Item, Item]> {
  for (const [i, a] of timed.entries()) for (const b of timed.slice(i + 1)) {
    if (b.start >= a.end || a.end <= now || a.start > until || a.title === b.title || (a.own !== b.own && a.start === b.start && a.end === b.end)) continue;
    yield [a, b];
  }
}
/** "an 80% chance", "a 70% chance". wetFor gives 60 to 100. */
export const chance = (n: number) => `a${n >= 80 && n < 90 ? 'n' : ''} ${n}% chance`;
/** The chance of rain just before something starts, when it is high enough to say so. */
export const wetFor = (f: AheadFacts, x: Item): number => { const wet = Math.max(rainAt(f, x.start - 30 * MIN), rainAt(f, x.start)); return wet >= 60 ? wet : 0; };
const rainAt = (f: AheadFacts, at: number) => f.rain?.hours.find((h) => at >= h.at && at < h.at + HOUR)?.rain ?? 0;

/** What is happening now and the best next step. `later`: steps the person put off. `stories`: Niko can read one. */
export function lookAhead(f: AheadFacts, now: number, later: ReadonlySet<string> = new Set(), stories = false): Ahead {
  const all = items(f), timed = all.filter((x) => !x.allDay), today = midnight(now, 1), hour = new Date(now).getHours();
  const current = timed.find((x) => x.start <= now && x.end > now), coming = timed.filter((x) => x.start > now), next = coming[0];
  const nextToday = next && next.start < today ? next : undefined, first = coming.find((x) => x.start >= today && x.start < midnight(now, 2));
  const known = f.calendar === 'ok' || f.zyra === 'ok', sure = known && f.calendar !== 'failed' && f.zyra !== 'failed';
  const label = (x: Item) => (x.shift ? `Your shift${/^shift$/i.test(x.title) ? '' : ` (${x.title})`}` : x.title);

  const hi = current ? (current.shift ? `You’re on shift until ${clock(current.end)}.` : `${current.title} is on until ${clock(current.end)}.`)
    : nextToday && nextToday.start - now <= HOUR ? `${label(nextToday)} starts in ${mins(nextToday.start - now)}.`
    : nextToday && sure ? `You’re free until ${clock(nextToday.start)}.`
    : !sure ? (hour < 5 || hour >= 18 ? 'Good evening.' : hour < 12 ? 'Good morning.' : 'Good afternoon.')
    : hour >= 18 ? 'That’s everything for today.' : 'Nothing else is on today.';

  const steps: AheadStep[] = [], open = (x: Item): AheadGo => ({ to: 'calendar', title: x.shift || x.own ? '' : x.title });
  // Two things at once, in the next two days.
  for (const [a, b] of overlaps(timed, now, now + 48 * HOUR)) {
    const cal = a.own ? b : a;
    steps.push({ key: `c${a.id}|${b.id}`, text: `Sort out ${dayName(b.start, now)}: two things overlap.`, why: `${label(a)} is ${clock(a.start)} to ${clock(a.end)}, and ${label(b)} starts at ${clock(b.start)}.`, go: { label: 'Open my calendar', do: open(cal) }, own: a.own || b.own });
  }
  if (nextToday && nextToday.start - now <= 3 * HOUR) {
    const wet = wetFor(f, nextToday);
    if (wet) steps.push({ key: `r${nextToday.id}`, text: 'Take an umbrella if you’re going out.', why: `${label(nextToday)} is at ${clock(nextToday.start)}, and there’s ${chance(wet)} of rain in ${f.rain!.place} around then.`, go: { label: 'Show the weather', do: { ask: 'What’s the weather today?' } }, own: nextToday.own });
  }
  if (nextToday && !nextToday.own && nextToday.start - now <= HOUR) steps.push({ key: `s${nextToday.id}`, text: `Get ready for ${nextToday.title}.`, why: `It’s at ${clock(nextToday.start)} in ${nextToday.from}, ${mins(nextToday.start - now)} from now.`, go: { label: 'Open it', do: open(nextToday) }, own: false });
  const gap = current ? 0 : nextToday ? nextToday.start - now : Infinity, m = f.mail.find((x) => !later.has(`m${x.id}`));
  if (m && gap >= 15 * MIN && hour >= 7 && hour < 22) steps.push({ key: `m${m.id}`, text: `Answer ${m.from}.`, about: `“${m.subject}”, in ${m.source}.`, why: `It’s waiting for a reply${sure ? `, and ${nextToday ? `you’re free until ${clock(nextToday.start)}` : 'nothing else is on today'}` : ''}.`, go: { label: 'Open the email', do: { to: 'inbox', title: m.subject } }, own: sure && !!nextToday?.own });
  if (stories && !current && !nextToday && hour >= 21) steps.push({ key: `w${midnight(now)}`, text: 'Wind down. I can read you a story.', why: `${sure ? 'Nothing is left today' : 'It’s late'}${first ? `, and tomorrow starts at ${clock(first.start)}` : ''}.`, go: { label: 'Pick a story', do: { ask: 'Read me a bedtime story' } }, own: !!first?.own });

  return {
    hi, own: !!(current ?? nextToday)?.own, next: steps.find((s) => !later.has(s.key)) ?? null,
    then: coming.filter((x) => x.start < midnight(now, 7)).slice(0, 3).map((x) => ({ at: clock(x.start), title: x.shift ? label(x) : x.title, sub: `${cap(dayName(x.start, now))}, ${x.from}` })),
  };
}
/** What an event keeps when it moves. A calendar link's ids hold the start, so there it is the event's own id, and only
 *  when it is in the list once: a repeating event's days can't be told apart. */
export function lastingIds(events: EventItem[]): Map<string, string> {
  const own = (e: EventItem) => (e.provider === 'ical' ? e.id.replace(/^([^~]+)~-?\d+~/, '$1~') : e.id), n = new Map<string, number>();
  for (const e of events) n.set(own(e), (n.get(own(e)) ?? 0) + 1);
  return new Map(events.map((e) => [e.id, n.get(own(e)) === 1 ? own(e) : e.id]));
}
/** Events that are at another time than when they were last read (`was`, by lasting id). (One that is gone isn't called cancelled: a calendar may
 *  simply not have answered.) */
export function moves(was: (id: string) => number | undefined, events: EventItem[], now: number, until: number): { e: EventItem; from: number }[] {
  const ids = lastingIds(events);
  return events.flatMap((e) => { const from = was(ids.get(e.id)!); return from === undefined || from === e.start || e.allDay || Math.min(from, e.start) > until || e.start < now ? [] : [{ e, from }]; });
}
export function movedEvent(before: AheadFacts, after: AheadFacts, now: number): { key: string; text: string } | null {
  const ids = lastingIds(before.events), was = new Map(before.events.flatMap((e) => (e.allDay ? [] : [[ids.get(e.id)!, e.start] as const])));
  const [m] = moves((id) => was.get(id), after.events, now, now + 48 * HOUR);
  if (!m) return null;
  const day = midnight(m.from) === midnight(m.e.start) ? '' : ` ${dayName(m.e.start, now)}`;
  return { key: `v${m.e.id}${m.e.start}`, text: `${m.e.title} just moved from ${clock(m.from)} to${day} ${clock(m.e.start)}.` };
}

// ---------------------------------------------------------------- answers ready while the words are still coming in
export type Guess = { kind: 'look'; name: string; topic: 'free' | 'on' | null; answer: AheadAnswer } | { kind: 'change'; name: string; tap: boolean } | null;
const DAY = '(today|tonight|this (?:morning|afternoon|evening)|tomorrow(?: (?:morning|afternoon|evening|night))?|(?:on |this )?(?:sun|mon|tues?|wed|thurs?|fri|sat)(?:day|nesday|urday|sday)?(?: (?:morning|afternoon|evening|night))?)';
const END = '(?: please| at all)?$';
const FREE = new RegExp(`^(?:so |and )?(?:am i|are we) (free|busy|working)(?: (?:on )?${DAY})?${END}`), ON = new RegExp(`^(?:what(?:'?s| is) (?:on|happening)|what do i have|what have i got|do i have anything(?: on)?|what(?:'?s| is) (?:on )?my (?:day|schedule|calendar)(?: like)?)(?: (?:on )?${DAY})?${END}`);
const ALSO = new RegExp(`^(?:and |what about |how about |and what about )(?:on )?${DAY}${END}`);
const CHANGE_SHIFT = /\b(swap|change|move|give|add|cancel|drop|take)\b.{0,24}\bshifts?\b/, CHANGE = /^(?:please |can you |could you )?(send|reply|answer|email|message|text|pay|delete|cancel|book|schedule|invite|forward|post)\b/;
const NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function span(words: string | undefined, now: number): { from: number; to: number; name: string } {
  const w = (words ?? 'today').replace(/^(on|this) /, ''), i = NAMES.indexOf(w.slice(0, 3));
  // A weekday means the next one, today included.
  const plus = w.startsWith('tomorrow') ? 1 : i >= 0 ? (i - new Date(now).getDay() + 7) % 7 : 0, d = new Date(midnight(now, plus));
  const part = /morning/.test(w) ? [0, 12, ' morning'] as const : /afternoon/.test(w) ? [12, 18, ' afternoon'] as const : /evening|night/.test(w) ? [18, 24, /tonight/.test(w) ? '' : /night/.test(w) ? ' night' : ' evening'] as const : null;
  const at = (h: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h).getTime();
  const base = /tonight/.test(w) ? 'tonight' : plus === 0 && i < 0 ? (part ? 'this' : 'today') : plus === 1 && i < 0 ? 'tomorrow' : `on ${weekday(d.getTime())}`;
  return { from: Math.max(part ? at(part[0]) : d.getTime(), plus === 0 ? now : 0), to: part ? at(part[1]) : midnight(d.getTime(), 1), name: `${base}${part ? part[2] : ''}` };
}
const words = (raw: string) => raw.toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
/** "What's on today?", as a whole question about today and nothing else. */
export const asksToday = (raw: string) => { const m = ON.exec(words(raw)); return !!m && (m[1] ?? 'today') === 'today'; };
/** What the words so far ask for. `look` comes with its answer, and only when the whole of what was said is understood and
 *  every source it needs was read; anything else is left to the full answer. `last`: what the answer before was about. */
export function guess(raw: string, f: AheadFacts | null, now: number, last: 'free' | 'on' | null = null): Guess {
  const q = words(raw);
  if (CHANGE_SHIFT.test(q)) return { kind: 'change', name: 'Change a shift', tap: true };
  if (CHANGE.test(q)) return { kind: 'change', name: 'Something that needs your yes', tap: false };
  if (!f) return null;
  const free = FREE.exec(q), on = free ? null : ON.exec(q), also = last && !free && !on ? ALSO.exec(q) : null;
  if (free || on || also) {
    const working = free?.[1] === 'working', about = free || (also && last === 'free') ? 'free' : 'on', s = span(free?.[2] ?? on?.[1] ?? also?.[1], now);
    if (f.calendar === 'failed' || f.zyra === 'failed' || (f.calendar === 'none' && f.zyra === 'none') || (working && f.zyra !== 'ok') || s.to > f.until || s.to <= now) return null;
    const list = items(f).filter((x) => x.start < s.to && x.end > s.from && (!working || x.shift)), timed = list.filter((x) => !x.allDay || x.shift);
    const looked = working ? 'Zyra' : names([...(f.calendar === 'ok' ? ['your calendar'] : []), ...(f.zyra === 'ok' ? ['Zyra'] : [])]), one = timed[0];
    const when = (x: Item) => (x.allDay ? 'all day' : `${clock(x.start)} to ${clock(x.end)}`);
    const what = one && (one.shift ? 'your shift' : one.title), all = list.filter((x) => x.allDay && !x.shift);
    const text = !one ? `${working ? `You’re not working ${s.name}` : about === 'free' ? `You’re free ${s.name}` : `Nothing is on ${s.name}`}. I checked ${looked}.${all.length ? ` All day: ${names(all.map((x) => x.title))}.` : ''}`
      : working ? `Yes, you’re working ${s.name}: ${timed.map(when).join(', then ')}.`
      : `${about === 'free' ? `Not all of ${s.name.replace(/^on /, '')}` : `${cap(s.name)}`}: ${timed.length === 1 ? `${what}, ${when(one)}` : `${timed.length} things. First, ${what}, ${when(one)}`}.`;
    return { kind: 'look', name: 'Your day', topic: about, answer: { text, ...(asksToday(raw) && timed.length > 1 && timed.some((x) => x.start > now) && !list.some((x) => x.own) ? { judge: true as const } : {}), rows: list.slice(0, 8).map((x) => [x.title, `${when(x)}, ${x.from}`]), own: f.zyra === 'ok', ...(f.calendar === 'ok' ? { next: { label: 'Open my calendar', do: { to: 'calendar', title: '' } } } : {}) } };
  }
  const shift = /^(?:when(?:'?s| is)|what(?:'?s| is)) my next shift$/.test(q);
  if (shift || /^(?:what(?:'?s| is)|when(?:'?s| is)) (?:my )?next(?: (?:meeting|event|thing|appointment))?(?: today)?$/.test(q)) {
    if (shift ? f.zyra !== 'ok' : f.calendar === 'failed' || f.zyra === 'failed' || f.calendar === 'none') return null;
    // Only what is known: with nothing found, the full answer looks further.
    const x = items(f).find((i) => i.start > now && !i.allDay && (!shift || i.shift));
    if (!x || (/meeting|event|appointment/.test(q) && x.shift) || (/today$/.test(q) && x.start >= midnight(now, 1))) return null;
    const far = x.start >= midnight(now, 7), day = far ? new Date(x.start).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) : dayName(x.start, now);
    return { kind: 'look', name: 'What’s next', topic: null, answer: { text: `${x.shift ? 'Your next shift is' : `${x.title} is next,`} ${day} at ${clock(x.start)}${x.start - now < 2 * HOUR ? `, in ${mins(x.start - now)}` : ''}.`, rows: [[x.title, `${cap(day)}, ${clock(x.start)} to ${clock(x.end)}, ${x.from}`]], own: x.own || f.zyra === 'ok', ...(x.own ? {} : { next: { label: 'Open it', do: { to: 'calendar', title: x.title } } }) } };
  }
  if (/^(?:do i have |have i got |is there |are there )?(?:any |my )?(?:new |unread )?(?:e?mails?|mail)(?: today)?$|^who(?:'?s| is) waiting for (?:me|a reply)$/.test(q)) {
    if (f.mailbox !== 'ok') return null;
    const n = f.mail.length, m = f.mail[0];
    return { kind: 'look', name: 'Your mail', topic: null, answer: { text: !m ? 'No email is waiting for you.' : n === 1 ? `One email is waiting, from ${m.from}: ${m.subject}.` : `${n} emails are waiting. The first is from ${m.from}: ${m.subject}.`, rows: f.mail.slice(0, 5).map((x) => [x.from, x.subject]), own: false, ...(m ? { next: { label: `Open ${m.from}’s email`, do: { to: 'inbox', title: m.subject } } } : {}) } };
  }
  if (/^(?:is it (?:going to|gonna) rain|will it rain|do i need (?:an|my) umbrella)(?: today)?$/.test(q)) {
    const left = f.rain?.hours.filter((h) => h.at + HOUR > now && h.at < midnight(now, 1)) ?? [];
    if (!left.length) return null;
    const top = left.reduce((a, b) => (b.rain > a.rain ? b : a)), wet = left.find((h) => h.rain >= 50);
    return { kind: 'look', name: 'Rain today', topic: null, answer: { text: wet ? `Rain is likely in ${f.rain!.place} from about ${clock(Math.max(wet.at, now))}. The highest chance is ${top.rain}%, around ${clock(top.at)}.` : `It should stay dry in ${f.rain!.place}. The highest chance of rain is ${top.rain}%.`, rows: [], own: false, next: { label: 'Show the weather', do: { ask: 'What’s the weather today?' } } } };
  }
  return null;
}

// ---------------------------------------------------------------- answering sooner
/** How long the words must stay the same before they are taken as said: short when the sentence sounds finished, long when
 *  it trails off ("and", "to", "my"), in between when it could be either. */
export function settleMs(text: string): number {
  const w = text.toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z' ,]+/g, ' ').trim();
  // "Who is it from", "what can you do": these end a question as often as they lead on.
  const either = /^(?:what|who|where|which)\b/.test(w) && /\b(?:to|for|with|from|of|on|in|at|about|do)$/.test(w);
  if (!either && /(?:^|[\s,])(?:and|or|but|so|because|if|when|that|than|to|for|with|from|of|on|in|at|by|about|the|a|an|my|your|his|her|their|our|is|are|was|am|do|does|did|can|will|would|should|i|um+|uh+|er+)$|,$/.test(w)) return 1800;
  if (/^(?:thanks|thank you)$|\bplease$/.test(w)) return 600;
  return !either && /^(?:what|when|where|who|why|how|which|is|are|am|do|does|did|can|could|will|would|should|have|has|show|open|tell|read|play)\b/.test(w) && w.split(/\s+/).length >= 4 ? 600 : 1200;
}
/** The first sentence, and the rest, when it is worth having the voice start on the first while the rest is being made. */
export function firstPart(text: string): [string, string] | [string] {
  const m = /^[\s\S]{30,220}?[.!?…]["”’)]?\s+(?=\S)/.exec(text);
  return m && text.length - m[0].length >= 60 ? [m[0].trim(), text.slice(m[0].length).trim()] : [text];
}
