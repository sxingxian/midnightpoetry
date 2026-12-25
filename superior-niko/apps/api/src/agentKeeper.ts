// AgentKeeper: one Durable Object per person, running their background tasks ("plan a weekend in Seoul") one round at
// a time. Each round is one alarm: one brain call and the tools it asks for, so every round gets its own allowance of
// outside calls (50 on the Workers free plan) and its own time. No cron schedules are used. Tasks only read and draft,
// like answers: drafted replies wait on the task's card for the person's OK.
// The same keeper runs their learning-while-away sessions (studyKeeper.ts) and, on Superior Niko, the looks at their day
// for alerts (alertWatch.ts). A Durable Object has one alarm, so it is always set to whichever comes first.
import { eq } from 'drizzle-orm';
import { createDb, users } from '@niko/db';
import { aiAllowed, type Brief, type TaskInfo } from '@niko/shared';
import type { Env } from './env';
import { offFor } from './access';
import { act, type AgentMsg } from './brains';
import { runCalls } from './agent';
import { agentTools } from './agentTools';
import { usableFor } from './datasources';
import { movedOf, type KeptWatch } from './alertWatch';
import { armedState, shownState, studyStep, type KeptStudy } from './studyKeeper';

export const TASK_LIMITS = { rounds: 12, running: 2, kept: 10, resultChars: 3000, convoChars: 60_000, steps: 40 };
interface Task extends TaskInfo { userId: string; tz: number; brief: Brief; convo: AgentMsg[] }
export interface TaskStart { userId: string; title: string; system: string; question: string; goal: string; tz: number; brief: Brief }

const info = ({ id, title, status, steps, result, held, rounds, created, updated }: Task): TaskInfo => ({ id, title, status, steps, result, held, rounds, created, updated });
/** Old tool results are cut short so a long task's conversation stays small enough to keep. */
function trimConvo(convo: AgentMsg[]): AgentMsg[] {
  let size = convo.reduce((n, m) => n + m.content.length, 0);
  return convo.map((m, i) => {
    if (size <= TASK_LIMITS.convoChars || m.role !== 'tool' || i >= convo.length - 6 || m.content.length <= 600) return m;
    size -= m.content.length - 600;
    return { ...m, content: `${m.content.slice(0, 600)}… (cut short)` };
  });
}

/** One look for alerts. index.ts gives it at start-up, because it reads the day the way the app's routes do. */
let look: ((env: Env, w: KeptWatch, now: number) => Promise<KeptWatch | null>) | null = null;
export const setLook = (f: NonNullable<typeof look>) => { look = f; };

export class AgentKeeper {
  constructor(private readonly ctx: DurableObjectState, private readonly env: Env) {}

  private async all(): Promise<Task[]> {
    return [...(await this.ctx.storage.list<Task>({ prefix: 't:' })).values()].sort((a, b) => b.created - a.created);
  }

  /** Sets the one alarm to whichever comes first: a running task's next round, the next study step or the next look. */
  private async book(): Promise<void> {
    const study = await this.ctx.storage.get<KeptStudy>('study');
    const taskAt = (await this.all()).some((x) => x.status === 'running') ? Date.now() + 500 : Infinity;
    const at = Math.min(taskAt, study?.next ?? Infinity, (await this.ctx.storage.get<KeptWatch>('watch'))?.next ?? Infinity);
    if (Number.isFinite(at)) await this.ctx.storage.setAlarm(at); else await this.ctx.storage.deleteAlarm();
  }

  async fetch(req: Request): Promise<Response> {
    const path = new URL(req.url).pathname;
    const body = (await req.json().catch(() => ({}))) as Record<string, any>;
    if (path.startsWith('/study/')) return this.study(path, body);
    if (path.startsWith('/watch/')) return this.watch(path, body);
    const tasks = await this.all();
    if (path === '/list') return Response.json({ tasks: tasks.map(info) });
    if (path === '/start') {
      const s = body as TaskStart;
      if (tasks.filter((t) => t.status === 'running').length >= TASK_LIMITS.running) return Response.json({ error: `${TASK_LIMITS.running} tasks are already running. Stop one, or wait for it to finish.` }, { status: 429 });
      const now = Date.now(), id = crypto.randomUUID();
      const t: Task = {
        id, userId: s.userId, title: String(s.title).slice(0, 80), status: 'running', steps: [], held: [], rounds: 0, created: now, updated: now, tz: s.tz, brief: s.brief,
        convo: [{ role: 'system', content: s.system }, { role: 'user', content: `${s.question}\n\nWork on this as a task: ${s.goal}` }],
      };
      await this.ctx.storage.put(`t:${id}`, t);
      // Only the newest tasks are kept.
      for (const old of tasks.filter((x) => x.status !== 'running').slice(TASK_LIMITS.kept - 1)) await this.ctx.storage.delete(`t:${old.id}`);
      const at = await this.ctx.storage.getAlarm();
      if (!at || at > now + 200) await this.ctx.storage.setAlarm(now + 200);
      return Response.json({ task: info(t) });
    }
    const t = tasks.find((x) => x.id === body.id);
    if (!t) return Response.json({ error: 'That task isn’t here any more.' }, { status: 404 });
    if (path === '/stop' && t.status === 'running') { t.status = 'stopped'; t.updated = Date.now(); await this.ctx.storage.put(`t:${t.id}`, t); }
    if (path === '/dismiss') await this.ctx.storage.delete(`t:${t.id}`);
    return Response.json({ ok: true });
  }

