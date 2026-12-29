// Alerts while Niko is closed: this browser on or off, what to be told, and a test. Mounted under /api/superior/alerts,
// after sign-in, the screen lock and the plan check, on Superior Niko only.
import { and, eq, or } from 'drizzle-orm';
import { Hono } from 'hono';
import { pushDevices, users } from '@niko/db';
import { ALERT_LIMITS, cleanAlertPrefs, LOOK, zoneOk, type Permissions } from '@niko/shared';
import { deliver, devicesOf } from '../alertWatch';
import type { AppEnv, Env } from '../env';
import { seal, sha256 } from '../lib/crypto';
import type { KeptNotice } from '../notice';
import { audit, tooMany } from '../lib/session';
import { cleanSub, pushKey } from '../push';
import { lookLinks } from '../look';
import { endTelegram, startLink, telegramState, tellTelegram } from '../telegram';

const ask = (env: Env, userId: string, path: string) => env.AGENT_KEEPER.get(env.AGENT_KEEPER.idFromName(userId)).fetch(`https://agent-keeper/watch/${path}`, { method: 'POST', body: JSON.stringify({ userId }) });
/** Has this person's keeper look now. It stops by itself when nothing wants alerts. */
export const armAlerts = async (env: Env, userId: string): Promise<boolean> => { try { return (await ask(env, userId, 'arm')).ok; } catch (e) { console.warn(`alerts arm: ${String(e).slice(0, 120)}`); return false; } };
/** What the alerts said that Home says too: events that moved, and what Niko noticed. */
export const alertsSaid = async (env: Env, userId: string): Promise<{ moved: { h: string; from: number }[]; noticed?: KeptNotice }> => { try { const r = (await (await ask(env, userId, 'moved')).json()) as { moved?: { h: string; from: number }[]; noticed?: KeptNotice }; return { ...r, moved: r.moved ?? [] }; } catch { return { moved: [] }; } };

/** What to call a device, from what its browser says it is. */
export const deviceName = (ua: string) => (/iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Android phone' : 'Android tablet') : /Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows computer' : /CrOS/.test(ua) ? 'Chromebook' : 'Computer');

