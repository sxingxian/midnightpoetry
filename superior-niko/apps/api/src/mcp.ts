// Tools from MCP servers. Niko is an MCP client over Streamable HTTP: the stateless 2026-07-28 protocol (every request
// stands alone, with Mcp-Method and Mcp-Name headers), falling back to 2025-11-25 servers (initialize, then a session
// id). Remote https servers only, through safeFetch (public hosts, no redirects for a POST, 20 s, 256 KB). Each tool
// keeps a fingerprint; a tool whose name, description or inputs change is switched off until someone looks again.
import { and, eq, isNull } from 'drizzle-orm';
import { mcpServers, type Db } from '@niko/db';
import { aiAllowed } from '@niko/shared';
import type { Env } from './env';
import { unseal } from './lib/crypto';
import { FetchProblem, safeFetch } from './safefetch';

export const MCP_LIMITS = { servers: 10, toolsPerServer: 100, toolsPerTurn: 40, descChars: 1000, schemaChars: 8000, timeoutMs: 20_000, maxBytes: 256_000, resultChars: 6000 };
export const MCP_VERSION = '2026-07-28', MCP_OLD = '2025-11-25';
export type McpRow = typeof mcpServers.$inferSelect;
/** One tool as Niko keeps it. `label`: what the person or admin decided (Changes things unless marked Reads). */
export interface McpTool { name: string; description: string; inputSchema: Record<string, unknown>; label: 'read' | 'write'; on: boolean; pin: string; hint: 'read' | 'write'; changed?: boolean }
export class McpProblem extends Error {}

const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
export const pinOf = (t: { name: string; description: string; inputSchema: unknown }) => sha256(`${t.name}\n${t.description}\n${JSON.stringify(t.inputSchema)}`);

/** The answer to request `id` in a JSON body or an event stream. */
function answerOf(body: string, sse: boolean | undefined, id: number): any {
  if (!sse) { try { return JSON.parse(body); } catch { throw new McpProblem('The server’s answer wasn’t JSON.'); } }
  for (const ev of body.split(/\r?\n\r?\n/)) {
    const data = ev.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
    if (!data) continue;
    try { const j = JSON.parse(data); if (j?.id === id) return j; } catch { /* another event */ }
  }
  throw new McpProblem('The server didn’t answer the request.');
}

interface Conn { url: string; headers: Record<string, string>; protocol: string }
let seq = 0;
async function rpc(conn: Conn, method: string, params: Record<string, unknown> = {}, session?: string, notify = false): Promise<{ result: any; session?: string; status: number }> {
  const id = notify ? 0 : ++seq;
  const stateless = conn.protocol !== MCP_OLD;
  const body = JSON.stringify({ jsonrpc: '2.0', ...(notify ? {} : { id }), method, params: stateless ? { ...params, _meta: { protocolVersion: MCP_VERSION, clientInfo: { name: 'Niko', version: '1' }, clientCapabilities: {} } } : params });
  const headers: Record<string, string> = { ...conn.headers, 'mcp-protocol-version': stateless ? MCP_VERSION : MCP_OLD, ...(stateless ? { 'mcp-method': method, ...(typeof params.name === 'string' ? { 'mcp-name': params.name } : {}) } : {}), ...(session ? { 'mcp-session-id': session } : {}) };
  let got;
  try { got = await safeFetch(conn.url, { method: 'POST', headers, body, timeoutMs: MCP_LIMITS.timeoutMs, maxBytes: MCP_LIMITS.maxBytes, mcp: true }); }
  catch (e) { if (e instanceof FetchProblem) throw new McpProblem(e.message.replace(/source/g, 'server'), { cause: e.status }); throw e; }
  if (notify) return { result: null, session: got.session ?? session, status: got.status };
  const j = answerOf(got.body, got.sse, id);
  if (j?.error) throw new McpProblem(String(j.error.message ?? 'The server refused the request.').slice(0, 200));
  return { result: j?.result, session: got.session ?? session, status: got.status };
}
/** For an older server: initialize, then the session id it gave. */
async function openOld(conn: Conn): Promise<string | undefined> {
  const r = await rpc(conn, 'initialize', { protocolVersion: MCP_OLD, capabilities: {}, clientInfo: { name: 'Niko', version: '1' } });
  await rpc(conn, 'notifications/initialized', {}, r.session, true).catch(() => undefined);
  return r.session;
}
const tooOld = (e: unknown) => e instanceof McpProblem && (e.cause === 400 || /protocol|version|initiali[sz]e|session/i.test(e.message));

export async function connOf(env: Env, row: Pick<McpRow, 'url' | 'auth' | 'headerName' | 'keyEnc' | 'protocol'>): Promise<Conn> {
  const key = row.auth === 'header' ? await unseal<string>(env.ENCRYPTION_KEY, row.keyEnc) : null;
  return { url: row.url, protocol: row.protocol, headers: key ? { [row.headerName || 'Authorization']: key } : {} };
}

