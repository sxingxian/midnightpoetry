// AgentKeeper: one Durable Object per person, running their background tasks ("plan a weekend in Seoul") one round at
// a time. Each round is one alarm: one brain call and the tools it asks for, so every round gets its own allowance of
// outside calls (50 on the Workers free plan) and its own time. No cron schedules are used. Tasks only read and draft,
// like answers: drafted replies wait on the task's card for the person's OK.
// The same keeper runs their learning-while-away sessions (studyKeeper.ts) and, on Superior Niko, the looks at their day
// for alerts (alertWatch.ts), and it holds what the conversation remembers (talk.ts). A Durable Object has one alarm, so it is always set to whichever comes first.
import { eq } from 'drizzle-orm';
import { createDb, users, type Db, type User } from '@niko/db';
import { aiAllowed, alertDay, cleanAlertPrefs, type Brief, type Permissions, type TaskInfo } from '@niko/shared';
import type { Env } from './env';
import { offFor } from './access';
import { act, type AgentMsg } from './brains';
import { runCalls } from './agent';
import { agentTools } from './agentTools';
import { usableFor } from './datasources';
import { movedOf, noticedOf, type KeptWatch } from './alertWatch';
import { answerBot, botStep, BOT_LIMITS, giveWork, stopWork, tellAway, userOf, zorixLink, type BotWork } from './bots';
import { Goals } from './goalKeeper';
import { AppProblem } from './look';
import { TalkKeeper } from './talk';
import { armedState, shownState, studyStep, type KeptStudy } from './studyKeeper';

export const TASK_LIMITS = { rounds: 12, running: 2, kept: 10, resultChars: 3000, convoChars: 60_000, steps: 40 };
interface Task extends Omit<TaskInfo, 'bots'> { bots?: BotWork; userId: string; tz: number; brief: Brief; convo: AgentMsg[] }
export interface TaskStart { userId: string; title: string; system: string; question: string; goal: string; tz: number; brief: Brief }

