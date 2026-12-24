// Changing shifts in Zyra. The AI only passes on what was asked (whose shift, which day, the new time); code here finds
// the shift, reads the person's role, groups and the space's limits from Zyra at that moment, and makes a card. Nothing
// changes until the person taps it: the card carries a signed, single-use, 10-minute pass for exactly these values, and
// Zyra, acting as that person, has the last word.
import type { Db } from '@niko/db';
import { localParts, zonedTime, zoneOk, type AppChange, type AppWhen } from '@niko/shared';
import type { Env } from './env';
import { PASS_MS, signPass, type McpPass } from './mcpTools';
import { text } from './studio';
import { DAY, dayMs, iso, keyOf, time, word, zyra, ZyraProblem, type ZyraLink } from './zyra';

export interface ShiftAsk { kind: 'move' | 'add'; who: string; day?: string; about: string; to?: string; start?: number; end?: number; by?: number; group: string; unsaid: boolean }
export type Prepared = { say: string; change?: AppChange };

export const ZYRA_CARD = '(A card for this change was shown to the user. It is done only if they tap its button.)';
/** Added to what the AI is told, when the person lets Niko prepare changes, or hasn't yet. */
export const changeRule = (on: boolean) => (on
  ? `When the user asks to move a shift or add one, reply with only a tag. They then see a card, and nothing changes until they tap it: never say it is done. Give only the values they said.
Move: [[zyra-move|who=me|day=YYYY-MM-DD|about=WORD|to=YYYY-MM-DD|start=HH:MM|end=HH:MM|by=MINUTES]]. who is me or the other person's name; day is the day the shift is on now; about is a word from the shift's name; to is the new day; by moves it later, or earlier with a minus.
Add one for the user: [[zyra-add|day=YYYY-MM-DD|start=HH:MM|end=HH:MM|group=NAME]].
Times are on the 24-hour clock. If they gave an hour without am or pm, write it as they said it and add |ampm=unsaid.
Cancelling shifts, swaps, availability, adding shifts for others, groups and members are done in Zyra: say so and end with [[app:zyra/shifts]].`
  : 'You cannot change anything in Zyra. If they ask you to, say they can allow it on Zyra’s page here, and end with [[app:zyra]].');

/** The change an answer asks for. Values that make no sense are left out, so the person is asked for them. */
export function shiftAsk(reply: string): ShiftAsk | null {
  const m = /\[\[\s*zyra-(move|add)\b([^\]]*)\]\]/i.exec(reply);
  if (!m) return null;
  const v: Record<string, string> = Object.fromEntries(m[2]!.split('|').flatMap((p) => { const i = p.indexOf('='); return i > 0 ? [[p.slice(0, i).trim().toLowerCase(), p.slice(i + 1).trim().slice(0, 60)]] : []; }));
  const day = (s?: string) => (s && dayMs(s) !== null ? s : undefined), by = Number(v.by);
  const at = (s?: string) => { const t = /^(\d{1,2}):(\d{2})$/.exec(s ?? ''); return t && +t[1]! < 24 && +t[2]! < 60 ? +t[1]! * 60 + +t[2]! : undefined; };
  return { kind: m[1]!.toLowerCase() as 'move' | 'add', who: (v.who || 'me').toLowerCase(), day: day(v.day), about: (v.about ?? '').toLowerCase(), to: day(v.to), start: at(v.start), end: at(v.end), by: v.by && Number.isInteger(by) && by && Math.abs(by) <= 1440 ? by : undefined, group: (v.group ?? '').toLowerCase(), unsaid: v.ampm === 'unsaid' };
}

// ---------------------------------------------------------------- what Zyra says about this person, read each time
interface Space { id: string; name: string; zone: string; role: string; first: number; perDay: number | null; perWeek: number | null; noDays: boolean; noWeeks: boolean }
interface Group { id: string; space: Space; name: string }
interface Shift { id: string; space: string; group: string; who: string; name: string; title: string; start: number; end: number; edited: string; series: boolean }
const list = (r: any): any[] => (Array.isArray(r?.results) ? r.results : []);
const limit = (n: unknown) => (Number.isInteger(n) && (n as number) > 0 ? (n as number) : null);
const UUID = /^[0-9a-f-]{36}$/i;

