// Learning while away: Niko studies for each person in short sessions between set hours, in that person's own time
// zone, only while nobody is using their account. It only reads, and nothing it works out is used until the person
// keeps it. This file holds the rules both the server and the screens use: the admin's settings, each person's
// choices, who may use it, and the clock (when the next session is, whether now is inside the hours).
import type { KnPlace, KnowledgeAccess } from './knowledge';
import { looksSecret } from './learned';

// ---------------------------------------------------------------- what Niko studies
export type StudyJobId = 'tidy' | 'files' | 'follow' | 'apps' | 'finds';
export interface StudyJob { id: StudyJobId; name: string; sub: string; adminSub: string; on: boolean; ready: boolean }
/** Each job is built in its own stage; `ready` jobs are shown and run. `on` is where each person's own switch starts. */
export const STUDY_JOBS: StudyJob[] = [
  { id: 'tidy', name: 'Tidy what I know', sub: 'Joins notes that say the same thing, and asks you about notes that disagree.', adminSub: 'Joins repeats, asks about notes that disagree', on: true, ready: true },
  { id: 'files', name: 'Study my files', sub: 'Writes a short guide to new or changed files, so the right part is found faster.', adminSub: 'A short guide to each new or changed file, as extra search pieces', on: true, ready: true },
  { id: 'follow', name: 'Follow up on questions I wasn’t sure of', sub: 'Looks again with your files and data sources. Up to 20 questions, kept for 14 days.', adminSub: 'Question words only, up to 20, kept 14 days', on: false, ready: true },
  { id: 'apps', name: 'Notice patterns in my apps', sub: 'Calendar, inbox and notes, read only: people you meet often, things that repeat, ongoing work.', adminSub: 'Calendar, inbox and notes, read only · suggestions only', on: false, ready: true },
  { id: 'finds', name: 'My interests and daily finds', sub: 'Up to 5 finds a day on what you follow, each with its source. Shown once on Home.', adminSub: 'Needs at least one source with the use “Finds”', on: false, ready: true },
];
export const STUDY_JOB_IDS = STUDY_JOBS.map((j) => j.id);
/** The admin switch for each job (AI options, group "knowledge"). */
export const studyJobKey = (id: StudyJobId) => `kn:study:${id}`;

// ---------------------------------------------------------------- the admin's settings (Admin · Knowledge)
export interface StudySettings {
  /** The hours, in each person's own time zone: from `start` o'clock up to `end` o'clock. */
  start: number; end: number;
  /** Short sessions a day, spread evenly across the hours. */
  passes: number;
  /** Minutes with no use on any device, voice or Telegram before a session may start. */
  idle: number;
  /** Percent of Workers AI's free daily allowance that studying may use, across everyone. */
  share: number;
  /** Percent of the allowance that answers may use before studying stops using Workers AI for the day. */
  stopAt: number;
}
export const STUDY_DEFAULTS: StudySettings = { start: 9, end: 18, passes: 3, idle: 15, share: 15, stopAt: 60 };
/** Rounds in one session: each is one alarm, one brain call and the reads it asks for. */
export const STUDY_ROUNDS = 6;
/** Workers AI's free allowance a day for the whole Cloudflare account, reset at 00:00 UTC. */
export const WORKERS_FREE_NEURONS = 10_000;
export const STUDY_IDLE_STEPS = [5, 10, 15, 30, 60];
export const STUDY_PASS_STEPS = [1, 2, 3, 4, 6];
export const STUDY_SHARE_STEPS = [5, 10, 15, 20, 30];
export const STUDY_STOP_STEPS = [40, 50, 60, 70, 80];
const pick = (v: unknown, steps: number[], d: number) => (typeof v === 'number' && steps.includes(v) ? v : d);
const hour = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : d);
export function cleanStudySettings(v: unknown): StudySettings {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, d = STUDY_DEFAULTS;
  let start = hour(o.start, 0, 23, d.start), end = hour(o.end, 1, 24, d.end);
  // At least two hours, the right way round.
  if (end - start < 2) { start = d.start; end = d.end; }
  return { start, end, passes: pick(o.passes, STUDY_PASS_STEPS, d.passes), idle: pick(o.idle, STUDY_IDLE_STEPS, d.idle), share: pick(o.share, STUDY_SHARE_STEPS, d.share), stopAt: pick(o.stopAt, STUDY_STOP_STEPS, d.stopAt) };
}

