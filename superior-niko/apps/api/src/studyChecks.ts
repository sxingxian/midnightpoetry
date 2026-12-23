// To check: what Niko worked out while the person was away, kept in the Knowledge database (kn_checks) until they pick
// or keep it. Nothing here is used in answers. A pick between notes deletes the notes not picked; keeping a suggested
// note saves it like any note, marked "Niko worked this out". Every query filters by the account (and row security).
import { looksSecret, STUDY_CHECK_FADE_DAYS, STUDY_CHECKS_MAX, type KnLearnedItem, type StudyCheck } from '@niko/shared';
import type { Env } from './env';
import { KnError, type Kdb } from './knowledge';
import { saveNote, type NewNote } from './learned';

type Row = { id: string; kind: 'pick' | 'note'; tag: string; title: string; detail: string; source: string; payload: unknown; created_at: string | Date };
/** A pick between notes: the notes' ids and labels, and what "neither" is called (Keep both, Both are right). */
export interface PickPayload { ids: string[]; labels: string[]; none: string }
/** A note to keep: the note as it would be saved. */
export interface NotePayload { note: Omit<NewNote, 'how'> }
const DAY = 86400_000;
const clean = (v: string, n: number) => v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

/** Checks nobody answered fade; answered ones are remembered for as long, so the same suggestion isn't made again. */
export async function fadeChecks(k: Kdb, account: string): Promise<void> {
  await k.q(`delete from kn_checks where account_id = $1 and updated_at < now() - interval '${STUDY_CHECK_FADE_DAYS} days'`, [account]);
}
export async function openChecks(k: Kdb, account: string): Promise<number> {
  const [r] = await k.q<{ n: number }>(`select count(*)::int as n from kn_checks where account_id = $1 and state = 'open'`, [account]);
  return r?.n ?? 0;
}

/** Adds one check unless the same one was made before (open, kept or said no to) or too many are waiting. */
export async function addCheck(k: Kdb, account: string, c: { kind: 'pick' | 'note'; key: string; tag: string; title: string; detail?: string; source?: string; payload: PickPayload | NotePayload }): Promise<boolean> {
  const title = clean(c.title, 400), detail = clean(c.detail ?? '', 600);
  if (!title || looksSecret(`${title} ${detail}`)) return false;
  if ((await openChecks(k, account)) >= STUDY_CHECKS_MAX) return false;
  const r = await k.q(`insert into kn_checks (account_id, kind, key, tag, title, detail, source, payload) values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
     on conflict (account_id, key) do nothing returning id`, [account, c.kind, c.key.slice(0, 200), clean(c.tag, 40), title, detail, clean(c.source ?? '', 200), JSON.stringify(c.payload)]);
  return r.length > 0;
}

const pickOf = (v: unknown): PickPayload | null => {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const ids = Array.isArray(o.ids) ? o.ids.filter((x): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/.test(x)) : [];
  const labels = Array.isArray(o.labels) ? o.labels.filter((x): x is string => typeof x === 'string') : [];
  return ids.length >= 2 && labels.length === ids.length ? { ids, labels, none: typeof o.none === 'string' ? o.none : 'Keep both' } : null;
};
const toCheck = (r: Row): StudyCheck => {
  const pick = r.kind === 'pick' ? pickOf(r.payload) : null;
  return {
    id: r.id, kind: r.kind, tag: r.tag, title: r.title, detail: r.detail, source: r.source,
    options: pick ? [...pick.labels.map((label, i) => ({ label, value: i })), { label: pick.none, value: 'no' as const }]
      : [{ label: r.tag === 'Interest' ? 'Follow' : 'Keep', value: 'keep' as const }, { label: r.tag === 'Interest' ? 'No thanks' : 'Not right', value: 'no' as const }],
    createdAt: new Date(r.created_at).toISOString(),
    fadesIn: Math.max(0, STUDY_CHECK_FADE_DAYS - Math.floor((Date.now() - new Date(r.created_at).getTime()) / DAY)),
  };
};
/** What is waiting, newest first. */
export async function listChecks(k: Kdb, account: string): Promise<StudyCheck[]> {
  await fadeChecks(k, account);
  return (await k.q<Row>(`select id, kind, tag, title, detail, source, payload, created_at from kn_checks where account_id = $1 and state = 'open' order by created_at desc limit ${STUDY_CHECKS_MAX}`, [account])).map(toCheck);
}

/** The person's answer. A pick keeps the chosen note and deletes the others; "neither" changes nothing. Keeping a note
 *  saves it. Returns what changed in What Niko learned (so its count and copy are kept up to date). */
export async function answerCheck(k: Kdb, env: Pick<Env, 'AI'>, account: string, id: string, value: unknown, how: { cloudflare: boolean }): Promise<{ changed: boolean; item?: KnLearnedItem }> {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new KnError('That isn’t waiting any more.', 404);
  const [r] = await k.q<Row>(`select id, kind, tag, title, detail, source, payload, created_at from kn_checks where id = $1 and account_id = $2 and state = 'open'`, [id, account]);
  if (!r) throw new KnError('That isn’t waiting any more.', 404);
  const done = (state: 'kept' | 'no') => k.q(`update kn_checks set state = $3, updated_at = now() where id = $1 and account_id = $2`, [id, account, state]);
  if (value === 'no') { await done('no'); return { changed: false }; }
  if (r.kind === 'pick') {
    const p = pickOf(r.payload);
    if (!p || typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value >= p.ids.length) throw new KnError('Pick one of the choices.');
    // The other notes go; any already gone are fine (they were forgotten meanwhile).
    const others = p.ids.filter((_, i) => i !== value);
    const gone = await k.q(`delete from kn_learned where account_id = $1 and id = any($2::uuid[]) returning id`, [account, others]);
    await done('kept');
    return { changed: gone.length > 0 };
  }
  if (value !== 'keep') throw new KnError('Keep it or say it’s not right.');
  const note = (r.payload as Partial<NotePayload>)?.note;
  if (!note) { await done('no'); return { changed: false }; }
  const item = await saveNote(k, env, account, { ...note, how: 'studied' }, how);
  await done('kept');
  return { changed: true, item };
}