async function place(key: string): Promise<{ spaces: Space[]; groups: Group[] }> {
  const spaces: Space[] = list(await zyra(key, '/spaces')).filter((s) => UUID.test(s?.id) && s.status === 'active').slice(0, 12).map((s) => ({
    id: s.id, name: text(s.name, 60), zone: zoneOk(s.time_zone) ? s.time_zone : 'UTC', role: String(s.role), first: Number(s.week_starts_on) || 0,
    perDay: limit(s.rules?.max_sessions_per_day), perWeek: limit(s.rules?.max_sessions_per_week), noDays: s.rules?.no_consecutive_days === true, noWeeks: s.rules?.no_consecutive_weeks === true,
  }));
  // Zyra lists every group for the owner, and for everyone else the groups they are in.
  const groups = await Promise.all(spaces.map(async (space) => list(await zyra(key, `/spaces/${space.id}/groups`)).filter((g) => UUID.test(g?.id) && !g.archived).map((g): Group => ({ id: g.id, space, name: text(g.name, 60) }))));
  return { spaces, groups: groups.flat() };
}
const shiftOf = (x: any): Shift[] => {
  const start = Date.parse(x?.start), end = Date.parse(x?.end);
  return UUID.test(x?.id) && start && end && x.status !== 'cancelled' ? [{ id: x.id, space: x.space?.id, group: x.group?.id, who: x.person?.id, name: text(x.person?.name, 60), title: text(x.title || x.position?.name || 'Shift', 80), start, end, edited: String(x.last_edited_time), series: !!x.series }] : [];
};
const shifts = async (key: string, from: number, to: number, who?: string) => list(await zyra(key, '/sessions/query', { filter: { and: [...(who ? [{ property: 'person', equals: who }] : []), { property: 'ends', after: new Date(from).toISOString() }, { property: 'starts', before: new Date(to).toISOString() }] }, sorts: [{ property: 'starts', direction: 'ascending' }], page_size: 100 })).flatMap(shiftOf);

const dayAt = (ms: number, zone: string) => { const p = localParts(ms, zone); return iso(Date.UTC(p.y, p.mo - 1, p.d)); };
const instant = (day: string, mins: number, zone: string) => { const d = new Date(dayMs(day)! + Math.floor(mins / 1440) * DAY); return zonedTime(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), mins % 1440, zone); };
const when = (a: number, b: number, zone: string): AppWhen => { const [day, ...date] = word(a, zone).split(' '); return { day: day!, date: date.join(' '), time: `${time(a, zone)}–${time(b, zone)}` }; };
const spoken = (a: number, b: number, zone: string) => `${word(a, zone)}, ${time(a, zone)} to ${time(b, zone)}`;
const cap = (s: string) => s.replace(/^./, (l) => l.toUpperCase());
const first = (name: string) => name.split(' ')[0] || 'them';

/** The space's own limits, which Zyra's app warns about and its API only lists. They never block, there or here. */
export function overLimits(s: Pick<Space, 'name' | 'first' | 'perDay' | 'perWeek' | 'noDays' | 'noWeeks'>, day: string, others: string[]): string[] {
  const at = dayMs(day)!, week = (d: number) => d - ((new Date(d).getUTCDay() - s.first + 7) % 7) * DAY, days = others.map((d) => dayMs(d)!), out: string[] = [];
  const onDay = days.filter((d) => d === at).length + 1, inWeek = days.filter((d) => week(d) === week(at)).length + 1;
  if (s.perDay && onDay > s.perDay) out.push(`makes ${onDay} shifts that day (the limit is ${s.perDay})`);
  if (s.perWeek && inWeek > s.perWeek) out.push(`makes ${inWeek} shifts that week (the limit is ${s.perWeek})`);
  if (s.noDays && days.some((d) => Math.abs(d - at) === DAY)) out.push('puts two working days in a row');
  if (s.noWeeks && days.some((d) => Math.abs(week(d) - week(at)) === 7 * DAY)) out.push('puts two working weeks in a row');
  return out.map((x) => `This ${x} in ${s.name}. Zyra still allows it.`);
}

// ---------------------------------------------------------------- the card
interface Ctx { env: Env; user: string; key: string; link: ZyraLink }
type Pass = { v: 'pick'; ask: ShiftAsk; id: string } | { v: 'back'; id: string; start: number; end: number } | { v: 'move'; id: string; edited: string; start: number; end: number; was: [number, number]; zone: string; name: string } | { v: 'add'; group: string; start: number; end: number; zone: string; name: string };
const pass = (c: Ctx, a: Pass) => signPass(c.env, { u: c.user, s: 'zyra', t: a.v, pin: '', a: a as unknown as Record<string, unknown>, exp: Date.now() + PASS_MS });
export const zyraPass = (p: McpPass | null, user: string): Pass | null => (p && p.u === user && p.s === 'zyra' ? (p.a as unknown as Pass) : null);

