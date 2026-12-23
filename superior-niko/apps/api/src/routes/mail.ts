// Admin portal · Email: the Niko mail domains, how long mail may be kept, the largest email accepted, names nobody can
// take, and each person's address and counts today. Who has Niko's email is the AI option "Niko's email" (default and
// per person); how many emails each person may send a day is a limit (Admin · Limits, default 20).
import { and, desc, eq, gt, inArray, isNotNull, ne, sql } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { mailBoxes, mailContacts, mailDaily, mailItems, mailOld, mailOwn, users } from '@niko/db';
import { aiAllowed, aiOff, cleanAiAccess, MAIL_DOMAINS, MAIL_RESERVED, accountLimits, cleanAccountLimits, cleanMailPrefs, isEmail, mailHandleOk, type MailFolder, type MailFlags, type MailView } from '@niko/shared';
import type { AppEnv } from '../env';
import { audit, requireAdmin, tooMany } from '../lib/session';
import { aiDefaults, offFor } from '../access';
import { accountDefaults, accountLimitsFor } from '../limits';
import { hmacSha256Hex } from '../lib/crypto';
import { codeBlock, sendEmail } from '../lib/email';
import { cleanMailSettings, mailSettings, openContent, reservedName, saveMailSettings, sealContent, sweep, today } from '../nikoMail';
import { cleanSend, sealBrevo, sendOf, serviceToday } from '../nikoMailSend';

export const adminMail = new Hono<AppEnv>();
adminMail.use('*', requireAdmin);
adminMail.get('/', async (c) => {
  const db = c.get('db');
  const [set, defaults, limits, people, boxes, counts] = await Promise.all([
    mailSettings(db), aiDefaults(db, true), accountDefaults(db, true),
    db.select({ id: users.id, name: users.name, email: users.email, role: users.role, aiAccess: users.aiAccess, accountLimits: users.accountLimits }).from(users).orderBy(users.createdAt),
    db.select().from(mailBoxes), db.select().from(mailDaily).where(eq(mailDaily.day, today())),
  ]);
  const send = sendOf(set), used = await serviceToday(db);
  return c.json({
    settings: { ...set, send: undefined }, domains: MAIL_DOMAINS,
    sending: { resend: { ready: !!c.env.RESEND_API_KEY, daily: send.resendDaily, reserve: send.reserve, today: used.resend ?? 0 }, brevo: { ready: !!send.brevoKeyEnc, daily: send.brevoDaily, today: used.brevo ?? 0 } }, builtInReserved: MAIL_RESERVED, defaultOn: !aiOff(defaults, {}).includes('ag:mail'),
    people: people.map((p) => {
      const box = boxes.find((b) => b.userId === p.id), day = counts.find((d) => d.userId === p.id);
      return { id: p.id, name: p.name || p.email, address: box ? `${box.handle}@${box.domain}` : null, on: aiAllowed(aiOff(defaults, cleanAiAccess(p.aiAccess), p.role === 'admin'), 'ag:mail'),
        sendsADay: accountLimits(limits, cleanAccountLimits(p.accountLimits)).mailSends, ownLimit: cleanAccountLimits(p.accountLimits).mailSends !== undefined, sentToday: day?.sent ?? 0, receivedToday: day?.received ?? 0 };
    }),
  });
});
adminMail.patch('/', async (c) => {
  const db = c.get('db');
  const before = await mailSettings(db);
  const b = await c.req.json<Record<string, unknown>>();
  // Sending amounts can change here; the Brevo key only through PUT /brevo (it is sealed, never sent back).
  const s0 = sendOf(before), sb = (b.send && typeof b.send === 'object' ? b.send : {}) as Record<string, unknown>;
  const send = cleanSend({ ...s0, resendDaily: sb.resendDaily ?? s0.resendDaily, reserve: sb.reserve ?? s0.reserve, brevoDaily: sb.brevoDaily ?? s0.brevoDaily, brevoKeyEnc: s0.brevoKeyEnc });
  const next = cleanMailSettings({ ...before, ...b, send, domains: { ...before.domains, ...(b.domains as object | undefined) } });
  // A name that someone already has can't be reserved out from under them.
  const taken = next.reserved.filter((r) => !before.reserved.includes(r));
  if (taken.length) {
    const has = await db.select({ handle: mailBoxes.handle }).from(mailBoxes).where(inArray(mailBoxes.handle, taken));
    if (has.length) return c.json({ error: `${has.map((h) => h.handle).join(', ')} is already someone’s address.` }, 400);
  }
  await saveMailSettings(db, next);
  await audit(c, 'admin.mail.changed', { domains: Object.entries(next.domains).filter(([, v]) => v).map(([k]) => k).join(', '), keepMax: next.keepMax, maxMB: next.maxMB, reserved: next.reserved.length }, c.get('user').id);
  return c.json({ settings: { ...next, send: undefined } });
});
adminMail.put('/brevo', async (c) => {
  const key = String((await c.req.json<{ key?: unknown }>()).key ?? '').trim();
  if (key.length < 20 || /\s/.test(key)) return c.json({ error: 'Paste the Brevo API key (it starts with xkeysib-).' }, 400);
  const db = c.get('db'), set = await mailSettings(db);
  await saveMailSettings(db, { ...set, send: { ...sendOf(set), brevoKeyEnc: await sealBrevo(c.env, key) } });
  await audit(c, 'admin.mail.brevo', { set: true }, c.get('user').id);
  return c.json({ ok: true });
});
adminMail.delete('/brevo', async (c) => {
  const db = c.get('db'), set = await mailSettings(db);
  await saveMailSettings(db, { ...set, send: { ...sendOf(set), brevoKeyEnc: null } });
  await audit(c, 'admin.mail.brevo', { set: false }, c.get('user').id);
  return c.json({ ok: true });
});