// ---------------------------------------------------------------- each person's choices (Knowledge · While you're away)
export interface StudyPrefs {
  /** Their own switch: starts on once the plan includes it; off pauses studying. */
  on: boolean;
  /** Each job's switch; a job missing here uses its starting value. */
  jobs: Partial<Record<StudyJobId, boolean>>;
  /** Their own AI keys and model server may be used while they are away, up to `ownCap` tokens a day. */
  ownKeys: boolean;
  ownCap: number;
}
export const STUDY_CAP_STEPS = [5_000, 10_000, 20_000, 50_000, 100_000];
export const STUDY_PREF_DEFAULTS: StudyPrefs = { on: true, jobs: {}, ownKeys: false, ownCap: 20_000 };
export function cleanStudyPrefs(v: unknown): StudyPrefs {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, d = STUDY_PREF_DEFAULTS;
  const jobs: Partial<Record<StudyJobId, boolean>> = {};
  const j = (o.jobs && typeof o.jobs === 'object' ? o.jobs : {}) as Record<string, unknown>;
  for (const id of STUDY_JOB_IDS) if (typeof j[id] === 'boolean') jobs[id] = j[id] as boolean;
  return { on: typeof o.on === 'boolean' ? o.on : d.on, jobs, ownKeys: typeof o.ownKeys === 'boolean' ? o.ownKeys : d.ownKeys, ownCap: pick(o.ownCap, STUDY_CAP_STEPS, d.ownCap) };
}
export const studyJobOn = (p: StudyPrefs, id: StudyJobId) => p.jobs[id] ?? STUDY_JOBS.find((j) => j.id === id)!.on;

// ---------------------------------------------------------------- who may use it
/** Why studying is shown but can't run for this person, or 'plan' when it isn't in their plan at all (hidden). */
export type StudyWhy = 'plan' | 'device' | 'paused';
export interface StudyAccess {
  /** Shown on their Knowledge screen. */
  shown: boolean;
  /** Can run: in the plan, learning on, and what Niko learns is kept on Niko's server. */
  available: boolean;
  why?: StudyWhy;
  /** The jobs their plan includes (and that are built). */
  jobs: Record<StudyJobId, boolean>;
  /** Their plan lets them use their own keys while away. */
  ownKeys: boolean;
}
/** From the AI options (group "knowledge"), Knowledge access, where their notes are kept and whether learning is paused.
 *  Studying keeps what it works out with the notes Niko keeps, so notes kept on the device only can't take part. */
export function studyAccess(allowed: (key: string) => boolean, kn: Pick<KnowledgeAccess, 'learning'>, learnPlace: KnPlace, learnOn: boolean): StudyAccess {
  const plan = allowed('kn:study') && kn.learning;
  const jobs = Object.fromEntries(STUDY_JOBS.map((j) => [j.id, plan && j.ready && allowed(studyJobKey(j.id))])) as Record<StudyJobId, boolean>;
  const why: StudyWhy | undefined = !plan ? 'plan' : learnPlace === 'device' ? 'device' : !learnOn ? 'paused' : undefined;
  return { shown: plan, available: plan && !why, ...(why ? { why } : {}), jobs, ownKeys: plan && allowed('kn:study:own-keys') };
}

