// Today's card from Astro, drawn by Niko for a person who switched that on (Settings, "Your card from Astro"), for their
// morning message on Telegram. No AI is involved, and no message can ask for it: only the person's own schedule does. Astro
// shuffles and seals its deck before it is told a place, as when the person taps, and gives one card a day.
import { auditLog, type Db, type User } from '@niko/db';
import type { Env } from './env';
import { AppProblem, askLook, cardImage, drawCard, lookLinks, looksInto, unlinkLook } from './look';
import { appsFor } from './studio';

/** `done`: nothing more to try today. */
export interface DailyCard { say: string; done: boolean; photo?: Blob }
const PLACE = 'app.midnightpoetry.studio', PHOTO_MAX = 5_000_000;

export async function dailyCard(env: Env, db: Db, u: User, tz: number): Promise<DailyCard> {
  const [apps, links] = await Promise.all([appsFor(env, db, u, PLACE), lookLinks(db, u.id)]), link = links.find((l) => l.slug === 'astro');
  if (!link || !looksInto(apps, 'astro')) return { say: 'Astro isn’t linked any more, so there’s no card. You can link it again on Astro’s page in Niko.', done: true };
  try {
    let a = await askLook(env, link, { slug: 'astro', ask: 'today', name: '' }, tz);
    // Already drawn, here or in Astro: that is today's card.
    if (a.more?.next === 'draw') {
      a = await drawCard(env, link, crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32);
      await db.insert(auditLog).values({ userId: u.id, action: 'superior.card_for_you', detail: { slug: 'astro' } });
    }
    const c = a.more?.card, r = c ? await cardImage(c.deck, `${c.id}${c.reversed ? '-r' : ''}.jpg`) : null, photo = await r?.blob().catch(() => undefined);
    return { say: a.say, done: true, ...(photo && photo.size > 0 && photo.size <= PHOTO_MAX ? { photo } : {}) };
  } catch (e) {
    if (!(e instanceof AppProblem)) throw e;
    if (e.ended) await unlinkLook(env, db, link, false);
    return e.ended || e.theirs ? { say: e.message, done: true } : { say: 'Astro hasn’t answered yet, so your card isn’t here. I’ll try again soon.', done: false };
  }
}
