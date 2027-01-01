// Niko's brains: Workers AI, the user's own model server, and any number of the user's AI keys, tried in the order
// set on the Engine screen. When one reaches its usage limit, refuses its key or stops answering, it is set to rest
// for a while and the next one answers; it is tried again once its rest is over.
import { and, eq } from 'drizzle-orm';
import { connections, users, type Db } from '@niko/db';
import { aiAllowed, aiProviderOf, brainOption, brainOrder, thinkOrder, MAX_AI_KEYS, neuronsFor, NOT_CHAT, WORKERS_MODELS, type AiKeyInfo, type BrainEntry, type BrainRest, type EnginePrefs, type UsageKind } from '@niko/shared';
import type { Env } from './env';
import { seal } from './lib/crypto';
import { credentials, publicHttpsUrl } from './providers';
import { RestBook, waitFrom } from './rest';
import { arranged, providedFor } from './provided';
import { countUse, usageGate } from './usage';
import { countAiDay } from './study';

export type Msg = { role: string; content: string };
/** A tool the brain may call: a name, what it is for, and its inputs as JSON Schema. */
export interface ToolDef { name: string; description: string; parameters: Record<string, unknown> }
export interface ToolCall { id: string; name: string; args: Record<string, unknown> }
/** A message in an agent conversation: an assistant turn may carry tool calls, and a tool message answers one. */
export type AgentMsg = Msg & { calls?: ToolCall[]; callId?: string; name?: string; image?: Picture };
/** A picture the person showed Niko (camera, screen or photo): checked JPEG, PNG or WebP, base64, never stored. */
export interface Picture { mime: 'image/jpeg' | 'image/png' | 'image/webp'; data: string }
/** What a brain said: text, and the tools it wants called (none when it answered). */
export interface Turn { text: string; calls: ToolCall[]; /** Workers AI's free allowance this answer used (estimated). */ neurons?: number }
interface AiKey extends AiKeyInfo { apiKey: string }

/** Why a brain did not answer, sorted into what to do about it. */
export class BrainFail extends Error {
  /** `detail`: the provider's own short message, with anything like a key removed. Shown only to the key's owner on Test. */
  constructor(message: string, readonly why: BrainRest['why'], readonly restMs: number, readonly detail = '') { super(message); }
}

/** The provider's error message, short, with anything that looks like a key or token removed. */
export function providerMessage(body: string): string {
  let m = '';
  try { const j = JSON.parse(body); m = String(j?.error?.message ?? j?.error ?? j?.message ?? j?.detail ?? ''); } catch { m = body; }
  if (typeof m !== 'string') m = '';
  return m.replace(/<[^>]*>/g, ' ')
    .replace(/\b(sk|gsk|xai|pk|rk|AIza)[-_A-Za-z0-9*]{6,}/g, '[key]')
    .replace(/[A-Za-z0-9_\-*]{32,}/g, '[key]')
    .replace(/\s+/g, ' ').trim().slice(0, 220);
}

export { NOT_CHAT } from '@niko/shared';
const MIN = 60_000, HOUR = 60 * MIN;
const nextUtcMidnight = (now: number) => { const d = new Date(now); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - now + 30_000; };

/** Sorts a provider's error answer: usage limits, refused keys, or a passing fault. The text is only matched, never shown. */
function classify(status: number, body: string, retryAfter: string | null): BrainFail {
  const text = body.toLowerCase();
  const quota = /insufficient_quota|quota|billing|credit balance|credits|exceeded your|resource_exhausted|payment|spend limit|usage limit/.test(text);
  const wait = waitFrom(body, retryAfter);
  const detail = providerMessage(body);
  if (status === 402 || (quota && (status === 429 || status === 403 || status === 400))) return new BrainFail(`limit ${status}`, 'limit', wait || HOUR, detail);
  if (status === 429) return new BrainFail(`rate ${status}`, 'limit', wait || MIN, detail);
  if (status === 401 || status === 403) return new BrainFail(`refused ${status}`, 'refused', 6 * HOUR, detail);
  // A wrong model name, or a model that can't chat, is a setting to fix rather than a passing fault.
  if (status === 400 || status === 404 || status === 422) return new BrainFail(`rejected ${status}`, 'refused', 30 * MIN, detail);
  return new BrainFail(`down ${status}`, 'down', wait || MIN, detail);
}

