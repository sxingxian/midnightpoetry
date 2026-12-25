// Web push: one short message to one of the person's own browsers, encrypted for that browser (RFC 8291) so the delivery
// service it goes through can't read it, and signed with Niko's own key (VAPID, RFC 8292). Written with WebCrypto.
import { eq } from 'drizzle-orm';
import { appSettings, type Db } from '@niko/db';
import type { Env } from './env';
import { b64url, seal, unb64, unseal } from './lib/crypto';

export interface PushSub { endpoint: string; p256dh: string; auth: string }
export interface PushMessage { title: string; body: string; tag: string }
/** The browser makers' delivery services. A subscription names where to send, so nothing else is ever called. */
const SERVICES = [/^fcm\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];
const un = (s: string) => unb64(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));

/** A browser's subscription, checked; null for anything that isn't one. */
export function cleanSub(v: unknown): PushSub | null {
  const o = (v && typeof v === 'object' ? v : {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }, { p256dh, auth } = o.keys ?? {};
  if (typeof o.endpoint !== 'string' || o.endpoint.length > 1000 || typeof p256dh !== 'string' || typeof auth !== 'string') return null;
  try {
    const u = new URL(o.endpoint);
    if (u.protocol !== 'https:' || u.port || u.username || u.password || !SERVICES.some((re) => re.test(u.hostname))) return null;
    const key = un(p256dh);
    return key.length === 65 && key[0] === 4 && un(auth).length === 16 ? { endpoint: u.href, p256dh, auth } : null;
  } catch { return null; }
}

const KEY = 'push-key';
/** Niko's signing key: made the first time it is needed and kept encrypted, so nobody has to set it up. */
export async function pushKey(env: Env, db: Db): Promise<{ jwk: JsonWebKey; pub: string }> {
  const read = async () => { const r = (await db.select().from(appSettings).where(eq(appSettings.key, KEY)).limit(1))[0]; return r ? unseal<{ jwk: JsonWebKey; pub: string }>(env.ENCRYPTION_KEY, (r.value as { enc: string }).enc) : null; };
  const kept = await read(); if (kept) return kept;
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const made = { jwk: (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey, pub: b64url((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer) };
  await db.insert(appSettings).values({ key: KEY, value: { enc: await seal(env.ENCRYPTION_KEY, made) } }).onConflictDoNothing();
  return (await read()) ?? made; // two at once: the first one kept is used by both
}

const enc = new TextEncoder(), join = (...p: Uint8Array[]) => { const out = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { out.set(x, i); i += x.length; } return out; };
const hkdf = async (salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, size: number) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), size * 8));
/** The message as only this browser can open it. */
export async function encryptPush(sub: PushSub, text: string): Promise<Uint8Array> {
  const theirs = un(sub.p256dh), pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const mine = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer), pub = await crypto.subtle.importKey('raw', theirs, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: pub } as unknown as SubtleCryptoDeriveKeyAlgorithm, pair.privateKey, 256));
  const ikm = await hkdf(un(sub.auth), shared, join(enc.encode('WebPush: info\0'), theirs, mine), 32), salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12) }, key, join(enc.encode(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, mine.length]), mine, body);
}
/** 'sent', 'gone' (the browser no longer takes alerts: forget it), or 'failed' (try again at the next check). */
export async function sendPush(env: Env, db: Db, sub: PushSub, m: PushMessage, site: string, ttl = 3600): Promise<'sent' | 'gone' | 'failed'> {
  if (!cleanSub({ endpoint: sub.endpoint, keys: sub })) return 'gone';
  try {
    const { jwk, pub } = await pushKey(env, db), part = (v: unknown) => b64url(enc.encode(JSON.stringify(v)));
    const signed = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(sub.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: site })}`;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']), sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(signed));
    const r = await fetch(sub.endpoint, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10_000), headers: { authorization: `vapid t=${signed}.${b64url(sig)}, k=${pub}`, 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(ttl), urgency: 'high' }, body: await encryptPush(sub, JSON.stringify(m)) });
    if (r.ok) return 'sent';
    if (r.status === 404 || r.status === 410) return 'gone';
    console.warn(`push ${new URL(sub.endpoint).hostname}: ${r.status}`);
  } catch (e) { console.warn(`push failed: ${String((e as Error)?.message ?? e).slice(0, 120)}`); }
  return 'failed';
}
