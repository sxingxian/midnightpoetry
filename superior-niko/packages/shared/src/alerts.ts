// Alerts for when Niko is closed: what is worth interrupting someone for, and the words. Fixed rules, no AI. They run on
// the server, so every time is worked out in the person's own time zone.
import { chance, items, moves, overlaps, wetFor, type AheadFacts, type Item } from './ahead';
import { localParts, zonedTime, zoneOk } from './study';

export type AlertKind = 'moved' | 'overlap' | 'rain' | 'morning';
export interface AlertPrefs { moved: boolean; overlap: boolean; rain: boolean; morning: boolean; /** Niko draws today's card in Astro and sends it with the morning message on Telegram. */ card: boolean; /** What waits or changed in the linked apps, with the morning message on Telegram. */ apps: boolean; /** What the bots in Zorix did today, on Telegram in the evening. */ bots: boolean; /** Niko's AI looks over the day a few times and speaks up when something deserves it. */ notice: boolean; /** Names on the lock screen, or times only. */ names: boolean; /** The morning message's time, "07:30". */ at: string; /** The evening message's time. */ late: string; zone: string }
export const ALERT_DEFAULTS: AlertPrefs = { moved: true, overlap: true, rain: true, morning: false, card: false, apps: false, bots: false, notice: false, names: false, at: '07:30', late: '21:00', zone: 'UTC' };
export interface Alert { kind: AlertKind; key: string; title: string; body: string }
/** Checks run about every 15 minutes between these hours; alerts a day, the summary aside. */
export const ALERT_LIMITS = { every: 15 * 60_000, from: 7 * 60, to: 22 * 60, day: 3, devices: 10 };

const MIN = 60_000;
export function cleanAlertPrefs(v: unknown): AlertPrefs {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, out = { ...ALERT_DEFAULTS };
  for (const k of ['moved', 'overlap', 'rain', 'morning', 'card', 'apps', 'bots', 'notice', 'names'] as const) if (typeof o[k] === 'boolean') out[k] = o[k];
  for (const k of ['at', 'late'] as const) if (typeof o[k] === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(o[k])) out[k] = o[k];
  if (zoneOk(o.zone)) out.zone = o.zone;
  return out;
}
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
/** Midnight in the zone, `plus` days on from the day of `ms`. */
const dayStart = (ms: number, zone: string, plus = 0) => { const p = localParts(ms, zone), d = new Date(Date.UTC(p.y, p.mo - 1, p.d + plus)); return zonedTime(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), 0, zone); };
export const alertDay = (ms: number, zone: string) => { const p = localParts(ms, zone); return `${p.y}-${p.mo}-${p.d}`; };
/** The end of tomorrow: alerts are about today and tomorrow only. */
export const alertUntil = (now: number, zone: string) => dayStart(now, zone, 2);
export const alertHours = (now: number, zone: string) => { const m = localParts(now, zone).mins; return m >= ALERT_LIMITS.from && m < ALERT_LIMITS.to; };
/** The summary is due from its time until two hours later, once a day. */
export const morningDue = (p: AlertPrefs, now: number, done: string | undefined) => { const m = localParts(now, p.zone).mins - minutes(p.at); return p.morning && m >= 0 && m < 120 && done !== alertDay(now, p.zone); };
/** The card, and the news from the apps, are due in the same two hours, also when the summary is off. */
export const cardDue = (p: AlertPrefs, now: number, done: string | undefined) => morningDue({ ...p, morning: p.card }, now, done);
export const appsDue = (p: AlertPrefs, now: number, done: string | undefined) => morningDue({ ...p, morning: p.apps }, now, done);
/** The evening message is due from its own time. `last`: no use waiting longer for an answer. */
export const botsDue = (p: AlertPrefs, now: number, done: string | undefined) => morningDue({ ...p, morning: p.bots, at: p.late }, now, done);
/** Niko's own looks over the day start at these times, and are due for two hours. Gives which one is due, or ''. */
export const NOTICE_AT = [9 * 60, 13 * 60, 17 * 60];
export const noticeDue = (p: AlertPrefs, now: number, done: string | undefined): string => { const m = localParts(now, p.zone).mins, i = NOTICE_AT.findIndex((t) => m >= t && m < t + 120), key = `${alertDay(now, p.zone)}#${i}`; return p.notice && i >= 0 && done !== key ? key : ''; };
/** Whether today's evening message is still to come. */
export const lateAhead = (p: AlertPrefs, now: number) => localParts(now, p.zone).mins < minutes(p.late);
export const botsLast = (p: AlertPrefs, now: number) => localParts(now, p.zone).mins - minutes(p.late) >= 30 || !alertHours(now + ALERT_LIMITS.every, p.zone);
/** When to look next: in about 15 minutes, or at the next start of the day or summary, whichever comes first. */
export function nextCheck(p: AlertPrefs, now: number): number {
  const at = (plus: number, m: number) => { const d = localParts(dayStart(now, p.zone, plus) + 12 * 60 * MIN, p.zone); return zonedTime(d.y, d.mo, d.d, m, p.zone); };
  const times = [0, 1].flatMap((d) => [at(d, ALERT_LIMITS.from), ...(p.morning || p.card || p.apps ? [at(d, minutes(p.at))] : []), ...(p.bots ? [at(d, minutes(p.late))] : [])]).filter((t) => t > now);
  return Math.min(...times, ...(alertHours(now + ALERT_LIMITS.every, p.zone) ? [now + ALERT_LIMITS.every] : []));
}