/** One person: Niko's email on or off (their own AI option change) and their sends a day (their own limit). */
adminMail.put('/people/:id', async (c) => {
  const db = c.get('db');
  const b = await c.req.json<{ on?: unknown; sendsADay?: unknown }>();
  const target = (await db.select().from(users).where(eq(users.id, c.req.param('id'))).limit(1))[0];
  if (!target) return c.json({ error: 'No such user.' }, 404);
  const defaults = await aiDefaults(db, true);
  const access = cleanAiAccess(target.aiAccess);
  if (typeof b.on === 'boolean') {
    const defaultIsOn = !aiOff(defaults, {}).includes('ag:mail');
    if (b.on === defaultIsOn) delete access['ag:mail']; else access['ag:mail'] = b.on;
  }
  const limits = cleanAccountLimits(target.accountLimits) as Record<string, unknown>;
  if (b.sendsADay === null) delete limits.mailSends;
  else if (b.sendsADay !== undefined) {
    const v = cleanAccountLimits({ mailSends: b.sendsADay }).mailSends;
    if (v === undefined) return c.json({ error: 'Choose one of the amounts.' }, 400);
    limits.mailSends = v;
  }
  await db.update(users).set({ aiAccess: access, accountLimits: limits }).where(eq(users.id, target.id));
  await audit(c, 'admin.mail.person', { target: target.email, on: b.on, sendsADay: b.sendsADay }, c.get('user').id);
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- the person's own: Settings · Niko's email, Inbox
type C = Context<AppEnv>;
const FOLDERS: MailFolder[] = ['inbox', 'waiting', 'screener', 'sent'];
const CHANGE_DAYS = 30, OWN_MAX = 5, CODE_MINUTES = 15, CODE_TRIES = 5;
export const nikoMail = new Hono<AppEnv>();
// Everything here needs the option; the inbox and settings simply aren't there without it.
nikoMail.use('*', async (c, next) => {
  if (!aiAllowed(await offFor(c.get('db'), c.get('user')), 'ag:mail')) return c.json({ error: 'Niko’s email isn’t included in your plan.' }, 403);
  await next();
});
const boxOf = async (c: C) => (await c.get('db').select().from(mailBoxes).where(eq(mailBoxes.userId, c.get('user').id)).limit(1))[0];

nikoMail.get('/', async (c) => {
  const db = c.get('db'), u = c.get('user');
  // The person's time zone, kept for answers to their own emails (which arrive with no device to ask).
  const tz = Number(c.req.query('tz'));
  const [set, box, own, day, limits] = await Promise.all([mailSettings(db), boxOf(c),
    db.select().from(mailOwn).where(eq(mailOwn.userId, u.id)).orderBy(mailOwn.createdAt),
    db.select().from(mailDaily).where(and(eq(mailDaily.userId, u.id), eq(mailDaily.day, today()))).limit(1), accountLimitsFor(db, u)]);
  if (box && Number.isInteger(tz) && Math.abs(tz) <= 840 && cleanMailPrefs(box.prefs, set.keepMax).tz !== tz) await db.update(mailBoxes).set({ prefs: { ...box.prefs, tz } }).where(eq(mailBoxes.userId, u.id));
  const canChange = box ? new Date(box.changedAt.getTime() + CHANGE_DAYS * 86400_000) : null;
  return c.json({
    address: box ? `${box.handle}@${box.domain}` : null, handle: box?.handle ?? '', domain: box?.domain ?? MAIL_DOMAINS.find((d) => set.domains[d]) ?? MAIL_DOMAINS[0],
    domains: MAIL_DOMAINS.filter((d) => set.domains[d]), changeFrom: canChange && canChange.getTime() > Date.now() && box!.createdAt.getTime() !== box!.changedAt.getTime() ? canChange.getTime() : null,
    prefs: cleanMailPrefs(box?.prefs, set.keepMax), keepMax: set.keepMax,
    own: own.map((o) => ({ id: o.id, address: o.address, verified: !!o.verifiedAt })),
    today: { sent: day[0]?.sent ?? 0, received: day[0]?.received ?? 0, cap: limits.mailSends },
  });
});

/** Takes or changes the address. A change is allowed once every 30 days; the old one keeps working for 30 days. */
nikoMail.post('/box', async (c) => {
  const db = c.get('db'), u = c.get('user');
  const b = await c.req.json<{ handle?: unknown; domain?: unknown }>();
  const handle = String(b.handle ?? '').trim().toLowerCase(), domain = String(b.domain ?? '');
  const set = await mailSettings(db);
  if (!(MAIL_DOMAINS as readonly string[]).includes(domain) || !set.domains[domain]) return c.json({ error: 'Choose one of the domains.' }, 400);
  if (!mailHandleOk(handle)) return c.json({ error: 'Use 3 to 30 letters, numbers, dots or hyphens, starting and ending with a letter or number.' }, 400);
  if (reservedName(set, handle)) return c.json({ error: 'That name is kept for Niko itself. Try another.' }, 400);
  if (await tooMany(c, `mail-box:${u.id}`, 20, 60)) return c.json({ error: 'Too many tries. Wait a while.' }, 429);
  const box = await boxOf(c);
  if (box && box.handle === handle && box.domain === domain) return c.json({ ok: true });
  if (box && box.createdAt.getTime() !== box.changedAt.getTime() && Date.now() - box.changedAt.getTime() < CHANGE_DAYS * 86400_000) return c.json({ error: 'You can change it once every 30 days.' }, 400);
  const [other, held] = await Promise.all([
    db.select({ id: mailBoxes.userId }).from(mailBoxes).where(and(eq(mailBoxes.handle, handle), ne(mailBoxes.userId, u.id))).limit(1),
    db.select({ id: mailOld.userId }).from(mailOld).where(and(eq(mailOld.handle, handle), ne(mailOld.userId, u.id), gt(mailOld.until, new Date()))).limit(1),
  ]);
  if (other.length || held.length) return c.json({ error: 'Someone already has that name. Try another.' }, 409);
  try {
    if (!box) await db.insert(mailBoxes).values({ userId: u.id, handle, domain });
    else {
      // Mail to the old name still reaches this person for 30 days, and nobody else can take it meanwhile.
      if (box.handle !== handle) await db.insert(mailOld).values({ handle: box.handle, userId: u.id, until: new Date(Date.now() + CHANGE_DAYS * 86400_000) })
        .onConflictDoUpdate({ target: mailOld.handle, set: { userId: u.id, until: new Date(Date.now() + CHANGE_DAYS * 86400_000) } });
      await db.delete(mailOld).where(and(eq(mailOld.handle, handle), eq(mailOld.userId, u.id)));
      await db.update(mailBoxes).set({ handle, domain, changedAt: new Date() }).where(eq(mailBoxes.userId, u.id));
    }
  } catch { return c.json({ error: 'Someone already has that name. Try another.' }, 409); } // the unique index won a race
  await audit(c, box ? 'mail.address.changed' : 'mail.address.made', { address: `${handle}@${domain}` }, u.id);
  return c.json({ ok: true, address: `${handle}@${domain}` });
});

nikoMail.patch('/prefs', async (c) => {
  const db = c.get('db'), u = c.get('user');
  const box = await boxOf(c);
  if (!box) return c.json({ error: 'Choose Niko’s address first.' }, 400);
  const set = await mailSettings(db);
  const prefs = cleanMailPrefs({ ...cleanMailPrefs(box.prefs, set.keepMax), ...await c.req.json<object>() }, set.keepMax);
  // Copies go only to one of the person's own verified addresses.
  if (prefs.copyTo && !(await db.select({ id: mailOwn.id }).from(mailOwn).where(and(eq(mailOwn.userId, u.id), eq(mailOwn.address, prefs.copyTo), isNotNull(mailOwn.verifiedAt))).limit(1)).length) return c.json({ error: 'Copies can only go to one of your verified addresses.' }, 400);
  await db.update(mailBoxes).set({ prefs: prefs as unknown as Record<string, unknown> }).where(eq(mailBoxes.userId, u.id));
  return c.json({ prefs });
});

// ---------------------------------------------------------------- the person's own addresses (who may ask Niko to do things)
const codeHash = (c: C, id: string, code: string) => hmacSha256Hex(`${c.env.ENCRYPTION_KEY}:mail-own`, `${id}:${code}`);
nikoMail.post('/own', async (c) => {
  const db = c.get('db'), u = c.get('user');
  const address = String((await c.req.json<{ address?: unknown }>()).address ?? '').trim().toLowerCase();
  if (!isEmail(address) || address.length > 254) return c.json({ error: 'Enter an email address.' }, 400);
  if ((MAIL_DOMAINS as readonly string[]).includes(address.split('@')[1]!)) return c.json({ error: 'Use one of your own addresses, not a Niko one.' }, 400);
  if (await tooMany(c, `mail-own:${u.id}`, 6, 60)) return c.json({ error: 'Too many codes asked for. Wait a while.' }, 429);
  const own = await db.select().from(mailOwn).where(eq(mailOwn.userId, u.id));
  if (own.length >= OWN_MAX && !own.some((o) => o.address === address)) return c.json({ error: `${OWN_MAX} addresses is the most.` }, 400);
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, '0');
  const [row] = await db.insert(mailOwn).values({ userId: u.id, address }).onConflictDoUpdate({ target: [mailOwn.userId, mailOwn.address], set: { tries: 0 } }).returning();
  if (row!.verifiedAt) return c.json({ id: row!.id, verified: true });
  await db.update(mailOwn).set({ codeHash: await codeHash(c, row!.id, code), codeExpires: new Date(Date.now() + CODE_MINUTES * 60_000), tries: 0 }).where(eq(mailOwn.id, row!.id));
  const sent = await sendEmail(c.env, address, 'Your code for Niko', 'Confirm this address', `Enter this code in Niko to let ${u.name || 'you'} give Niko instructions from this address. It works for ${CODE_MINUTES} minutes.`, undefined, codeBlock('Code', code));
  if (!sent) return c.json({ error: 'The code couldn’t be sent just now. Try again later.' }, 502);
  await audit(c, 'mail.own.code', { address }, u.id);
  return c.json({ id: row!.id, verified: false });
});
nikoMail.post('/own/:id/verify', async (c) => {
  const db = c.get('db'), u = c.get('user');
  const row = (await db.select().from(mailOwn).where(and(eq(mailOwn.id, c.req.param('id')), eq(mailOwn.userId, u.id))).limit(1))[0];
  if (!row) return c.json({ error: 'Not found.' }, 404);
  if (row.verifiedAt) return c.json({ ok: true });
  const code = String((await c.req.json<{ code?: unknown }>()).code ?? '').replace(/\D/g, '');
  if (!row.codeHash || !row.codeExpires || row.codeExpires.getTime() < Date.now() || row.tries >= CODE_TRIES) return c.json({ error: 'That code has expired. Ask for a new one.' }, 400);
  // The try is counted before checking, so guesses can't run in parallel past the limit.
  const [counted] = await db.update(mailOwn).set({ tries: sql`${mailOwn.tries} + 1` }).where(and(eq(mailOwn.id, row.id), sql`${mailOwn.tries} < ${CODE_TRIES}`)).returning();
  if (!counted || code.length !== 6 || await codeHash(c, row.id, code) !== row.codeHash) return c.json({ error: 'That code isn’t right.' }, 400);
  await db.update(mailOwn).set({ verifiedAt: new Date(), codeHash: null, codeExpires: null }).where(eq(mailOwn.id, row.id));
  await audit(c, 'mail.own.verified', { address: row.address }, u.id);
  return c.json({ ok: true });
});
nikoMail.delete('/own/:id', async (c) => {
  const db = c.get('db'), u = c.get('user');
  const row = (await db.select().from(mailOwn).where(and(eq(mailOwn.id, c.req.param('id')), eq(mailOwn.userId, u.id))).limit(1))[0];
  if (!row) return c.json({ ok: true });
  await db.delete(mailOwn).where(eq(mailOwn.id, row.id));
  // Copies stop going to an address that is no longer theirs.
  const box = await boxOf(c), set = await mailSettings(db);
  const prefs = cleanMailPrefs(box?.prefs, set.keepMax);
  if (box && prefs.copyTo === row.address) await db.update(mailBoxes).set({ prefs: { ...prefs, copyTo: null } as unknown as Record<string, unknown> }).where(eq(mailBoxes.userId, u.id));
  await audit(c, 'mail.own.removed', { address: row.address }, u.id);
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- mail
async function view(c: C, r: typeof mailItems.$inferSelect): Promise<MailView> {
  const content = await openContent(c.env, r.contentEnc);
  return { id: r.id, folder: r.folder as MailFolder, trust: r.trust as MailView['trust'], from: r.fromAddr, fromName: content.fromName, to: r.toAddr, subject: content.subject, text: content.text, at: r.createdAt.getTime(), state: r.state as MailView['state'], flags: r.flags as unknown as MailFlags };
}
nikoMail.get('/items', async (c) => {
  const db = c.get('db'), u = c.get('user');
  const folder = (FOLDERS as string[]).includes(c.req.query('folder') ?? '') ? c.req.query('folder') as MailFolder : 'inbox';
  const box = await boxOf(c);
  if (!box) return c.json({ items: [], counts: { inbox: 0, waiting: 0, screener: 0, sent: 0 } });
  await sweep(db, u.id, cleanMailPrefs(box.prefs, (await mailSettings(db)).keepMax)); // old mail goes when the inbox opens too
  const [rows, counts] = await Promise.all([
    db.select().from(mailItems).where(and(eq(mailItems.userId, u.id), eq(mailItems.folder, folder))).orderBy(desc(mailItems.createdAt)).limit(100),
    db.select({ folder: mailItems.folder, n: sql<number>`count(*)::int` }).from(mailItems).where(eq(mailItems.userId, u.id)).groupBy(mailItems.folder),
  ]);
  // The list needs no text: only the sealed part that names it is opened.
  const items = await Promise.all(rows.map(async (r) => { const v = await view(c, r); return { ...v, text: v.text.slice(0, 140) }; }));
  return c.json({ items, counts: Object.fromEntries(FOLDERS.map((f) => [f, counts.find((x) => x.folder === f)?.n ?? 0])) });
});
const itemRow = async (c: C) => (await c.get('db').select().from(mailItems).where(and(eq(mailItems.id, c.req.param('id') ?? ''), eq(mailItems.userId, c.get('user').id))).limit(1))[0];
/** "It's safe": the sender becomes a contact and their mail moves to the inbox. */
nikoMail.post('/items/:id/safe', async (c) => {
  const db = c.get('db'), u = c.get('user'), r = await itemRow(c);
  if (!r) return c.json({ error: 'Not found.' }, 404);
  await db.insert(mailContacts).values({ userId: u.id, address: r.fromAddr }).onConflictDoUpdate({ target: [mailContacts.userId, mailContacts.address], set: { blocked: false } });
  await db.update(mailItems).set({ folder: 'inbox', trust: 'contact' }).where(and(eq(mailItems.userId, u.id), eq(mailItems.fromAddr, r.fromAddr), eq(mailItems.folder, 'screener')));
  await audit(c, 'mail.sender.safe', { sender: r.fromAddr }, u.id);
  return c.json({ ok: true });
});
/** Blocks the sender (their mail is turned away from now on) and deletes what they sent. */
nikoMail.post('/items/:id/block', async (c) => {
  const db = c.get('db'), u = c.get('user'), r = await itemRow(c);
  if (!r) return c.json({ error: 'Not found.' }, 404);
  await db.insert(mailContacts).values({ userId: u.id, address: r.fromAddr, blocked: true }).onConflictDoUpdate({ target: [mailContacts.userId, mailContacts.address], set: { blocked: true } });
  await db.delete(mailItems).where(and(eq(mailItems.userId, u.id), eq(mailItems.fromAddr, r.fromAddr), ne(mailItems.folder, 'sent')));
  await audit(c, 'mail.sender.blocked', { sender: r.fromAddr }, u.id);
  return c.json({ ok: true });
});
/** Undo filing: the email stays, what Niko kept from it goes. */
nikoMail.post('/items/:id/unfile', async (c) => {
  const db = c.get('db'), r = await itemRow(c);
  if (!r) return c.json({ error: 'Not found.' }, 404);
  const { filed: _f, ...content } = await openContent(c.env, r.contentEnc);
  const { filed: _k, ...flags } = r.flags as Record<string, unknown>;
  await db.update(mailItems).set({ state: 'read', contentEnc: await sealContent(c.env, content), flags }).where(eq(mailItems.id, r.id));
  return c.json({ ok: true });
});
nikoMail.delete('/items/:id', async (c) => {
  await c.get('db').delete(mailItems).where(and(eq(mailItems.id, c.req.param('id')), eq(mailItems.userId, c.get('user').id)));
  return c.json({ ok: true });
});
