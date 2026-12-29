// Alerts while Niko is closed: one look at the person's day, run by their AgentKeeper about every 15 minutes, 07:00 to
// 22:00 where they are. It only reads, uses an AI only for what Niko notices (notice.ts, off until switched on), and stops by itself when no device and no Telegram chat wants alerts. What it keeps between
// looks is sealed: when today's and tomorrow's events start (by a scrambled id, never a title) and what it already said.
import { and, eq, gt } from 'drizzle-orm';
import { appSettings, createDb, pushDevices, sessions, users, type Db, type User } from '@niko/db';
import { accessState, ALERT_LIMITS, alertDay, alertHours, alertsFor, alertUntil, appsDue, botsDue, botsLast, cardDue, cleanAlertPrefs, cleanPayments, lastingIds, localParts, morningDue, nextCheck, noticeDue, type AheadFacts, type Alert, type Permissions } from '@niko/shared';
import { isSuperior, type Env } from './env';
import { seal, sha256, unseal } from './lib/crypto';
import { sendPush, type PushSub } from './push';
import { telegramState, tellTelegram } from './telegram';
import type { AppNews, BotsToday } from './appNews';
import type { KeptNotice } from './notice';
import type { DailyCard } from './dailyCard';

export interface KeptWatch { userId: string; next: number; day?: string; sent?: number; morning?: string; card?: string; apps?: string; bots?: string; /** Niko's own look that was done last. */ notice?: string; /** What the day's alerts had no room for, for the evening message. */ late?: { day: string; say: string[] }; sealed?: string }
interface Seen { at: Record<string, number>; told: string[]; moved: { h: string; from: number; at: number }[]; /** What each app last said, scrambled. */ apps?: Record<string, string>; noticed?: KeptNotice; /** What Niko said by itself in the last two days, so it isn't said again. */ said?: { at: number; text: string; on: string[] }[] }
/** How the facts are read: the same as for Home (routes/app.ts gives it, at start-up). */
export type ReadFacts = (env: Env, db: Db, u: User, tz: number, mail?: boolean) => Promise<AheadFacts>;
/** Today's card, drawn if it hasn't been (dailyCard.ts; given the same way). */
export type DrawToday = (env: Env, db: Db, u: User, tz: number) => Promise<DailyCard>;
/** News from the linked apps, and what the bots in Zorix did (appNews.ts; given the same way). */
export interface Tells { apps: (env: Env, db: Db, u: User, tz: number, names: boolean, was: Record<string, string>) => Promise<AppNews>; bots: (env: Env, db: Db, u: User, tz: number, last: boolean) => Promise<BotsToday>; notice?: (env: Env, db: Db, u: User, tz: number, f: AheadFacts, told: { text: string; on: string[] }[], now: number) => Promise<KeptNotice | null> }
export const scramble = async (userId: string, id: string) => (await sha256(`${userId}|${id}`)).slice(0, 24);
/** Who sends it, as the delivery services ask. */
const SITE = 'https://app.midnightpoetry.studio';

/** This person's devices, only from sign-ins that still hold. */
export const devicesOf = (db: Db, userId: string) => db.select({ id: pushDevices.id, sessionId: pushDevices.sessionId, name: pushDevices.name, sub: pushDevices.sub, createdAt: pushDevices.createdAt }).from(pushDevices)
  .innerJoin(sessions, eq(sessions.id, pushDevices.sessionId)).where(and(eq(pushDevices.userId, userId), gt(sessions.expiresAt, new Date())));
/** To every device given; how many took it. A browser that no longer takes alerts is forgotten. */
export async function deliver(env: Env, db: Db, to: { id: string; sub: string }[], m: { title: string; body: string; tag: string }): Promise<number> {
  const r = await Promise.all(to.map(async (d) => {
    const sub = await unseal<PushSub>(env.ENCRYPTION_KEY, d.sub).catch(() => null), how = sub ? await sendPush(env, db, sub, m, SITE) : 'gone';
    if (how === 'gone') await db.delete(pushDevices).where(eq(pushDevices.id, d.id));
    return how === 'sent';
  }));
  return r.filter(Boolean).length;
}
/** Events an alert has said moved in the last three hours, for Home to say the same when it is opened. */
export async function movedOf(env: Env, w: KeptWatch | undefined, now: number): Promise<{ h: string; from: number }[]> {
  const s = w?.sealed ? await unseal<Seen>(env.ENCRYPTION_KEY, w.sealed).catch(() => null) : null;
  return (s?.moved ?? []).filter((m) => now - m.at < 3 * 3600_000).map(({ h, from }) => ({ h, from }));
}

