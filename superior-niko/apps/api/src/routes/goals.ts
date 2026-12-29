// Goals for the Zorix bots: the person's plans, answers and stops. Everything a goal may do starts with one of these.
// Mounted under /api/superior/goals, after sign-in, the screen lock and the plan check, on Superior Niko only.
import { Hono, type Context } from 'hono';
import { aiAllowed, GOAL_LIMITS, needsYou, type GoalInfo } from '@niko/shared';
import { offFor } from '../access';
import { cannotGive, zorixLink } from '../bots';
import type { AppEnv, Env } from '../env';
import { audit, tooMany } from '../lib/session';

const ask = async (env: Env, userId: string, path: string, body: object = {}) => {
  const r = await env.AGENT_KEEPER.get(env.AGENT_KEEPER.idFromName(userId)).fetch(`https://agent-keeper/goals/${path}`, { method: 'POST', body: JSON.stringify(body) });
  return { status: r.status as 200, json: await r.json() as any };
};
/** Sets a goal from the person's own words. Gives back what stands in the way, in words for them; null when it is being planned. */
export async function setGoal(env: Env, userId: string, text: string): Promise<string | null> {
  const r = await ask(env, userId, 'new', { userId, text });
  return r.status === 200 ? null : String(r.json?.error ?? 'I couldn’t start a plan just now.');
}
/** Goals that wait for the person, for Home. */
export const goalsWaiting = async (env: Env, userId: string): Promise<number> => { try { return ((await ask(env, userId, 'list')).json.goals as GoalInfo[]).filter(needsYou).length; } catch { return 0; } };

/** The open goals as short lines, for the AI. Empty when there are none, or they can't be read now. */
export const goalLines = async (env: Env, userId: string): Promise<string> => {
  try {
    const open = ((await ask(env, userId, 'list')).json.goals as GoalInfo[]).filter((g) => g.status === 'plan' || g.status === 'work');
    const clean = (s: string) => s.replace(/[<>\[\]{}]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
    return open.map((g) => `- ${clean(g.title)}: ${g.status === 'plan' ? 'the plan waits for the user’s yes' : `${g.steps.filter((s) => s.status === 'done').length} of ${g.steps.filter((s) => s.status !== 'off').length} steps done${g.ask ? `, waits for the user: ${clean(g.ask.question)}` : ''}`}`).join('\n');
  } catch { return ''; }
};

type C = Context<AppEnv>;
/** Why the bots can't work for them now; null when they can. */
const blocked = async (c: C): Promise<string | null> => {
  const u = c.get('user'), db = c.get('db'), off = await offFor(db, u);
  return !aiAllowed(off, 'ag:agent') || !aiAllowed(off, 'ag:tasks') ? 'Goals need background tasks, and those aren’t on for your account.' : cannotGive(u, await zorixLink(c.env, db, u));
};
const plain = (s: string) => s.replace(/( Here’s its page\.)?\s*\[\[[^\]]*\]\]/g, '');
const bodyOf = (c: C) => c.req.json<Record<string, unknown>>().catch(() => ({} as Record<string, unknown>));

export const goals = new Hono<AppEnv>();
goals.get('/', async (c) => {
  const [r, no] = await Promise.all([ask(c.env, c.get('user').id, 'list'), blocked(c)]);
  return c.json({ ...r.json, blocked: no && plain(no) }, 200, { 'cache-control': 'no-store' });
});
goals.post('/', async (c) => {
  const u = c.get('user'), text = String((await bodyOf(c)).text ?? '').trim();
  if (text.length < 10) return c.json({ error: 'Tell me a little more about what you want to reach.' }, 400);
  const no = await blocked(c);
  if (no) return c.json({ error: plain(no) }, 409);
  if (await tooMany(c, 'goal-plan:' + u.id, 12, 60)) return c.json({ error: 'That’s a lot of plans at once. Try again in an hour.' }, 429);
  const problem = await setGoal(c.env, u.id, text);
  return problem ? c.json({ error: problem }, 409) : c.json({ ok: true });
});
goals.post('/stop', async (c) => { await ask(c.env, c.get('user').id, 'stop'); await audit(c, 'superior.goals_stopped', { slug: 'zorix' }, c.get('user').id); return c.json({ ok: true }); });
goals.get('/:id/steps/:step', async (c) => {
  const r = await ask(c.env, c.get('user').id, 'record', { id: c.req.param('id'), step: Number(c.req.param('step')) });
  return c.json(r.json, r.status, { 'cache-control': 'no-store' });
});
goals.post('/:id/:act{start|change|answer|useful|use|stop|remove}', async (c) => {
  const u = c.get('user'), act = c.req.param('act'), b = await bodyOf(c), id = c.req.param('id');
  if (act === 'start' || act === 'change') {
    const no = await blocked(c);
    if (no) return c.json({ error: plain(no) }, 409);
    if (act === 'change' && await tooMany(c, 'goal-plan:' + u.id, 12, 60)) return c.json({ error: 'That’s a lot of plans at once. Try again in an hour.' }, 429);
  }
  const r = await ask(c.env, u.id, act, { id, text: b.text, v: b.v, yes: b.yes });
  if (r.status === 200 && (act === 'start' || act === 'stop')) await audit(c, act === 'start' ? 'superior.goal_started' : 'superior.goal_stopped', { slug: 'zorix' }, u.id);
  return c.json(r.json, r.status);
});
export const GOAL_SAID = `I’m making a plan. It’s on Goals in a moment, and nothing starts before you say yes. A goal gets ${GOAL_LIMITS.tasks} tasks for your bots at most.`;
