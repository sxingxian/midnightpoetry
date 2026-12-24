// Superior Niko's list of apps, read from the studio site's own product list (its admin at midnightpoetry.studio/admin).
// A product set Live there appears here by itself; one that is hidden, back to draft or deleted there disappears for
// everyone. If the studio can't be read, or answers with nothing at all, the last good list is kept.
import { eq } from 'drizzle-orm';
import { appSettings, type Db, type User } from '@niko/db';
import { isSuperior, type Env } from './env';
import { placeOf, type AppScreen } from './screens';

export interface StudioApp { slug: string; name: string; kind: string; about: string; url: string; hex: string; group: string; label: string; logo: string | null; tile: string | null; headline: string; facts: { label: string; value: string }[]; since: number }
export type OpenableApp = StudioApp & { screens: AppScreen[] };
interface Kept { at: number; tried: number; error: string | null; items: StudioApp[] }

const APPS_KEY = 'studio-apps', HIDDEN_KEY = 'studio-hidden', HOME_KEY = 'home-link', STALE_MS = 5 * 60_000;
const COLS = 'slug,name,kind,description,cta_url,site_url,accent_dark,filter_group,status_label,logo_path,logo_tile,headline,headline_em,highlights';
/** Words from another service, with nothing in them that could pass as a tag or markup. */
export const text = (v: unknown, n: number) => String(v ?? '').replace(/[<>\[\]{}\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

/** One product row, checked field by field; null when it can't be an app someone opens. */
export function cleanApp(r: Record<string, unknown>, studioUrl: string): StudioApp | null {
  const slug = String(r.slug ?? ''), url = String(r.site_url || r.cta_url || ''), logo = String(r.logo_path ?? '');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 60 || !text(r.name, 60)) return null;
  try { const u = new URL(url); if (u.protocol !== 'https:' || u.username || u.password) return null; } catch { return null; }
  return {
    slug, url, name: text(r.name, 60), kind: text(r.kind, 80), about: text(r.description, 300), group: text(r.filter_group, 20) || 'work', label: text(r.status_label, 20),
    hex: /^#[0-9a-f]{6}$/i.test(String(r.accent_dark)) ? String(r.accent_dark) : '#9fdcf3',
    logo: /^\/brand\/[a-z0-9-]+\.(svg|png|webp)$/.test(logo) ? `https://midnightpoetry.studio${logo}`
      : /^products\/[a-z0-9-]+\.(webp|png|jpg)$/.test(logo) ? `${studioUrl}/storage/v1/object/public/media/${logo}` : null,
    headline: text(`${r.headline ?? ''} ${r.headline_em ?? ''}`, 240),
    facts: (Array.isArray(r.highlights) ? r.highlights : []).slice(0, 3).flatMap((h) => (text(h?.label, 60) && text(h?.value, 120) ? [{ label: text(h.label, 60), value: text(h.value, 120) }] : [])),
    since: 0,
    // Behind a logo that is dark on transparent.
    tile: /^#[0-9a-f]{6}$/i.test(String(r.logo_tile)) ? String(r.logo_tile) : null,
  };
}

const read = async <T>(db: Db, key: string): Promise<T | null> => ((await db.select().from(appSettings).where(eq(appSettings.key, key)).limit(1))[0]?.value as T | undefined) ?? null;
const save = (db: Db, key: string, value: unknown) => db.insert(appSettings).values({ key, value }).onConflictDoUpdate({ target: appSettings.key, set: { value } });

export async function syncStudio(env: Env, db: Db): Promise<Kept> {
  const old = await read<Kept>(db, APPS_KEY), now = Date.now();
  let next: Kept;
  try {
    if (!env.STUDIO_URL || !env.STUDIO_KEY) throw new Error('STUDIO_URL and STUDIO_KEY are not set on the server');
    const r = await fetch(`${env.STUDIO_URL}/rest/v1/products?status=eq.live&select=${COLS}&order=sort_order&limit=200`, { headers: { apikey: env.STUDIO_KEY, accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`the studio answered ${r.status}`);
    const rows = await r.json();
    const items = (Array.isArray(rows) ? rows : []).flatMap((x) => cleanApp(x as Record<string, unknown>, env.STUDIO_URL!) ?? []);
    if (!items.length) throw new Error('the studio answered with no live apps');
    // When each app was first seen here, so a new one can be pointed out. The first list ever read is not news.
    if (old?.items.length) for (const a of items) a.since = old.items.find((x) => x.slug === a.slug)?.since ?? (old.items.some((x) => x.slug === a.slug) ? 0 : now);
    next = { at: now, tried: now, error: null, items };
  } catch (e) {
    const error = String((e as Error)?.message ?? e).slice(0, 160);
    console.warn(`studio apps: ${error}`);
    next = { at: old?.at ?? 0, tried: now, error, items: old?.items ?? [] };
  }
  await save(db, APPS_KEY, next);
  return next;
}

/** The studio's list, at most 5 minutes old while people use Superior Niko (refreshed after the answer goes out). */
async function studio(env: Env, db: Db, later?: (p: Promise<unknown>) => void): Promise<Kept> {
  const kept = await read<Kept>(db, APPS_KEY);
  if (!kept) return syncStudio(env, db);
  if (Date.now() - kept.tried > STALE_MS) { const p = syncStudio(env, db).catch((e) => console.error('studio apps failed', e)); if (later) later(p); else await p; }
  return kept;
}
const hiddenApps = async (db: Db): Promise<string[]> => { const v = await read<unknown>(db, HIDDEN_KEY); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; };

/** The apps this person can see, each on or off for them. The one list every screen and answer uses. */
export async function appsFor(env: Env, db: Db, u: Pick<User, 'appsOff'>, host: string, later?: (p: Promise<unknown>) => void): Promise<(OpenableApp & { on: boolean })[]> {
  if (!isSuperior(env)) return [];
  const [{ items }, hidden] = await Promise.all([studio(env, db, later), hiddenApps(db)]);
  const off = Array.isArray(u.appsOff) ? u.appsOff : [];
  // Superior Niko itself may be on the studio's list; it isn't an app to open from here.
  return items.filter((a) => !hidden.includes(a.slug) && new URL(a.url).hostname !== host).map((a) => ({ ...a, ...placeOf(a.slug, a.url), on: !off.includes(a.slug) }));
}

// ---------------------------------------------------------------- admin
export async function adminApps(db: Db) {
  const [kept, hidden, homeLink] = await Promise.all([read<Kept>(db, APPS_KEY), hiddenApps(db), homeLinkOn(db)]);
  return { homeLink, at: kept?.at ? new Date(kept.at).toISOString() : null, error: kept?.error ?? null, apps: (kept?.items ?? []).map((a) => ({ slug: a.slug, name: a.name, kind: a.kind, url: a.url, hidden: hidden.includes(a.slug) })) };
}
export async function hideApp(db: Db, slug: string, hide: boolean): Promise<void> {
  const rest = (await hiddenApps(db)).filter((s) => s !== slug);
  await save(db, HIDDEN_KEY, hide ? [...rest, slug] : rest);
}

/** Whether people may link Niko at home. Off until the admin says so, because irori has to be out first. */
export const homeLinkOn = async (db: Db): Promise<boolean> => (await read<unknown>(db, HOME_KEY)) === true;
export const setHomeLink = (db: Db, on: boolean) => save(db, HOME_KEY, on);

// ---------------------------------------------------------------- answering
export const APPS_RULE = 'You are Superior Niko: you know every app in APPS and help the user find and open the right one. When the user asks to open one, or one of them is clearly where to do what they ask, say so in a few words and end with [[app:<slug>]], such as [[app:zeno]]. Only slugs listed in APPS. If one of that app’s screens is where they do it, name the screen too: [[app:zotikos/new-expense]]. Only screens listed for that app. They fill it in and save it there themselves: never say that you filled in, added or sent anything. You cannot change anything inside these apps, and cannot see inside them unless you are told how to look something up: never claim to, and never make up what is in them.';
export const appsBlock = (apps: OpenableApp[]) => `<APPS>\n${apps.map((a) => `${a.slug}: ${a.name} · ${a.kind}. ${a.about}${a.screens.length ? ` Screens: ${a.screens.map((s) => `${s.key} (${s.label})`).join(', ')}.` : ''}`).join('\n')}\n</APPS>`;
/** The app an answer asks to open, and the screen in it, if they are really among this person's. */
export function appIn(reply: string, apps: OpenableApp[]): { app: string; screen?: string } | null {
  const m = /\[\[\s*app\s*:\s*([a-z0-9-]+)(?:\s*\/\s*([a-z-]+))?\s*\]\]/i.exec(reply), app = apps.find((a) => a.slug === m?.[1]?.toLowerCase());
  const screen = app?.screens.find((s) => s.key === m?.[2]?.toLowerCase())?.key;
  return app ? { app: app.slug, ...(screen ? { screen } : {}) } : null;
}