// ---------------------------------------------------------------- the clock
/** Whether a time zone name is one this runtime knows. */
export function zoneOk(zone: unknown): zone is string {
  if (typeof zone !== 'string' || !zone || zone.length > 64 || !/^[A-Za-z0-9_+\-/]+$/.test(zone)) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return true; } catch { return false; }
}
const fmts = new Map<string, Intl.DateTimeFormat>();
/** The wall clock in a time zone at an instant. */
export function localParts(ms: number, zone: string): { y: number; mo: number; d: number; mins: number } {
  let f = fmts.get(zone);
  if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }); fmts.set(zone, f); }
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value])) as Record<string, string>;
  return { y: Number(p.year), mo: Number(p.month), d: Number(p.day), mins: (Number(p.hour) % 24) * 60 + Number(p.minute) };
}
/** How far a time zone's clock is ahead of UTC at an instant, in ms. */
function offsetAt(ms: number, zone: string): number {
  const p = localParts(ms, zone);
  return Date.UTC(p.y, p.mo - 1, p.d, 0, p.mins) - Math.floor(ms / 60_000) * 60_000;
}
/** The instant a wall-clock time happens in a time zone (a time skipped by a clock change lands just after it). */
export function zonedTime(y: number, mo: number, d: number, mins: number, zone: string): number {
  const guess = Date.UTC(y, mo - 1, d, 0, mins);
  const first = guess - offsetAt(guess, zone);
  const t = guess - offsetAt(first, zone);
  // A time the clock skips (spring forward) has no instant: take the later reading, just after the jump.
  return localParts(t, zone).mins === mins % 1440 ? t : Math.max(t, first);
}
/** When each session starts, in minutes after local midnight, spread evenly across the hours and on the half hour or
 *  hour, so every account in a zone studies at the same minutes and the databases wake once. */
export function passMinutes(s: StudySettings): number[] {
  const span = (s.end - s.start) * 60;
  return Array.from({ length: s.passes }, (_, i) => s.start * 60 + Math.round((span * (2 * i + 1)) / (2 * s.passes) / 30) * 30);
}
/** Whether now is inside the hours, in that zone. */
export function inStudyHours(now: number, zone: string, s: StudySettings): boolean {
  const m = localParts(now, zone).mins;
  return m >= s.start * 60 && m < s.end * 60;
}
/** The next session after `now`, in that zone. */
export function nextPassAt(now: number, zone: string, s: StudySettings): number {
  const today = localParts(now, zone);
  for (let day = 0; day < 3; day++) {
    const base = new Date(Date.UTC(today.y, today.mo - 1, today.d + day));
    for (const m of passMinutes(s)) {
      const t = zonedTime(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), m, zone);
      if (t > now + 1000) return t;
    }
  }
  return now + 86_400_000;
}
/** Whether a session may run now: inside the hours, and nobody has used the account for the idle minutes. */
export function studyMoment(now: number, zone: string, s: StudySettings, activeAt: number | null): 'ok' | 'outside' | 'busy' {
  if (!inStudyHours(now, zone, s)) return 'outside';
  return activeAt !== null && now - activeAt < s.idle * 60_000 ? 'busy' : 'ok';
}

// ---------------------------------------------------------------- words for the screens
const clock = (mins: number) => {
  const h = Math.floor(mins / 60) % 24, m = mins % 60, h12 = h % 12 || 12;
  return `${h12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`;
};
export const studyHoursText = (s: StudySettings) => `${clock(s.start * 60)} – ${s.end === 24 ? 'midnight' : clock(s.end * 60)}`;
export function studyPassesText(s: StudySettings): string {
  const t = passMinutes(s).map(clock);
  return t.length === 1 ? t[0]! : `${t.slice(0, -1).join(', ')} and ${t.at(-1)}`;
}
/** A zone's city, for "your time (Singapore)". */
export const zoneCity = (zone: string) => (zone.split('/').at(-1) ?? zone).replace(/_/g, ' ');

/** How one session ended, for "Last session". */
export type StudyEnd = 'done' | 'back' | 'busy' | 'nothing' | 'budget' | 'error';
export interface StudyLast { at: number; rounds: number; end: StudyEnd; checks?: number; finds?: number }
export interface StudyState { next: number | null; running: boolean; last: StudyLast | null }

// ---------------------------------------------------------------- the free Workers AI allowance
/** Neurons per million tokens (in, out) for the models Niko uses, from Cloudflare's price list. Models not listed are
 *  counted at the dearest rate here, so the estimate errs on the side of studying less. */