/** Workers AI models to try, in order. Cloudflare retires models from time to time; with more than one listed,
 * a retirement or outage of the first falls through instead of breaking Niko.
 * fast  = AI_MODEL (comma-separated, set in wrangler.jsonc), else the shared default.
 * large = the larger model first, then the fast list as a fallback. */
function aiModels(env: Env, size: 'fast' | 'large'): string[] {
  const list = (v: string) => v.split(',').map((m) => m.trim()).filter(Boolean);
  const fast = list(String(env.AI_MODEL ?? '')).length ? list(String(env.AI_MODEL)) : list(WORKERS_MODELS.fast);
  return [...new Set(size === 'large' ? [...list(WORKERS_MODELS.large), ...fast] : fast)];
}

/** The text from a Workers AI answer: most models return `response`; OpenAI-style ones return `choices`. */
function aiText(out: any): string {
  const r = out?.response ?? out?.choices?.[0]?.message?.content ?? out?.result?.response ?? '';
  return (typeof r === 'string' ? r : JSON.stringify(r)).trim();
}

const parseArgs = (a: unknown): Record<string, unknown> => {
  if (a && typeof a === 'object' && !Array.isArray(a)) return a as Record<string, unknown>;
  try { const v = JSON.parse(String(a ?? '{}')); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
};
/** Tool calls in an OpenAI-style answer (Workers AI also puts them at the top level). Ids are made up when missing. */
function callsOf(list: unknown): ToolCall[] {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 8).flatMap((c: any, i) => {
    const name = String(c?.function?.name ?? c?.name ?? '');
    return /^[a-z][a-z0-9_]{0,63}$/i.test(name) ? [{ id: String(c?.id ?? `call_${i}_${name}`).slice(0, 80), name, args: parseArgs(c?.function?.arguments ?? c?.arguments) }] : [];
  });
}
/** Messages in the OpenAI shape (also used for Workers AI and OpenAI-compatible servers). */
function openaiMsgs(msgs: AgentMsg[]) {
  return msgs.map((m) => (m.image ? { role: m.role, content: [{ type: 'text', text: m.content }, { type: 'image_url', image_url: { url: `data:${m.image.mime};base64,${m.image.data}` } }] }
    : m.role === 'tool' ? { role: 'tool', tool_call_id: m.callId, name: m.name, content: m.content }
    : m.calls?.length ? { role: 'assistant', content: m.content || null, tool_calls: m.calls.map((t) => ({ id: t.id, type: 'function', function: { name: t.name, arguments: JSON.stringify(t.args) } })) }
    : { role: m.role, content: m.content }));
}
const openaiTools = (tools: ToolDef[]) => tools.map((t) => ({ type: 'function', function: t }));
/** Messages in Anthropic's shape: tool results go back as user turns, and turns of the same role are merged. */
function anthropicMsgs(msgs: AgentMsg[]) {
  const out: { role: string; content: any }[] = [];
  const add = (role: string, blocks: any[]) => {
    const prev = out.at(-1);
    if (prev?.role === role) { prev.content = [...(Array.isArray(prev.content) ? prev.content : [{ type: 'text', text: prev.content }]), ...blocks]; return; }
    out.push({ role, content: blocks });
  };
  for (const m of msgs.slice(1)) {
    if (m.role === 'tool') add('user', [{ type: 'tool_result', tool_use_id: m.callId, content: m.content }]);
    else add(m.role, [...(m.image ? [{ type: 'image', source: { type: 'base64', media_type: m.image.mime, data: m.image.data } }] : []), ...(m.content ? [{ type: 'text', text: m.content }] : []), ...(m.calls ?? []).map((t) => ({ type: 'tool_use', id: t.id, name: t.name, input: t.args }))]);
  }
  return out;
}

