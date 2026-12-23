// Connections · Tools (a person's own MCP servers, when allowed, and the ones offered to them) and Admin · Tools (the
// servers the admin offers). Keys are sealed and never sent back. Tools that change things run only through /mcp/run
// with a pass signed for those exact values, used once.
import { and, eq, isNull } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { mcpDone, mcpServers, users } from '@niko/db';
import { aiAllowed } from '@niko/shared';
import type { AppEnv } from '../env';
import { audit, requireAdmin, tooMany } from '../lib/session';
import { seal } from '../lib/crypto';
import { offFor } from '../access';
import { publicHttpsUrl } from '../providers';
import { acceptChange, callTool, connOf, fetchTools, mergeTools, MCP_LIMITS, McpProblem, serversFor, type McpRow, type McpTool } from '../mcp';
import { readPass } from '../mcpTools';

type C = Context<AppEnv>;
const fail = (c: C, e: unknown) => { if (e instanceof McpProblem) return c.json({ error: e.message }, 400); throw e; };
const shown = (r: McpRow, mine: boolean) => ({
  id: r.id, name: r.name, host: (() => { try { return new URL(r.url).host; } catch { return ''; } })(), mine, auth: r.auth, hasKey: !!r.keyEnc,
  offer: r.offer, chosen: r.chosen, protocol: r.protocol,
  tools: ((r.tools ?? []) as McpTool[]).map(({ name, description, label, on, changed, hint }) => ({ name, description, label, on, changed: !!changed, hint })),
});
interface ServerInput { name?: unknown; url?: unknown; auth?: unknown; headerName?: unknown; key?: unknown }
/** Checks a new or changed server, reads its tools, and returns what to save. A key typed again is needed when the
 *  address changes, so a saved key is never sent to a new address. */
async function prepare(c: C, b: ServerInput, before?: McpRow) {
  const url = publicHttpsUrl(b.url ?? before?.url);
  if (!url) throw new McpProblem('Use the server’s https address on the public internet.');
  const name = String(b.name ?? before?.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) || url.host;
  const auth = b.auth === 'header' ? 'header' : b.auth === 'none' ? 'none' : (before?.auth ?? 'none');
  const headerName = String(b.headerName ?? before?.headerName ?? 'Authorization').trim();
  if (!/^[A-Za-z0-9-]{1,40}$/.test(headerName) || /^(host|content-length|content-type|cookie|mcp-|cf-|x-forwarded|sec-|proxy-)/i.test(headerName)) throw new McpProblem('That header name can’t be used.');
  const typed = typeof b.key === 'string' && b.key.trim() ? b.key.trim().slice(0, 4000) : null;
  if (typed && /[\r\n]/.test(typed)) throw new McpProblem('The key must be on one line.');
  const sameAddress = !!before && before.url === url.toString();
  const keyEnc = auth === 'none' ? null : typed ? await seal(c.env.ENCRYPTION_KEY, typed) : sameAddress ? before!.keyEnc : null;
  if (auth === 'header' && !keyEnc) throw new McpProblem(before ? 'Type the key again for the new address.' : 'Add the key.');
  const row = { url: url.toString(), auth, headerName, keyEnc, protocol: sameAddress ? before!.protocol : '' };
  const got = await fetchTools(await connOf(c.env, row));
  return { ...row, name, protocol: got.protocol, tools: await mergeTools(sameAddress ? ((before!.tools ?? []) as McpTool[]) : [], got.tools), updatedAt: new Date() };
}
/** Labels and switches the person or admin chose; a changed tool can be taken as it is now. */
async function applyTools(r: McpRow, b: { tools?: unknown; accept?: unknown }): Promise<McpTool[]> {
  const set = Array.isArray(b.tools) ? (b.tools as { name?: unknown; label?: unknown; on?: unknown }[]) : [];
  return Promise.all(((r.tools ?? []) as McpTool[]).map(async (t) => {
    const s = set.find((x) => x.name === t.name);
    let next: McpTool = s ? { ...t, label: s.label === 'read' ? 'read' : s.label === 'write' ? 'write' : t.label, on: typeof s.on === 'boolean' && !t.changed ? s.on : t.on } : t;
    if (b.accept === t.name && t.changed) next = await acceptChange(next);
    return next;
  }));
}