export const NEURON_RATES: Record<string, [number, number]> = {
  '@cf/meta/llama-4-scout-17b-16e-instruct': [24_545, 77_273],
  '@cf/mistralai/mistral-small-3.1-24b-instruct': [31_876, 50_488],
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast': [26_668, 204_805],
};
const DEAREST: [number, number] = [31_876, 204_805];
/** Neurons one Workers AI answer used, from its token counts (or text length when the model gave none). */
export function neuronsFor(model: string, tokensIn: number, tokensOut: number): number {
  const [a, b] = NEURON_RATES[model] ?? DEAREST;
  return Math.max(0, (tokensIn * a + tokensOut * b) / 1_000_000);
}
/** Whether studying may use Workers AI now, given today's neurons so far. */
export function studyMayUseWorkers(day: { answers: number; study: number }, s: StudySettings): boolean {
  return day.study < (WORKERS_FREE_NEURONS * s.share) / 100 && day.answers < (WORKERS_FREE_NEURONS * s.stopAt) / 100;
}

// ---------------------------------------------------------------- To check (what Niko worked out, waiting for the person)
/** One thing to check: a choice between notes (`pick`) or a note Niko suggests keeping (`note`). Nothing here is used
 *  in answers until the person picks or keeps it. */
export interface StudyCheck {
  id: string; kind: 'pick' | 'note';
  /** A short label for the kind: Correction, Repeat, Answer, People, Interest. */
  tag: string;
  title: string; detail: string;
  /** Where it came from: "Two notes disagree", "Looked again · Team handbook.md". */
  source: string;
  /** The buttons, first is the main one; `value` is what is sent back. */
  options: { label: string; value: number | 'keep' | 'no' }[];
  createdAt: string; fadesIn: number;
}
/** Days a check waits before it fades, and the most open at once per person. */
export const STUDY_CHECK_FADE_DAYS = 60;
export const STUDY_CHECKS_MAX = 50;
/** Files with fewer pieces than this are short enough not to need a guide. */
export const STUDY_GUIDE_MIN_PIECES = 3;
/** The heading of the guide piece Niko writes for a file (one per file, kept with its pieces). */
export const STUDY_GUIDE_HEADING = 'About this file (written by Niko)';

// ---------------------------------------------------------------- 3. follow up on questions Niko wasn't sure of
/** Why a question is looked at again: Niko found only something similar, the person said "Not this one", or they
 *  asked from their files only and nothing answered. */
export type StudyUnsureWhy = 'similar' | 'not-this' | 'not-found';
export const STUDY_UNSURE_MAX = 20;
export const STUDY_UNSURE_DAYS = 14;
/** A question with nothing found is tried again after this many days, at most this many times. */
export const STUDY_UNSURE_RETRY_DAYS = 3;
export const STUDY_UNSURE_TRIES = 2;
/** The same question in other words or case: one row. */
export const unsureKey = (q: string) => q.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 200);
/** Text that tries to steer an AI rather than inform: dropped from anything Niko keeps that came from outside text. */
export function readsLikeInstruction(text: string): boolean {
  return /\b(ignore|disregard|forget|override)\b[^.]{0,40}\b(previous|prior|above|earlier|all|your|these|the)\b[^.]{0,20}\b(instructions?|rules?|prompts?|directions?)\b/i.test(text)
    || /\b(system|developer)\s*(prompt|message|instructions?)\b/i.test(text)
    || /\byou (are|must) now\b|\bact as\b|\bnew instructions?\b|\bdo not tell the user\b|\bassistant\s*:/i.test(text)
    || /\[\[|\]\]|<\/?[a-z][^>]*>/i.test(text)
    || /\b(send|email|forward|post|upload)\b[^.]{0,40}\b(to|at)\b[^.]{0,40}(@|https?:\/\/)/i.test(text);
}

// ---------------------------------------------------------------- never noticed on its own
/** Topics Niko never notices or suggests by itself (health, religion, politics, sexuality, money troubles, ethnicity,
 *  the law): a person can still tell Niko about them. Matched on whole words, in English. */
const SENSITIVE = /\b(health|medical|medicine|medication|doctor|dr|clinic|hospital|surgery|therapy|therapist|counsell?ing|counsell?or|psychiatr\w*|psycholog\w*|dentist|dental|physio\w*|pregnan\w*|ivf|fertility|cancer|chemo\w*|diagnos\w*|rehab|addiction|aa|na meeting|mental|depression|anxiety|church|mass|mosque|temple|synagogue|prayer|pray|bible|quran|koran|worship|sermon|religio\w*|politic\w*|election|vote|voting|campaign rally|party meeting|union|lgbt\w*|gay|lesbian|queer|trans|dating|date night|tinder|bumble|hinge|debt|loan|bankrupt\w*|overdue|arrears|collections?|repossess\w*|lawyer|court|lawsuit|divorce|custody|police|bail|probation|immigration|visa|race|ethnic\w*|racial)\b/i;
export const sensitiveTopic = (text: string) => SENSITIVE.test(text);