/** The server's tools, and which protocol it speaks. */
export async function fetchTools(conn: Conn): Promise<{ tools: Omit<McpTool, 'label' | 'on' | 'pin'>[]; protocol: string }> {
  const list = async (c: Conn, session?: string) => {
    const out: any[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 3 && out.length < MCP_LIMITS.toolsPerServer; page++) {
      const r = await rpc(c, 'tools/list', cursor ? { cursor } : {}, session);
      out.push(...(Array.isArray(r.result?.tools) ? r.result.tools : []));
      cursor = typeof r.result?.nextCursor === 'string' ? r.result.nextCursor : undefined;
      if (!cursor) break;
    }
    return out;
  };
  let raw: any[], protocol = conn.protocol || MCP_VERSION;
  try { raw = conn.protocol === MCP_OLD ? await list(conn, await openOld(conn)) : await list({ ...conn, protocol: MCP_VERSION }); }
  catch (e) {
    if (conn.protocol === MCP_OLD || !tooOld(e)) throw e;
    protocol = MCP_OLD;
    const old = { ...conn, protocol };
    raw = await list(old, await openOld(old));
  }
  const tools = raw.slice(0, MCP_LIMITS.toolsPerServer).flatMap((t) => {
    const name = String(t?.name ?? '');
    if (!/^[A-Za-z0-9_.\-]{1,64}$/.test(name)) return [];
    const schema = t?.inputSchema && typeof t.inputSchema === 'object' && JSON.stringify(t.inputSchema).length <= MCP_LIMITS.schemaChars ? t.inputSchema : { type: 'object', properties: {} };
    return [{ name, description: String(t?.description ?? '').replace(/\s+/g, ' ').trim().slice(0, MCP_LIMITS.descChars), inputSchema: { ...schema, type: 'object' }, hint: t?.annotations?.readOnlyHint === true ? 'read' as const : 'write' as const }];
  });
  return { tools, protocol };
}
/** New tools start as Changes things (unless someone already marked them Reads) and on; a tool whose fingerprint
 *  changed is switched off and marked changed. Tools the server no longer lists are dropped. */
export async function mergeTools(kept: McpTool[], fresh: Omit<McpTool, 'label' | 'on' | 'pin'>[]): Promise<McpTool[]> {
  return Promise.all(fresh.map(async (t) => {
    const pin = await pinOf(t), old = kept.find((k) => k.name === t.name);
    if (!old) return { ...t, label: 'write' as const, on: true, pin };
    if (old.pin !== pin) return { ...t, label: old.label, on: false, pin: old.pin, changed: true };
    return { ...old, ...t, label: old.label, on: old.on, pin, changed: old.changed };
  }));
}
/** Takes a changed tool as it is now: its new fingerprint is kept and it is switched on. */
export async function acceptChange(t: McpTool): Promise<McpTool> { return { ...t, pin: await pinOf(t), changed: false, on: true }; }

/** Calls one tool. Its text content comes back; an error the tool reports is a problem. */
export async function callTool(conn: Conn, name: string, args: Record<string, unknown>): Promise<string> {
  const session = conn.protocol === MCP_OLD ? await openOld(conn) : undefined;
  const r = await rpc(conn, 'tools/call', { name, arguments: args }, session);
  const parts = Array.isArray(r.result?.content) ? r.result.content : [];
  const text = parts.map((p: any) => (p?.type === 'text' ? String(p.text ?? '') : p?.type === 'resource' && typeof p.resource?.text === 'string' ? p.resource.text : p?.type ? `[${p.type}]` : '')).filter(Boolean).join('\n');
  const out = text || (r.result?.structuredContent ? JSON.stringify(r.result.structuredContent) : '');
  if (r.result?.isError) throw new McpProblem(out.slice(0, 300) || 'The tool reported a problem.');
  return out.slice(0, MCP_LIMITS.resultChars) || '(no text)';
}

/** The servers this person may use: the admin's offered to them, and their own when the admin allows it. */
export async function serversFor(db: Db, user: { id: string }, off: readonly string[]): Promise<McpRow[]> {
  if (!aiAllowed(off, 'ag:mcp')) return [];
  const offered = (await db.select().from(mcpServers).where(isNull(mcpServers.ownerId)))
    .filter((r) => r.offer === 'everyone' || (r.offer === 'chosen' && (r.chosen ?? []).includes(user.id)));
  const own = aiAllowed(off, 'ag:mcp:own') ? await db.select().from(mcpServers).where(and(eq(mcpServers.ownerId, user.id))) : [];
  return [...offered, ...own];
}
