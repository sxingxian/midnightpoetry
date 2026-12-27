// Following the settings of the Nikos a person linked (packages/shared/src/better.ts says which one wins). What they share is
// kept sealed; what is used is written where the person's own settings and keys already are, so everything else works as it
// always did. A setting the person changes here is theirs: it is left alone until they ask to follow their Nikos again.
import { and, eq, inArray, sql } from 'drizzle-orm';
import { connections, homeNikos, linkedNikos, takenSettings, users, type Db } from '@niko/db';
import { aiAllowed, better, brainKind, brainOption, brainOrder, cleanDataPrefs, hearOption, hearOrder, imageOption, imageOrder, KOKORO_VOICES, mapOption, mapOrder, NOT_CHAT, PROVIDERS, strength, TAKEN, TAKEN_LIST, TAKEN_NAME, thinkOrder, voiceOption, voiceOrder, WORKERS_VOICES, type EnginePrefs, type Taken } from '@niko/shared';
import { offFor } from './access';
import { loadKeys, saveKeys } from './brains';
import { saveWeather } from './datasources';
import type { Env } from './env';
import { hearKeyProblem, loadHearKeys, saveHearKeys } from './hears';
import { imageKeyProblem, loadImageKeys, saveImageKeys } from './images';
import { seal, sha256, unseal } from './lib/crypto';
import { loadMapKeys, mapKeyProblem, saveMapKeys } from './maps';
import { publicHttpsUrl } from './providers';
import { hearKeyFrom, imageKeyFrom, mapKeyFrom, voiceKeyFrom } from './routes/app';
import { loadVoiceKeys, saveVoiceKeys, voiceKeyProblem } from './voices';

export interface LentGroup { set: Record<string, unknown>; keys?: Record<string, unknown>[]; server?: Record<string, string> }
export type Lent = Partial<Record<Taken, LentGroup>>;
export interface Used { from: 'niko' | 'home'; why: string }
/** Only the kinds of settings there are, each of the right shape. */
export const lentFrom = (v: Record<string, unknown>): Lent => Object.fromEntries(TAKEN.flatMap((g) => {
  const x = v[g] as LentGroup | undefined, obj = (o: unknown) => !!o && typeof o === 'object' && !Array.isArray(o);
  return obj(x) && obj(x!.set) ? [[g, { set: x!.set, ...(Array.isArray(x!.keys) ? { keys: x!.keys.filter(obj).slice(0, 20) } : {}), ...(obj(x!.server) ? { server: x!.server } : {}) }]] : [];
}));
type Source = 'niko' | 'home';
type AnyKey = { id: string; label: string; apiKey: string; baseUrl: string; model?: string };
type Row = typeof takenSettings.$inferSelect;

const ORDER: Partial<Record<Taken, (e: any) => string[]>> = { brain: brainOrder, think: thinkOrder, voice: voiceOrder, hear: hearOrder, image: imageOrder, map: mapOrder };
const FIELDS: Partial<Record<Taken, string[]>> = { brain: ['brains', 'brain', 'model'], think: ['think', 'deeper'], voice: ['voices', 'workersVoice', 'kokoroVoice'], hear: ['hears'], image: ['images'], map: ['maps', 'mapCountries'] };
/** Where each kind of key is kept, how it is named in an order, the person's own server of that kind, and what the account may use. */
const STORES: { groups: Taken[]; prefix: string; server?: [string, string]; option: (entry: string, k?: any) => string; /** The same checks as when a key is typed in here. */ clean: (k: any) => object | null; load: (env: Env, db: Db, id: string) => Promise<any[]>; save: (env: Env, db: Db, id: string, keys: any[]) => Promise<void> }[] = [
  { groups: ['brain', 'think'], prefix: 'key:', server: ['self-hosted-ai', 'self-hosted-ai'], option: (x, k) => brainOption(x, k?.baseUrl), clean: (k) => { const x = { label: text(k.label, 40), baseUrl: text(k.baseUrl, 500), model: text(k.model, 200), apiKey: text(k.apiKey, 4000) }; return publicHttpsUrl(x.baseUrl) && x.model && !NOT_CHAT.test(x.model) ? x : null; }, load: loadKeys, save: saveKeys },
  { groups: ['voice'], prefix: 'vkey:', server: ['self-hosted', 'self-hosted-voice'], option: voiceOption, clean: (k) => { const x = voiceKeyFrom(k); return voiceKeyProblem(x) ? null : x; }, load: loadVoiceKeys, save: saveVoiceKeys },
  { groups: ['hear'], prefix: 'skey:', server: ['self-hosted', 'self-hosted-hear'], option: hearOption, clean: (k) => { const x = hearKeyFrom(k); return hearKeyProblem(x) ? null : x; }, load: loadHearKeys, save: saveHearKeys },
  { groups: ['image'], prefix: 'ikey:', server: ['self-hosted', 'self-hosted-image'], option: imageOption, clean: (k) => { const x = imageKeyFrom(k); return imageKeyProblem(x) ? null : x; }, load: loadImageKeys, save: saveImageKeys },
  { groups: ['map'], prefix: 'mkey:', option: mapOption, clean: (k) => { const x = mapKeyFrom(k); return mapKeyProblem(x) ? null : x; }, load: loadMapKeys, save: saveMapKeys },
];
const storeOf = (g: Taken) => STORES.find((s) => s.groups.includes(g));
const RULES = ['draft', 'chatReply', 'files'] as const;
const text = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const NAME = { niko: 'Niko', home: 'home' };