const info = ({ id, title, status, steps, result, held, rounds, created, updated, bots }: Task): TaskInfo => ({ id, title, status, steps, result, held, rounds, created, updated, ...(bots ? { bots: bots.asked && status === 'running' ? { ask: { bot: bots.asked.bot, question: bots.asked.question } } : {} } : {}) });
/** When a task needs its next step: its next round, or for the bots' tasks the next look, a stop to try again or a message to send. */
const dueAt = (t: Task): number => (!t.bots ? (t.status === 'running' ? 0 : Infinity) : Math.min(t.status === 'running' || t.bots.stop ? t.bots.next : Infinity, t.bots.tellAt ?? Infinity));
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
  private readonly goals: Goals;
  private readonly talk: TalkKeeper;
  constructor(private readonly ctx: DurableObjectState, private readonly env: Env) { this.goals = new Goals(ctx.storage, env); this.talk = new TalkKeeper(ctx.storage, env); }

  private async all(): Promise<Task[]> {
    return [...(await this.ctx.storage.list<Task>({ prefix: 't:' })).values()].sort((a, b) => b.created - a.created);
  }

  /** Sets the one alarm to whichever comes first: a running task's next round, the next study step or the next look. */
  private async book(): Promise<void> {
    const study = await this.ctx.storage.get<KeptStudy>('study');
    const taskAt = Math.max(Date.now() + 500, Math.min(...(await this.all()).map(dueAt), await this.goals.due(), await this.talk.due()));
    const at = Math.min(taskAt, study?.next ?? Infinity, (await this.ctx.storage.get<KeptWatch>('watch'))?.next ?? Infinity);
    if (Number.isFinite(at)) await this.ctx.storage.setAlarm(at); else await this.ctx.storage.deleteAlarm();
  }

  async fetch(req: Request): Promise<Response> {
    const path = new URL(req.url).pathname;
    const body = (await req.json().catch(() => ({}))) as Record<string, any>;
    if (path.startsWith('/study/')) return this.study(path, body);
    if (path.startsWith('/watch/')) return this.watch(path, body);
    if (path.startsWith('/talk/')) { const r = await this.talk.fetch(path, body); if (path !== '/talk/get') await this.book(); return r; }
    const tasks = await this.all();
    if (path.startsWith('/goals/')) {
      // "Stop everything" is for all the bots do for Niko, so single tasks too.
      if (path === '/goals/stop' && !body.id) for (const t of tasks) if (t.bots && t.status === 'running') await this.stopTask(t);
      const r = await this.goals.fetch(path, body);
      await this.book();
      return r;
    }
    if (path === '/bots/start') return this.startBots(body, tasks);
    if (path === '/list') return Response.json({ tasks: tasks.map(info) });
    if (path === '/start') {
      const s = body as TaskStart;
      if (tasks.filter((t) => t.status === 'running' && !t.bots).length >= TASK_LIMITS.running) return Response.json({ error: `${TASK_LIMITS.running} tasks are already running. Stop one, or wait for it to finish.` }, { status: 429 });
      const now = Date.now(), id = crypto.randomUUID();
      const t: Task = {
        id, userId: s.userId, title: String(s.title).slice(0, 80), status: 'running', steps: [], held: [], rounds: 0, created: now, updated: now, tz: s.tz, brief: s.brief,
        convo: [{ role: 'system', content: s.system }, { role: 'user', content: `${s.question}\n\nWork on this as a task: ${s.goal}` }],
      };
      await this.ctx.storage.put(`t:${id}`, t);
      await this.tidy(tasks);
      const at = await this.ctx.storage.getAlarm();
      if (!at || at > now + 200) await this.ctx.storage.setAlarm(now + 200);
      return Response.json({ task: info(t) });
    }
    const t = tasks.find((x) => x.id === body.id);
    if (!t) return Response.json({ error: 'That task isn’t here any more.' }, { status: 404 });
    if (t.bots && path === '/answer') {
      const text = String(body.text ?? '').trim().slice(0, 1500);
      if (t.status !== 'running' || !t.bots.asked || !text) return Response.json({ error: 'That question isn’t waiting any more.' }, { status: 409 });
      try { await answerBot(this.env, createDb(this.env.DATABASE_URL), t.userId, t.bots, text); } catch (e) { if (!(e instanceof AppProblem)) throw e; return Response.json({ error: e.message }, { status: 409 }); }
      t.steps = [...t.steps, `You answered ${t.bots.asked.bot}`]; t.bots.own += `\n${text}`; t.bots.asked = undefined; t.bots.next = Date.now() + 15_000; t.updated = Date.now();
      await this.ctx.storage.put(`t:${t.id}`, t); await this.book();
      return Response.json({ ok: true });
    }
    if ((path === '/stop' || path === '/dismiss') && t.status === 'running') { await this.stopTask(t); await this.book(); }
    if (path === '/dismiss' && !t.bots?.stop) await this.ctx.storage.delete(`t:${t.id}`);
    return Response.json({ ok: true });
  }

  /** Stopped here at once; Zorix is told now, and again by the alarm if that didn't arrive. */
  private async stopTask(t: Task): Promise<void> {
    t.status = 'stopped'; t.updated = Date.now();
    if (t.bots) { t.bots.stop = true; t.bots.tellAt = undefined; t.bots.next = Date.now() + 60_000; await this.ctx.storage.put(`t:${t.id}`, t); t.bots.stop = !(await stopWork(this.env, createDb(this.env.DATABASE_URL), t.userId, t.id).catch(() => false)); }
    await this.ctx.storage.put(`t:${t.id}`, t);
  }

  /** Only the newest tasks are kept; one whose stop hasn't reached Zorix waits for that. */
  private async tidy(tasks: Task[]): Promise<void> {
    for (const old of tasks.filter((x) => x.status !== 'running' && !x.bots?.stop).slice(TASK_LIMITS.kept - 1)) await this.ctx.storage.delete(`t:${old.id}`);
  }

  /** A task for the person's Zorix bots (bots.ts). Kept before it is given, so work never runs in Zorix without a task here to stop it. */
  private async startBots(body: Record<string, any>, tasks: Task[]): Promise<Response> {
    if (tasks.filter((t) => t.status === 'running' && t.bots).length >= BOT_LIMITS.running) return Response.json({ error: `Your bots already have ${BOT_LIMITS.running} tasks from me. Stop one, or wait for it to finish.` }, { status: 429 });
    const now = Date.now(), id = crypto.randomUUID(), said = String(body.said ?? '').trim().slice(0, BOT_LIMITS.ask), userId = String(body.userId);
    const t: Task = { id, userId, title: said.length > 80 ? `${said.slice(0, 79).trimEnd()}…` : said, status: 'running', steps: [], held: [], rounds: 0, created: now, updated: now, tz: 0, brief: { events: [], mail: [], notes: [], chats: [], problems: [] } as unknown as Brief, convo: [], bots: { said, own: String(body.own ?? said).slice(0, BOT_LIMITS.ask), given: false, tried: [], next: now + 30_000 } };
    await this.ctx.storage.put(`t:${id}`, t);
    try {
      const db = createDb(this.env.DATABASE_URL), u = await userOf(db, userId), l = u && await zorixLink(this.env, db, u);
      if (!l) throw new AppProblem('Zorix isn’t linked any more.', false, true, 409);
      await giveWork(this.env, db, l, id, said);
      t.bots!.given = true; t.steps = ['Asked your bots'];
      await this.ctx.storage.put(`t:${id}`, t);
    } catch (e) {
      // Refused: nothing started. No answer: the alarm gives it again, and Zorix starts it only once.
      if (e instanceof AppProblem && (e.ended || (e.status >= 400 && e.status < 500))) { await this.ctx.storage.delete(`t:${id}`); return Response.json({ error: e.message }, { status: 409 }); }
      if (!(e instanceof AppProblem)) console.warn(`bots: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
    }
    await this.goals.gave(1); await this.tidy(tasks); await this.book();
    return Response.json({ task: info(t) });
  }

  /** The bots' task that is due: the stop Zorix still has to hear, one look, or the message on Telegram. */
  private async botRound(t: Task): Promise<void> {
    const w = t.bots!, db = createDb(this.env.DATABASE_URL), now = Date.now(), u = await userOf(db, t.userId);
    if (w.stop) { w.stop = now - t.updated < BOT_LIMITS.giveUp && !(await stopWork(this.env, db, t.userId, t.id)); w.next = now + 10 * 60_000; }
    else if (t.status === 'running') {
      const off = u ? await offFor(db, u) : [];
      const s = !u || u.status !== 'active' || !aiAllowed(off, 'ag:agent') || !aiAllowed(off, 'ag:tasks')
        ? { status: 'stopped' as const, result: 'This task stopped because tasks are no longer on for this account.' } : await botStep(this.env, db, u, off, { id: t.id, created: t.created, bots: w }, now);
      if (s.status === 'stopped' && !('tell' in s)) w.stop = !(await stopWork(this.env, db, t.userId, t.id));
      if (s.status) t.status = s.status;
      if (s.result) t.result = s.result.slice(0, 8000);
      if ('step' in s && s.step && s.step !== t.steps.at(-1)) t.steps = [...t.steps, s.step].slice(-TASK_LIMITS.steps);
      if ('tell' in s && s.tell) { w.tell = s.tell; w.tellAt = now; }
      t.updated = now;
    }
    if (!w.tellAt || w.tellAt > now) return;
    w.tellAt = await this.say(db, u, w.tell ?? 'done', t.updated, now);
  }
  /** One message on Telegram about the bots' work. Gives back when to try again; undefined when it's said or no use any more.
   *  With the day's messages used up it joins tonight's summary, if they get one. */
  private async say(db: Db, u: User | undefined, what: string, updated: number, now: number): Promise<number | undefined> {
    const watch = await this.ctx.storage.get<KeptWatch>('watch'), said = u && now - updated < BOT_LIMITS.giveUp ? await tellAway(this.env, db, u, what, watch ?? {}, now) : null;
    if (watch && said && 'sent' in said) await this.ctx.storage.put('watch', { ...watch, ...said });
    if (!said || !('again' in said)) return undefined;
    if (!watch || !said.late || !u) return said.again;
    const day = alertDay(now, cleanAlertPrefs((u.permissions as Partial<Permissions>).alerts).zone), say = watch.late?.day === day ? watch.late.say : [];
    await this.ctx.storage.put('watch', { ...watch, late: { day, say: [...say, said.late].slice(-8) } });
    return undefined;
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

  /** /watch/arm looks again now (a device or a choice changed), /watch/moved says what an alert has said moved, and what Niko noticed. */
  private async watch(path: string, body: Record<string, any>): Promise<Response> {
    const kept = await this.ctx.storage.get<KeptWatch>('watch');
    if (path === '/watch/moved') return Response.json({ moved: await movedOf(this.env, kept, Date.now()), noticed: await noticedOf(this.env, kept, Date.now()) });
    if (path !== '/watch/arm' || typeof body.userId !== 'string') return Response.json({ error: 'Unknown.' }, { status: 404 });
    await this.ctx.storage.put('watch', { ...kept, userId: body.userId, next: Date.now() + 1000 });
    await this.book();
    return Response.json({ ok: true });
  }

  async alarm(): Promise<void> {
    await this.talk.tidy(Date.now()).catch((e) => console.warn(`talk: ${String((e as Error)?.message ?? e).slice(0, 200)}`));
    // The task that waited longest gets this round; the next alarm takes the next one.
    const t = (await this.all()).filter((x) => dueAt(x) <= Date.now()).sort((a, b) => a.updated - b.updated)[0];
    const startedAt = Date.now(), was = t?.status;
    if (t?.bots) {
      // A hiccup passes: it is looked at again.
      await this.botRound(t).catch((e) => { console.warn(`bots ${t.id}: ${String((e as Error)?.message ?? e).slice(0, 200)}`); t.bots!.next = Date.now() + 2 * 60_000; if (t.bots!.tellAt) t.bots!.tellAt = Date.now() + 2 * 60_000; });
      // Stopped or answered by the person during the look: theirs stands.
      const newer = await this.ctx.storage.get<Task>(`t:${t.id}`);
      if (newer && newer.updated <= startedAt && newer.status === was) await this.ctx.storage.put(`t:${t.id}`, t);
    } else if (t) {
      try { await this.round(t); } catch (e) {
        console.warn(`task ${t.id}: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
        t.status = 'failed'; t.result = 'This task stopped: none of your brains answered. Try again later.';
      }
      t.updated = Date.now();
      await this.ctx.storage.put(`t:${t.id}`, t);
    }
    const goal = !t && await this.goals.round(async (id, what, updated) => { const db = createDb(this.env.DATABASE_URL); return this.say(db, await userOf(db, id), what, updated, Date.now()); });
    // A study step that is due, on an alarm without a task round, so each alarm's 50 outside calls go to one of them.
    // Its own errors end the session; they never stop tasks.
    const w = t || goal ? undefined : await this.ctx.storage.get<KeptWatch>('watch'), due = !!w && w.next <= Date.now();
    if (w && due) {
      const next = look ? await look(this.env, w, Date.now()).catch((e) => { console.warn(`alerts: ${String((e as Error)?.message ?? e).slice(0, 200)}`); return { ...w, next: Date.now() + 15 * 60_000 }; }) : null;
      // Changed while it was looking: the newer booking stays, with what was just learned.
      const newer = await this.ctx.storage.get<KeptWatch>('watch');
      if (next) await this.ctx.storage.put('watch', newer && newer.next !== w.next ? { ...next, next: newer.next } : next); else if (!newer || newer.next === w.next) await this.ctx.storage.delete('watch');
    }
    const s = t || goal || due ? undefined : await this.ctx.storage.get<KeptStudy>('study');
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
