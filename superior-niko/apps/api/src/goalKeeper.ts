// A person's goals inside their AgentKeeper: kept encrypted, with the full record of every task beside them, and what the
// person does with them (yes to a plan, an answer, stop). What a goal does by itself is goals.ts.
import { createDb } from '@niko/db';
import { aiAllowed, GOAL_LIMITS, type GoalRecord } from '@niko/shared';
import { offFor } from './access';
import { answerBot, stopWork, userOf } from './bots';
import type { Env } from './env';
import { failed, goalInfo, goalRound, halt, heard, newGoal, type Goal, type Records } from './goals';
import { seal, unseal } from './lib/crypto';
import { AppProblem } from './look';

/** What is readable without the key: when it needs its next step, and a count to see a change made meanwhile. */
interface Row { id: string; due: number; n: number; created: number; s: string }
const DAY = 24 * 3600_000, no = (error: string, status = 409) => Response.json({ error }, { status });
const GONE = 'That goal isn’t here any more.';

export class Goals {
  constructor(private readonly store: DurableObjectStorage, private readonly env: Env) {}

  private rows = async () => [...(await this.store.list<Row>({ prefix: 'g:' })).values()].sort((a, b) => b.created - a.created);
  private open = (r: Row | undefined) => (r ? unseal<Goal>(this.env.ENCRYPTION_KEY, r.s).catch(() => null) : null);
  private async put(g: Goal): Promise<void> {
    const s = await seal(this.env.ENCRYPTION_KEY, g), n = ((await this.store.get<Row>(`g:${g.id}`))?.n ?? 0) + 1;
    const due = Math.min(g.stop || g.status === 'planning' || g.status === 'work' ? g.next : Infinity, g.tellAt ?? Infinity);
    await this.store.put(`g:${g.id}`, { id: g.id, due, n, created: g.created, s } satisfies Row);
  }
  private async drop(id: string): Promise<void> { for (const k of (await this.store.list({ prefix: `r:${id}:` })).keys()) await this.store.delete(k); await this.store.delete(`g:${id}`); }
  private records = (id: string): Records => ({
    put: async (step, no, r) => { await this.store.put(`r:${id}:${step}:${no}`, await seal(this.env.ENCRYPTION_KEY, r)); },
    get: async (step, no) => { const s = await this.store.get<string>(`r:${id}:${step}:${no}`); return s ? (await unseal<GoalRecord>(this.env.ENCRYPTION_KEY, s).catch(() => null)) ?? undefined : undefined; },
  });
  /** Tasks given to the bots in the last 24 hours, the way Zorix counts them. */
  async gave(more = 0): Promise<number> {
    const now = Date.now(), all = [...((await this.store.get<number[]>('gave')) ?? []).filter((t) => t > now - DAY), ...Array<number>(more).fill(now)];
    if (more) await this.store.put('gave', all);
    return all.length;
  }
  due = async (): Promise<number> => Math.min(...(await this.rows()).map((r) => r.due), Infinity);

  /** Everything at once: kept as stopped first, then told to Zorix, and again later if it didn't arrive. */
  async stop(only?: string): Promise<void> {
    const now = Date.now(), all = (await Promise.all((await this.rows()).filter((r) => !only || r.id === only).map(this.open))).filter((g): g is Goal => !!g && g.status !== 'done' && g.status !== 'stopped');
    for (const g of all) { g.stop = g.used > 0; halt(g, g.status === 'work' ? 'You stopped this.' : 'You said no to this plan. Nothing was started.', false, now); g.updated = now; g.next = now + 60_000; await this.put(g); }
    for (const g of all.filter((x) => x.stop)) if (await stopWork(this.env, createDb(this.env.DATABASE_URL), g.userId, g.id).catch(() => false)) { g.stop = false; await this.put(g); }
  }

