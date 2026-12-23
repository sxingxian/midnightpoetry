// Niko's side of the link with Superior Niko. The person makes a short code in Niko (Settings · Account), types it into
// Superior Niko, and its server swaps it here for a token that can do one thing: read the notes this person's Niko kept.
// Every call also needs LINK_SECRET, which only the two Workers hold; without it on the server, linking is off.
import { and, eq, gt } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { linkGrants, users } from '@niko/db';
import { accessState, aiAllowed, cleanKnowledgePrefs, CODE_ALPHABET, knLearnPlaceOf, knowledgeAccess, normalizeCode } from '@niko/shared';
import { offFor } from '../access';
import { paymentSettings } from '../billing';
import { isSuperior, type AppEnv } from '../env';
import { accountKnowledge } from '../knowledge';
import { listLearned } from '../learned';
import { randomChars, randomToken, safeEqual, sha256 } from '../lib/crypto';
import { audit, requireUser, tooMany } from '../lib/session';

type C = Context<AppEnv>;
const CODE_MINUTES = 10;
/** Notes that make sense outside Niko; matches taught for files and noticed habits stay where they are. */
const SHARED = ['person', 'correction', 'remembered', 'playbook'];
const codeHash = (code: string) => sha256(`niko/link-code/v1\u0000${code}`);
const canLink = (c: C) => !isSuperior(c.env) && (c.env.LINK_SECRET ?? '').length >= 32;

export const link = new Hono<AppEnv>();
link.use('*', async (c, next) => {
  if (!canLink(c)) return c.json({ error: 'Not found.' }, 404);
  if (!safeEqual(c.req.header('x-niko-link') ?? '', c.env.LINK_SECRET!)) return c.json({ error: 'Not allowed.' }, 403);
  await next();
});

link.post('/exchange', async (c) => {
  if (await tooMany(c, 'link-exchange', 300, 15)) return c.json({ error: 'Too many attempts. Try again later.' }, 429);
  const b = await c.req.json<{ code?: unknown }>().catch(() => ({} as { code?: unknown }));
  const code = normalizeCode(b.code), token = randomToken(), db = c.get('db');
  // One statement: a code works once, however many requests carry it.
  const [g] = code.length === 8 ? await db.update(linkGrants).set({ codeHash: null, codeExpiresAt: null, tokenHash: await sha256(token), linkedAt: new Date() })
    .where(and(eq(linkGrants.codeHash, await codeHash(code)), gt(linkGrants.codeExpiresAt, new Date()))).returning({ userId: linkGrants.userId }) : [];
  if (!g) return c.json({ error: 'That code isn’t right, or it has run out. Make a new one in Niko.' }, 400);
  await audit(c, 'link.superior', {}, g.userId);
  return c.json({ token });
});

async function holder(c: C) {
  const token = /^Bearer ([\w-]{40,60})$/.exec(c.req.header('authorization') ?? '')?.[1];
  if (!token) return null;
  const [r] = await c.get('db').select({ u: users }).from(linkGrants).innerJoin(users, eq(users.id, linkGrants.userId)).where(eq(linkGrants.tokenHash, await sha256(token))).limit(1);
  return r && r.u.status === 'active' ? r.u : null;
}
link.get('/notes', async (c) => {
  const u = await holder(c), db = c.get('db');
  if (!u) return c.json({ error: 'This link has ended.' }, 401);
  if (!accessState(u, (await paymentSettings(db)).graceDays).has) return c.json({ place: 'paused', items: [] });
  const off = await offFor(db, u), access = knowledgeAccess((k) => aiAllowed(off, k));
  const k = accountKnowledge(c.env, u.id);
  if (!k || !access.learnPlaces.niko || knLearnPlaceOf(cleanKnowledgePrefs(u.knowledge), access) === 'device') return c.json({ place: 'device', items: [] });
  const items = (await listLearned(k, u.id)).filter((n) => SHARED.includes(n.kind) && n.confirmed).slice(0, 500).map(({ id, kind, said, means }) => ({ id, kind, said, means }));
  await db.update(linkGrants).set({ lastReadAt: new Date() }).where(eq(linkGrants.userId, u.id));
  return c.json({ place: 'niko', items });
});
link.post('/end', async (c) => {
  const u = await holder(c);
  if (u) await c.get('db').delete(linkGrants).where(eq(linkGrants.userId, u.id));
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- the person's own screen in Niko (/api/me/link)
export const myLink = new Hono<AppEnv>();
myLink.use('*', requireUser);
myLink.get('/', async (c) => {
  if (!canLink(c)) return c.json({ available: false });
  const [g] = await c.get('db').select().from(linkGrants).where(eq(linkGrants.userId, c.get('user').id)).limit(1);
  return c.json({ available: true, linked: !!g?.tokenHash, linkedAt: g?.linkedAt ?? null, lastReadAt: g?.lastReadAt ?? null });
});
myLink.post('/', async (c) => {
  if (!canLink(c)) return c.json({ error: 'Not found.' }, 404);
  const u = c.get('user');
  if (await tooMany(c, 'link-code:' + u.id, 10, 60)) return c.json({ error: 'Too many codes. Try again later.' }, 429);
  const code = randomChars(CODE_ALPHABET, 8), row = { codeHash: await codeHash(code), codeExpiresAt: new Date(Date.now() + CODE_MINUTES * 60_000), tokenHash: null, linkedAt: null, lastReadAt: null };
  await c.get('db').insert(linkGrants).values({ userId: u.id, ...row }).onConflictDoUpdate({ target: linkGrants.userId, set: row });
  await audit(c, 'link.code', {}, u.id);
  return c.json({ code, minutes: CODE_MINUTES });
});
myLink.delete('/', async (c) => {
  const u = c.get('user');
  await c.get('db').delete(linkGrants).where(eq(linkGrants.userId, u.id));
  await audit(c, 'link.ended', {}, u.id);
  return c.json({ ok: true });
});