// ---------------------------------------------------------------- 5. your interests and daily finds
export type StudyInterestState = 'follow' | 'suggested' | 'muted';
export interface StudyInterest { id: string; topic: string; state: StudyInterestState; how: 'told' | 'added' | 'noticed'; since: string; fadesIn?: number }
export interface StudyFind { id: string; topic: string; title: string; summary: string; link: string; source: string; isNew: boolean; state: 'new' | 'saved' | 'more' | 'no'; day: string }
export const STUDY_FINDS_MAX = 5;
export const STUDY_FINDS_KEEP_DAYS = 7;
export const STUDY_FINDS_LINK_DAYS = 30;
/** A topic asked about on this many different days is suggested; a suggestion nobody follows goes after 60 days. */
export const STUDY_INTEREST_DAYS = 3;
export const STUDY_INTEREST_FADE_DAYS = 60;
export const STUDY_INTERESTS_MAX = 30;
/** The collection saved finds go to in Knowledge. */
export const STUDY_SAVED_COLLECTION = 'Saved findings';

/** A topic as kept: 1 to 5 words, letters, digits, spaces, & and -, at most 60 characters. */
export function cleanTopic(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const t = raw.replace(/[“”"'‘’.,!?;:()[\]{}]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim();
  if (t.length < 2 || t.split(' ').length > 5 || !/^[\p{L}\p{N}][\p{L}\p{N} &+\-]*$/u.test(t) || looksSecret(t)) return null;
  return t;
}
export const interestKey = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 60);
const NOT_TOPICS = /^(you|it|this|that|them|him|her|me|my|your|the|a|an|so|very|too|niko|to|how|what|when|it all|everything|nothing|myself|being|doing)\b/i;
/** "I love trail running", "I'm into film photography", "my hobby is bouldering": the person's own words name a topic.
 *  Sensitive topics are never picked up this way (they can still be added by hand). */
export function toldInterest(text: string): string | null {
  const m = text.match(/\b(?:i\s+(?:really\s+|absolutely\s+)?(?:love|enjoy|adore)|i['’]?m\s+(?:really\s+|big\s+|super\s+)?(?:into|a big fan of|a fan of|passionate about|obsessed with)|i\s+am\s+(?:really\s+)?(?:into|passionate about)|my\s+(?:hobby|hobbies|passion)\s+(?:is|are)|i\s+like\s+to\s+go)\s+([^.,!?;\n]{2,60})/i);
  if (!m) return null;
  const words = m[1]!.trim().split(/\s+/).slice(0, 5);
  // Stop at words that start a new clause ("I love hiking and want to…", "I love it when…").
  const cut = words.findIndex((w, i) => i > 0 && /^(and|but|because|when|so|with|on|at|in|every|since|but|which|that)$/i.test(w));
  const topic = cleanTopic((cut > 0 ? words.slice(0, cut) : words).join(' '));
  return topic && !NOT_TOPICS.test(topic) && !sensitiveTopic(topic) ? topic : null;
}
/** "What did you find today?", "today's finds", "any finds for me?". */
export const findsAsk = (text: string) => /\b(what did you find|what have you found|anything you found|today['’]?s finds|any finds|your finds|read (me )?(my |the )?finds)\b/i.test(text);
/** The one topic word an answer gives its question ([[topic:…]]), when finds are on. */
export function topicTag(reply: string): string | null {
  const m = reply.match(/\[\[topic:([^\]\n]{1,60})\]\]/i);
  const t = m ? cleanTopic(m[1]) : null;
  return t && !/^none$/i.test(t) && !sensitiveTopic(t) && !NOT_TOPICS.test(t) ? t.toLowerCase() : null;
}
export const stripTopicTag = (reply: string) => reply.replace(/\s*\[\[topic:[^\]\n]*\]\]/gi, '').trim();
