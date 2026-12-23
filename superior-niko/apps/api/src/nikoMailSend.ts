// Niko's own email: sending. Replies go out from the person's Niko address through the admin's sending services in
// order: Resend (already used for sign-in and invite mail, so part of its daily allowance is kept for those), then
// Brevo with the admin's key. Each person has a daily limit (Admin · Limits). Niko only ever replies, and only to the
// address an email came from (never its Reply-To): to the person's own verified address, or to a contact after the
// person's OK. Screener mail and automatic mail are never answered.
import { and, eq, sql } from 'drizzle-orm';
import { mailBoxes, mailContacts, mailDaily, mailItems, mailServiceDaily, type Db, type User } from '@niko/db';
import { cleanMailPrefs, type MailFlags } from '@niko/shared';
import type { Env } from './env';
import { seal, unseal } from './lib/crypto';
import { accountLimitsFor } from './limits';
import { countDay, mailSettings, openContent, sealContent, today, type MailSettings } from './nikoMail';

export class MailLimit extends Error {}
export interface SendSettings { resendDaily: number; reserve: number; brevoKeyEnc: string | null; brevoDaily: number }
export const SEND_DEFAULT: SendSettings = { resendDaily: 100, reserve: 30, brevoKeyEnc: null, brevoDaily: 300 };
export function cleanSend(v: unknown): SendSettings {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const n = (x: unknown, d: number, max: number) => (typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= max ? x : d);
  const resendDaily = n(o.resendDaily, SEND_DEFAULT.resendDaily, 100_000);
  return { resendDaily, reserve: Math.min(n(o.reserve, SEND_DEFAULT.reserve, 100_000), resendDaily), brevoKeyEnc: typeof o.brevoKeyEnc === 'string' ? o.brevoKeyEnc : null, brevoDaily: n(o.brevoDaily, SEND_DEFAULT.brevoDaily, 100_000) };
}
export const sendOf = (set: MailSettings) => cleanSend(set.send);

export async function serviceToday(db: Db): Promise<Record<string, number>> {
  const rows = await db.select().from(mailServiceDaily).where(eq(mailServiceDaily.day, today()));
  return Object.fromEntries(rows.map((r) => [r.service, r.sent]));
}
async function countService(db: Db, service: string) {
  await db.insert(mailServiceDaily).values({ service, day: today(), sent: 1 }).onConflictDoUpdate({ target: [mailServiceDaily.service, mailServiceDaily.day], set: { sent: sql`${mailServiceDaily.sent} + 1` } });
}

export interface Outgoing { from: { address: string; name: string }; to: string; subject: string; text: string; inReplyTo?: string; auto?: boolean }
const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();
/** Sends through the first service with room today. Returns the service used. */
export async function sendMail(env: Env, db: Db, set: MailSettings, m: Outgoing): Promise<'resend' | 'brevo'> {
  const send = sendOf(set), used = await serviceToday(db);
  const headers: Record<string, string> = {};
  if (m.inReplyTo) { headers['In-Reply-To'] = oneLine(m.inReplyTo); headers['References'] = oneLine(m.inReplyTo); }
  // Marks Niko's own answers as automatic, so other auto-responders leave them alone (no mail loops).
  if (m.auto) headers['Auto-Submitted'] = 'auto-replied';
  const name = oneLine(m.from.name).replace(/["<>]/g, '').slice(0, 80), subject = oneLine(m.subject).slice(0, 300);
  let last = 'No sending service is set up.';
  if (env.RESEND_API_KEY && (used.resend ?? 0) < send.resendDaily - send.reserve) {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: `${name} <${m.from.address}>`, to: [m.to], subject, text: m.text, headers }) }).catch(() => null);
    if (r?.ok) { await countService(db, 'resend'); return 'resend'; }
    last = `Resend refused it (${r?.status ?? 'unreachable'}).`;
  }
  const key = send.brevoKeyEnc ? await unseal<string>(env.ENCRYPTION_KEY, send.brevoKeyEnc) : null;
  if (key && (used.brevo ?? 0) < send.brevoDaily) {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name, email: m.from.address }, to: [{ email: m.to }], subject, textContent: m.text, headers }) }).catch(() => null);
    if (r?.ok) { await countService(db, 'brevo'); return 'brevo'; }
    last = `Brevo refused it (${r?.status ?? 'unreachable'}).`;
  }
  throw new MailLimit(env.RESEND_API_KEY || key ? `Niko’s email can’t send more today. ${last}` : last);
}
export const sealBrevo = (env: Env, key: string) => seal(env.ENCRYPTION_KEY, key);

/** The line under every email Niko sends, so people know who they are talking to. */
export const signatureOf = (user: { name: string }, own: string) => own.trim() || `Niko · ${user.name ? `${user.name}’s` : 'your'} AI assistant`;

/** Replies to one email in the person's Niko mail, from their Niko address. Checks every rule again here. */
export async function replyTo(env: Env, db: Db, user: User, itemId: string, body: string, opts: { auto?: boolean } = {}): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(itemId)) throw new Error('That email can’t be found.');
  const [item, box, set] = await Promise.all([
    db.select().from(mailItems).where(and(eq(mailItems.id, itemId), eq(mailItems.userId, user.id))).limit(1).then((r) => r[0]),
    db.select().from(mailBoxes).where(eq(mailBoxes.userId, user.id)).limit(1).then((r) => r[0]), mailSettings(db)]);
  if (!item || !box) throw new Error('That email can’t be found.');
  const flags = item.flags as unknown as MailFlags;
  if (item.folder === 'screener' || item.folder === 'sent' || item.trust === 'other') throw new Error('Niko doesn’t reply to mail in the Screener.');
  if (flags.bulk) throw new Error('That’s automatic mail. Niko doesn’t reply to it.');
  const cap = (await accountLimitsFor(db, user)).mailSends;
  const day = (await db.select().from(mailDaily).where(and(eq(mailDaily.userId, user.id), eq(mailDaily.day, today()))).limit(1))[0];
  if ((day?.sent ?? 0) >= cap) throw new MailLimit(`Niko’s address has sent its ${cap} emails for today.`);
  const prefs = cleanMailPrefs(box.prefs, set.keepMax);
  const content = await openContent(env, item.contentEnc);
  const subject = /^re:/i.test(content.subject) ? content.subject : `Re: ${content.subject || 'your email'}`;
  const text = `${body.trim()}\n\n-- \n${signatureOf(user, prefs.signature)}`;
  const from = { address: `${box.handle}@${box.domain}`, name: `Niko · ${user.name || 'AI assistant'}` };
  await sendMail(env, db, set, { from, to: item.fromAddr, subject, text, inReplyTo: item.messageId || undefined, auto: opts.auto });
  await countDay(db, user.id, 'sent');
  await db.insert(mailItems).values({ userId: user.id, folder: 'sent', trust: 'you', fromAddr: from.address, toAddr: item.fromAddr, contentEnc: await sealContent(env, { fromName: from.name, subject, text }),
    inReplyTo: item.messageId || null, flags: { signed: true, spf: 'pass', dkim: 'pass', dmarc: 'pass', unsafe: [], bulk: false, attachments: [], ...(opts.auto ? { auto: true } : {}) }, state: 'read' });
  await db.update(mailItems).set({ state: 'replied', folder: item.folder === 'waiting' ? 'inbox' : item.folder }).where(eq(mailItems.id, item.id));
  // Someone Niko has written to for the person is a contact from now on.
  if (item.trust === 'contact') await db.insert(mailContacts).values({ userId: user.id, address: item.fromAddr }).onConflictDoNothing();
}
