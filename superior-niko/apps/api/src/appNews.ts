// News from the linked apps for the person's Telegram, if they switched it on: what waits or changed, in the morning, and
// what the bots in Zorix did, in the evening. Each app is asked the one question its `tell` names (packages/shared/src/look.ts),
// never a private one. Fixed rules, no AI. Telegram can read a bot's chat, so while names are off the app's own words stay out.
import { auditLog, type Db, type User } from '@niko/db';
import { LOOK } from '@niko/shared';
import { scramble } from './alertWatch';
import type { Env } from './env';
import { AppProblem, askLook, lookLinks, looksInto, unlinkLook, type AppAnswer, type Link } from './look';
import { appsFor } from './studio';
import type { Part } from './telegram';

type Open = { text: string; url: string };
/** `said`: each app's answer, scrambled, to see next time whether it changed. */
export interface AppNews { parts: Part[]; said: Record<string, string>; open?: Open }
/** `done`: nothing more to try today. Without a part there is nothing to say. */
export interface BotsToday { done: boolean; part?: Part; open?: Open }
const PLACE = 'app.midnightpoetry.studio', LINE = 160, PART = 330;
const ZORIX: Open = { text: 'Open Zorix', url: `${new URL(LOOK.zorix!.api).origin}/` };
/** An app with nothing to tell says so in words alone: no rows, and no number. */
const holds = (a: AppAnswer) => a.rows.length > 0 || /\d/.test(a.say);
const clip = (s: string) => (s.length > LINE ? `${s.slice(0, LINE - 1).trimEnd()}…` : s);

async function linked(env: Env, db: Db, u: User): Promise<Link[]> {
  const [apps, links] = await Promise.all([appsFor(env, db, u, PLACE), lookLinks(db, u.id)]);
  return links.filter((l) => looksInto(apps, l.slug));
}
/** The app's answer, noted in the person's activity; null when it didn't give one. A link the app has ended is let go. */
async function answer(env: Env, db: Db, l: Link, ask: string, tz: number): Promise<AppAnswer | null> {
  try {
    const a = await askLook(env, l, { slug: l.slug, ask, name: '' }, tz);
    await db.insert(auditLog).values({ userId: l.userId, action: 'superior.watch', detail: { slug: l.slug } });
    return a;
  } catch (e) {
    if (!(e instanceof AppProblem)) throw e;
    if (e.ended) await unlinkLook(env, db, l, false);
    return null;
  }
}
/** Lines under a title, kept short: the whole message has to fit under the card's picture. */
function part(title: string, lines: string[]): Part[] {
  const fit: string[] = [];
  for (const l of lines) { if ([...fit, l].join('\n').length > PART) { fit.push('There’s more in Niko.'); break; } fit.push(l); }
  return fit.length ? [{ title, body: fit.join('\n') }] : [];
}

export async function appNews(env: Env, db: Db, u: User, tz: number, names: boolean, was: Record<string, string>): Promise<AppNews> {
  const links = (await linked(env, db, u)).filter((l) => LOOK[l.slug]!.tell).sort((a, b) => (LOOK[a.slug]!.soon?.rank ?? 9) - (LOOK[b.slug]!.soon?.rank ?? 9));
  const waits: string[] = [], fresh: string[] = [], said: Record<string, string> = {}; let open: Open | undefined;
  const all = await Promise.all(links.map(async (l) => [l, await answer(env, db, l, LOOK[l.slug]!.tell!.ask, tz)] as const));
  for (const [l, a] of all) {
    const { name, tell } = LOOK[l.slug]!;
    // The others are left out; Zorix is where someone may be held up, so its silence is said.
    if (!a) { if (l.slug === 'zorix') waits.push('Zorix didn’t answer just now.'); continue; }
    const print = await scramble(u.id, `${l.slug}|${a.say}`); said[l.slug] = print;
    if (!holds(a) || (tell!.on === 'change' && was[l.slug] === print)) continue;
    const say = names || tell!.totals ? a.say : tell!.plain;
    (tell!.on === 'always' ? waits : fresh).push(clip(say.toLowerCase().includes(name.toLowerCase()) ? say : `${name}: ${say}`));
    if (l.slug === 'zorix') open = ZORIX;
  }
  return { parts: [...part('Needs you', waits), ...part('New in your apps', fresh)], said, ...(open ? { open } : {}) };
}

/** Zorix counts from midnight where its owner is. `last`: when it still doesn't answer, say so instead of trying again. */
export async function botsToday(env: Env, db: Db, u: User, tz: number, last: boolean): Promise<BotsToday> {
  const title = 'Your Zorix bots', l = (await linked(env, db, u)).find((x) => x.slug === 'zorix');
  if (!l) return { done: true, part: { title, body: 'Zorix isn’t linked any more, so I can’t see what they did. You can link it again on Zorix’s page in Niko.' } };
  const a = await answer(env, db, l, 'today', tz);
  if (!a) return last ? { done: true, part: { title, body: 'Zorix didn’t answer this evening, so I can’t say what they did today.' }, open: ZORIX } : { done: false };
  return { done: true, ...(holds(a) ? { part: { title, body: a.say }, open: ZORIX } : {}) };
}
