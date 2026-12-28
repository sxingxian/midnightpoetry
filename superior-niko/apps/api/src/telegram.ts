// Niko writing to the person on Telegram, through their own bot (Connections). Only to the one private chat they linked with a
// one-time code: anyone can find a bot and write to it, so a chat is never taken from who wrote. The chat, and the code's hash
// while one waits, are kept in the bot's own sealed record, so removing or changing the bot ends them too.
import { and, eq } from 'drizzle-orm';
import { connections, users, type Db } from '@niko/db';
import { cleanAlertPrefs, zoneOk, type Permissions } from '@niko/shared';
import type { Env } from './env';
import { randomToken, safeEqual, seal, sha256, unseal } from './lib/crypto';

type Bot = typeof connections.$inferSelect;
type Secret = { token: string; hookSecret: string; chat?: string; linkHash?: string; linkUntil?: string; linkZone?: string };
/** Telegram's own limit for the words under a picture. */
const CAPTION_MAX = 1024;
const MINUTES = 10, BOT = 'telegram-bot', APP = 'https://app.midnightpoetry.studio/';

async function botOf(env: Env, db: Db, userId: string): Promise<{ bot: Bot; s: Secret } | null> {
  const [bot] = await db.select().from(connections).where(and(eq(connections.userId, userId), eq(connections.provider, BOT))).limit(1);
  const s = bot ? await unseal<Secret>(env.ENCRYPTION_KEY, bot.secretEnc).catch(() => null) : null;
  return bot && s?.token ? { bot, s } : null;
}
/** Keeps a change only if nothing else changed the record meanwhile, so a code works once. */
const keep = async (env: Env, db: Db, bot: Bot, s: Secret): Promise<boolean> =>
  (await db.update(connections).set({ secretEnc: await seal(env.ENCRYPTION_KEY, s), updatedAt: new Date() }).where(and(eq(connections.id, bot.id), eq(connections.secretEnc, bot.secretEnc!))).returning({ id: connections.id })).length > 0;
const plain = ({ token, hookSecret, chat }: Secret): Secret => ({ token, hookSecret, ...(chat ? { chat } : {}) });

export interface TelegramState { /** "@name", or null when no bot is connected. */ bot: string | null; linked: boolean }
export async function telegramState(env: Env, db: Db, userId: string): Promise<TelegramState> {
  const b = await botOf(env, db, userId);
  return { bot: b ? String(b.bot.meta.label ?? 'your bot') : null, linked: !!b?.s.chat };
}

/** The address that opens the bot with a one-time code in its Start button; null without a bot. Only the code's hash is kept. */
export async function startLink(env: Env, db: Db, userId: string, zone: unknown): Promise<string | null> {
  const b = await botOf(env, db, userId), name = /^@(\w{3,64})$/.exec(String(b?.bot.meta.label ?? ''))?.[1];
  if (!b || !name) return null;
  const code = randomToken(24);
  const kept = await keep(env, db, b.bot, { ...plain(b.s), linkHash: await sha256(code), linkUntil: String(Date.now() + MINUTES * 60_000), ...(zoneOk(zone) ? { linkZone: zone as string } : {}) });
  return kept ? `https://t.me/${name}?start=${code}` : null;
}

/** A Start with a code in it. `not`: some other message. Such a Start never reaches the inbox, right or wrong. */
export async function takeStart(env: Env, db: Db, bot: Bot, m: any): Promise<'not' | 'no' | 'linked'> {
  const code = /^\/start ([\w-]{32})$/.exec(String(m?.text ?? '').trim())?.[1];
  if (!code) return 'not';
  const s = await unseal<Secret>(env.ENCRYPTION_KEY, bot.secretEnc);
  // Only the person's own private chat: in a group, everyone there would read it.
  if (!s?.linkHash || !(Number(s.linkUntil) > Date.now()) || m.chat?.type !== 'private' || !m.from?.id || m.from.is_bot || m.from.id !== m.chat.id || !safeEqual(await sha256(code), s.linkHash)) return 'no';
  if (!(await keep(env, db, bot, { ...plain(s), chat: String(m.chat.id) }))) return 'no';
  const [u] = await db.select().from(users).where(eq(users.id, bot.userId)).limit(1);
  if (u) {
    // Linking asks for updates, so the morning summary starts with it.
    const p = u.permissions as Partial<Permissions>, alerts = cleanAlertPrefs({ at: '08:00', ...p.alerts, morning: true, ...(s.linkZone ? { zone: s.linkZone } : {}) });
    await db.update(users).set({ permissions: { ...u.permissions, alerts } }).where(eq(users.id, u.id));
  }
  await tellTelegram(env, db, bot.userId, [{ title: 'This chat is linked', body: 'I’ll send your updates here. You can change or stop them in Superior Niko: Settings, Connections.' }]);
  return 'linked';
}

export async function endTelegram(env: Env, db: Db, userId: string): Promise<boolean> {
  const b = await botOf(env, db, userId);
  return !!b && (!!b.s.chat || !!b.s.linkHash) && keep(env, db, b.bot, { token: b.s.token, hookSecret: b.s.hookSecret });
}

export interface Part { title: string; body: string }
/** One message to the linked chat, with a picture on top if given. False when there is none or it didn't get through; a chat or
 *  bot that is gone is forgotten. Plain text with no markup of its own, so nothing typed elsewhere can act as formatting or a link. */
export async function tellTelegram(env: Env, db: Db, userId: string, parts: Part[], photo?: Blob, /** One more button: the front page of an app. */ also?: { text: string; url: string }): Promise<boolean> {
  const b = await botOf(env, db, userId);
  if (!b?.s.chat) return false;
  let text = '';
  const bold = parts.map((p) => { text += text && '\n\n'; const offset = text.length; text += `${p.title}\n${p.body}`; return { type: 'bold', offset, length: p.title.length }; });
  const keys = { inline_keyboard: [[{ text: 'Open Niko', url: APP }, ...(also ? [also] : [])]] }, chat_id = b.s.chat;
  const send = (what: string, init: RequestInit) => fetch(`https://api.telegram.org/bot${b.s.token}/${what}`, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(15_000), ...init }).catch(() => null); // never logged: the address holds the bot's token
  let r: Response | null = null;
  if (photo && text.length <= CAPTION_MAX) {
    const form = new FormData();
    for (const [k, v] of Object.entries({ chat_id, caption: text, caption_entities: JSON.stringify(bold), reply_markup: JSON.stringify(keys) })) form.set(k, v);
    form.set('photo', photo, 'card.jpg');
    r = await send('sendPhoto', { body: form });
    if (!r) { console.warn('telegram: no answer'); return false; }
  }
  // Without a picture, or when Telegram wouldn't take it: the words alone.
  if (!r || r.status === 400) r = await send('sendMessage', { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id, text, entities: bold, link_preview_options: { is_disabled: true }, reply_markup: keys }) });
  if (r?.ok) return true;
  const why = String((await r?.json<{ description?: string }>().catch(() => null))?.description ?? '');
  console.warn(`telegram: ${r?.status ?? 'no answer'}`);
  // Blocked by the person (403), the bot deleted (401, 404), or the chat gone.
  if (r && ([401, 403, 404].includes(r.status) || (r.status === 400 && /chat not found/i.test(why)))) await endTelegram(env, db, userId);
  return false;
}
