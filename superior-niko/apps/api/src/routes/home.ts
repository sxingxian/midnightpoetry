// Niko at home (irori) linked to Superior Niko. The home's hub calls out to here; nothing ever calls into the home. The
// person makes a short code here and types it into irori, whose hub swaps it for a token that can do two things: send
// that person's own sentences, which wait here, encrypted, until the person keeps or declines each one; and hold a line
// open (homeLine.ts), down which the hub answers a few questions about the home, as far as the person allowed there.
import { and, eq, gt } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { homeNikos, users } from '@niko/db';
import { CODE_ALPHABET, normalizeCode } from '@niko/shared';
import { isSuperior, type AppEnv } from '../env';
import { endLine, openLine } from '../homeLine';
import { randomChars, randomToken, seal, sha256, unseal } from '../lib/crypto';
import { audit, clientIp, tooMany } from '../lib/session';
import { homeLinkOn } from '../studio';
import { keepLent, lentFrom } from '../taken';

type C = Context<AppEnv>;
const CODE_MINUTES = 10, MAX = 100, LEN = 200, MAX_BODY = 200_000;
const codeHash = (code: string) => sha256(`niko/home-code/v1\u0000${code}`);
const clean = (v: unknown) => (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ').replace(/\s+/g, ' ').trim() : '');
export const homeOf = async (c: C) => (await c.get('db').select().from(homeNikos).where(eq(homeNikos.userId, c.get('user').id)).limit(1))[0];

export const home = new Hono<AppEnv>();
home.use('*', async (c, next) => { if (!isSuperior(c.env)) return c.json({ error: 'Not found.' }, 404); await next(); });
const readBody = async (c: C): Promise<Record<string, unknown> | null> => {
  if (Number(c.req.header('content-length') ?? 0) > MAX_BODY) return null;
  const raw = await c.req.text();
  if (raw.length > MAX_BODY) return null;
  try { const b = JSON.parse(raw); return b && typeof b === 'object' ? b : null; } catch { return null; }
};

home.post('/exchange', async (c) => {
  if (await tooMany(c, 'home-exchange:' + clientIp(c), 10, 15) || await tooMany(c, 'home-exchange', 300, 15)) return c.json({ error: 'too_many' }, 429);
  // Switched off by the admin: no new links. Homes already linked carry on.
  if (!(await homeLinkOn(c.get('db')))) return c.json({ error: 'bad_code' }, 400);
  const code = normalizeCode((await readBody(c))?.code), token = randomToken();
  // One statement: a code works once, however many requests carry it. A newer home takes the older one's place.
  const [g] = code.length === 8 ? await c.get('db').update(homeNikos).set({ codeHash: null, codeExpiresAt: null, tokenHash: await sha256(token), notes: null, linkedAt: new Date(), sentAt: null })
    .where(and(eq(homeNikos.codeHash, await codeHash(code)), gt(homeNikos.codeExpiresAt, new Date()))).returning({ userId: homeNikos.userId }) : [];
  if (!g) return c.json({ error: 'bad_code' }, 400);
  await endLine(c.env, g.userId); // the line of the home it was linked to before
  await keepLent(c.env, c.get('db'), g.userId, 'home', null);
  await audit(c, 'superior.home_linked', {}, g.userId);
  return c.json({ token });
});
async function holder(c: C) {
  const token = /^Bearer ([\w-]{40,60})$/.exec(c.req.header('authorization') ?? '')?.[1];
  if (!token) return null;
  const [r] = await c.get('db').select({ id: users.id, status: users.status }).from(homeNikos).innerJoin(users, eq(users.id, homeNikos.userId)).where(eq(homeNikos.tokenHash, await sha256(token))).limit(1);
  return r?.status === 'active' ? r.id : null;
}
/** Always the whole list, so a sentence removed at home is withdrawn here too. */
home.put('/notes', async (c) => {
  const id = await holder(c);
  if (!id) return c.json({ error: 'ended' }, 401);
  if (await tooMany(c, 'home-notes:' + id, 120, 60)) return c.json({ error: 'too_many' }, 429);
  const list = (await readBody(c))?.notes;
  if (!Array.isArray(list) || list.length > MAX) return c.json({ error: 'bad_request' }, 400);
  const notes = [...new Set(list.map(clean).filter((t) => t && t.length <= LEN))];
  await c.get('db').update(homeNikos).set({ notes: await seal(c.env.ENCRYPTION_KEY, notes), sentAt: new Date() }).where(eq(homeNikos.userId, id));
  return c.json({ ok: true });
});
/** The settings that person lets their home share, always the whole of them. What is used of them is worked out in ../taken.ts,
 *  which checks every entry; nothing at all means they stopped sharing. */
home.put('/settings', async (c) => {
  const id = await holder(c);
  if (!id) return c.json({ error: 'ended' }, 401);
  if (await tooMany(c, 'home-settings:' + id, 120, 60)) return c.json({ error: 'too_many' }, 429);
  const g = (await readBody(c))?.groups;
  if (!g || typeof g !== 'object' || Array.isArray(g)) return c.json({ error: 'bad_request' }, 400);
  const lent = lentFrom(g as Record<string, unknown>);
  await keepLent(c.env, c.get('db'), id, 'home', Object.keys(lent).length ? lent : null);
  return c.json({ ok: true });
});
home.get('/line', async (c) => {
  if (c.req.header('upgrade')?.toLowerCase() !== 'websocket') return c.json({ error: 'bad_request' }, 426);
  const id = await holder(c);
  if (!id) return c.json({ error: 'ended' }, 401);
  if (await tooMany(c, 'home-line:' + id, 60, 60)) return c.json({ error: 'too_many' }, 429);
  return openLine(c.env, id, c.req.raw);
});
home.post('/end', async (c) => {
  const id = await holder(c);
  if (id) { await c.get('db').delete(homeNikos).where(eq(homeNikos.userId, id)); await endLine(c.env, id); await keepLent(c.env, c.get('db'), id, 'home', null); await audit(c, 'superior.home_unlinked', {}, id); }
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- the person's side, used by routes/superior.ts
export async function homeCode(c: C) {
  const u = c.get('user');
  if (!(await homeLinkOn(c.get('db')))) return c.json({ error: 'Niko at home can’t be linked yet. It comes with irori.' }, 409);
  if (await tooMany(c, 'home-code:' + u.id, 10, 60)) return c.json({ error: 'Too many codes. Try again later.' }, 429);
  const code = randomChars(CODE_ALPHABET, 8), row = { codeHash: await codeHash(code), codeExpiresAt: new Date(Date.now() + CODE_MINUTES * 60_000) };
  await c.get('db').insert(homeNikos).values({ userId: u.id, ...row }).onConflictDoUpdate({ target: homeNikos.userId, set: row });
  return c.json({ code, minutes: CODE_MINUTES });
}
/** The sentences from home not answered yet. The id is the sentence itself, hashed: the home may reuse its own numbers. */
export async function homeOffers(c: C) {
  const h = await homeOf(c);
  const notes = h?.tokenHash ? (await unseal<string[]>(c.env.ENCRYPTION_KEY, h.notes)) ?? [] : [];
  const items = await Promise.all(notes.map(async (t) => ({ id: `h${(await sha256(t.toLowerCase())).slice(0, 40)}`, kind: 'remembered' as const, said: t, means: t })));
  return { linked: !!h?.tokenHash, sentAt: h?.sentAt ?? null, items: items.filter((x) => !h!.answered.includes(x.id)) };
}