// ---------------------------------------------------------------- the person's own (Connections · Tools)
export const mcp = new Hono<AppEnv>();
mcp.get('/', async (c) => {
  const u = c.get('user'), off = await offFor(c.get('db'), u);
  const rows = await serversFor(c.get('db'), u, off);
  return c.json({ on: aiAllowed(off, 'ag:mcp'), canAdd: aiAllowed(off, 'ag:mcp') && aiAllowed(off, 'ag:mcp:own'), max: MCP_LIMITS.servers, servers: rows.map((r) => shown(r, r.ownerId === u.id)) });
});
const ownRow = async (c: C) => (await c.get('db').select().from(mcpServers).where(and(eq(mcpServers.id, c.req.param('id') ?? ''), eq(mcpServers.ownerId, c.get('user').id))).limit(1))[0];
mcp.post('/', async (c) => {
  const u = c.get('user'), db = c.get('db'), off = await offFor(db, u);
  if (!aiAllowed(off, 'ag:mcp') || !aiAllowed(off, 'ag:mcp:own')) return c.json({ error: 'Adding your own tool servers isn’t included in your plan.' }, 403);
  if (await tooMany(c, `mcp-add:${u.id}`, 20, 15)) return c.json({ error: 'Too many tries. Wait a few minutes.' }, 429);
  if ((await db.select({ id: mcpServers.id }).from(mcpServers).where(eq(mcpServers.ownerId, u.id))).length >= MCP_LIMITS.servers) return c.json({ error: `You can add up to ${MCP_LIMITS.servers} tool servers.` }, 400);
  try {
    const v = await prepare(c, await c.req.json<ServerInput>());
    const [r] = await db.insert(mcpServers).values({ ...v, ownerId: u.id }).returning();
    await audit(c, 'mcp.added', { server: v.name }, u.id);
    return c.json({ server: shown(r!, true) });
  } catch (e) { return fail(c, e); }
});
mcp.post('/:id/refresh', async (c) => {
  const r = await ownRow(c);
  if (!r) return c.json({ error: 'That server isn’t yours to refresh.' }, 404);
  try { const v = await prepare(c, {}, r); const [n] = await c.get('db').update(mcpServers).set(v).where(eq(mcpServers.id, r.id)).returning(); return c.json({ server: shown(n!, true) }); }
  catch (e) { return fail(c, e); }
});
mcp.patch('/:id', async (c) => {
  const r = await ownRow(c);
  if (!r) return c.json({ error: 'That server isn’t yours to change.' }, 404);
  const b = await c.req.json<ServerInput & { tools?: unknown; accept?: unknown }>();
  try {
    const v = b.url !== undefined || b.key !== undefined || b.auth !== undefined || b.headerName !== undefined ? await prepare(c, b, r) : { name: String(b.name ?? r.name).trim().slice(0, 60) || r.name, updatedAt: new Date() };
    const [n] = await c.get('db').update(mcpServers).set({ ...v, tools: await applyTools({ ...r, ...v } as McpRow, b) }).where(eq(mcpServers.id, r.id)).returning();
    return c.json({ server: shown(n!, true) });
  } catch (e) { return fail(c, e); }
});
mcp.delete('/:id', async (c) => {
  await c.get('db').delete(mcpServers).where(and(eq(mcpServers.id, c.req.param('id')), eq(mcpServers.ownerId, c.get('user').id)));
  await audit(c, 'mcp.removed', {}, c.get('user').id);
  return c.json({ ok: true });
});
/** Runs a tool that changes things, after the person's OK: only with a pass signed for these exact values, for this
 *  person, still in time, used once, and only if the tool is still on, unchanged and theirs to use. */
mcp.post('/run', async (c) => {
  const u = c.get('user'), db = c.get('db');
  const b = await c.req.json<{ token?: unknown }>();
  const p = await readPass(c.env, b.token);
  if (!p || p.u !== u.id) return c.json({ error: 'That approval has run out. Ask Niko again.' }, 403);
  const row = (await serversFor(db, u, await offFor(db, u))).find((r) => r.id === p.s);
  const tool = ((row?.tools ?? []) as McpTool[]).find((t) => t.name === p.t);
  if (!row || !tool || !tool.on || tool.changed || tool.pin !== p.pin) return c.json({ error: 'That tool was switched off or changed since Niko prepared this.' }, 409);
  const hash = String(b.token).split('.')[1]!;
  if (!(await db.insert(mcpDone).values({ hash }).onConflictDoNothing().returning()).length) return c.json({ error: 'That was already done.' }, 409);
  try {
    const text = await callTool(await connOf(c.env, row), tool.name, p.a);
    await audit(c, 'mcp.call', { server: row.name, tool: tool.name }, u.id);
    return c.json({ ok: true, text: text.slice(0, 2000) });
  } catch (e) { return fail(c, e); }
});