export const alerts = new Hono<AppEnv>();
alerts.get('/', async (c) => {
  const u = c.get('user'), db = c.get('db'), [list, key, telegram, links] = await Promise.all([devicesOf(db, u.id), pushKey(c.env, db), telegramState(c.env, db, u.id), lookLinks(db, u.id)]);
  return c.json({ key: key.pub, telegram, astro: links.some((l) => l.slug === 'astro'), zorix: links.some((l) => l.slug === 'zorix'), apps: links.some((l) => LOOK[l.slug]?.tell), prefs: cleanAlertPrefs((u.permissions as Partial<Permissions>).alerts), devices: list.map((d) => ({ id: d.id, name: d.name, since: d.createdAt, here: d.sessionId === c.get('sessionId') })) });
});
alerts.put('/', async (c) => {
  const u = c.get('user'), b = await c.req.json<Record<string, unknown>>().catch(() => ({})), alerts = cleanAlertPrefs({ ...(u.permissions as Partial<Permissions>).alerts, ...b });
  await c.get('db').update(users).set({ permissions: { ...u.permissions, alerts } }).where(eq(users.id, u.id));
  await armAlerts(c.env, u.id);
  return c.json({ prefs: alerts });
});
// This browser: it belongs to this sign-in, so signing out ends its alerts.
alerts.post('/here', async (c) => {
  const u = c.get('user'), db = c.get('db'), b = await c.req.json<{ sub?: unknown; zone?: unknown }>().catch(() => ({} as { sub?: unknown; zone?: unknown })), sub = cleanSub(b.sub), sessionId = c.get('sessionId');
  if (!sub) return c.json({ error: 'This browser’s alerts can’t be used here.' }, 400);
  if (await tooMany(c, 'alerts-on:' + u.id, 20, 60)) return c.json({ error: 'That’s a lot at once. Try again in a little while.' }, 429);
  const others = (await devicesOf(db, u.id)).filter((d) => d.sessionId !== sessionId);
  if (others.length >= ALERT_LIMITS.devices) return c.json({ error: `Alerts can be on for ${ALERT_LIMITS.devices} devices. Remove one first.` }, 409);
  const endpointHash = await sha256(sub.endpoint), was = await db.delete(pushDevices).where(or(eq(pushDevices.sessionId, sessionId), eq(pushDevices.endpointHash, endpointHash))).returning({ userId: pushDevices.userId });
  await db.insert(pushDevices).values({ userId: u.id, sessionId, endpointHash, sub: await seal(c.env.ENCRYPTION_KEY, sub), name: deviceName(c.req.header('user-agent') ?? '') });
  const p = u.permissions as Partial<Permissions>;
  await db.update(users).set({ permissions: { ...p, alerts: cleanAlertPrefs({ ...p.alerts, ...(zoneOk(b.zone) ? { zone: b.zone } : {}) }) } }).where(eq(users.id, u.id));
  if (!was.some((x) => x.userId === u.id)) await audit(c, 'superior.alerts_on', {}, u.id);
  if (!(await armAlerts(c.env, u.id))) return c.json({ error: 'Alerts couldn’t be started just now. Try again in a moment.' }, 503);
  return c.json({ ok: true });
});
alerts.delete('/:id{[0-9a-f-]{36}}', async (c) => {
  const u = c.get('user'), gone = await c.get('db').delete(pushDevices).where(and(eq(pushDevices.id, c.req.param('id')), eq(pushDevices.userId, u.id))).returning({ id: pushDevices.id });
  if (gone.length) { await audit(c, 'superior.alerts_off', {}, u.id); await armAlerts(c.env, u.id); }
  return c.json({ ok: true });
});
// The person's own chat with their bot. Unlike a device it isn't tied to a sign-in: it lasts until they end it here or in Telegram.
alerts.post('/telegram', async (c) => {
  const u = c.get('user'), { zone } = await c.req.json<{ zone?: unknown }>().catch(() => ({} as { zone?: unknown }));
  if (await tooMany(c, 'alerts-on:' + u.id, 20, 60)) return c.json({ error: 'That’s a lot at once. Try again in a little while.' }, 429);
  const url = await startLink(c.env, c.get('db'), u.id, zone);
  return url ? c.json({ url }) : c.json({ error: 'Connect your Telegram bot first, under Messaging.' }, 409);
});
alerts.delete('/telegram', async (c) => {
  const u = c.get('user');
  if (await endTelegram(c.env, c.get('db'), u.id)) { await audit(c, 'superior.telegram_off', {}, u.id); await armAlerts(c.env, u.id); }
  return c.json({ ok: true });
});
alerts.post('/telegram/test', async (c) => {
  const u = c.get('user');
  if (await tooMany(c, 'telegram-test:' + u.id, 6, 10)) return c.json({ error: 'That’s enough tests for now. Try again in ten minutes.' }, 429);
  if (!(await tellTelegram(c.env, c.get('db'), u.id, [{ title: 'Updates work here', body: 'This is a test. Real ones look like this.' }]))) return c.json({ error: 'The test didn’t get through. If you blocked the bot in Telegram, unblock it and link your chat again.' }, 502);
  return c.json({ ok: true });
});
alerts.post('/test', async (c) => {
  const u = c.get('user'), db = c.get('db'), here = (await devicesOf(db, u.id)).filter((d) => d.sessionId === c.get('sessionId'));
  if (await tooMany(c, 'alerts-test:' + u.id, 6, 10)) return c.json({ error: 'That’s enough tests for now. Try again in ten minutes.' }, 429);
  if (!here.length || !(await deliver(c.env, db, here, { title: 'Alerts work on this device', body: 'This is a test. Real ones look like this.', tag: 'test' }))) return c.json({ error: 'The test didn’t get through. Turn alerts off and on again on this device.' }, 502);
  return c.json({ ok: true });
});
