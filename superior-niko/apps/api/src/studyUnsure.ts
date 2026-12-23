// Questions Niko wasn't sure of (kn_unsure), kept only while the person has "Follow up on questions I wasn't sure of"
// on: just the question, at most 20, each for 14 days. The follow-up job (studyJobs.ts) looks at them again while the
// person is away; a row goes once it has been followed up.
import { looksSecret, STUDY_UNSURE_DAYS, STUDY_UNSURE_MAX, STUDY_UNSURE_RETRY_DAYS, STUDY_UNSURE_TRIES, unsureKey, type KnTarget, type StudyUnsureWhy } from '@niko/shared';
import type { Kdb } from './knowledge';

export interface UnsureRow { id: string; question: string; why: StudyUnsureWhy; skip: Pick<KnTarget, 'fileId' | 'piece' | 'heading'> | null; tries: number }

/** Keeps one question to look at again. The same question again only updates why (and the piece to skip). */
export async function noteUnsure(k: Kdb, account: string, question: string, why: StudyUnsureWhy, skip?: KnTarget | null): Promise<boolean> {
  const q = question.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
  const key = unsureKey(q);
  if (q.length < 6 || !key || looksSecret(q)) return false;
  const s = skip ? JSON.stringify({ fileId: skip.fileId, piece: skip.piece, heading: skip.heading }) : null;
  await k.q(`delete from kn_unsure where account_id = $1 and created_at < now() - interval '${STUDY_UNSURE_DAYS} days'`, [account]);
  const r = await k.q(`insert into kn_unsure (account_id, key, question, why, skip) values ($1, $2, $3, $4, $5::jsonb)
     on conflict (account_id, key) do update set why = excluded.why, skip = coalesce(excluded.skip, kn_unsure.skip), tries = 0, tried_at = null returning id`, [account, key, q, why, s]);
  // At most 20: the oldest go first.
  await k.q(`delete from kn_unsure where account_id = $1 and id in (select id from kn_unsure where account_id = $1 order by created_at desc offset ${STUDY_UNSURE_MAX})`, [account]);
  return r.length > 0;
}

/** The next question to look at: never tried first, then ones with nothing found a few days ago. It is marked tried
 *  before the work starts, so a problem never loops on it. */
export async function nextUnsure(k: Kdb, account: string): Promise<{ row: UnsureRow | null; more: boolean }> {
  await k.q(`delete from kn_unsure where account_id = $1 and (created_at < now() - interval '${STUDY_UNSURE_DAYS} days' or tries >= ${STUDY_UNSURE_TRIES})`, [account]);
  const due = `account_id = $1 and (tried_at is null or tried_at < now() - interval '${STUDY_UNSURE_RETRY_DAYS} days')`;
  const rows = await k.q<UnsureRow>(`select id, question, why, skip, tries from kn_unsure where ${due} order by tries, created_at limit 2`, [account]);
  const row = rows[0] ?? null;
  if (row) await k.q(`update kn_unsure set tries = tries + 1, tried_at = now() where id = $1 and account_id = $2`, [row.id, account]);
  return { row, more: rows.length > 1 };
}

/** Followed up (an answer is waiting in To check): the question goes. */
export async function doneUnsure(k: Kdb, account: string, id: string): Promise<void> {
  await k.q(`delete from kn_unsure where id = $1 and account_id = $2`, [id, account]);
}