/** What to say now, most useful first. `was`: when an event (by its lasting id) started at the last check, if it was known. What has
 *  been said already is left out by its key. Nothing is claimed from a calendar or Zyra that couldn't be read. */
export function alertsFor(f: AheadFacts, was: (id: string) => number | undefined, now: number, p: AlertPrefs, summary: boolean): Alert[] {
  const clock = (ms: number) => { const m = localParts(ms, p.zone).mins; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
  const today = dayStart(now, p.zone, 1), until = alertUntil(now, p.zone), day = (ms: number) => (ms < today ? 'today' : ms < until ? 'tomorrow' : new Intl.DateTimeFormat('en-GB', { timeZone: p.zone, weekday: 'long', day: 'numeric', month: 'long' }).format(ms));
  const timed = items(f).filter((x) => !x.allDay && x.end > now), name = (x: Item) => (x.shift ? 'your shift' : x.title), cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const sure = (f.calendar === 'ok' || f.zyra === 'ok') && f.calendar !== 'failed' && f.zyra !== 'failed', out: Alert[] = [];
  const say = (kind: AlertKind, key: string, named: [string, string], plain: [string, string]) => { const [title, body] = p.names ? named : plain; out.push({ kind, key: kind + key, title: title.slice(0, 120), body: body.slice(0, 220) }); };

  if (p.moved) for (const { e, from } of moves(was, f.events, now, until)) {
    const to = `${day(from) === day(e.start) ? '' : `${day(e.start)} `}${clock(e.start)}`, free = sure && e.start < today && !timed.some((x) => x.id !== e.id && x.start < e.start) ? 'You’re free until then.' : '';
    say('moved', `${e.id}|${e.start}`, [`${e.title} moved to ${to}`, `It was ${from < today ? '' : 'tomorrow '}at ${clock(from)}. ${free}`.trim()], [`${from < today ? 'Your' : 'Tomorrow’s'} ${clock(from)} moved to ${to}`, `${free} Open to see what it is.`.trim()]);
  }
  if (p.overlap) for (const [a, b] of overlaps(timed, now, until - 1)) {
    say('overlap', `${a.id}|${a.start}|${b.id}|${b.start}`, [`${cap(name(a))} and ${name(b)} overlap`, `${cap(day(b.start))}. ${cap(name(a))} is ${clock(a.start)} to ${clock(a.end)}, and ${name(b)} starts at ${clock(b.start)}.`],
      [`Two things overlap ${day(b.start)}`, `At ${clock(a.start)} and ${clock(b.start)}. Open to see which.`]);
  }
  const next = timed.find((x) => x.start > now && x.start - now <= 75 * MIN), wet = p.rain && next ? wetFor(f, next) : 0;
  if (next && wet) say('rain', `${next.id}|${next.start}`, [`Take an umbrella to ${name(next)}`, `It’s at ${clock(next.start)}, with ${chance(wet)} of rain around then.`], [`Take an umbrella for your ${clock(next.start)}`, `There’s ${chance(wet)} of rain around then.`]);
  if (summary && sure) {
    const list = timed.filter((x) => x.start < today), n = list.length, one = list[0], last = list.reduce<Item | undefined>((a, b) => (!a || b.end > a.end ? b : a), undefined);
    const count = ['Nothing at a set time today', 'One thing today', 'Two things today', 'Three things today', 'Four things today', 'Five things today'][n] ?? `${n} things today`;
    say('morning', alertDay(now, p.zone), [count, !one ? 'Open Niko for what’s next.' : n === 1 ? `${cap(name(one))}, at ${clock(one.start)}.` : `${cap(name(one))} is first, at ${clock(one.start)}. The last is ${name(last!)}, until ${clock(last!.end)}.`],
      [count, !one ? 'Open Niko for what’s next.' : n === 1 ? `At ${clock(one.start)}.` : `The first is at ${clock(one.start)}, and the last ends at ${clock(last!.end)}.`]);
  }
  return out;
}