/** The settings that differ from how an account starts: the person chose them here before any Niko was linked. */
function chosenBefore(u: typeof users.$inferSelect): Taken[] {
  const e = u.engine as Partial<EnginePrefs>, p = u.permissions as Record<string, unknown>;
  return TAKEN.filter((g) => (g === 'weather' ? !!cleanDataPrefs(u.dataPrefs).weather.home : g === 'rules' ? RULES.some((k) => p[k] === false) : !same(ORDER[g]!(e), ORDER[g]!({}))));
}
const rowOf = async (db: Db, userId: string): Promise<Row | undefined> => (await db.select().from(takenSettings).where(eq(takenSettings.userId, userId)).limit(1))[0];

/** One Niko's settings came in, or (null) its link ended. */
export async function keepLent(env: Env, db: Db, userId: string, from: Source, lent: Lent | null): Promise<void> {
  const [row, [u]] = await Promise.all([rowOf(db, userId), db.select().from(users).where(eq(users.id, userId)).limit(1)]);
  if (!u || (!row && !lent)) return;
  const was = row ? await unseal<Lent>(env.ENCRYPTION_KEY, row[from]).catch(() => null) : null, seen = { ...(row?.seen as Record<string, number> ?? {}) };
  for (const g of TAKEN) if (!same(was?.[g], lent?.[g])) seen[`${from}:${g}`] = Date.now();
  const set = { [from]: lent ? await seal(env.ENCRYPTION_KEY, lent) : null, seen };
  if (!row) await db.insert(takenSettings).values({ userId, own: chosenBefore(u), before: { engine: u.engine, permissions: u.permissions, weather: cleanDataPrefs(u.dataPrefs).weather }, ...set }).onConflictDoUpdate({ target: takenSettings.userId, set });
  else await db.update(takenSettings).set(set).where(eq(takenSettings.userId, userId));
  await settle(env, db, userId);
}

