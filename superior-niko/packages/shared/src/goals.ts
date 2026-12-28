/** Goals Niko reaches with the person's Zorix bots: it plans, they say yes once, and it runs the steps (apps/api/src/goals.ts). */
export const GOAL_LIMITS = { running: 2, waiting: 5, tasks: 10, day: 12, back: 2, days: 7, steps: 6, kept: 20, said: 1500 };
export type GoalStatus = 'planning' | 'plan' | 'work' | 'done' | 'stopped';
export interface GoalStep { title: string; /** The kind of bot that fits, then the bots that did it. */ who: string; /** When it counts as done. */ done: string; status: 'next' | 'now' | 'done' | 'off'; /** Why Niko kept it. */ kept?: string; /** Why it wasn't good enough, each time. */ back: string[]; /** Tasks given for it, each with a record to read. */ tries: number }
/** What the goal waits for. `step`: Niko's own question, after sending a step back twice. */
export interface GoalAsk { kind: 'bot' | 'step'; from: string; question: string; /** A result is there to use as it is. */ use?: boolean; /** No tasks are left for another try. */ last?: boolean }
export interface GoalInfo {
  id: string; title: string; status: GoalStatus; done: string; days: number; steps: GoalStep[]; /** Tasks used. */ used: number; created: number; started?: number; updated: number;
  /** The plan's version: a yes counts only for the plan that was on screen. */ v: number; ask?: GoalAsk; /** Why it pauses, when nothing is asked. */ wait?: string; sum?: string; useful?: boolean;
}
export interface GoalRecord { asked: string; answered: string[]; results: { bot: string; title: string; text: string; cut: boolean }[]; problems: string[]; posts: { text: string; channel: string; status: string }[] }
export const needsYou = (g: Pick<GoalInfo, 'status' | 'ask'>) => g.status === 'plan' || (g.status === 'work' && !!g.ask);

const START = String.raw`(?:(?:hey|hi|ok|okay|superior|niko|please|can you|could you|would you|will you|i want you to|i['’]?d like you to|let['’]?s)[\s,:!.]+)*`;
const SET = new RegExp(String.raw`^${START}(?:(?:set|start|make|create|plan|add|take on|work on|run)(?:\s+(?:me|yourself|up))?\s+(?:an?|this|the|my)\s+(?:new\s+)?goal|(?:my|the|a|your)?\s*(?:new|next)\s+goal(?:\s+is)?)\s*(?:to|of|for|is|:|,|-)*\s+(\S[\s\S]{9,})$`, 'i');
/** `clear`: the message sets a goal by itself. `maybe`: it speaks of one, so the AI may decide. Only the person's own message is looked at. */
export function forGoal(message: string): 'clear' | 'maybe' | null {
  const text = message.trim();
  return SET.test(text) ? 'clear' : /\bgoals?\b/i.test(text) ? 'maybe' : null;
}
/** The goal without "set a goal:". */
export const goalIn = (message: string): string => { const said = SET.exec(message.trim())?.[1] ?? message.trim(); return said.charAt(0).toUpperCase() + said.slice(1); };

const line = (v: unknown, n: number) => String(typeof v === 'string' ? v : '').replace(/\[\[|\]\]|<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
export interface PlannedStep { title: string; who: string; ask: string; done: string }
/** The AI's plan, held to the limits; null when it isn't one. `no`: why this can't be a goal. */
export function cleanPlan(v: unknown): { no: string } | { title: string; done: string; days: number; steps: PlannedStep[] } | null {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, no = line(o.no, 400);
  if (no) return { no };
  const steps = (Array.isArray(o.steps) ? o.steps : []).slice(0, GOAL_LIMITS.steps).map((s: any): PlannedStep => ({ title: line(s?.title, 100), who: line(s?.who, 40) || 'Whoever fits', ask: line(s?.ask, 700), done: line(s?.done, 220) })).filter((s) => s.title && s.ask.length > 10 && s.done);
  const title = line(o.title, 100), done = line(o.done, 260), days = Math.round(Number(o.days));
  return title && done && steps.length ? { title, done, days: days >= 1 ? Math.min(days, GOAL_LIMITS.days) : 2, steps } : null;
}
export interface Verdict { keep: boolean; why: string; fix: string; facts: string; skip: number[] }
/** The AI's judgement of a step; null when it isn't one, so nothing is kept by accident. */
export function cleanVerdict(v: unknown): Verdict | null {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, why = line(o.why, 300);
  if (typeof o.keep !== 'boolean' || !why) return null;
  return { keep: o.keep, why, fix: line(o.fix, 400), facts: line(o.facts, 700), skip: (Array.isArray(o.skip) ? o.skip : []).map(Number).filter(Number.isInteger) };
}