  async fetch(path: string, body: Record<string, any>): Promise<Response> {
    const rows = await this.rows(), now = Date.now(), text = String(body.text ?? '').trim();
    const goals = async () => (await Promise.all(rows.map(this.open))).filter((g): g is Goal => !!g);
    if (path === '/goals/list') return Response.json({ goals: (await goals()).map(goalInfo), today: await this.gave() });
    if (path === '/goals/new') {
      const all = await goals();
      if (all.filter((g) => g.status === 'plan' || g.status === 'planning').length >= GOAL_LIMITS.waiting) return no(`${GOAL_LIMITS.waiting} plans already wait for your yes. Say yes or no to one of them first.`, 429);
      const g = newGoal(crypto.randomUUID(), String(body.userId), text.slice(0, GOAL_LIMITS.said), now);
      await this.put(g);
      for (const old of all.filter((x) => (x.status === 'done' || x.status === 'stopped') && !x.stop).slice(GOAL_LIMITS.kept - 1)) await this.drop(old.id);
      return Response.json({ goal: goalInfo(g) });
    }
    if (path === '/goals/stop' && !body.id) { await this.stop(); return Response.json({ ok: true }); }
    const row = rows.find((r) => r.id === body.id), g = await this.open(row);
    if (!g) return no(GONE, 404);
    if (path === '/goals/record') {
      const at = Number(body.step), tries = g.steps[at]?.tries ?? 0, rec = this.records(g.id);
      return Response.json({ tries: (await Promise.all(Array.from({ length: tries }, (_, i) => rec.get(at, i + 1)))).filter(Boolean) });
    }
    if (path === '/goals/stop') { await this.stop(g.id); return Response.json({ ok: true }); }
    if (path === '/goals/remove') { if (g.stop || (g.status !== 'done' && g.status !== 'stopped')) return no('Stop this goal first.'); await this.drop(g.id); return Response.json({ ok: true }); }
    if (path === '/goals/useful') { if (g.status !== 'done') return no('This goal isn’t done yet.'); g.useful = body.yes === true; }
    else if (path === '/goals/change') {
      if (g.status !== 'plan' || !text) return no('That plan isn’t waiting any more.');
      Object.assign(g, { status: 'planning', change: text.slice(0, 800), own: `${g.own}\n${text}`.slice(0, 6000), next: now, fails: 0 });
    } else if (path === '/goals/start') {
      if (g.status !== 'plan' || body.v !== g.v) return no('This plan has changed. Read it again first.');
      if ((await goals()).filter((x) => x.status === 'work').length >= GOAL_LIMITS.running) return no(`${GOAL_LIMITS.running} goals are running already. This one can start when one of them is done or stopped.`, 429);
      Object.assign(g, { status: 'work', started: now, next: now });
    } else if (path === '/goals/answer' || path === '/goals/use') {
      const use = path === '/goals/use', ask = g.ask, w = g.steps.find((s) => s.status === 'now')?.work;
      if (g.status !== 'work' || !ask || (use ? !ask.use : !text || ask.last)) return no('That question isn’t waiting any more.');
      if (ask.kind === 'bot' && w) try { await answerBot(this.env, createDb(this.env.DATABASE_URL), g.userId, w, text.slice(0, 1500)); } catch (e) { if (!(e instanceof AppProblem)) throw e; return no(e.message); }
      heard(g, use ? null : text.slice(0, ask.kind === 'bot' ? 1500 : 800), now);
    } else return no('Unknown.', 404);
    // Whatever was about to be said on Telegram, they have seen it.
    g.updated = now; g.tell = g.tellAt = undefined;
    // Stopped or moved on while this waited for Zorix: that stands.
    if ((await this.store.get<Row>(`g:${g.id}`))?.n !== row!.n) return no('This goal has just moved on. Look at it again.');
    await this.put(g);
    return Response.json({ goal: goalInfo(g) });
  }

  /** The goal that waited longest gets one step. False when none is due. `say` sends a message and gives back when to try again. */
  async round(say: (userId: string, what: string, updated: number) => Promise<number | undefined>): Promise<boolean> {
    const now = Date.now(), row = (await this.rows()).filter((r) => r.due <= now).sort((a, b) => a.due - b.due)[0];
    if (!row) return false;
    const g = await this.open(row);
    // Can't be read any more (another key): it would never end.
    if (!g) { await this.drop(row.id); return true; }
    const db = createDb(this.env.DATABASE_URL), used = g.used;
    try {
      const u = await userOf(db, g.userId);
      if (!u) { await this.drop(g.id); return true; }
      if (g.stop || g.status === 'planning' || g.status === 'work') {
        const off = await offFor(db, u);
        if (!g.stop && (u.status !== 'active' || !aiAllowed(off, 'ag:agent') || !aiAllowed(off, 'ag:tasks'))) { g.stop = g.used > 0; halt(g, 'This stopped because tasks are no longer on for this account.', false, now); }
        else if (g.next <= now) await goalRound(this.env, db, u, off, g, this.records(g.id), now);
      }
    } catch (e) { console.warn(`goal ${g.id}: ${String((e as Error)?.message ?? e).slice(0, 200)}`); failed(g, now); }
    if (g.tell && g.tellAt && g.tellAt <= now) { g.tellAt = await say(g.userId, g.tell, g.updated).catch(() => now + 5 * 60_000); if (!g.tellAt) g.tell = undefined; }
    if (g.used > used) await this.gave(g.used - used);
    // Stopped or answered by the person meanwhile: theirs stands. A task may have gone out just then, so Zorix hears the stop again.
    const newer = await this.store.get<Row>(`g:${g.id}`);
    if (newer?.n === row.n) await this.put(g);
    else { const n = await this.open(newer); if (n?.status === 'stopped' && g.used) { n.stop = true; n.used = g.used; n.next = now; await this.put(n); } }
    return true;
  }
}