/** What to say beside the change: clashes, limits, holidays. Throws where Zyra would refuse. */
async function notesFor(c: Ctx, space: Space, group: string, who: string, start: number, end: number, but?: string): Promise<string[]> {
  if (start <= Date.now()) throw new ZyraProblem('That time has already passed, so I haven’t set anything up.');
  const day = dayAt(start, space.zone);
  const [near, off] = await Promise.all([shifts(c.key, start - 15 * DAY, end + 15 * DAY, who), zyra(c.key, `/spaces/${space.id}/holidays?from=${day}&to=${day}`).then(list, () => [])]);
  const others = near.filter((x) => x.id !== but), clash = others.filter((x) => x.start < end && x.end > start), hard = clash.find((x) => x.group === group);
  // Zyra refuses two shifts at once in one group. Across groups it allows it, so that is only said.
  if (hard) throw new ZyraProblem(`That clashes with ${hard.title}, ${spoken(hard.start, hard.end, space.zone)}. Zyra doesn’t allow both, so I haven’t set anything up.`);
  return [...clash.map((x) => `It overlaps ${x.title}, ${time(x.start, space.zone)} to ${time(x.end, space.zone)}, in another group.`), ...overLimits(space, day, others.filter((x) => x.space === space.id).map((x) => dayAt(x.start, space.zone))), ...off.slice(0, 2).map((h) => `${text(h?.name, 80)} is a holiday in ${space.name}.`), ...(space.zone !== c.link.zone ? [`Times are ${space.name}’s: ${space.zone.replace(/_/g, ' ')}.`] : [])];
}
async function moveCard(c: Ctx, at: Awaited<ReturnType<typeof place>>, x: Shift, start: number, end: number): Promise<Prepared> {
  const space = at.spaces.find((s) => s.id === x.space), group = at.groups.find((g) => g.id === x.group), mine = x.who === c.link.person, name = !mine ? `${first(x.name)}’s shift` : x.title === 'Shift' ? 'your shift' : x.title;
  if (!space) throw new ZyraProblem('I can’t find that shift in the spaces you gave me.');
  // Zyra's own rule, from the role it just sent: the owner anyone's, a lead anyone's in their groups, everyone their own.
  if (!mine && !(space.role === 'owner' || (space.role === 'lead' && group))) return { say: `Only the owner or a lead in that group can move ${name}. You could ask for a swap in Zyra.` };
  if (start === x.start && end === x.end) return { say: `${cap(name)} is already then: ${spoken(start, end, space.zone)}.` };
  const notes = await notesFor(c, space, x.group, x.who, start, end, x.id);
  if (!mine) notes.unshift(`Zyra tells ${first(x.name)} straight away.`);
  notes.push('If it’s up for a swap, the swap ends and both sides are told.');
  if (x.series) notes.push('Only this shift moves, not the others in its series.');
  return { say: `Move ${name} to ${spoken(start, end, space.zone)}?`, change: { kind: 'card', title: mine ? 'Move your shift' : `Move ${name}`, about: `${x.title}, ${group ? `${group.name} at ` : ''}${space.name}`, now: when(x.start, x.end, space.zone), after: when(start, end, space.zone), notes, button: 'Move shift', token: await pass(c, { v: 'move', id: x.id, edited: x.edited, start, end, was: [x.start, x.end], zone: space.zone, name }) } };
}
const one = async (c: Ctx, id: string) => { const x = shiftOf(await zyra(c.key, `/sessions/${id}`))[0]; if (!x) throw new ZyraProblem('That shift was cancelled.'); return x; };