/** Works out each setting again, and writes what changed. Safe to run any number of times. */
export async function settle(env: Env, db: Db, userId: string): Promise<void> {
  const [row, [u]] = await Promise.all([rowOf(db, userId), db.select().from(users).where(eq(users.id, userId)).limit(1)]);
  if (!row || !u) return;
  const off = await offFor(db, u), own = new Set(row.own as Taken[]), seen = row.seen as Record<string, number>, had = new Set(row.ids), before = row.before as { engine?: Record<string, unknown>; permissions?: Record<string, unknown>; weather?: { home?: string; units?: 'C' | 'F' } };
  const lent = (await Promise.all((['niko', 'home'] as Source[]).map(async (from) => ({ from, groups: await unseal<Lent>(env.ENCRYPTION_KEY, row[from]).catch(() => null) })))).filter((x): x is { from: Source; groups: Lent } => !!x.groups);
  const engine = u.engine as Record<string, unknown>, patch: Record<string, unknown> = {}, drop: string[] = [], used: Partial<Record<Taken, Used>> = {}, ids: string[] = [];
  const put = (k: string, v: unknown) => { if (v === undefined) { if (k in engine) drop.push(k); } else if (!same(engine[k], v)) patch[k] = v; };
  const servers = new Map((await db.select({ provider: connections.provider, meta: connections.meta }).from(connections).where(and(eq(connections.userId, userId), inArray(connections.provider, STORES.flatMap((s) => (s.server ? [s.server[1]] : [])))))).map((x) => [x.provider, (x.meta as { from?: string } | null)?.from ?? 'here']));

  for (const store of STORES) {
    const mine = (await store.load(env, db, userId)) as AnyKey[], keep = mine.filter((k) => !had.has(k.id)), wanted = new Map<string, AnyKey>();
    // Every key the linked Nikos share of this kind, under a name of its own here.
    const theirs = await Promise.all(lent.map(async ({ from, groups }) => ({ from, groups, keys: new Map(await Promise.all((store.groups.flatMap((g) => groups[g]?.keys ?? []) as unknown as AnyKey[]).flatMap((k) => { const x = typeof k?.id === 'string' && typeof k.apiKey === 'string' && store.clean(k); return x && aiAllowed(off, store.option(store.prefix, x)) ? [{ ...x, id: k.id } as AnyKey] : []; }).map(async (k): Promise<[string, AnyKey]> => {
      const kept = keep.find((x) => x.apiKey && x.apiKey === k.apiKey && x.baseUrl === k.baseUrl && x.model === k.model); // the person has the same key here already
      return [k.id, kept ?? { ...k, id: `${from[0]}x${(await sha256(`${from}\u0000${store.prefix}${k.id}`)).slice(0, 10)}`, label: `${String(k.label ?? '').slice(0, 30)} (from ${NAME[from]})` }];
    }))) })));
    let server: { from: Source; secret: Record<string, string> } | null = null;
    for (const g of store.groups) {
      const fields = FIELDS[g]!, list = TAKEN_LIST[g]!, order = ORDER[g]!;
      if (own.has(g)) {
        // Theirs, but a key that came from a Niko goes when that Niko no longer shares it.
        const from = servers.get(store.server?.[1] ?? ''), still = from === 'niko' || from === 'home' ? theirs.find((t) => t.from === from)?.groups[g]?.server : undefined;
        const now = order(engine), all = theirs.flatMap((t) => [...t.keys.values()]), next = now.filter((x) => (x === store.server?.[0] ? from === 'here' || from === undefined || !!still : !x.startsWith(store.prefix) || !had.has(x.slice(store.prefix.length)) || all.some((k) => store.prefix + k.id === x)));
        if (still && next.includes(store.server![0])) server ??= { from: from as Source, secret: still };
        for (const x of next) { const k = all.find((y) => store.prefix + y.id === x); if (k && had.has(k.id)) wanted.set(k.id, k); }
        if (!same(now, next)) { put(list, g === 'brain' && !next.length ? ['workers-ai'] : next); if (g === 'brain') put('brain', brainKind((next[0] ?? 'workers-ai') as never)); }
        continue;
      }
      const all = theirs.flatMap(({ from, groups, keys }) => {
        const s = groups[g]; if (!s) return [];
        const mayServer = !!s.server && !!store.server && !!publicHttpsUrl(s.server.baseUrl ?? '') && servers.get(store.server[1]) !== 'here' && aiAllowed(off, store.option(store.server[0]));
        const known = (x: string) => (x.startsWith(store.prefix) ? keys.has(x.slice(store.prefix.length)) : x === store.server?.[0] ? mayServer : aiAllowed(off, store.option(x))), named = (x: string) => (x.startsWith(store.prefix) ? store.prefix + keys.get(x.slice(store.prefix.length))!.id : x);
        const said = order({ [list]: Array.isArray(s.set?.[list]) ? s.set[list] : [] }).filter(known), first = said[0], key = first?.startsWith(store.prefix) ? keys.get(first.slice(store.prefix.length)) : undefined;
        return [{ from, s, keys, list: said.map(named), strength: strength(g, first, key?.model ?? s.server?.model ?? ''), at: seen[`${from}:${g}`] ?? 0, known, named }];
      });
      const win = better(all, strength(g, order({})[0]));
      if (!win) { for (const f of fields) put(f, before.engine?.[f]); continue; }
      const { best } = win, set = best.s.set;
      used[g] = { from: best.from, why: win.why };
      put(list, best.list);
      if (g === 'brain') { put('brain', brainKind(best.list[0] as never)); put('model', set.model === 'large' ? 'large' : 'fast'); }
      if (g === 'think') put('deeper', ['auto', 'ask', 'never'].includes(String(set.deeper)) ? set.deeper : 'auto');
      if (g === 'voice') { put('workersVoice', WORKERS_VOICES.some((v) => v.id === set.workersVoice) ? set.workersVoice : before.engine?.workersVoice); put('kokoroVoice', KOKORO_VOICES.some((v) => v.id === set.kokoroVoice) ? set.kokoroVoice : before.engine?.kokoroVoice); }
      if (g === 'map') put('mapCountries', Object.fromEntries(Object.entries((set.mapCountries ?? {}) as Record<string, unknown>).filter(([cc, l]) => /^[A-Z]{2}$/.test(cc) && Array.isArray(l)).slice(0, 60).map(([cc, l]) => [cc, mapOrder({ maps: l }).filter(best.known).map(best.named)])));
      const countries = g === 'map' ? Object.values((patch.mapCountries ?? engine.mapCountries ?? {}) as Record<string, string[]>).flat() : [];
      for (const k of best.keys.values()) if (!keep.includes(k) && [...best.list, ...countries].includes(store.prefix + k.id)) wanted.set(k.id, k);
      if (store.server && best.list.includes(store.server[0]) && best.s.server) server ??= { from: best.from, secret: best.s.server };
    }
    ids.push(...wanted.keys());
    const next = [...keep, ...wanted.values()];
    if (!same(mine, next) && (keep.length !== mine.length || wanted.size)) await store.save(env, db, userId, next);
    if (store.server) {
      const provider = store.server[1], from = servers.get(provider), at = and(eq(connections.userId, userId), eq(connections.provider, provider));
      if (from !== 'here' && (server || from)) {
        await db.delete(connections).where(at);
        if (server) await db.insert(connections).values({ id: crypto.randomUUID(), userId, provider, secretEnc: await seal(env.ENCRYPTION_KEY, Object.fromEntries((PROVIDERS.find((p) => p.id === provider)?.fields ?? []).map((f) => [f.key, text(server!.secret[f.key], 2000)]))), meta: { from: server.from, label: `From ${NAME[server.from]}`, ...(server.secret.model ? { model: server.secret.model } : {}) } });
      }
    }
  }

  if (!own.has('weather')) {
    const win = better(lent.flatMap(({ from, groups }) => { const home = groups.weather?.set?.home; return typeof home === 'string' && home ? [{ from, home: home.slice(0, 120), units: groups.weather!.set.units === 'F' ? 'F' as const : 'C' as const, strength: 1, at: seen[`${from}:weather`] ?? 0 }] : []; }), 0), now = cleanDataPrefs(u.dataPrefs).weather;
    const to = win ? { home: win.best.home, units: win.best.units } : { home: before.weather?.home ?? '', units: before.weather?.units ?? 'C' as const };
    if (win) used.weather = { from: win.best.from, why: win.why };
    if (now.home !== to.home || now.units !== to.units) await saveWeather(db, userId, to);
  }
  if (!own.has('rules')) {
    // The stricter wins: something one of them may not do isn't done here either.
    const p = u.permissions as Record<string, unknown>, all = lent.filter((x) => x.groups.rules), next: Record<string, boolean> = {};
    for (const k of RULES) next[k] = all.length ? all.every((x) => x.groups.rules!.set[k] !== false) : before.permissions?.[k] !== false;
    const strict = all.find((x) => RULES.some((k) => x.groups.rules!.set[k] === false));
    if (all.length) used.rules = { from: (strict ?? all[0]!).from, why: strict ? 'The stricter one, to be safe' : '' };
    if (RULES.some((k) => (p[k] !== false) !== next[k])) await db.update(users).set({ permissions: sql`${users.permissions} || ${JSON.stringify(next)}::jsonb` }).where(eq(users.id, userId));
  }
  if (drop.length || Object.keys(patch).length) await db.update(users).set({ engine: sql`(${users.engine} - ${`{${drop.join(',')}}`}::text[]) || ${JSON.stringify(patch)}::jsonb` }).where(eq(users.id, userId));
  // What the person hears about: a setting that now comes from somewhere else, or that changed.
  const old = row.used as Partial<Record<Taken, Used>>, moved = TAKEN.filter((g) => used[g] && (old[g]?.from !== used[g]!.from || FIELDS[g]?.some((f) => f in patch)));
  const news = !moved.length ? row.news : !Object.keys(old).length ? ['all'] : [...new Set([...row.news, ...moved])];
  await db.update(takenSettings).set({ used, ids, news }).where(eq(takenSettings.userId, userId));
}