/** What Niko noticed last, while it holds. */
export async function noticedOf(env: Env, w: KeptWatch | undefined, now: number): Promise<KeptNotice | undefined> {
  const s = w?.sealed ? await unseal<Seen>(env.ENCRYPTION_KEY, w.sealed).catch(() => null) : null;
  return s?.noticed && s.noticed.until > now ? s.noticed : undefined;
}

/** One look. Gives back what to keep and when to look next, or null when there is nothing to do any more. */
export async function watchStep(env: Env, w: KeptWatch, now: number, read: ReadFacts, draw?: DrawToday, tells?: Tells): Promise<KeptWatch | null> {
  if (!isSuperior(env)) return null;
  const db = createDb(env.DATABASE_URL), [u] = await db.select().from(users).where(eq(users.id, w.userId)).limit(1);
  const perm = (u?.permissions ?? {}) as Partial<Permissions>, wants = u?.status === 'active' && perm.speakFirst !== 'ask';
  const [devices, chat] = wants ? await Promise.all([devicesOf(db, u.id), telegramState(env, db, u.id).then((t) => t.linked)]) : [[], false];
  if (!u || (!devices.length && !chat)) return null;
  const chosen = cleanAlertPrefs(perm.alerts), p = { ...chosen, card: chosen.card && chat && !!draw, apps: chosen.apps && chat && !!tells, bots: chosen.bots && chat && !!tells }, next = nextCheck(p, now), day = alertDay(now, p.zone), hours = alertHours(now, p.zone), summary = morningDue(p, now, w.morning), wantCard = cardDue(p, now, w.card), wantApps = appsDue(p, now, w.apps), wantBots = botsDue(p, now, w.bots), slot = hours && tells?.notice && (w.day !== day || (w.sent ?? 0) < ALERT_LIMITS.day) ? noticeDue(p, now, w.notice) : '';
  // No plan or free time left: nothing is read; looked at again later, in case they come back.
  const pay = (await db.select().from(appSettings).where(eq(appSettings.key, 'payments')).limit(1))[0];
  if (!accessState(u, cleanPayments(pay?.value).graceDays).has) return { ...w, next: Math.max(next, now + 6 * 3600_000) };
  if (!hours && !summary && !wantCard && !wantApps && !wantBots) return { ...w, next };

  const l = localParts(now, p.zone), tz = Math.floor(now / 60_000) - Date.UTC(l.y, l.mo - 1, l.d, 0, l.mins) / 60_000;
  const seen = (w.sealed ? await unseal<Seen>(env.ENCRYPTION_KEY, w.sealed).catch(() => null) : null) ?? { at: {}, told: [], moved: [] };
  const [f, card, news, bots] = await Promise.all([read(env, db, u, tz, !!slot), wantCard ? draw!(env, db, u, tz) : null, wantApps ? tells!.apps(env, db, u, tz, p.names, seen.apps ?? {}) : null, wantBots ? tells!.bots(env, db, u, tz, botsLast(p, now)) : null]);
  const cardPart = card && { title: 'From Astro', body: card.say };
  const lasting = lastingIds(f.events), hash = new Map(await Promise.all([...new Set(lasting.values())].map(async (id) => [id, await scramble(u.id, id)] as const)));
  const found = alertsFor(f, (id) => seen.at[hash.get(id)!], now, hours ? p : { ...p, moved: false, overlap: false, rain: false }, summary);

  let sent = w.day === day ? w.sent ?? 0 : 0, morning = w.morning, missed = false, cardTold = false, cardTried = false, newsTold = false, newsTried = false;
  const told = [...seen.told], moved = seen.moved.filter((m) => now - m.at < 3 * 3600_000);
  for (const a of found) {
    const key = await scramble(u.id, a.key);
    if (told.includes(key) || (a.kind !== 'morning' && sent >= ALERT_LIMITS.day)) continue;
    // Not taken anywhere just now: it is said at the next look instead.
    const took = await Promise.all([deliver(env, db, devices, { title: a.title, body: a.body, tag: a.kind }), chat && tellTelegram(env, db, u.id, a.kind === 'morning' ? [...(cardPart ? [cardPart] : []), a, ...(news?.parts ?? [])] : [a], a.kind === 'morning' ? card?.photo : undefined, a.kind === 'morning' ? news?.open : undefined)]);
    if (a.kind === 'morning' && card) { cardTried = true; cardTold = took[1] === true; }
    if (a.kind === 'morning' && news) { newsTried = true; newsTold = took[1] === true; }
    if (!took.some(Boolean)) { missed = true; continue; }
    told.push(key);
    if (a.kind === 'morning') morning = day; else sent++;
    const m = a.kind === 'moved' ? f.events.find((e) => a.key === movedKey(e)) : undefined;
    if (m) { const h = hash.get(lasting.get(m.id)!)!; moved.push({ h, from: seen.at[h]!, at: now }); }
  }
  // Niko's own look, after what the rules had to say and within the same three a day. A mailbox or an AI that didn't
  // answer is tried again at the next look, until the time for this one is over.
  let noticed = seen.noticed && seen.noticed.until > now ? seen.noticed : undefined, noticeDone = w.notice, saidSelf = (seen.said ?? []).filter((x) => now - x.at < 48 * 3600_000);
  if (slot && sent < ALERT_LIMITS.day && f.mailbox !== 'failed') try {
    const x = await tells!.notice!(env, db, u, tz, f, saidSelf, now);
    noticeDone = slot;
    if (x) {
      noticed = x; saidSelf = [...saidSelf, { at: now, text: x.text, on: x.on }].slice(-6);
      const m = p.names ? { title: x.text.slice(0, 160), body: `${x.why}${x.draft ? ' I’ve suggested a reply.' : ''}` } : { title: 'I noticed something about your day', body: 'Open Niko to see it.' };
      if ((await Promise.all([deliver(env, db, devices, { ...m, tag: 'notice' }), chat && tellTelegram(env, db, u.id, [m])])).some(Boolean)) sent++;
    }
  } catch (e) { console.warn(`notice: ${String((e as Error)?.message ?? e).slice(0, 200)}`); }
  // No summary to go with it (off, said already, or the calendar couldn't be read): the card and the news come by themselves.
  const cardAlone = card?.done && !cardTried ? cardPart : null, newsAlone = news && !newsTried ? news : null;
  if (cardAlone || newsAlone?.parts.length) {
    const took = await tellTelegram(env, db, u.id, [...(cardAlone ? [cardAlone] : []), ...(newsAlone?.parts ?? [])], cardAlone ? card!.photo : undefined, newsAlone?.open);
    if (cardAlone) cardTold = took;
    if (newsAlone) newsTold = took;
  } else if (newsAlone) newsTold = true; // nothing to say today
  const late = w.late?.day === day ? w.late : undefined, evening = [...(bots?.part ? [bots.part] : []), ...(late ? [{ title: 'From Niko', body: late.say.join('\n') }] : [])];
  const botsTold = !!bots?.done && (!evening.length || await tellTelegram(env, db, u.id, evening, undefined, bots.open));
  const cardDay = card?.done && cardTold ? day : w.card, appsDay = newsTold ? day : w.apps, botsDay = botsTold ? day : w.bots;
  // When the calendar couldn't be read, or an alert didn't get through, the last known times stay to compare with.
  const until = alertUntil(now, p.zone), at = f.calendar === 'ok' && !missed ? Object.fromEntries(f.events.filter((e) => !e.allDay && e.start < until).slice(0, 60).map((e) => [hash.get(lasting.get(e.id)!)!, e.start])) : seen.at;
  const keep: Seen = { at, told: told.slice(-60), moved: moved.slice(-6), apps: newsTold ? { ...seen.apps, ...news!.said } : seen.apps ?? {}, ...(noticed && p.notice ? { noticed } : {}), ...(saidSelf.length ? { said: saidSelf } : {}) };
  return { userId: u.id, next, day, sent, ...(morning ? { morning } : {}), ...(cardDay ? { card: cardDay } : {}), ...(appsDay ? { apps: appsDay } : {}), ...(botsDay ? { bots: botsDay } : {}), ...(noticeDone ? { notice: noticeDone } : {}), ...(late && !botsTold ? { late } : {}), sealed: await seal(env.ENCRYPTION_KEY, keep) };
}
const movedKey = (e: { id: string; start: number }): Alert['key'] => `moved${e.id}|${e.start}`;