export async function workersAi(env: Env, msgs: Msg[], size: 'fast' | 'large' = 'fast'): Promise<string> {
  return (await workersTurn(env, msgs, size)).text;
}
async function workersTurn(env: Env, msgs: AgentMsg[], size: 'fast' | 'large' = 'fast', tools?: ToolDef[], long = false): Promise<Turn> {
  let last: unknown = new Error('No Workers AI model is configured.');
  for (const model of aiModels(env, size === 'large' ? 'large' : 'fast')) {
    try {
      const out: any = await env.AI.run(model as any, (tools?.length ? { messages: openaiMsgs(msgs), tools: openaiTools(tools), max_tokens: long ? 1600 : 800 } : { messages: msgs.some((m) => m.image) ? openaiMsgs(msgs) : msgs, max_tokens: long ? 1600 : 400 }) as any);
      const text = aiText(out);
      // Token counts when the model gives them, else about four characters a token.
      const u = out?.usage ?? {};
      const tokIn = Number(u.prompt_tokens) || Math.ceil(msgs.reduce((n, m) => n + m.content.length, 0) / 4);
      const tokOut = Number(u.completion_tokens) || Math.ceil(text.length / 4);
      const turn = { text, calls: tools?.length ? callsOf(out?.tool_calls ?? out?.choices?.[0]?.message?.tool_calls) : [], neurons: neuronsFor(model, tokIn, tokOut) };
      if (turn.text || turn.calls.length) return turn;
      last = new Error('empty answer');
    } catch (e) {
      last = e;
      // The free daily allowance is shared by every model on the account, so the other models will not answer either.
      if (/4006|daily free allocation|neurons/i.test(String((e as Error)?.message ?? e))) {
        throw new BrainFail('workers-ai daily allowance used', 'limit', nextUtcMidnight(Date.now()));
      }
    }
    console.warn(`workers-ai: ${model} failed: ${String((last as Error)?.message ?? last).slice(0, 300)}`);
  }
  throw new BrainFail(String((last as Error)?.message ?? last).slice(0, 200), 'down', MIN);
}

/** Calls an OpenAI-compatible, Anthropic or Google endpoint with one saved key. */
export async function customAi(secret: { baseUrl?: string; apiKey?: string; model?: string }, msgs: Msg[]): Promise<string> {
  return (await customTurn(secret, msgs)).text;
}
/** Models that think before they answer count the thinking as part of the answer. One that used up a short answer's room that
 *  way is asked once more with this much, and from then on (while this Worker runs) gets it at once. */
