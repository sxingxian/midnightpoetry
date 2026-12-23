// Learning while away, on the server: when someone last used Niko, how much of Workers AI's free daily allowance has
// been used, and asking each person's AgentKeeper to keep their study sessions booked (alarms, never cron).
import { eq, sql } from 'drizzle-orm';
import { aiDay, users, type Db } from '@niko/db';
import { aiAllowed, cleanKnowledgePrefs, knLearnPlaceOf, knowledgeAccess, studyAccess, studyJobOn, type KnowledgeAccess, type KnowledgePrefs, type StudyAccess, type StudyState } from '@niko/shared';
import type { Env } from './env';
import { offFor } from './access';

export const utcDay = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 10);

/** Someone used Niko on this account: the app's own use, an answer or a Telegram reply. Written at most once a minute. */
export async function touchActive(db: Db, userId: string): Promise<void> {
  await db.execute(sql`update users set active_at = now() where id = ${userId} and (active_at is null or active_at < now() - interval '60 seconds')`)
    .catch((e) => console.warn('active_at failed', String(e).slice(0, 120)));
}

/** Adds to today's count of Workers AI's free allowance, for answers or for studying. Never stops an answer. */
export async function countAiDay(db: Db, who: 'answers' | 'study', neurons: number): Promise<void> {
  if (!(neurons >= 0)) return;
  await db.execute(sql`insert into ai_day (day, who, neurons, calls) values (${utcDay()}, ${who}, ${neurons}, 1)
    on conflict (day, who) do update set neurons = ai_day.neurons + excluded.neurons, calls = ai_day.calls + 1`)
    .catch((e) => console.warn('ai_day failed', String(e).slice(0, 120)));
}
/** Today's neurons so far (UTC day, as Cloudflare counts it). */
export async function aiToday(db: Db): Promise<{ answers: number; study: number }> {
  const rows = await db.select().from(aiDay).where(eq(aiDay.day, utcDay())).catch(() => []);
  const n = (who: string) => rows.filter((r) => r.who === who).reduce((a, r) => a + Number(r.neurons), 0);
  return { answers: n('answers'), study: n('study') };
}

/** What this person may do, from their plan and Knowledge choices. */
export async function studyAccessFor(db: Db, u: { role: string; aiAccess?: unknown; knowledge?: unknown }): Promise<StudyAccess> {
  const off = await offFor(db, u);
  const kn = knowledgeAccess((k) => aiAllowed(off, k)), p = cleanKnowledgePrefs(u.knowledge);
  return studyAccess((k) => aiAllowed(off, k), kn, kn.learning ? knLearnPlaceOf(p, kn) : 'device', p.learn);
}

/** Whether questions Niko wasn't sure of are kept to follow up: the plan includes the job, learning is kept in Niko
 *  and on, and the person has studying and that job on. */
export function followOn(off: string[], kn: KnowledgeAccess, p: KnowledgePrefs): boolean { return jobOn(off, kn, p, 'follow'); }
/** The same for interests and daily finds. */
export function findsOn(off: string[], kn: KnowledgeAccess, p: KnowledgePrefs): boolean { return jobOn(off, kn, p, 'finds'); }
function jobOn(off: string[], kn: KnowledgeAccess, p: KnowledgePrefs, job: 'follow' | 'finds'): boolean {
  const a = studyAccess((k) => aiAllowed(off, k), kn, kn.learning ? knLearnPlaceOf(p, kn) : 'device', p.learn);
  return a.available && a.jobs[job] && p.study.on && studyJobOn(p.study, job);
}

/** Asks this person's keeper; null when it can't be reached (never stops the request that asked). */
async function toKeeper(env: Env, userId: string, path: string, body: unknown = {}): Promise<Response | null> {
  try { return await env.AGENT_KEEPER.get(env.AGENT_KEEPER.idFromName(userId)).fetch(`https://agent-keeper${path}`, { method: 'POST', body: JSON.stringify(body) }); }
  catch (e) { console.warn(`study ${path} failed`, String(e).slice(0, 120)); return null; }
}
/** Books (or cancels) this person's next session. Their keeper checks everything again when the time comes. */
export async function armStudy(env: Env, userId: string, on: boolean): Promise<void> {
  await toKeeper(env, userId, on ? '/study/arm' : '/study/off', { userId });
}
/** When the next session is and how the last one went. */
export async function studyState(env: Env, userId: string): Promise<StudyState> {
  const r = await toKeeper(env, userId, '/study/state');
  return r?.ok ? (await r.json()) as StudyState : { next: null, running: false, last: null };
}
/** Keeps the keeper booked when it should be (opening the app). When it shouldn't be any more, the keeper finds that
 *  out itself at the next session and stops, so people without it never cost a request here. */
export async function syncStudy(env: Env, db: Db, u: { id: string; role: string; aiAccess?: unknown; knowledge?: unknown }): Promise<void> {
  const a = await studyAccessFor(db, u);
  if (a.available && cleanKnowledgePrefs(u.knowledge).study.on) await armStudy(env, u.id, true);
}
export const userById = async (db: Db, id: string) => (await db.select().from(users).where(eq(users.id, id)).limit(1))[0];

/** A session on this account now, ignoring the hours and the idle wait (the admin's live check of their own account). */
export async function studyNow(env: Env, userId: string): Promise<{ ok: true } | { error: string }> {
  const r = await toKeeper(env, userId, '/study/now', { userId });
  if (!r) return { error: 'The study keeper couldn’t be reached.' };
  return (await r.json().catch(() => ({ error: 'The study keeper didn’t answer.' }))) as { ok: true } | { error: string };
}