/** Turns what was asked into a card, or into the one question that is still open. `id` is what was picked from a list. */
export async function prepareZyra(env: Env, _db: Db, link: ZyraLink, ask: ShiftAsk, id?: string): Promise<Prepared> {
  const c: Ctx = { env, user: link.userId, key: await keyOf(env, link), link }, now = Date.now();
  if (ask.kind === 'add') {
    if (ask.who !== 'me') return { say: 'I add shifts only for you. For someone else, add it in Zyra.' };
    if (!ask.day || ask.start === undefined || ask.end === undefined) return { say: 'Which day, and from when to when? For example, “add a shift on Saturday 2pm to 5pm”.' };
    const at = await place(c.key), fit = at.groups.filter((g) => !ask.group || g.name.toLowerCase().includes(ask.group)), groups = id ? at.groups.filter((g) => g.id === id) : fit.length ? fit : at.groups;
    if (!groups.length) return { say: 'You’re not in a group I can add a shift to. Look in Zyra.' };
    if (groups.length > 1) return { say: 'Which group is it for?', change: { kind: 'pick', options: await Promise.all(groups.slice(0, 12).map(async (g) => ({ title: g.name, about: g.space.name, token: await pass(c, { v: 'pick', ask, id: g.id }) }))) } };
    const g = groups[0]!, start = instant(ask.day, ask.start, g.space.zone), end = instant(ask.day, ask.end <= ask.start ? ask.end + 1440 : ask.end, g.space.zone);
    const notes = await notesFor(c, g.space, g.id, link.person, start, end);
    return { say: 'Add this shift for you?', change: { kind: 'card', title: 'Add a shift', about: `${g.name} at ${g.space.name}`, now: null, after: when(start, end, g.space.zone), notes: [...notes, 'To cancel it later, you go to Zyra.'], button: 'Add shift', token: await pass(c, { v: 'add', group: g.id, start, end, zone: g.space.zone, name: g.name }) } };
  }
  if (!ask.to && ask.start === undefined && ask.by === undefined) return { say: 'Which day or time should it move to?' };
  const at = await place(c.key), zoneOf = (x: Shift) => at.spaces.find((s) => s.id === x.space)?.zone ?? link.zone;
  let found: Shift[];
  if (id) found = [await one(c, id)];
  else {
    const from = ask.day ? dayMs(ask.day)! - DAY : now, to = ask.day ? dayMs(ask.day)! + 2 * DAY : now + 14 * DAY;
    found = (await shifts(c.key, from, to, ask.who === 'me' ? link.person : undefined)).filter((x) => x.start > now && (!ask.day || dayAt(x.start, zoneOf(x)) === ask.day) && (ask.who === 'me' || (x.who !== link.person && ` ${x.name.toLowerCase()}`.includes(` ${ask.who}`))));
    const named = ask.about ? found.filter((x) => x.title.toLowerCase().includes(ask.about)) : [];
    if (named.length) found = named;
  }
  const whose = ask.who === 'me' ? 'you' : cap(text(ask.who, 30));
  if (!found.length) return { say: `I can’t see a coming shift for ${whose}${ask.day ? ` on ${word(dayMs(ask.day)!, 'UTC')}` : ' in the next two weeks'}.` };
  if (found.length > 1) return { say: 'Which shift do you mean?', change: { kind: 'pick', options: await Promise.all(found.slice(0, 12).map(async (x) => ({ title: x.title, about: `${x.who === link.person ? '' : `${x.name}, `}${spoken(x.start, x.end, zoneOf(x))}`, token: await pass(c, { v: 'pick', ask, id: x.id }) }))) } };
  const x = found[0]!, zone = zoneOf(x);
  if (ask.by !== undefined) return moveCard(c, at, x, x.start + ask.by * 60_000, x.end + ask.by * 60_000);
  const was = localParts(x.start, zone).mins, day = ask.to ?? dayAt(x.start, zone);
  // "7" beside an evening shift means 19:00: with no am or pm, the reading nearest to where it is now. The card shows it.
  const near = (m: number) => (ask.unsaid && m < 720 && Math.abs(m + 720 - was) < Math.abs(m - was) ? m + 720 : m), mins = ask.start === undefined ? was : near(ask.start), start = instant(day, mins, zone);
  const until = ask.end === undefined ? undefined : ask.unsaid && ask.end <= mins && ask.end + 720 > mins && ask.end < 720 ? ask.end + 720 : ask.end;
  return moveCard(c, at, x, start, until === undefined ? start + x.end - x.start : instant(day, until <= mins ? until + 1440 : until, zone));
}
/** A choice from a list, or "move it back": the same steps again, with everything read afresh. */
export async function resumeZyra(env: Env, db: Db, link: ZyraLink, p: Pass): Promise<Prepared> {
  if (p.v === 'pick') return prepareZyra(env, db, link, p.ask, p.id);
  if (p.v !== 'back') throw new ZyraProblem('Ask me again.');
  const c: Ctx = { env, user: link.userId, key: await keyOf(env, link), link };
  return moveCard(c, await place(c.key), await one(c, p.id), p.start, p.end);
}

/** After the tap. Zyra checks the role, the times and the clashes itself. */
export async function runZyra(env: Env, link: ZyraLink, p: Pass, once: string): Promise<{ say: string; back: string | null }> {
  const c: Ctx = { env, user: link.userId, key: await keyOf(env, link), link }, at = (n: number) => new Date(n).toISOString();
  if (p.v === 'add') {
    await zyra(c.key, '/sessions', { group_id: p.group, person_id: link.person, start: at(p.start), end: at(p.end) }, { method: 'POST', once });
    return { say: `Added. You’re on ${spoken(p.start, p.end, p.zone)}, with ${p.name}.`, back: null };
  }
  if (p.v !== 'move') throw new ZyraProblem('Ask me again.');
  if ((await one(c, p.id)).edited !== p.edited) throw new ZyraProblem('That shift changed after I made this card, so I left it alone. Ask me again.');
  await zyra(c.key, `/sessions/${p.id}`, { start: at(p.start), end: at(p.end) }, { method: 'PATCH' });
  return { say: `Moved. ${cap(p.name)} is now ${spoken(p.start, p.end, p.zone)}.`, back: await pass(c, { v: 'back', id: p.id, start: p.was[0], end: p.was[1] }) };
}