const ROOMY = 4000, roomy = new Set<string>();
async function customTurn(secret: { baseUrl?: string; apiKey?: string; model?: string }, msgs: AgentMsg[], tools?: ToolDef[], long = false): Promise<Turn> {
  const base = publicHttpsUrl(secret.baseUrl);
  if (!base) throw new BrainFail('address not valid', 'refused', 6 * HOUR);
  const root = base.toString().replace(/\/+$/, '');
  const anthropic = base.hostname.endsWith('anthropic.com');
  const model = `${root} ${secret.model ?? ''}`, room = roomy.has(model);
  const withTools = !!tools?.length, maxTokens = room ? ROOMY : long ? 1600 : withTools ? 800 : 400, wait = AbortSignal.timeout(room ? 60_000 : 30_000), shaped = withTools || msgs.some((m) => m.image);
  let res: Response;
  try {
    res = anthropic
      ? await fetch(`${root.replace(/\/v1$/, '')}/v1/messages`, {
        method: 'POST', signal: wait,
        headers: { 'x-api-key': secret.apiKey ?? '', 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: secret.model, max_tokens: maxTokens, system: msgs[0]!.content, messages: shaped ? anthropicMsgs(msgs) : msgs.slice(1),
          ...(withTools ? { tools: tools!.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })) } : {}) }),
      })
      : await fetch(`${root}/chat/completions`, {
        method: 'POST', redirect: 'manual', signal: wait,
        headers: { ...(secret.apiKey ? { authorization: `Bearer ${secret.apiKey}` } : {}), 'content-type': 'application/json' },
        body: JSON.stringify({ ...(secret.model ? { model: secret.model } : {}), max_tokens: maxTokens, messages: shaped ? openaiMsgs(msgs) : msgs, ...(withTools ? { tools: openaiTools(tools!) } : {}) }),
      });
  } catch (e) {
    const timeout = (e as Error)?.name === 'TimeoutError';
    throw new BrainFail(`unreachable: ${String((e as Error)?.message ?? e).slice(0, 120)}`, 'down', MIN, timeout ? `It took longer than ${room ? 60 : 30} seconds to answer.` : 'Its address could not be reached.');
  }
  // A key is only sent to the address it was saved with, as for voices and pictures.
  if (res.status >= 300 && res.status < 400) throw new BrainFail('redirect', 'refused', 30 * MIN, 'It tried to redirect the request. Use its final https address.');
  // A model or server that doesn't take tools answers the plain way instead (classic mode).
  if (withTools && (res.status === 400 || res.status === 422)) return customTurn(secret, plainMsgs(msgs), undefined, long);
  if (!res.ok) throw classify(res.status, (await res.text().catch(() => '')).slice(0, 2000), res.headers.get('retry-after'));
  const j: any = await res.json().catch(() => null);
  const blocks: any[] = anthropic && Array.isArray(j?.content) ? j.content : [];
  const text = String((anthropic ? blocks.filter((b) => b?.type === 'text' || (b?.text && !b?.type)).map((b) => b.text).join('\n') : j?.choices?.[0]?.message?.content) ?? '').trim();
  const calls = !withTools ? [] : anthropic ? callsOf(blocks.filter((b) => b?.type === 'tool_use').map((b) => ({ id: b.id, name: b.name, arguments: b.input }))) : callsOf(j?.choices?.[0]?.message?.tool_calls);
  // Cut off before its first word: the room went on thinking.
  const cut = (anthropic ? j?.stop_reason === 'max_tokens' : j?.choices?.[0]?.finish_reason === 'length') || !!(j?.choices?.[0]?.message?.reasoning_content || j?.choices?.[0]?.message?.reasoning);
  if (!text && !calls.length && cut && !room) { roomy.add(model); return customTurn(secret, msgs, tools, long); }
  if (!text && !calls.length) throw new BrainFail('empty answer', 'down', MIN, 'It answered with nothing. Check that the model is a chat model.');
  return { text, calls };
}
/** An agent conversation as plain messages, for a brain that can't take tools: tool results become notes to it. */
function plainMsgs(msgs: AgentMsg[]): AgentMsg[] {
  const out: AgentMsg[] = [];
  for (const m of msgs) {
    if (m.image) { out.push({ role: m.role, content: m.content, image: m.image }); continue; }
    const content = m.role === 'tool' ? `(${m.name} gave)\n${m.content}` : m.content;
    const role = m.role === 'tool' ? 'user' : m.role;
    const prev = out.at(-1);
    if (content && prev?.role === role && role !== 'system') prev.content += `\n${content}`; else if (content) out.push({ role, content });
  }
  return out;
}

export type ModelUse = 'brain' | 'image' | 'hear' | 'voice' | 'search';
/** Which models do what, by name: services rarely say it in their lists. */
const MODEL_USES: Record<Exclude<ModelUse, 'brain'>, RegExp> = {
  image: /image|imagen|dall-e|flux|stable-?diffusion|sdxl|\bsd3|recraft|ideogram|seedream/i,
  hear: /whisper|transcri|parakeet|canary-\d|\basr\b|scribe/i,
  voice: /tts|speech|kokoro|orpheus|playai|chatterbox|piper/i,
  search: /embed|\bbge\b|\bgte\b|\be5\b|minilm/i,
};
const fits = (use: ModelUse, id: string) => (use === 'brain' ? !NOT_CHAT.test(id) && !Object.values(MODEL_USES).some((r) => r.test(id)) : MODEL_USES[use].test(id));
const MAX_MODELS = 2000, MAX_MODEL_LIST = 12 * 1024 * 1024;

/** Why a list could not be read, for the person. */
export function listProblem(e: unknown, what = 'the key'): string {
  const f = e instanceof BrainFail ? e : null, said = f?.detail ? `: ${f.detail}` : '.';
  return f?.why === 'refused' ? `It refused ${what}${said}` : `The model list could not be read${said}`;
}
/** The models a key (or the person's own server) can use for one thing, from the service's own list. `own`: an address the person
 *  entered, whose models may have any name, so all are given when none is known by name. Empty when the service has no list. */