// ---------------------------------------------------------------- Admin · Tools
export const adminMcp = new Hono<AppEnv>();
adminMcp.use('*', requireAdmin);
const adminRow = async (c: C) => (await c.get('db').select().from(mcpServers).where(and(eq(mcpServers.id, c.req.param('id') ?? ''), isNull(mcpServers.ownerId))).limit(1))[0];
adminMcp.get('/', async (c) => {
  const db = c.get('db');
  const rows = await db.select().from(mcpServers).where(isNull(mcpServers.ownerId)).orderBy(mcpServers.createdAt);
  const people = await db.select({ id: users.id, name: users.name, email: users.email }).from(users).orderBy(users.createdAt);
  const own = (await db.select({ owner: mcpServers.ownerId }).from(mcpServers)).filter((r) => r.owner).length;
  return c.json({ servers: rows.map((r) => shown(r, false)), people, ownServers: own });
});
const offerOf = (b: { offer?: unknown; chosen?: unknown }, people: Set<string>) => ({
  ...(b.offer === 'everyone' || b.offer === 'chosen' || b.offer === 'nobody' ? { offer: b.offer } : {}),
  ...(Array.isArray(b.chosen) ? { chosen: [...new Set(b.chosen.map(String).filter((x) => people.has(x)))].slice(0, 500) } : {}),
});
adminMcp.post('/', async (c) => {
  const db = c.get('db');
  if ((await db.select({ id: mcpServers.id }).from(mcpServers).where(isNull(mcpServers.ownerId))).length >= 30) return c.json({ error: 'Up to 30 servers can be offered.' }, 400);
  try {
    const b = await c.req.json<ServerInput & { offer?: unknown; chosen?: unknown }>();
    const people = new Set((await db.select({ id: users.id }).from(users)).map((x) => x.id));
    const v = await prepare(c, b);
    const [r] = await db.insert(mcpServers).values({ ...v, ownerId: null, ...offerOf(b, people) }).returning();
    await audit(c, 'admin.mcp.added', { server: v.name });
    return c.json({ server: shown(r!, false) });
  } catch (e) { return fail(c, e); }
});
adminMcp.post('/:id/refresh', async (c) => {
  const r = await adminRow(c);
  if (!r) return c.json({ error: 'Not found.' }, 404);
  try { const v = await prepare(c, {}, r); const [n] = await c.get('db').update(mcpServers).set(v).where(eq(mcpServers.id, r.id)).returning(); return c.json({ server: shown(n!, false) }); }
  catch (e) { return fail(c, e); }
});
adminMcp.patch('/:id', async (c) => {
  const r = await adminRow(c);
  if (!r) return c.json({ error: 'Not found.' }, 404);
  const b = await c.req.json<ServerInput & { tools?: unknown; accept?: unknown; offer?: unknown; chosen?: unknown }>();
  try {
    const people = new Set((await c.get('db').select({ id: users.id }).from(users)).map((x) => x.id));
    const v = b.url !== undefined || b.key !== undefined || b.auth !== undefined || b.headerName !== undefined ? await prepare(c, b, r) : { name: String(b.name ?? r.name).trim().slice(0, 60) || r.name, updatedAt: new Date() };
    const [n] = await c.get('db').update(mcpServers).set({ ...v, ...offerOf(b, people), tools: await applyTools({ ...r, ...v } as McpRow, b) }).where(eq(mcpServers.id, r.id)).returning();
    await audit(c, 'admin.mcp.changed', { server: n!.name, offer: n!.offer });
    return c.json({ server: shown(n!, false) });
  } catch (e) { return fail(c, e); }
});
adminMcp.delete('/:id', async (c) => {
  await c.get('db').delete(mcpServers).where(and(eq(mcpServers.id, c.req.param('id')), isNull(mcpServers.ownerId)));
  await audit(c, 'admin.mcp.removed', {});
  return c.json({ ok: true });
});