/** The person changed these here themselves, so they are theirs from now on. Nothing to note while no Niko shares settings. */
export async function choseHere(db: Db, userId: string, groups: Taken[]): Promise<void> {
  if (!groups.length) return;
  const row = await rowOf(db, userId); if (!row) return;
  const own = [...new Set([...(row.own as Taken[]), ...groups])], used = { ...(row.used as Record<string, Used>) };
  for (const g of groups) delete used[g];
  await db.update(takenSettings).set({ own, used }).where(eq(takenSettings.userId, userId));
}
/** Which settings a save changed. */
const START: Record<string, unknown> = { model: 'fast', deeper: 'auto', workersVoice: 'melo', kokoroVoice: 'af_heart', mapCountries: {} };
export function changedIn(was: Record<string, unknown>, now: Record<string, unknown>): Taken[] {
  return TAKEN.filter((g) => FIELDS[g] && (!same(ORDER[g]!(was), ORDER[g]!(now)) || FIELDS[g]!.some((f) => f in START && !same(was[f] ?? START[f], now[f] ?? START[f]))));
}
export const rulesChanged = (was: Record<string, unknown>, now: Record<string, unknown>) => RULES.some((k) => (was[k] !== false) !== (now[k] !== false));
/** The setting a person's own server belongs to. The server is theirs once they saved or removed it here. */
export const groupsOfServer = (provider: string): Taken[] => STORES.find((s) => s.server?.[1] === provider)?.groups ?? [];
export const serverIsHere = (db: Db, userId: string, provider: string) => db.update(connections).set({ meta: sql`${connections.meta} - 'from'` }).where(and(eq(connections.userId, userId), eq(connections.provider, provider)));
export async function followAgain(env: Env, db: Db, userId: string, g: Taken): Promise<void> {
  const row = await rowOf(db, userId); if (!row) return;
  await db.update(takenSettings).set({ own: (row.own as Taken[]).filter((x) => x !== g) }).where(eq(takenSettings.userId, userId));
  const provider = storeOf(g)?.server?.[1];
  // A server typed in here would stand in the way of theirs.
  if (provider && (row.niko || row.home) && !storeOf(g)!.groups.some((x) => x !== g && row.own.includes(x))) await db.delete(connections).where(and(eq(connections.userId, userId), eq(connections.provider, provider)));
  await settle(env, db, userId);
}
/** Whether this key came from a linked Niko: it is changed there, not here. */
export const isTaken = async (db: Db, userId: string, id: unknown): Promise<boolean> => typeof id === 'string' && (await rowOf(db, userId))?.ids.includes(id) === true;