export async function listModels(s: { provider?: string; baseUrl?: string; apiKey?: string; headers?: Record<string, string> }, use: ModelUse = 'brain', own = false): Promise<string[]> {
  const key = s.apiKey ?? '';
  const get = async (url: string, headers: Record<string, string>): Promise<any> => {
    let res: Response;
    // Redirects are not followed, so an address can't bounce the key somewhere else.
    try { res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15_000), headers: { ...headers, ...s.headers } }); }
    catch { throw new BrainFail('unreachable', 'down', 0, 'Its address could not be reached.'); }
    if (res.status >= 300 && res.status < 400) throw new BrainFail('redirect', 'down', 0, 'It tried to redirect the request. Use its final https address.');
    if (own && (res.status === 404 || res.status === 405)) return null;
    if (!res.ok) throw classify(res.status, (await res.text().catch(() => '')).slice(0, 2000), null);
    const text = await res.text().catch(() => '');
    try { return text.length <= MAX_MODEL_LIST ? JSON.parse(text) : null; } catch { return null; }
  };
  const tidy = (ids: string[]) => [...new Set(ids.filter((id) => id && id.length <= 200))].sort().slice(0, MAX_MODELS);
  if (use === 'image' && s.provider === 'fal') {
    const ids: string[] = [];
    for (let page = 0, cursor = ''; page < 10; page++) {
      const j = await get(`https://api.fal.ai/v1/models?category=text-to-image&status=active&limit=100${cursor && `&cursor=${encodeURIComponent(cursor)}`}`, { authorization: `Key ${key}` });
      ids.push(...(Array.isArray(j?.models) ? j.models : []).map((m: any) => String(m?.endpoint_id ?? '')));
      cursor = typeof j?.next_cursor === 'string' ? j.next_cursor : '';
      if (!cursor) break;
    }
    return tidy(ids);
  }
  if (use === 'image' && s.provider === 'replicate') {
    // Niko runs models by name, which Replicate allows for its official ones only.
    const j = await get('https://api.replicate.com/v1/collections/text-to-image', { authorization: `Bearer ${key}` });
    return tidy((Array.isArray(j?.models) ? j.models : []).filter((m: any) => m?.owner && m?.name && m.is_official !== false).map((m: any) => `${m.owner}/${m.name}`));
  }
  const base = publicHttpsUrl(use === 'image' && s.provider === 'google' ? 'https://generativelanguage.googleapis.com/v1beta/openai' : s.baseUrl);
  if (!base) throw new BrainFail('address not valid', 'refused', 0, 'The address must be a public https address.');
  const root = base.toString().replace(/\/+$/, '').replace(/\/audio\/speech$/, '');
  // OpenRouter lists only chat models unless asked for others.
  const other = use === 'search' && base.hostname === 'openrouter.ai';
  const j = base.hostname.endsWith('anthropic.com')
    ? await get(`${root.replace(/\/v1$/, '')}/v1/models?limit=1000`, { 'x-api-key': key, 'anthropic-version': '2023-06-01' })
    : await get(`${root}/models${other ? '?output_modalities=embeddings' : ''}`, key ? { authorization: `Bearer ${key}` } : {});
  const ids = tidy((Array.isArray(j) ? j : Array.isArray(j?.data) ? j.data : Array.isArray(j?.models) ? j.models : []).map((m: any) => String(m?.id ?? m?.name ?? '').replace(/^models\//, '')));
  const good = other ? ids : ids.filter((id) => fits(use, id));
  return good.length || !own ? good : ids;
}

// ---------------------------------------------------------------- the saved keys
// All of an account's AI keys live in one encrypted record (the "custom-ai" connection). A record saved before
// there could be several holds one key at its top level; it is read as key "k1".
const PROVIDER_NAMES: Record<AiKeyInfo['provider'], string> = { openai: 'OpenAI-compatible', anthropic: 'Anthropic', google: 'Google' };
export const defaultLabel = (k: { baseUrl: string; model: string }) => {
  const p = aiProviderOf(k.baseUrl);
  let host = '';
  try { host = new URL(k.baseUrl).hostname.replace(/^api\./, ''); } catch { /* shown as the provider */ }
  const known: Record<string, string> = { 'openai.com': 'OpenAI', 'groq.com': 'Groq', 'openrouter.ai': 'OpenRouter', 'mistral.ai': 'Mistral', 'deepseek.com': 'DeepSeek', 'together.xyz': 'Together AI', 'x.ai': 'xAI' };
  return p === 'openai' ? (known[host] ?? (host || PROVIDER_NAMES.openai)) : PROVIDER_NAMES[p];
};

/** A field of a key as typed or shared: trimmed, and no longer than it may be. */
export const keyText = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
export async function loadKeys(env: Env, db: Db, userId: string): Promise<AiKey[]> {
  const s = (await credentials(env, db, userId, 'custom-ai').catch(() => null)) as any;
  if (!s) return [];
  const raw: any[] = Array.isArray(s.keys) ? s.keys : s.apiKey ? [{ id: 'k1', baseUrl: s.baseUrl, apiKey: s.apiKey, model: s.model }] : [];
  return raw.filter((k) => k && typeof k.id === 'string' && typeof k.apiKey === 'string').slice(0, MAX_AI_KEYS).map((k) => ({
    id: k.id, apiKey: k.apiKey, baseUrl: String(k.baseUrl ?? ''), model: String(k.model ?? ''),
    provider: aiProviderOf(k.baseUrl), label: String(k.label ?? '') || defaultLabel({ baseUrl: String(k.baseUrl ?? ''), model: String(k.model ?? '') }),
  }));
}

export async function saveKeys(env: Env, db: Db, userId: string, keys: AiKey[]): Promise<void> {
  await db.delete(connections).where(and(eq(connections.userId, userId), eq(connections.provider, 'custom-ai')));
  if (!keys.length) return;
  const secret = { keys: keys.map(({ id, label, baseUrl, model, apiKey }) => ({ id, label, baseUrl, model, apiKey })) };
  await db.insert(connections).values({ id: crypto.randomUUID(), userId, provider: 'custom-ai', secretEnc: await seal(env.ENCRYPTION_KEY, secret), meta: { label: `${keys.length} key${keys.length === 1 ? '' : 's'}` } });
}

export const keyInfo = (k: AiKey & { provided?: boolean }): AiKeyInfo => ({ id: k.id, label: k.label, provider: k.provider, baseUrl: k.baseUrl, model: k.model, ...(k.provided ? { provided: true } : {}) });
/** A person's own AI keys with the ones the admin provides added (for answering and listing, never for saving). */
export async function brainKeys(env: Env, db: Db, user: { id: string; provided?: unknown }): Promise<AiKey[]> {
  const own = await loadKeys(env, db, user.id);
  const extra = await providedFor<Omit<AiKey, 'id' | 'label'>>(env, db, user, 'brain');
  return [...own, ...extra.map((k) => ({ id: k.id, label: k.label, baseUrl: String(k.baseUrl ?? ''), model: String(k.model ?? ''), apiKey: String(k.apiKey ?? ''), provider: aiProviderOf(k.baseUrl), provided: true } as AiKey))];
}

// ---------------------------------------------------------------- running a brain, and the order
/** `deep`: a Thinking brain answering a hard question, with room for a longer answer (Workers AI uses its larger model). */
async function runEntry(env: Env, db: Db, userId: string, entry: BrainEntry, size: EnginePrefs['model'], msgs: AgentMsg[], keys: () => Promise<AiKey[]>, tools?: ToolDef[], deep = false): Promise<Turn> {
  if (entry === 'workers-ai') return workersTurn(env, msgs, size === 'large' || deep ? 'large' : 'fast', tools, deep);
  if (entry === 'self-hosted-ai') {
    const s = await credentials(env, db, userId, 'self-hosted-ai');
    if (!s) throw new BrainFail('no server address saved', 'refused', 6 * HOUR);
    return customTurn(s as any, msgs, tools, deep);
  }
  const k = (await keys()).find((x) => `key:${x.id}` === entry);
  if (!k) throw new BrainFail('key not found', 'refused', 6 * HOUR);
  return customTurn(k, msgs, tools, deep);
}

/** A picture from the page: a data: URL of a JPEG, PNG or WebP whose first bytes say so, at most 600 KB. */
// Kept small: the Workers free plan allows 10 ms of CPU, and reading a large JSON body takes most of it.
const PICTURE_MAX = 600_000;
export function pictureOf(v: unknown): Picture | null {
  const m = typeof v === 'string' ? /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(v.slice(0, PICTURE_MAX * 1.4)) : null;
  if (!m || m[2]!.length * 0.75 > PICTURE_MAX || v !== m[0]) return null;
  let head: string;
  try { head = atob(m[2]!.slice(0, 16)); } catch { return null; }
  const ok = m[1] === 'image/jpeg' ? head.startsWith('\xff\xd8\xff') : m[1] === 'image/png' ? head.startsWith('\x89PNG') : head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP';
  return ok ? { mime: m[1] as Picture['mime'], data: m[2]! } : null;
}
/** Whether a brain can look at pictures. Other OpenAI-compatible servers (and the model server) may not, so they're
 *  skipped for a picture rather than answering without seeing it, unless the model's name says it sees (a "-vl" or
 *  "vision" model, as NVIDIA, Groq and others name them). */
export function seesEntry(entry: BrainEntry, baseUrl?: string, model?: string): boolean {
  if (entry === 'workers-ai') return true;
  if (entry === 'self-hosted-ai' || !baseUrl) return false;
  if (model && SEES_MODEL.test(model)) return true;
  try { return /(^|\.)(anthropic\.com|googleapis\.com|openai\.com|openrouter\.ai|x\.ai|mistral\.ai)$/.test(new URL(baseUrl).hostname); } catch { return false; }
}
const SEES_MODEL = /(^|[-_/.:])(vl|vision|omni)([-_/.:]|$)|llava|pixtral/i;

/** What the chat screen says when no brain answered. Only Niko's own wording is shown: a provider's error text can
 *  name internal models, accounts or limits, so it stays in the Worker log. */
export function noAnswerMessage(e: unknown, picture: boolean): string {
  if (e instanceof BrainFail && (e.message === 'no brain can see' || e.message === 'no brain on this account')) return e.detail;
  return picture
    ? 'None of your brains that can look at pictures answered just now. Check them on the Engine screen, or try again in a moment.'
    : 'None of Niko’s brains answered just now. Check them on the Engine screen, or try again in a moment.';
}

/** Tries one brain on its own (the Engine screen's Test button). A success ends its rest. */
export async function testEntry(env: Env, db: Db, user: { id: string; engine: unknown; provided?: unknown }, entry: BrainEntry, size: EnginePrefs['model']): Promise<number> {
  const t0 = Date.now();
  await runEntry(env, db, user.id, entry, size, [{ role: 'system', content: 'Reply with the single word: ready' }, { role: 'user', content: 'Are you there?' }], () => brainKeys(env, db, user));
  const engine = (user.engine ?? {}) as EnginePrefs;
  if (engine.rest?.[entry]) { const rest = { ...engine.rest }; delete rest[entry]; await db.update(users).set({ engine: { ...engine, rest } as any }).where(eq(users.id, user.id)); }
  return Date.now() - t0;
}

/**
 * Answers with the first brain in the order that works. Brains that are resting are skipped while any other is
 * available, and tried last otherwise (a limit may have reset early). Each failure sets that brain's rest; an
 * answer ends it. Returns the reply and which brain gave it.
 */
export async function think(env: Env, db: Db, user: { id: string; engine: unknown; provided?: unknown; accountLimits?: unknown }, msgs: Msg[], off: readonly string[] = [], opts: { deep?: boolean } = {}): Promise<{ reply: string; used: BrainEntry; first: BrainEntry; deep: boolean }> {
  const r = await act(env, db, user, msgs, off, undefined, opts);
  return { reply: r.text, used: r.used, first: r.first, deep: r.deep };
}

/** Like think(), with tools the brain may call: the answer carries its text and any tool calls. Each call to a brain
 *  counts as one answer toward the usage cap. */
/** Learning while away: only these brains may answer (its share of the free allowance, their own keys within their
 *  limit), never counted toward the month's included answers, and with none left it stops instead of falling back. */
export class NoStudyBrain extends Error {}
export async function act(env: Env, db: Db, user: { id: string; engine: unknown; provided?: unknown; accountLimits?: unknown }, msgs: AgentMsg[], off: readonly string[] = [], tools?: ToolDef[], opts: { deep?: boolean; study?: { only: (entry: BrainEntry) => boolean } } = {}): Promise<Turn & { used: BrainEntry; first: BrainEntry; deep: boolean }> {
  const engine = (user.engine ?? {}) as EnginePrefs;
  let keyList: Promise<AiKey[]> | null = null;
  const keys = () => (keyList ??= brainKeys(env, db, user));
  // A hard question uses the Thinking order when there is one (and Thinking is allowed); if none of it answers, the
  // everyday order does.
  const deep = !!opts.deep && aiAllowed(off, 'ag:think') && thinkOrder(engine).length > 0;
  const everyday = () => act(env, db, user, msgs, off, tools);
  // The admin's services come first when the admin fixed the order; included services stop at the month's amount.
  let order = arranged(user, 'brain', deep ? thinkOrder(engine) : brainOrder(engine));
  const gate = await usageGate(db, user, 'brain');
  // Brains the admin has turned off for this account are skipped (and kept in the order for when they come back).
  if (off.length) { const ks = await keys(); order = order.filter((b) => aiAllowed(off, brainOption(b, ks.find((k) => `key:${k.id}` === b)?.baseUrl))); }
  // A picture: only brains that can look at one (Workers AI's model, Anthropic, Google and the main hosted APIs).
  if (msgs.some((m) => m.image)) {
    const ks = await keys();
    order = order.filter((b) => { const k = ks.find((x) => `key:${x.id}` === b); return seesEntry(b, k?.baseUrl, k?.model); });
    if (!order.length && !deep) {
      if (!aiAllowed(off, 'workers-ai')) throw new BrainFail('no brain can see', 'refused', 0, 'None of your brains can look at pictures. Add one that can, such as a Google or Anthropic key, on the Engine screen.');
      order.push('workers-ai');
    }
  }
  if (opts.study) {
    order = order.filter(opts.study.only);
    if (!order.length) throw new NoStudyBrain('No brain may be used for studying right now.');
  }
  if (!order.length && deep) return everyday();
  if (!order.length) {
    if (!aiAllowed(off, 'workers-ai')) throw new BrainFail('no brain on this account', 'refused', 0, 'No brain is switched on for your account.');
    order.push('workers-ai');
  }
  // Which brains to skip for now, read fresh (not from the copy this request started with), tried one at a time.
  const book = await RestBook.open(db, user, 'rest');
  let last: unknown = null;
  try {
    for (const entry of book.order(order)) {
      if (!opts.study && gate.blocked(entry)) continue;
      try {
        const turn = await runEntry(env, db, user.id, entry, engine.model, msgs, keys, tools, deep);
        book.worked(entry);
        // Studying is counted on its own, never toward the month's included answers.
        if (opts.study) await countUse(db, user.id, 'study' as UsageKind, entry); else await gate.count(entry);
        // Workers AI's free allowance is shared by everyone, so learning while away can keep to its share of it.
        if (entry === 'workers-ai' && turn.neurons) await countAiDay(db, opts.study ? 'study' : 'answers', turn.neurons);
        return { ...turn, used: entry, first: order[0]!, deep };
      } catch (e) {
        last = e;
        const f = e instanceof BrainFail ? e : new BrainFail(String((e as Error)?.message ?? e).slice(0, 200), 'down', MIN);
        book.failed(entry, f);
        // The provider's own error text stays in the Worker log: it can name internal models, accounts or limits.
        console.warn(`brain ${entry} failed (${f.why}): ${f.message.slice(0, 200)}`);
      }
    }
    if (!deep) {
      if (gate.anyBlocked()) throw new BrainFail('included used up', 'limit', 0, gate.message);
      throw last ?? new Error('No brain answered.');
    }
  } finally {
    await book.save();
  }
  return everyday();
}

