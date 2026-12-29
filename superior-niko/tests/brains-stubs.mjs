// Stand-ins for the database tables and the saved-credentials reader, so the brain order can run without a database.
export const users = { name: 'users', id: 'id' };
export const connections = { name: 'connections', userId: 'userId', provider: 'provider' };
export const store = { creds: {}, engineWrites: [], keyWrites: [] };
export async function credentials(_env, _db, _userId, provider) { return store.creds[provider] ?? null; }
export async function getConnection(_db, _userId, provider) { return store.creds[provider] ? { meta: {} } : undefined; }
export async function notionPeople() { return { owner: 'owner-1', bot: 'bot-1' }; }
export function publicHttpsUrl(raw) {
  // The same rule as apps/api/src/providers.ts.
  if (typeof raw !== 'string') return null;
  let u; try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  const h = u.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h.startsWith('[')) return null;
  if (/^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return null;
  return u;
}
export const fakeDb = {
  // A skip list is saved as that one field (rest, voiceRest…): recorded as { [field]: list }.
  update: () => ({ set: (v) => ({ where: async () => { store.engineWrites.push(v.engine?.restKey ? { [v.engine.restKey]: v.engine.rest } : v.engine); } }) }),
  delete: () => ({ where: async () => {} }),
  insert: () => ({ values: async (v) => { store.keyWrites.push(v); } }),
  // Reads find nothing (no settings, no usage this month); counting use does nothing.
  // A test may queue rows for the next selects (store.selects); otherwise they find nothing.
  select: () => { const rows = store.selects?.length ? store.selects.shift() : []; const q = { from: () => q, where: () => q, limit: () => q, orderBy: () => q, leftJoin: () => q, then: (ok, bad) => Promise.resolve(rows).then(ok, bad), catch: (f) => Promise.resolve(rows).catch(f) }; return q; },
  execute: async () => ({ rows: [] }),
};
export const appSettings = { name: 'app_settings', key: 'key', value: 'value' };
export const glanceState = { name: 'glance_state', userId: 'user_id' };
export const providedKeys = { name: 'provided_keys', id: 'id', kind: 'kind' };
export const usageCounts = { name: 'usage_counts', userId: 'user_id', month: 'month', kind: 'kind', entry: 'entry', n: 'n' };
// For the agent's tools: the tables data sources read, and the provider calls an opened email or event would make.
export const dataSources = { name: 'data_sources', id: 'id' };
export const dataSourceKeys = { name: 'data_source_keys', id: 'id' };
export async function api() { throw new Error('No provider calls in tests.'); }
export const googleCals = () => [];
export const splitGoogleEventId = (id) => ({ cal: 'primary', id });
export async function listMail() { return []; }
export async function listEvents() { return []; }
export async function listNotes() { return []; }
export const createDb = () => fakeDb;
export const mcpServers = { name: 'mcp_servers', id: 'id', ownerId: 'owner_id', createdAt: 'created_at' };
export const mcpDone = { name: 'mcp_done', hash: 'hash' };
// Niko's own email (opened emails come through details.ts).
export const mailBoxes = { name: 'mail_boxes', userId: 'user_id', handle: 'handle', domain: 'domain' };
export const mailOld = { name: 'mail_old', handle: 'handle' };
export const mailOwn = { name: 'mail_own', userId: 'user_id', address: 'address' };
export const mailContacts = { name: 'mail_contacts', userId: 'user_id', address: 'address' };
export const mailItems = { name: 'mail_items', id: 'id', userId: 'user_id', folder: 'folder' };
export const mailDaily = { name: 'mail_daily', userId: 'user_id', day: 'day' };
export const mailServiceDaily = { name: 'mail_service_daily', service: 'service', day: 'day' };
export const aiDay = { name: 'ai_day', day: 'day', who: 'who', neurons: 'neurons', calls: 'calls' };
export const sessions = { name: 'sessions', id: 'id', expiresAt: 'expires_at' };
export const pushDevices = { name: 'push_devices', id: 'id', userId: 'user_id', sessionId: 'session_id' };
export const linkedApps = { name: 'linked_apps', userId: 'user_id', slug: 'slug' };
export const auditLog = { name: 'audit_log' };
export const chatTurns = {};
