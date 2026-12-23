// What each person likes and likes to do (kn_interests): followed when they say so ("I love trail running") or add it
// by hand; noticed from the one topic word each answer gives its question (only the word, never the question), and
// suggested once seen on 3 different days. Sensitive topics are never noticed. Muted topics get no finds; "More like
// this" and "Not interested" move a topic's weight.
import {
  cleanTopic, interestKey, sensitiveTopic, STUDY_INTEREST_DAYS, STUDY_INTEREST_FADE_DAYS, STUDY_INTERESTS_MAX,
  type StudyInterest, type StudyInterestState,
} from '@niko/shared';
import { KnError, type Kdb } from './knowledge';

type Row = { id: string; topic: string; state: string; how: StudyInterest['how']; weight: number; days: string[]; created_at: string | Date; updated_at: string | Date };
const DAY = 86_400_000;
const shown = (r: Row): StudyInterest => ({
  id: r.id, topic: r.topic, state: r.state as StudyInterestState, how: r.how, since: new Date(r.created_at).toISOString(),
  ...(r.state === 'suggested' ? { fadesIn: Math.max(0, STUDY_INTEREST_FADE_DAYS - Math.floor((Date.now() - new Date(r.updated_at).getTime()) / DAY)) } : {}),
});

/** Suggestions nobody followed, and topics counted but never suggested, go after 60 days. */
async function fade(k: Kdb, account: string) {
  await k.q(`delete from kn_interests where account_id = $1 and state in ('suggested', 'seen') and updated_at < now() - interval '${STUDY_INTEREST_FADE_DAYS} days'`, [account]);
}
export async function listInterests(k: Kdb, account: string): Promise<StudyInterest[]> {
  await fade(k, account);
  const rows = await k.q<Row>(`select id, topic, state, how, weight, days, created_at, updated_at from kn_interests where account_id = $1 and state <> 'seen' order by state = 'suggested' desc, weight desc, created_at limit ${STUDY_INTERESTS_MAX}`, [account]);
  return rows.map(shown);
}
/** The topics to look for finds on, most liked first. */
export async function followed(k: Kdb, account: string): Promise<{ topic: string; weight: number }[]> {
  return k.q<{ topic: string; weight: number }>(`select topic, weight from kn_interests where account_id = $1 and state = 'follow' order by weight desc, updated_at desc limit 10`, [account]);
}

/** Followed: told in their own words or added by hand (sensitive topics only by hand). */
export async function addInterest(k: Kdb, account: string, raw: unknown, how: 'told' | 'added'): Promise<StudyInterest> {
  const topic = cleanTopic(raw);
  if (!topic) throw new KnError('Give a topic in a few words, like “trail running”.');
  if (how === 'told' && sensitiveTopic(topic)) throw new KnError('Not picked up on its own. Add it by hand if you like.');
  const [n] = await k.q<{ n: number }>(`select count(*)::int as n from kn_interests where account_id = $1 and state <> 'seen'`, [account]);
  const key = interestKey(topic);
  const [was] = await k.q<{ state: string }>(`select state from kn_interests where account_id = $1 and key = $2`, [account, key]);
  if (!was && (n?.n ?? 0) >= STUDY_INTERESTS_MAX) throw new KnError(`You can follow up to ${STUDY_INTERESTS_MAX} topics. Remove one first.`);
  // Told again after muting it: they said it themselves, so it's followed again.
  const [r] = await k.q<Row>(`insert into kn_interests (account_id, key, topic, state, how) values ($1, $2, $3, 'follow', $4)
     on conflict (account_id, key) do update set state = 'follow', how = case when kn_interests.how = 'noticed' then excluded.how else kn_interests.how end, updated_at = now()
     returning id, topic, state, how, weight, days, created_at, updated_at`, [account, key, topic, how]);
  return shown(r!);
}

/** One topic word from an answer, on a day of the person's own: a third different day makes it a suggestion. */
export async function noticeTopic(k: Kdb, account: string, raw: string, day: string): Promise<boolean> {
  const topic = cleanTopic(raw);
  if (!topic || sensitiveTopic(topic) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const key = interestKey(topic);
  const [r] = await k.q<{ id: string; state: string; days: string[] }>(`insert into kn_interests (account_id, key, topic, state, how, days) values ($1, $2, $3, 'seen', 'noticed', array[$4])
     on conflict (account_id, key) do update set days = case when $4 = any(kn_interests.days) then kn_interests.days else (array[$4] || kn_interests.days)[1:10] end,
       updated_at = case when kn_interests.state in ('seen', 'suggested') then now() else kn_interests.updated_at end
     returning id, state, days`, [account, key, topic, day]);
  if (r && r.state === 'seen' && new Set(r.days).size >= STUDY_INTEREST_DAYS) {
    const [n] = await k.q<{ n: number }>(`select count(*)::int as n from kn_interests where account_id = $1 and state <> 'seen'`, [account]);
    if ((n?.n ?? 0) >= STUDY_INTERESTS_MAX) return false;
    await k.q(`update kn_interests set state = 'suggested', updated_at = now() where id = $1 and account_id = $2`, [r.id, account]);
    return true;
  }
  return false;
}

/** Follow, mute, or (for a suggestion) no thanks. */
export async function setInterest(k: Kdb, account: string, id: string, state: unknown): Promise<StudyInterest> {
  if (!/^[0-9a-f-]{36}$/.test(id) || (state !== 'follow' && state !== 'muted')) throw new KnError('Follow or mute.');
  const [r] = await k.q<Row>(`update kn_interests set state = $3, updated_at = now() where id = $1 and account_id = $2 and state <> 'seen' returning id, topic, state, how, weight, days, created_at, updated_at`, [id, account, state]);
  if (!r) throw new KnError('That topic isn’t here any more.', 404);
  return shown(r);
}
/** Removed (or "No thanks" to a suggestion): gone, and a noticed one is kept muted so it isn't suggested again. */
export async function removeInterest(k: Kdb, account: string, id: string): Promise<void> {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new KnError('That topic isn’t here any more.', 404);
  const [r] = await k.q<{ how: string }>(`select how from kn_interests where id = $1 and account_id = $2`, [id, account]);
  if (!r) return;
  if (r.how === 'noticed') await k.q(`update kn_interests set state = 'muted', updated_at = now() where id = $1 and account_id = $2`, [id, account]);
  else await k.q(`delete from kn_interests where id = $1 and account_id = $2`, [id, account]);
}
/** "More like this" (+0.5, at most 3) or "Not interested" (−0.5, at least 0.2) on a topic. */
export async function weighTopic(k: Kdb, account: string, topic: string, up: boolean): Promise<void> {
  const key = interestKey(topic);
  await k.q(`update kn_interests set weight = ${up ? 'least(3, weight + 0.5)' : 'greatest(0.2, weight - 0.5)'}, updated_at = now() where account_id = $1 and key = $2`, [account, key]);
}
