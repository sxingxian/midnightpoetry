// Learning while away, inside each person's AgentKeeper: one session at a time, one round per alarm. Before every round
// the keeper checks again that the person may still study, that it is inside their hours and that nobody is using the
// account. Coming back ends the session after the round in hand; the next one waits for the next session time.
import { eq } from 'drizzle-orm';
import { appSettings, createDb, users, type Db } from '@niko/db';
import { STUDY_RUNNERS, StudyOutOfAllowance, type StudyMemo, type StudyRound } from './studyJobs';
import { accessState, cleanKnowledgePrefs, cleanKnowledgeSettings, cleanPayments, nextPassAt, studyJobOn, studyMoment, STUDY_JOBS, STUDY_ROUNDS, type KnowledgePrefs, type StudyAccess, type StudyJobId, type StudyLast, type StudySettings, type StudyState } from '@niko/shared';
import type { Env } from './env';
import { studyAccessFor } from './study';

export interface KeptStudy {
  userId: string; zone: string; next: number | null;
  memo?: StudyMemo; own?: { day: string; tokens: number };
  pass?: { started: number; rounds: number; queue: StudyJobId[]; checks: number; finds: number; trial?: boolean };
  last?: StudyLast;
  /** The admin asked for a session on their own account now (a live check): it ignores the hours and the idle wait. */
  trialAt?: number;
}
/** Seconds between rounds of one session. */
const ROUND_GAP = 3000;
/** Without a time zone yet (the app sends it), look again in a few hours. */
const NO_ZONE_WAIT = 3 * 3600_000;

/** The state shown on Knowledge · While you're away. */
export const shownState = (s: KeptStudy | undefined): StudyState => ({ next: s?.next ?? null, running: !!s?.pass, last: s?.last ?? null });

/** Where the person stands: null when studying can't run for them any more (the keeper then forgets them). */
export type StudyLoad = { db: Db; user: typeof users.$inferSelect; access: StudyAccess; prefs: KnowledgePrefs; settings: StudySettings } | null;
/** One admin setting, read here directly so the keeper doesn't pull in Knowledge or payments code. */
const setting = async (db: Db, key: string) => (await db.select().from(appSettings).where(eq(appSettings.key, key)).limit(1).catch(() => []))[0]?.value;
async function load(env: Env, userId: string): Promise<StudyLoad> {
  const db = createDb(env.DATABASE_URL);
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  // A suspended account, or one whose time with Niko has ended, doesn't study.
  if (!user || user.status !== 'active' || !accessState(user, cleanPayments(await setting(db, 'payments')).graceDays).has) return null;
  const access = await studyAccessFor(db, user), prefs = cleanKnowledgePrefs(user.knowledge);
  if (!access.available || !prefs.study.on) return null;
  return { db, user, access, prefs, settings: cleanKnowledgeSettings(await setting(db, 'knowledge')).study };
}

/** Books the next session: a new booking, or a fresh one when the time zone changed. Null when it can't run. */
export async function armedState(env: Env, userId: string, kept: KeptStudy | undefined, now: number, loader = load): Promise<KeptStudy | null> {
  const w = await loader(env, userId);
  if (!w) return null;
  const zone = w.prefs.zone;
  if (kept && kept.zone === zone && (kept.pass || (kept.next && kept.next > now))) return kept;
  return { userId, zone, next: zone ? nextPassAt(now, zone, w.settings) : now + NO_ZONE_WAIT, ...(kept?.last ? { last: kept.last } : {}) };
}

/** One alarm's work: start a session, run one round, or end one. Returns the new state, or null to forget it. */
export async function studyStep(env: Env, s: KeptStudy, now: number, runners = STUDY_RUNNERS, loader = load): Promise<KeptStudy | null> {
  const w = await loader(env, s.userId);
  if (!w) return null;
  const zone = w.prefs.zone;
  if (!zone) return { ...s, zone, next: now + NO_ZONE_WAIT };
  // Reads `s` when called, so what a round remembered is kept.
  const end = (how: StudyLast['end'], p = s.pass): KeptStudy => ({ userId: s.userId, zone, next: nextPassAt(now, zone, w.settings),
    ...(s.memo ? { memo: s.memo } : {}), ...(s.own ? { own: s.own } : {}),
    last: { at: now, rounds: p?.rounds ?? 0, end: how, ...(p?.checks ? { checks: p.checks } : {}), ...(p?.finds ? { finds: p.finds } : {}) } });
  const moment = studyMoment(now, zone, w.settings, w.user.activeAt ? w.user.activeAt.getTime() : null);
  if (!s.pass) {
    const trial = !!s.trialAt;
    if (trial) s = { ...s, trialAt: undefined };
    if (!trial && moment === 'outside') return { ...s, zone, next: nextPassAt(now, zone, w.settings) };
    if (!trial && moment === 'busy') return end('busy');
    const queue = STUDY_JOBS.map((j) => j.id).filter((id) => w.access.jobs[id] && studyJobOn(w.prefs.study, id) && runners[id]);
    if (!queue.length) return end('nothing');
    s = { ...s, zone, pass: { started: now, rounds: 0, queue, checks: 0, finds: 0, ...(trial ? { trial: true } : {}) } };
  } else if (moment !== 'ok' && !s.pass.trial) return end('back');
  // A job switched off (by them or their plan) since the session started is dropped.
  const pass = { ...s.pass!, queue: s.pass!.queue.filter((id) => w.access.jobs[id] && studyJobOn(w.prefs.study, id) && runners[id]) };
  if (!pass.queue.length) return end('done', pass);
  const day = new Date(now).toISOString().slice(0, 10);
  const round: StudyRound = { env, db: w.db, user: w.user, prefs: w.prefs, access: w.access, settings: w.settings, now,
    memo: structuredClone(s.memo ?? {}), own: s.own?.day === day ? { ...s.own } : { day, tokens: 0 } };
  try {
    const r = await runners[pass.queue[0]!]!(round);
    pass.rounds++; pass.checks += r.checks ?? 0; pass.finds += r.finds ?? 0;
    if (!r.more) pass.queue = pass.queue.slice(1);
  } catch (e) {
    s = { ...s, memo: round.memo, own: round.own };
    if (e instanceof StudyOutOfAllowance) return end('budget', { ...pass, rounds: pass.rounds + 1 });
    console.warn(`study ${s.userId}: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
    return end('error', { ...pass, rounds: pass.rounds + 1 });
  }
  s = { ...s, memo: round.memo, own: round.own };
  if (!pass.queue.length || pass.rounds >= STUDY_ROUNDS) return end('done', pass);
  return { ...s, zone, pass, next: now + ROUND_GAP };
}
