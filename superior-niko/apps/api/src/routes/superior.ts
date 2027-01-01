// Superior Niko's own screens: Apps, Mind, Access and Activity. Mounted under /api/superior, after sign-in and the plan check.
import { forgetTalk } from '../talk';
import { and, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { auditLog, connections, homeNikos, linkedApps, linkedNikos, mcpDone, takenSettings, users } from '@niko/db';
import { LOOK, normalizeCode, searchWords, TAKEN, type Taken } from '@niko/shared';
import { isSuperior, type AppEnv } from '../env';
import { KnError } from '../knowledge';
import { listLearned, saveNote } from '../learned';
import { lentKey, seal, unseal } from '../lib/crypto';
import { audit, tooMany } from '../lib/session';
import { offFor } from '../access';
import { BrainFail, noAnswerMessage, think } from '../brains';
import { latestStories, newStory, newStoryAsk, readStory, recorded, storiesOf, storySound, StoryProblem } from '../stories';
import { approvedPictures, pictureFile } from '../storyPictures';
import { appsFor, homeLinkOn, text } from '../studio';
import { readPass } from '../mcpTools';
import { linkZyra, stopChanges, unlinkZyra, zyraLink, zyraOf, ZyraProblem } from '../zyra';
import { resumeZyra, runZyra, zyraPass } from '../zyraChange';
import { livePass } from '../bots';
import { AppProblem, cardImage, drawCard, linkLook, lookLinks, looksInto, unlinkLook } from '../look';
import { linkZia, runZia, unlinkZia, ziaChanges, ziaLink, ziaOf } from '../zia';
import { iroriOf, runIrori } from '../irori';
import { askHome, endLine } from '../homeLine';
import { alerts } from './alerts';
import { goals, goalsWaiting } from './goals';
import { homeCode, homeOf, homeOffers } from './home';
import { followAgain, keepLent, lentFrom, newsSeen, takenPage, type Lent } from '../taken';
import { notesStore, syncNotes } from './knowledge';

type C = Context<AppEnv>;
export const superior = new Hono<AppEnv>();
superior.use('*', async (c, next) => { if (!isSuperior(c.env)) return c.json({ error: 'Not found.' }, 404); await next(); });

superior.route('/alerts', alerts);
superior.route('/goals', goals);

const mine = (c: C) => appsFor(c.env, c.get('db'), c.get('user'), c.get('site').host, (p) => c.executionCtx.waitUntil(p));
const canLink = (c: C) => !!c.env.NIKO_URL && !!c.env.LINK_SECRET;
const linkOf = async (c: C) => (await c.get('db').select().from(linkedNikos).where(eq(linkedNikos.userId, c.get('user').id)).limit(1))[0];

superior.get('/', async (c) => {
  const [apps, l, h, z, zia, looks, [own]] = await Promise.all([mine(c), linkOf(c), homeOf(c), zyraLink(c.get('db'), c.get('user').id), ziaLink(c.get('db'), c.get('user').id), lookLinks(c.get('db'), c.get('user').id), c.get('db').select({ n: count() }).from(connections).where(eq(connections.userId, c.get('user').id))]);
  // The settings of the linked Niko are looked at again every few minutes while the app is in use, without holding this up.
  if (l && canLink(c) && Date.now() - (l.settingsAt?.getTime() ?? 0) > 3 * 60_000) c.executionCtx.waitUntil(pullSettings(c, l).catch((e) => console.warn('settings from niko:', String(e?.message ?? e))));
  const [news] = await c.get('db').select({ n: takenSettings.news }).from(takenSettings).where(eq(takenSettings.userId, c.get('user').id)).limit(1);
  const stories = storiesOf(apps), reads = (a: { slug: string }) => (a.slug === zyraOf(apps)?.slug ? { linked: !!z, until: z?.expiresAt ?? null, changes: !!z?.changes }
    : a.slug === ziaOf(apps)?.slug ? { linked: !!zia, until: null, changes: !!zia?.changes } : a.slug === iroriOf(apps)?.slug ? { linked: !!h?.tokenHash, until: null, changes: false } : looksInto(apps, a.slug) ? { linked: looks.some((x) => x.slug === a.slug), until: null, changes: !!looks.find((x) => x.slug === a.slug)?.changes, ...(LOOK[a.slug]!.asks.some((x) => x.private) ? { privateAi: looks.find((x) => x.slug === a.slug)?.privateAi ?? null } : {}) } : null);
  return c.json({ apps: apps.map(({ logo, since, ...a }) => ({ ...a, logo: !!logo, fresh: Date.now() - since < 7 * 86400_000, reads: reads(a), stories: a.slug === stories?.slug })), linked: !!l, home: !!h?.tokenHash, canLink: canLink(c), connected: !!own?.n, news: news?.n ?? [], goals: looks.some((x) => x.slug === 'zorix' && x.changes) ? await goalsWaiting(c.env, c.get('user').id) : 0 });
});
superior.post('/apps/:slug', async (c) => {
  const b = await c.req.json<{ on?: unknown }>().catch(() => ({} as { on?: unknown })), slug = c.req.param('slug');
  const app = (await mine(c)).find((a) => a.slug === slug);
  if (!app || typeof b.on !== 'boolean') return c.json({ error: 'No such app.' }, 404);
  const u = c.get('user'), rest = u.appsOff.filter((s) => s !== slug);
  await c.get('db').update(users).set({ appsOff: b.on ? rest : [...rest, slug] }).where(eq(users.id, u.id));
  await audit(c, b.on ? 'superior.app_on' : 'superior.app_off', { slug }, u.id);
  return c.json({ ok: true });
});
superior.post('/opened/:slug', async (c) => {
  const app = (await mine(c)).find((a) => a.slug === c.req.param('slug') && a.on);
  if (app) await audit(c, 'superior.open', { slug: app.slug }, c.get('user').id);
  return c.json({ ok: true });
});
// Letting Niko read an app: a key the person made there (Zyra), or a short code from it (Zia and the look-only apps).
superior.post('/apps/:slug/key', async (c) => {
  const u = c.get('user'), db = c.get('db');
  const slug = c.req.param('slug'), apps = await mine(c);
  if (!(slug === 'zyra' && zyraOf(apps)) && !(slug === 'zia' && ziaOf(apps)) && !looksInto(apps, slug)) return c.json({ error: 'Niko can’t read that app.' }, 404);
  if (await tooMany(c, 'superior-key:' + u.id, 10, 15)) return c.json({ error: 'Too many attempts. Try again in 15 minutes.' }, 429);
  const b = await c.req.json<{ key?: unknown; changes?: unknown }>().catch(() => ({} as { key?: unknown; changes?: unknown }));
  const changes = !looksInto(apps, slug) && b.changes === true;
  try { await (looksInto(apps, slug) ? linkLook(c.env, db, u.id, slug, b.key) : (slug === 'zia' ? linkZia : linkZyra)(c.env, db, u.id, b.key, changes)); } catch (e) { if (e instanceof ZyraProblem || e instanceof AppProblem) return c.json({ error: e.message }, 400); throw e; }
  await audit(c, changes ? 'superior.changes_on' : 'superior.app_linked', { slug }, u.id);
  return c.json({ ok: true });
});
// Zyra: only ever down, to reading; changing again takes a key again. Zia's token can do the same either way, so there it is a choice.
superior.put('/apps/:slug/key', async (c) => {
  const b = await c.req.json<{ changes?: unknown; privateAi?: unknown }>().catch(() => ({} as { changes?: unknown; privateAi?: unknown })), u = c.get('user');
  // Whether the AI may read what a look-only app calls private. The person's own choice, for that app alone.
  if (typeof b.privateAi === 'boolean') {
    const slug = c.req.param('slug');
    const done = Object.hasOwn(LOOK, slug) && await c.get('db').update(linkedApps).set({ privateAi: b.privateAi }).where(and(eq(linkedApps.userId, u.id), eq(linkedApps.slug, slug))).returning({ s: linkedApps.slug });
    if (!done || !done.length) return c.json({ error: 'Link that app first.' }, 404);
    await audit(c, b.privateAi ? 'superior.private_on' : 'superior.private_off', { slug }, u.id);
    return c.json({ ok: true });
  }
  if (c.req.param('slug') === 'zia' && typeof b.changes === 'boolean') {
    await ziaChanges(c.get('db'), u.id, b.changes);
    await audit(c, b.changes ? 'superior.changes_on' : 'superior.changes_off', { slug: 'zia' }, u.id);
    return c.json({ ok: true });
  }
  if (c.req.param('slug') !== 'zyra' || b.changes !== false) return c.json({ error: 'Link a key to allow that.' }, 400);
  await stopChanges(c.get('db'), u.id);
  await audit(c, 'superior.changes_off', { slug: 'zyra' }, u.id);
  return c.json({ ok: true });
});
// Today's card in Astro, from the face-down card the person tapped. Only their tap gets here: no answer of the AI's can.
superior.post('/apps/astro/draw', async (c) => {
  const u = c.get('user'), db = c.get('db'), { spot } = await c.req.json<{ spot?: unknown }>().catch(() => ({} as { spot?: unknown }));
  if (typeof spot !== 'number' || !(spot >= 0 && spot < 1)) return c.json({ error: 'Pick a card.' }, 400);
  if (await tooMany(c, 'superior-change:' + u.id, 60, 15)) return c.json({ error: 'That’s a lot at once. Try again in a little while.' }, 429);
  const link = looksInto(await mine(c), 'astro') ? (await lookLinks(db, u.id)).find((l) => l.slug === 'astro') : undefined;
  if (!link) return c.json({ error: 'Link Astro first, on its page in Apps.' }, 409);
  try {
    const { say, rows, more } = await drawCard(c.env, link, spot);
    await audit(c, 'superior.card_drawn', { slug: 'astro' }, u.id);
    return c.json({ say, rows, more });
  } catch (e) { if (!(e instanceof AppProblem)) throw e; if (e.ended) await unlinkLook(c.env, db, link, false); return c.json({ error: e.message }, 409); }
});
// A prepared change in another app: `next` goes on with a choice from a list or makes the card to move a shift back; `run` does
// what a card says. Both only with the server's own pass for these values, for this person, in time; `run` once.
superior.post('/change/:step{next|run}', async (c) => {
  const u = c.get('user'), db = c.get('db'), run = c.req.param('step') === 'run';
  if (await tooMany(c, 'superior-change:' + u.id, 60, 15)) return c.json({ error: 'That’s a lot at once. Try again in a little while.' }, 429);
  const { token } = await c.req.json<{ token?: unknown }>().catch(() => ({} as { token?: unknown })), any = await readPass(c.env, token), p = zyraPass(any, u.id);
  const once = async () => (await db.insert(mcpDone).values({ hash: String(token).split('.')[1]! }).onConflictDoNothing().returning()).length > 0;
  // Zia and irori: the card says it all, so there is only `run`.
  if (run && any?.u === u.id && (any.s === 'zia' || any.s === 'irori')) {
    const apps = await mine(c), zia = any.s === 'zia' && ziaOf(apps) ? await ziaLink(db, u.id) : undefined;
    if (any.s === 'zia' ? !zia?.changes : !iroriOf(apps) || !(await homeOf(c))?.tokenHash) return c.json({ error: `Niko may not change that. You can allow it on ${any.s === 'zia' ? 'Zia’s page' : 'irori’s page'}.` }, 409);
    if (!(await once())) return c.json({ error: 'That was already done.' }, 409);
    try {
      const say = zia ? await runZia(c.env, zia, any) : await runIrori(c.env, any);
      await audit(c, 'superior.changed', { slug: any.s }, u.id);
      return c.json({ say, back: null });
    } catch (e) { if (!(e instanceof AppProblem)) throw e; if (e.ended && zia) await unlinkZia(c.env, db, zia, false); return c.json({ error: e.message }, 409); }
  }
  if (!p || run !== (p.v === 'move' || p.v === 'add')) return c.json({ error: 'That card has run out. Ask me again.' }, 403);
  const link = zyraOf(await mine(c)) ? await zyraLink(db, u.id) : undefined;
  if (!link?.changes) return c.json({ error: 'Niko may not change Zyra. You can allow it on Zyra’s page.' }, 409);
  try {
    if (!run) return c.json(await resumeZyra(c.env, db, link, p));
    if (!(await once())) return c.json({ error: 'That was already done.' }, 409);
    const r = await runZyra(c.env, link, p, String(token).split('.')[1]!);
    await audit(c, p.v === 'add' ? 'superior.shift_added' : 'superior.shift_moved', { slug: 'zyra' }, u.id);
    return c.json(r);
  } catch (e) { if (!(e instanceof ZyraProblem)) throw e; if (e.ended) await unlinkZyra(db, u.id); return c.json({ error: e.message }, 409); }
});
// Watching their Zorix bots: a short pass for the frame on Bots. Asked for again when it runs out, so it isn't written down as an action.
superior.post('/bots/live', async (c) => {
  if (await tooMany(c, 'superior-live:' + c.get('user').id, 60, 15)) return c.json({ error: 'That was opened a lot just now. Try again in a few minutes.' }, 429);
  try { return c.json({ pass: await livePass(c.env, c.get('db'), c.get('user')) }); }
  catch (e) { if (e instanceof AppProblem) return c.json({ error: e.message }, e.ended ? 409 : 502); throw e; }
});
// Ending it also ends the conversation so far, so nothing the app said stays in it.
superior.delete('/apps/:slug/key', async (c) => {
  const u = c.get('user'), db = c.get('db');
  const slug = c.req.param('slug'), zia = slug === 'zia' ? await ziaLink(db, u.id) : undefined, look = (await lookLinks(db, u.id)).find((x) => x.slug === slug);
  if (slug !== 'zyra' && !zia && !look) return c.json({ error: 'Niko can’t read that app.' }, 404);
  if (zia) await unlinkZia(c.env, db, zia); else if (look) await unlinkLook(c.env, db, look); else await unlinkZyra(db, u.id);
  await forgetTalk(c.env, db, u.id);
  await audit(c, 'superior.app_unlinked', { slug }, u.id);
  return c.json({ ok: true });
});
// Stories: the site's newest, the words of one, or a new one on a topic. Nothing here is kept.
const storyAnswer = async (c: C, get: () => Promise<object>) => {
  if (!storiesOf(await mine(c))) return c.json({ error: 'The stories are switched off.' }, 404);
  try { return c.json(await get()); } catch (e) { if (e instanceof StoryProblem) return c.json({ error: e.message }, 409); throw e; }
};
superior.get('/stories', (c) => storyAnswer(c, async () => ({ items: await latestStories() })));
superior.get('/stories/:id', async (c) => {
  if (await tooMany(c, 'superior-story:' + c.get('user').id, 60, 15)) return c.json({ error: 'That’s a lot at once. Try again in a little while.' }, 429);
  return storyAnswer(c, async () => { const { entry, ...s } = await readStory(c.req.param('id')), pictures = await approvedPictures(c.get('db'), s.id!, s.lines); return { ...s, pictures, ...(await recorded(entry, s.lines, pictures)) }; });
});
superior.get('/stories/sound/:entry/:piece', async (c) => (storiesOf(await mine(c)) ? storySound(c.req.param('entry'), c.req.param('piece')) : c.body(null, 404)));
superior.get('/stories/:id/pictures/:pic', async (c) => (storiesOf(await mine(c)) ? pictureFile(c.get('db'), c.req.param('id'), c.req.param('pic')) : c.body(null, 404)));
superior.post('/stories', async (c) => {
  const u = c.get('user'), db = c.get('db'), b = await c.req.json<{ topic?: unknown }>().catch(() => ({} as { topic?: unknown })), topic = typeof b.topic === 'string' ? text(b.topic, 80) : '';
  if (topic.length < 2) return c.json({ error: 'Give me a topic, such as trains or the sea.' }, 400);
  if (await tooMany(c, 'superior-new-story:' + u.id, 12, 60)) return c.json({ error: 'That’s plenty of new stories for now. Try again in an hour.' }, 429);
  return storyAnswer(c, async () => {
    try { return newStory((await think(c.env, db, u, newStoryAsk(topic), await offFor(db, u))).reply); } catch (e) {
      if (e instanceof StoryProblem) throw e;
      console.error(`stories: no brain answered: ${String((e as Error)?.message ?? e).slice(0, 300)}`);
      throw new StoryProblem(e instanceof BrainFail && e.message === 'included used up' ? e.detail : noAnswerMessage(e, false));
    }
  });
});
// Logos come through here, so the page only ever loads from its own address. An SVG opened on its own can run nothing.
superior.get('/logo/:slug', async (c) => {
  const app = (await mine(c)).find((a) => a.slug === c.req.param('slug'));
  if (!app?.logo) return c.body(null, 404);
  const r = await fetch(app.logo, { redirect: 'manual', signal: AbortSignal.timeout(8000), cf: { cacheEverything: true, cacheTtl: 86400 } } as RequestInit).catch(() => null);
  const type = r?.headers.get('content-type')?.split(';')[0] ?? '';
  if (!r?.ok || !/^image\/(svg\+xml|png|webp|jpeg)$/.test(type)) return c.body(null, 404);
  return new Response(r.body, { headers: { 'content-type': type, 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" } });
});

// A card's picture from Astro, passed on like the logos: the page is cross-origin isolated, so it shows only what Niko serves.
superior.get('/card/:file{astro(?:_marseille)?-[a-z0-9-]{2,42}\\.jpg}', async (c) => {
  const [, deck, file] = /^(astro(?:_marseille)?)-(.+)$/.exec(c.req.param('file'))!;
  const r = await cardImage(deck!, file!);
  if (!r) return c.body(null, 404);
  return new Response(r.body, { headers: { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=86400' } });
});

// ---------------------------------------------------------------- Mind: what it knows, and what the linked Niko offers
type Offer = { id: string; kind: 'person' | 'correction' | 'remembered' | 'playbook'; said: string; means: string };
class LinkProblem extends Error {}
async function askNiko(c: C, path: string, init: { method?: string; token?: string; body?: unknown } = {}): Promise<{ status: number; json: any }> {
  if (!c.env.NIKO_URL || !c.env.LINK_SECRET) throw new LinkProblem('Linking isn’t set up yet.');
  const r = await fetch(`${c.env.NIKO_URL}/api/link${path}`, {
    method: init.method ?? 'GET', redirect: 'manual', signal: AbortSignal.timeout(10_000),
    headers: { 'x-niko-link': c.env.LINK_SECRET, ...(init.token ? { authorization: `Bearer ${init.token}` } : {}), ...(init.body ? { 'content-type': 'application/json' } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  }).catch(() => null);
  if (!r || r.status === 429 || r.status >= 500) throw new LinkProblem('Niko didn’t answer. Try again in a moment.');
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
const linkGone = async (c: C, userId: string) => { await c.get('db').delete(linkedNikos).where(eq(linkedNikos.userId, userId)); await keepLent(c.env, c.get('db'), userId, 'niko', null); };
/** Looks whether the linked Niko's settings changed, and follows them. A link made before settings were shared has none. */
async function pullSettings(c: C, l: { userId: string; token: string; settingsV: string | null }) {
  const db = c.get('db'), token = (await unseal<string>(c.env.ENCRYPTION_KEY, l.token)) ?? '';
  const r = await askNiko(c, `/settings?v=${encodeURIComponent(l.settingsV ?? '')}`, { token });
  if (r.status === 401) return linkGone(c, l.userId);
  const lent = r.status === 200 && r.json.sealed ? await unseal<Lent>(await lentKey(c.env.LINK_SECRET!, token), r.json.sealed).catch(() => null) : null;
  // Only while this is still the link they came through.
  const [still] = await db.update(linkedNikos).set({ settingsAt: new Date(), ...(lent ? { settingsV: String(r.json.v) } : {}) }).where(and(eq(linkedNikos.userId, l.userId), eq(linkedNikos.token, l.token))).returning({ u: linkedNikos.userId });
  if (still && lent) await keepLent(c.env, db, l.userId, 'niko', lentFrom(lent));
}
/** The notes the linked Niko has that this person hasn't answered yet. Read fresh each time; nothing is kept until they say so. */
async function offers(c: C): Promise<{ linked: boolean; mode: 'learn' | 'ask'; problem: string | null; items: Offer[] }> {
  const l = await linkOf(c);
  if (!l) return { linked: false, mode: 'learn', problem: null, items: [] };
  const mode = l.mode === 'ask' ? 'ask' as const : 'learn' as const;
  try {
    const r = await askNiko(c, '/notes', { token: (await unseal<string>(c.env.ENCRYPTION_KEY, l.token)) ?? '' });
    if (r.status === 401) { await linkGone(c, l.userId); return { linked: false, mode, problem: 'The link was ended in Niko.', items: [] }; }
    if (r.status !== 200) throw new LinkProblem('Niko didn’t answer. Try again in a moment.');
    const problem = r.json.place === 'device' ? 'Your Niko keeps its notes on your device, so they can’t be read here.' : r.json.place === 'paused' ? 'Your Niko has no time left, so its notes can’t be read right now.' : null;
    return { linked: true, mode, problem, items: (Array.isArray(r.json.items) ? r.json.items as Offer[] : []).filter((o) => !l.answered.includes(o.id)) };
  } catch (e) {
    if (e instanceof LinkProblem) return { linked: true, mode, problem: e.message, items: [] };
    throw e;
  }
}

/** "Ask when needed": the linked Niko's notes that fit this question, used for this answer only. */
export async function lentNotes(c: C, text: string) {
  if (!isSuperior(c.env) || (await linkOf(c))?.mode !== 'ask') return [];
  const t = text.toLowerCase(), words = searchWords(text).map((w) => w.toLowerCase()).filter((w) => w.length > 2);
  const { items } = await offers(c).catch(() => ({ items: [] as Offer[] }));
  return items.filter((o) => (o.said.length > 1 && t.includes(o.said.toLowerCase())) || words.some((w) => `${o.said} ${o.means}`.toLowerCase().includes(w))).slice(0, 8)
    .map((o) => ({ kind: o.kind, said: o.said, means: o.means, level: 'sure', how: 'From your Niko' }));
}

superior.get('/mind', async (c) => {
  const s = await notesStore(c);
  if (s instanceof Response) return s;
  const [notes, o, h, can] = await Promise.all([listLearned(s.k, c.get('user').id), offers(c), homeOffers(c), homeLinkOn(c.get('db'))]);
  // A note about the same words that says something else: keeping the offer replaces it, so both are shown.
  const known = (x: Offer) => notes.find((n) => n.kind !== 'remembered' && n.said.toLowerCase() === x.said.toLowerCase());
  const items = [...(o.mode === 'ask' ? [] : o.items).map((x) => ({ ...x, from: 'niko' })), ...h.items.map((x) => ({ ...x, from: 'home' }))].filter((x) => !notes.some((n) => n.said.toLowerCase() === x.said.toLowerCase() && n.means.toLowerCase() === x.means.toLowerCase()));
  return c.json({ canLink: canLink(c), linked: o.linked, mode: o.mode, problem: o.problem, home: { can, linked: h.linked, sentAt: h.sentAt }, notes, offers: items.map((x) => ({ ...x, now: known(x)?.means ?? null })) });
});
superior.post('/mind/:id/:act{keep|no}', async (c) => {
  const s = await notesStore(c);
  if (s instanceof Response) return s;
  const u = c.get('user'), id = c.req.param('id'), keep = c.req.param('act') === 'keep';
  if (await tooMany(c, 'superior-mind:' + u.id, 600, 60)) return c.json({ error: 'That’s a lot at once. Try again in a little while.' }, 429);
  // A sentence from home has an id of its own shape; everything else is the linked Niko's.
  const atHome = /^h[0-9a-f]{40}$/.test(id), o = atHome ? { ...(await homeOffers(c)), problem: null } : await offers(c), item = o.items.find((x) => x.id === id);
  if (!item) return c.json({ error: o.problem ?? 'That note is no longer offered.' }, 404);
  if (keep) {
    try { await saveNote(s.k, c.env, u.id, { kind: item.kind, said: item.said, means: item.means, how: atHome ? 'home' : 'linked' }, { cloudflare: false }); }
    catch (e) { if (e instanceof KnError) return c.json({ error: e.message }, e.status); throw e; }
    await syncNotes(c, s.k);
  }
  const t = atHome ? homeNikos : linkedNikos;
  await c.get('db').update(t).set({ answered: sql`${t.answered} || ${JSON.stringify([id])}::jsonb` }).where(eq(t.userId, u.id));
  await audit(c, keep ? 'superior.kept' : 'superior.declined', {}, u.id);
  return c.json({ ok: true });
});
superior.post('/link', async (c) => {
  const u = c.get('user');
  if (await tooMany(c, 'superior-link:' + u.id, 10, 15)) return c.json({ error: 'Too many attempts. Try again in 15 minutes.' }, 429);
  const b = await c.req.json<{ code?: unknown }>().catch(() => ({} as { code?: unknown })), code = normalizeCode(b.code);
  if (code.length !== 8) return c.json({ error: 'Enter the 8 characters Niko shows you.' }, 400);
  try {
    const r = await askNiko(c, '/exchange', { method: 'POST', body: { code } });
    if (r.status !== 200 || typeof r.json.token !== 'string') return c.json({ error: r.status === 400 ? String(r.json.error) : 'Niko didn’t accept the link.' }, 400);
    const token = await seal(c.env.ENCRYPTION_KEY, r.json.token);
    // Linking again keeps what was already answered.
    await c.get('db').insert(linkedNikos).values({ userId: u.id, token }).onConflictDoUpdate({ target: linkedNikos.userId, set: { token, linkedAt: new Date(), settingsV: null, settingsAt: null } });
    // Followed right away; if Niko is slow just now, the next visit does it.
    await pullSettings(c, { userId: u.id, token, settingsV: null }).catch((e) => console.warn('settings from niko:', String(e?.message ?? e)));
  } catch (e) { if (e instanceof LinkProblem) return c.json({ error: e.message }, 503); throw e; }
  await audit(c, 'superior.linked', {}, u.id);
  return c.json({ ok: true });
});
superior.put('/link', async (c) => {
  const b = await c.req.json<{ mode?: unknown }>().catch(() => ({} as { mode?: unknown }));
  if (b.mode !== 'learn' && b.mode !== 'ask') return c.json({ error: 'Choose how to use it.' }, 400);
  await c.get('db').update(linkedNikos).set({ mode: b.mode }).where(eq(linkedNikos.userId, c.get('user').id));
  return c.json({ ok: true });
});
superior.delete('/link', async (c) => {
  const l = await linkOf(c), u = c.get('user');
  if (l) {
    const token = await unseal<string>(c.env.ENCRYPTION_KEY, l.token).catch(() => null);
    // Ended here whatever Niko answers; the token is gone, so nothing can read with it again.
    if (token) await askNiko(c, '/end', { method: 'POST', token }).catch((e) => console.warn('link end:', String(e?.message ?? e)));
    await linkGone(c, u.id);
    await audit(c, 'superior.unlinked', {}, u.id);
  }
  return c.json({ ok: true });
});

// The settings that follow the linked Nikos, where each comes from, and going back to following after changing one here.
superior.get('/settings', async (c) => {
  const page = await takenPage(c.env, c.get('db'), c.get('user').id);
  if (page.news.length) await newsSeen(c.get('db'), c.get('user').id);
  return c.json(page, 200, { 'cache-control': 'no-store' });
});
superior.put('/settings', async (c) => {
  const b = await c.req.json<{ follow?: unknown }>().catch(() => ({} as { follow?: unknown })), u = c.get('user');
  if (!TAKEN.includes(b.follow as Taken)) return c.json({ error: 'Choose a setting.' }, 400);
  await followAgain(c.env, c.get('db'), u.id, b.follow as Taken);
  await audit(c, 'superior.follows', { setting: b.follow as string }, u.id);
  return c.json(await takenPage(c.env, c.get('db'), u.id), 200, { 'cache-control': 'no-store' });
});

// Niko at home: a code to type into irori, and the end of the link (its hub's next call is refused, so it stops too).
superior.post('/home', homeCode);
superior.delete('/home', async (c) => {
  const u = c.get('user');
  const gone = await c.get('db').delete(homeNikos).where(eq(homeNikos.userId, u.id)).returning({ t: homeNikos.tokenHash });
  await endLine(c.env, u.id);
  await keepLent(c.env, c.get('db'), u.id, 'home', null);
  if (gone[0]?.t) { await forgetTalk(c.env, c.get('db'), u.id); await audit(c, 'superior.home_unlinked', {}, u.id); }
  return c.json({ ok: true });
});
// What irori lets Niko see and ask for. Chosen there, asked now, and not kept: with the hub away it isn't known here.
superior.get('/home', async (c) => {
  if (!(await homeOf(c))?.tokenHash) return c.json({ linked: false, can: await homeLinkOn(c.get('db')) });
  if (await tooMany(c, 'superior-home:' + c.get('user').id, 60, 15)) return c.json({ error: 'That’s a lot at once. Try again in a little while.' }, 429);
  const r = await askHome(c.env, c.get('user').id, { do: 'may' });
  return c.json({ linked: true, can: true, may: r.may ? { rooms: r.may.rooms === true, lists: r.may.lists === true, doors: r.may.doors === true, change: r.may.change === true } : null });
});

// ---------------------------------------------------------------- Activity: this person's own entries, in plain words
const SAID: Record<string, string> = {
  'superior.open': 'Opened', 'superior.app_on': 'Switched on', 'superior.app_off': 'Switched off', 'superior.app_linked': 'Let Niko read', 'superior.app_unlinked': 'Stopped Niko reading', 'superior.private_on': 'Let the AI read private things from', 'superior.private_off': 'Kept from the AI: private things from', 'superior.changes_on': 'Let Niko prepare changes in', 'superior.changes_off': 'Stopped Niko changing', 'superior.shift_moved': 'You moved a shift in', 'superior.shift_added': 'You added a shift in', 'superior.changed': 'You made a change in', 'superior.card_drawn': 'You drew today’s card in', 'superior.card_for_you': 'Niko drew today’s card for you in', 'superior.read': 'Looked something up in', 'superior.bots': 'Gave your bots a task in', 'superior.goal_started': 'You said yes to a goal for your bots in', 'superior.goal_stopped': 'You stopped a goal in', 'superior.goals_stopped': 'You stopped everything I gave your bots in', 'superior.watch': 'Checked what’s coming up in', 'superior.alerts_on': 'Turned on alerts on a device', 'superior.alerts_off': 'Turned off alerts on a device', 'superior.telegram_on': 'Linked your Telegram chat for updates', 'superior.telegram_off': 'Stopped updates on Telegram', 'superior.kept': 'Kept a note from Niko', 'superior.declined': 'Turned down a note from Niko',
  'superior.follows': 'Followed your Nikos again for a setting', 'superior.linked': 'Linked Niko', 'superior.unlinked': 'Ended the link with Niko', 'superior.home_linked': 'Linked Niko at home', 'superior.home_unlinked': 'Ended the link with Niko at home', 'signup.joined': 'Joined Superior Niko', 'invite.accepted': 'Joined from an invite',
};
superior.get('/activity', async (c) => {
  const [rows, apps] = await Promise.all([
    c.get('db').select({ id: auditLog.id, action: auditLog.action, detail: auditLog.detail, at: auditLog.createdAt }).from(auditLog)
      .where(and(eq(auditLog.userId, c.get('user').id), inArray(auditLog.action, Object.keys(SAID)))).orderBy(desc(auditLog.createdAt)).limit(100),
    mine(c),
  ]);
  // An app that has been retired is not named here either.
  return c.json({ items: rows.flatMap((r) => {
    const slug = r.detail?.slug, app = slug ? apps.find((a) => a.slug === slug) : null;
    return slug && !app ? [] : [{ id: r.id, at: r.at, text: app ? `${SAID[r.action]} ${app.name}` : SAID[r.action], slug: app?.slug ?? null }];
  }) });
});