const PLAIN: Record<string, string> = { 'workers-ai': 'Built in', workers: 'Built in', kokoro: 'Kokoro, on your device', 'self-hosted': 'Your own server', 'self-hosted-ai': 'Your own server', osm: 'OpenStreetMap' };
const NONE: Partial<Record<Taken, string>> = { think: 'The same as for everyday questions', hear: 'Your device', voice: 'Your device', image: 'Off', map: 'OpenStreetMap' };
/** For the page: each setting, what it is now, and whose it is. */
export async function takenPage(env: Env, db: Db, userId: string) {
  const [row, [u], [link], [home]] = await Promise.all([rowOf(db, userId), db.select().from(users).where(eq(users.id, userId)).limit(1), db.select({ at: linkedNikos.linkedAt }).from(linkedNikos).where(eq(linkedNikos.userId, userId)).limit(1), db.select({ t: homeNikos.tokenHash }).from(homeNikos).where(eq(homeNikos.userId, userId)).limit(1)]), homeOff = !!home?.t && !row?.home;
  if (!row || !u || (!row.niko && !row.home)) return { on: false, notesOnly: !!link, homeOff, items: [], news: [] };
  const used = row.used as Partial<Record<Taken, Used>>, own = row.own as Taken[], names = new Map<string, string>();
  for (const s of STORES) for (const k of await s.load(env, db, userId) as AnyKey[]) names.set(s.prefix + k.id, `${k.label.replace(/ \(from [^)]*\)$/, '')}${k.model && !k.label.includes(k.model) ? `, ${k.model}` : ''}`);
  const value = (g: Taken) => {
    if (g === 'weather') return cleanDataPrefs(u.dataPrefs).weather.home || 'Not set';
    if (g === 'rules') { const p = u.permissions as Record<string, unknown>, no = [p.draft === false && 'draft replies', p.chatReply === false && 'reply in chats', p.files === false && 'send files'].filter(Boolean); return no.length ? `Doesn’t ${no.join(', or ')}` : 'Drafts, replies in chats, and files'; }
    const first = ORDER[g]!(u.engine)[0]; return first ? names.get(first) ?? PLAIN[first] ?? 'Included with your plan' : NONE[g] ?? 'Not set';
  };
  return { on: true, notesOnly: !!link && !row.niko, homeOff, news: row.news, items: TAKEN.map((g) => ({ key: g, name: TAKEN_NAME[g], value: value(g), from: used[g]?.from ?? (own.includes(g) ? 'here' : 'start'), why: used[g]?.why ?? '' })) };
}
export const newsSeen = (db: Db, userId: string) => db.update(takenSettings).set({ news: [] }).where(eq(takenSettings.userId, userId));
