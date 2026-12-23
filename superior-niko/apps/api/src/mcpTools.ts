// MCP tools as agent tools. Tools marked Reads run while Niko works; tools that change things are held: the brain gets
// "waiting for the user's OK", and the person's screen gets a card with the exact values and a signed, single-use,
// 10-minute pass that /mcp/run checks before calling the tool.
import type { Db } from '@niko/db';
import type { HeldAction } from '@niko/shared';
import type { Env } from './env';
import { ToolProblem, type AgentTool } from './agent';
import { hmacSha256Hex } from './lib/crypto';
import { callTool, connOf, MCP_LIMITS, McpProblem, serversFor, type McpRow, type McpTool } from './mcp';

const b64u = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
export interface McpPass { u: string; s: string; t: string; pin: string; a: Record<string, unknown>; exp: number }
export const PASS_MS = 10 * 60_000;
const passKey = (env: Env) => `${env.ENCRYPTION_KEY}:mcp-pass`;
export async function signPass(env: Env, p: McpPass): Promise<string> { const body = b64u(JSON.stringify(p)); return `${body}.${await hmacSha256Hex(passKey(env), body)}`; }
/** The pass, if it is Niko's own, unchanged and in time. */
export async function readPass(env: Env, token: unknown, now = Date.now()): Promise<McpPass | null> {
  const [body, sig] = String(token ?? '').split('.');
  if (!body || !sig || sig !== await hmacSha256Hex(passKey(env), body)) return null;
  try { const p = JSON.parse(unb64u(body)) as McpPass; return p.exp > now ? p : null; } catch { return null; }
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 20) || 'server';
const words = (s: string) => new Set((s.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []));

export async function mcpTools(env: Env, db: Db, user: { id: string }, off: readonly string[], question: string, onHeld: (a: HeldAction) => void): Promise<AgentTool[]> {
  const rows = await serversFor(db, user, off).catch(() => [] as McpRow[]);
  const q = words(question);
  const all = rows.flatMap((row) => ((row.tools ?? []) as McpTool[]).filter((t) => t.on && !t.changed).map((t) => ({ row, t, score: [...words(`${row.name} ${t.name} ${t.description}`)].filter((w) => q.has(w)).length })));
  // At most 40 tools a turn: the ones that share the most words with the question.
  const chosen = all.sort((a, b) => b.score - a.score).slice(0, MCP_LIMITS.toolsPerTurn);
  let held = 0;
  const used = new Set<string>();
  return chosen.map(({ row, t }) => {
    let name = `${slug(row.name)}__${t.name.replace(/[^A-Za-z0-9_]/g, '_')}`.slice(0, 64);
    if (!/^[a-z]/i.test(name)) name = `m_${name}`.slice(0, 64);
    while (used.has(name)) name = `${name.slice(0, 60)}_${used.size}`;
    used.add(name);
    const write = t.label !== 'read';
    return {
      name, parameters: t.inputSchema,
      description: `${t.description || t.name} (a tool from ${row.name}${write ? '; it changes things, so the user approves the exact values first' : ''})`,
      label: () => (write ? `Preparing ${t.name} on ${row.name}` : `Asking ${row.name}`).slice(0, 60),
      run: async (args) => {
        if (write) {
          if (++held > 2) throw new ToolProblem('two actions are already waiting for the user.');
          const token = await signPass(env, { u: user.id, s: row.id, t: t.name, pin: t.pin, a: args, exp: Date.now() + PASS_MS });
          onHeld({ server: row.name, tool: t.name, description: t.description.slice(0, 200), args, token });
          return `The action is on the user's screen with these exact values, waiting for their OK. Tell them in a few words; it has not run.`;
        }
        try { return await callTool(await connOf(env, row), t.name, args); }
        catch (e) { if (e instanceof McpProblem) throw new ToolProblem(e.message); throw e; }
      },
    };
  });
}