  /** /study/arm books the next session, /study/off cancels them, /study/state says when the next one is. */
  private async study(path: string, body: Record<string, any>): Promise<Response> {
    const kept = await this.ctx.storage.get<KeptStudy>('study');
    if (path === '/study/state') return Response.json(shownState(kept));
    if (path === '/study/off') { await this.ctx.storage.delete('study'); await this.book(); return Response.json({ ok: true }); }
    if (path === '/study/arm' && typeof body.userId === 'string') {
      const next = await armedState(this.env, body.userId, kept, Date.now());
      if (next) await this.ctx.storage.put('study', next); else await this.ctx.storage.delete('study');
      await this.book();
      return Response.json(shownState(next ?? undefined));
    }
    // A session on the admin's own account now, for a live check (the route allows only that).
    if (path === '/study/now' && typeof body.userId === 'string') {
      const next = await armedState(this.env, body.userId, kept, Date.now());
      if (!next) return Response.json({ error: 'Learning while away isn’t on for this account.' }, { status: 409 });
      if (next.pass) return Response.json({ error: 'A session is running already.' }, { status: 409 });
      const now = Date.now();
      await this.ctx.storage.put('study', { ...next, trialAt: now, next: now });
      await this.book();
      return Response.json({ ok: true });
    }
    return Response.json({ error: 'Unknown.' }, { status: 404 });
  }

  /** /watch/arm looks again now (a device or a choice changed), /watch/moved says what an alert has said moved. */
  private async watch(path: string, body: Record<string, any>): Promise<Response> {
    const kept = await this.ctx.storage.get<KeptWatch>('watch');
    if (path === '/watch/moved') return Response.json({ moved: await movedOf(this.env, kept, Date.now()) });
    if (path !== '/watch/arm' || typeof body.userId !== 'string') return Response.json({ error: 'Unknown.' }, { status: 404 });
    await this.ctx.storage.put('watch', { ...kept, userId: body.userId, next: Date.now() + 1000 });
    await this.book();
    return Response.json({ ok: true });
  }

  async alarm(): Promise<void> {
    // The task that waited longest gets this round; the next alarm takes the next one.
    const t = (await this.all()).filter((x) => x.status === 'running').sort((a, b) => a.updated - b.updated)[0];
    if (t) {
      try { await this.round(t); } catch (e) {
        console.warn(`task ${t.id}: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
        t.status = 'failed'; t.result = 'This task stopped: none of your brains answered. Try again later.';
      }
      t.updated = Date.now();
      await this.ctx.storage.put(`t:${t.id}`, t);
    }
    // A study step that is due, on an alarm without a task round, so each alarm's 50 outside calls go to one of them.
    // Its own errors end the session; they never stop tasks.
    const w = t ? undefined : await this.ctx.storage.get<KeptWatch>('watch'), due = !!w && w.next <= Date.now();
    if (w && due) {
      const next = look ? await look(this.env, w, Date.now()).catch((e) => { console.warn(`alerts: ${String((e as Error)?.message ?? e).slice(0, 200)}`); return { ...w, next: Date.now() + 15 * 60_000 }; }) : null;
      // Changed while it was looking: the newer booking stays, with what was just learned.
      const newer = await this.ctx.storage.get<KeptWatch>('watch');
      if (next) await this.ctx.storage.put('watch', newer && newer.next !== w.next ? { ...next, next: newer.next } : next); else if (!newer || newer.next === w.next) await this.ctx.storage.delete('watch');
    }
    const s = t || due ? undefined : await this.ctx.storage.get<KeptStudy>('study');
    if (s?.next && s.next <= Date.now()) {
      const next = await studyStep(this.env, s, Date.now()).catch((e) => { console.warn(`study step: ${String((e as Error)?.message ?? e).slice(0, 200)}`); return { ...s, next: Date.now() + 3600_000 }; });
      if (next) await this.ctx.storage.put('study', next); else await this.ctx.storage.delete('study');
    }
    await this.book();
  }

  private async round(t: Task) {
    const db = createDb(this.env.DATABASE_URL);
    const [u] = await db.select().from(users).where(eq(users.id, t.userId)).limit(1);
    const off = u ? await offFor(db, u) : [];
    if (!u || u.status !== 'active' || !aiAllowed(off, 'ag:agent') || !aiAllowed(off, 'ag:tasks')) { t.status = 'stopped'; t.result = 'This task stopped because tasks are no longer on for this account.'; return; }
    const ds = await usableFor(db, u).catch(() => ({ sources: [], calls: 0 }));
    const tools = agentTools({
      env: this.env, db, userId: u.id, brief: t.brief, tz: t.tz,
      ...(ds.sources.length ? { data: { sources: ds.sources, calls: ds.calls, onUsed: () => {} } } : {}),
      ...((u.permissions as { draft?: boolean } | null)?.draft !== false ? { drafts: { onHeld: (h) => { if (t.held.length < 2) t.held.push(h); } } } : {}),
    });
    const last = t.rounds >= TASK_LIMITS.rounds - 1;
    if (last) t.convo.push({ role: 'user', content: 'Finish now: give the whole result from what you found. Do not call any more tools.' });
    const r = await act(this.env, db, u, t.convo, off, tools.map(({ name, description, parameters }) => ({ name, description, parameters })), { deep: true });
    t.rounds++;
    if (!r.calls.length || last) { t.status = 'done'; t.result = (r.text || 'I couldn’t finish this task.').slice(0, 8000); return; }
    t.convo = trimConvo([...t.convo, ...await runCalls(r.text, r.calls, tools, (label) => { t.steps = [...t.steps, label].slice(-TASK_LIMITS.steps); }, TASK_LIMITS.resultChars)]);
  }
}
