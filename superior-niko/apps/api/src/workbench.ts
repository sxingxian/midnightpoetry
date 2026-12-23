// The Workbench: a throwaway machine on one of the admin's services (a Niko Workbench Worker on Cloudflare Sandbox or
// E2B, or the account's own server). Each runs the Workbench runner (tools/workbench-runner), which speaks one protocol:
//   POST /jobs (header x-wb-plan, body multipart files) → { id }   GET /jobs/:id → status, log, outputs
//   GET /jobs/:id/files/:name → bytes                               DELETE /jobs/:id → stop and wipe
// For E2B, Niko first makes a sandbox from the admin's template (the runner image), then talks to the runner inside it.
// Niko plans a job with the agent, the person approves it once (a pass signed for exactly that plan), and Niko starts
// it on the first service in the admin's order that takes it. Files go through without being kept; so do results.
import { appSettings, type Db } from '@niko/db';
import { eq } from 'drizzle-orm';
import { aptName, pipName, WB_LIMITS, type WorkbenchJob, type WorkbenchPlan } from '@niko/shared';
import type { Env } from './env';
import { hmacSha256Hex, seal, unseal } from './lib/crypto';
import { publicHttpsUrl } from './providers';
import { ToolProblem, type AgentTool } from './agent';

export const WB_KEY = 'workbench-services';
export interface WbService { id: string; kind: 'cloudflare' | 'e2b' | 'own'; name: string; url: string; template?: string; tokenEnc: string }
export interface WbSettings { services: WbService[]; minutes: number }
export const WB_KIND_NAMES = { cloudflare: 'Cloudflare Sandbox', e2b: 'E2B', own: 'Your own server' } as const;
export class WbProblem extends Error { constructor(message: string, readonly next = false) { super(message); } }

export async function wbSettings(db: Db): Promise<WbSettings> {
  const row = (await db.select().from(appSettings).where(eq(appSettings.key, WB_KEY)).limit(1).catch(() => []))[0];
  const v = (row?.value ?? {}) as Partial<WbSettings>;
  return { services: Array.isArray(v.services) ? v.services : [], minutes: Math.max(1, Math.min(WB_LIMITS.maxMinutes, Number(v.minutes) || WB_LIMITS.minutes)) };
}
export async function saveWbSettings(db: Db, value: WbSettings) {
  await db.insert(appSettings).values({ key: WB_KEY, value }).onConflictDoUpdate({ target: appSettings.key, set: { value } });
}
export async function newService(env: Env, b: { kind?: unknown; name?: unknown; url?: unknown; template?: unknown; token?: unknown }): Promise<WbService> {
  const kind = b.kind === 'cloudflare' || b.kind === 'e2b' || b.kind === 'own' ? b.kind : null;
  const token = typeof b.token === 'string' ? b.token.trim() : '';
  if (!kind) throw new WbProblem('Choose the kind of service.');
  const url = kind === 'e2b' ? new URL(E2B_API) : publicHttpsUrl(b.url);
  const template = kind === 'e2b' ? String(b.template ?? '').trim() : undefined;
  if (!url) throw new WbProblem('Use the service’s https address on the public internet.');
  if (kind === 'e2b' && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(template!)) throw new WbProblem('Add the E2B template name you built from the runner image.');
  if (token.length < (kind === 'e2b' ? 10 : 32) || /\s/.test(token)) throw new WbProblem(kind === 'e2b' ? 'Paste your E2B API key.' : 'Paste the service’s WB_TOKEN (32 or more characters, one line).');
  return { id: crypto.randomUUID().slice(0, 8), kind, name: String(b.name ?? '').trim().slice(0, 40) || WB_KIND_NAMES[kind], url: url.toString().replace(/\/+$/, ''), ...(template ? { template } : {}), tokenEnc: await seal(env.ENCRYPTION_KEY, token) };
}
export const shownService = (s: WbService) => ({ id: s.id, kind: s.kind, name: s.name, host: (() => { try { return new URL(s.url).host; } catch { return ''; } })(), template: s.template ?? null });

// ---------------------------------------------------------------- reaching a runner
const E2B_API = 'https://api.e2b.app';
interface Runner { base: string; bearer: string; job: string; gate?: string }
async function secretOf(env: Env, s: WbService) {
  const t = await unseal<string>(env.ENCRYPTION_KEY, s.tokenEnc);
  if (!t) throw new WbProblem(`${s.name}’s token can’t be read. Add it again.`, true);
  return t;
}
const e2bRunnerToken = (env: Env, nonce: string) => hmacSha256Hex(`${env.ENCRYPTION_KEY}:wb-e2b`, nonce);
/** The runner behind a remote id. For E2B the id is sandbox.nonce.job: the runner's token comes from the nonce, and
 *  the sandbox's address only answers with its traffic token (kept sealed with the job). */
async function runnerOf(env: Env, s: WbService, remoteId: string, gateEnc: string | null): Promise<Runner> {
  if (s.kind !== 'e2b') return { base: s.url, bearer: await secretOf(env, s), job: remoteId };
  const [box, nonce, job] = remoteId.split('.');
  const gate = await unseal<string>(env.ENCRYPTION_KEY, gateEnc);
  if (!/^[a-z0-9]{1,64}$/i.test(box ?? '') || !nonce || !job || !gate) throw new WbProblem('That job can’t be found.');
  return { base: `https://8080-${box}.e2b.app`, bearer: await e2bRunnerToken(env, nonce), job, gate };
}
async function call(s: WbService, url: string, bearer: string, init: RequestInit & { ms?: number; key?: boolean; gate?: string } = {}): Promise<Response> {
  let res: Response;
  const headers = new Headers(init.headers);
  if (init.key) headers.set('x-api-key', bearer); else headers.set('authorization', `Bearer ${bearer}`);
  if (init.gate) headers.set('e2b-traffic-access-token', init.gate);
  try { res = await fetch(url, { ...init, headers, redirect: 'manual', signal: AbortSignal.timeout(init.ms ?? 20_000) }); }
  catch { throw new WbProblem(`${s.name} couldn’t be reached.`, true); }
  if (res.status === 401 || res.status === 403) throw new WbProblem(`${s.name} refused its key.`, true);
  if (res.status === 429 || res.status === 409 || res.status >= 500) throw new WbProblem(`${s.name} is busy or out of time just now.`, true);
  if (!res.ok) { const j: any = await res.json().catch(() => ({})); throw new WbProblem(String(j?.error ?? j?.message ?? `${s.name} answered ${res.status}.`).slice(0, 200)); }
  return res;
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Finds a runner that can take a job now, in the admin's order. For E2B that means making a sandbox whose address
 *  answers only with its traffic token, then giving its runner a token for this job (the runner starts without one). */
async function ready(env: Env, s: WbService, minutes: number): Promise<{ base: string; bearer: string; prefix: string; gate?: string }> {
  if (s.kind !== 'e2b') { const bearer = await secretOf(env, s); await call(s, `${s.url}/health`, bearer); return { base: s.url, bearer, prefix: '' }; }
  const key = await secretOf(env, s), nonce = crypto.randomUUID().replace(/-/g, '');
  const bearer = await e2bRunnerToken(env, nonce);
  const made: any = await (await call(s, `${E2B_API}/sandboxes`, key, { key: true, method: 'POST', headers: { 'content-type': 'application/json' },
    // shortcut: E2B's Hobby plan ends a sandbox after an hour, so long jobs plus their download time are capped there.
    body: JSON.stringify({ templateID: s.template, timeout: Math.min(3600, (minutes + 30) * 60), secure: true, allow_internet_access: true, network: { allowPublicTraffic: false } }) })).json().catch(() => ({}));
  const box = String(made?.sandboxID ?? ''), gate = String(made?.trafficAccessToken ?? '');
  if (!/^[a-z0-9]{1,64}$/i.test(box)) throw new WbProblem(`${s.name} didn’t make a machine.`, true);
  const base = `https://8080-${box}.e2b.app`;
  if (gate) {
    for (let i = 0; i < 12; i++) { // the runner needs a few seconds to start listening
      try { await call(s, `${base}/claim`, bearer, { gate, ms: 4000, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: bearer }) }); return { base, bearer, prefix: `${box}.${nonce}.`, gate }; }
      catch { await wait(1000); }
    }
  }
  await call(s, `${E2B_API}/sandboxes/${box}`, key, { key: true, method: 'DELETE' }).catch(() => undefined);
  throw new WbProblem(gate ? `${s.name}’s machine didn’t start.` : `${s.name} didn’t lock its machine’s address.`, true);
}

export async function probeService(env: Env, s: WbService) {
  if (s.kind === 'e2b') await call(s, `${E2B_API}/sandboxes`, await secretOf(env, s), { key: true });
  else await call(s, `${s.url}/health`, await secretOf(env, s));
}

export interface JobUpload { body: ReadableStream | null; type: string; length: number }
/** Starts the job on the first service in order that's ready. The files stream through; Niko keeps none of them. */
export async function startJob(env: Env, set: WbSettings, plan: WorkbenchPlan, up: JobUpload): Promise<{ service: WbService; remoteId: string; gateEnc: string | null }> {
  if (!set.services.length) throw new WbProblem('No Workbench service is set up yet.');
  let last: unknown = null;
  for (const s of set.services) {
    let r: Awaited<ReturnType<typeof ready>>;
    try { r = await ready(env, s, plan.minutes); } catch (e) { last = e; if (e instanceof WbProblem && e.next) continue; throw e; }
    const header = btoa(JSON.stringify({ apt: plan.apt, pip: plan.pip, script: plan.script, minutes: plan.minutes })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    try {
      const j: any = await (await call(s, `${r.base}/jobs`, r.bearer, { gate: r.gate, method: 'POST', ms: 120_000, body: up.body, headers: { 'x-wb-plan': header, ...(up.type ? { 'content-type': up.type } : {}) } })).json();
      if (!/^[A-Za-z0-9._-]{1,80}$/.test(String(j?.id ?? ''))) throw new WbProblem(`${s.name} didn’t start the job.`);
      return { service: s, remoteId: `${r.prefix}${j.id}`, gateEnc: r.gate ? await seal(env.ENCRYPTION_KEY, r.gate) : null };
    } catch (e) { if (r.prefix) await stopJob(env, s, `${r.prefix}x`, null); throw e; } // the upload is spent, so no second service
  }
  throw last instanceof Error ? last : new WbProblem('No Workbench service took the job.');
}

// ---------------------------------------------------------------- the plan and its pass
const passKey = (env: Env) => `${env.ENCRYPTION_KEY}:workbench-pass`;
const PASS_MS = 30 * 60_000;
const canon = (p: Omit<WorkbenchPlan, 'token'>) => JSON.stringify([p.title, p.apt, p.pip, p.script, p.inputs, p.minutes]);
export async function cleanPlan(a: Record<string, unknown>, cap: number): Promise<Omit<WorkbenchPlan, 'token'>> {
  const list = (v: unknown, ok: (s: string) => boolean, n: number, what: string) => {
    const xs = (Array.isArray(v) ? v : []).map((x) => String(x).trim()).filter(Boolean);
    const bad = xs.find((x) => !ok(x));
    if (bad) throw new ToolProblem(`“${bad.slice(0, 40)}” isn’t a ${what} name Niko can install.`);
    return [...new Set(xs)].slice(0, n);
  };
  const script = String(a.script ?? '').replace(/\r/g, '').slice(0, WB_LIMITS.scriptChars).trim();
  if (!script) throw new ToolProblem('the plan needs a script.');
  const inputs = (Array.isArray(a.inputs) ? a.inputs : []).map((x) => String(x).replace(/[\/\\]/g, '').trim().slice(0, 80)).filter(Boolean).slice(0, WB_LIMITS.inputs);
  return { title: String(a.title ?? '').trim().slice(0, 80) || 'Workbench job', apt: list(a.apt, aptName, WB_LIMITS.apt, 'Debian package'), pip: list(a.pip, pipName, WB_LIMITS.pip, 'Python package'), script, inputs, minutes: Math.max(1, Math.min(cap, Math.round(Number(a.minutes) || cap))) };
}
export async function signPlan(env: Env, userId: string, p: Omit<WorkbenchPlan, 'token'>): Promise<string> {
  const exp = Date.now() + PASS_MS;
  return `${userId}.${exp}.${await hmacSha256Hex(passKey(env), `${userId}.${exp}.${canon(p)}`)}`;
}
export async function planOk(env: Env, userId: string, p: WorkbenchPlan, now = Date.now()): Promise<boolean> {
  const [u, exp, sig] = String(p.token ?? '').split('.');
  return u === userId && Number(exp) > now && sig === await hmacSha256Hex(passKey(env), `${u}.${exp}.${canon(p)}`);
}

export const WORKBENCH_RULE = 'For a job that needs a real program (render a Blender scene, convert video with FFmpeg, edit pictures with ImageMagick, run a Python script), use workbench_job: a throwaway Linux machine (Debian) installs free or open-source packages, runs your bash script in a working folder with the user’s files in in/, and gives back what the script writes to out/ (use these relative paths). There is no internet while the script runs. Never use paid, trial or cracked software.';

/** The agent tool that plans a Workbench job; the plan waits on the person's screen for one OK. */
export function workbenchTool(env: Env, userId: string, cap: number, onPlan: (p: WorkbenchPlan) => void): AgentTool {
  let n = 0;
  return {
    name: 'workbench_job',
    description: 'Plan a job on a throwaway Linux machine (Debian): packages to install, a bash script (it starts in the working folder: the user’s files are in in/, write results to out/), and the files the user should add. The user approves the plan before anything runs.',
    parameters: { type: 'object', properties: {
      title: { type: 'string', description: 'A short title' },
      apt: { type: 'array', items: { type: 'string' }, description: 'Debian packages, such as blender, ffmpeg, imagemagick' },
      pip: { type: 'array', items: { type: 'string' }, description: 'Python packages, if needed' },
      script: { type: 'string', description: 'The bash script. It runs without internet.' },
      inputs: { type: 'array', items: { type: 'string' }, description: 'File names the user should add, such as scene.blend' },
      minutes: { type: 'number', description: `Time limit, at most ${cap}` },
    }, required: ['title', 'script'] },
    label: (a) => `Planning ${String(a.title ?? 'a Workbench job').slice(0, 40)}`,
    run: async (a) => {
      if (++n > 1) throw new ToolProblem('one Workbench job is already waiting for the user.');
      const p = await cleanPlan(a, cap);
      onPlan({ ...p, token: await signPlan(env, userId, p) });
      return 'The plan is on the user’s screen, waiting for their OK and any files it needs. Tell them in a few words; it hasn’t run.';
    },
  };
}

// ---------------------------------------------------------------- a running job
export async function jobStatus(env: Env, s: WbService, remoteId: string, gateEnc: string | null): Promise<Omit<WorkbenchJob, 'id' | 'title' | 'service'>> {
  const r = await runnerOf(env, s, remoteId, gateEnc);
  const j: any = await (await call(s, `${r.base}/jobs/${encodeURIComponent(r.job)}`, r.bearer, { gate: r.gate })).json().catch(() => ({}));
  const status = ['installing', 'running', 'done', 'failed', 'stopped'].includes(j?.status) ? j.status : 'starting';
  return {
    status, seconds: Math.max(0, Math.round(Number(j?.seconds) || 0)), netOff: j?.netOff === true,
    log: (Array.isArray(j?.log) ? j.log : []).slice(-12).map((l: unknown) => String(l).replace(/[\u0000-\u001f]/g, ' ').slice(0, 200)),
    outputs: (Array.isArray(j?.outputs) ? j.outputs : []).slice(0, 20).flatMap((o: any) => (typeof o?.name === 'string' && /^[^/\\]{1,120}$/.test(o.name) ? [{ name: o.name, size: Math.max(0, Number(o.size) || 0) }] : [])),
  };
}
export async function jobFile(env: Env, s: WbService, remoteId: string, gateEnc: string | null, name: string) {
  const r = await runnerOf(env, s, remoteId, gateEnc);
  return call(s, `${r.base}/jobs/${encodeURIComponent(r.job)}/files/${encodeURIComponent(name)}`, r.bearer, { gate: r.gate, ms: 60_000 });
}
export async function stopJob(env: Env, s: WbService, remoteId: string, gateEnc: string | null) {
  try {
    if (s.kind === 'e2b') return void await call(s, `${E2B_API}/sandboxes/${encodeURIComponent(remoteId.split('.')[0]!)}`, await secretOf(env, s), { key: true, method: 'DELETE' });
    const r = await runnerOf(env, s, remoteId, gateEnc);
    await call(s, `${r.base}/jobs/${encodeURIComponent(r.job)}`, r.bearer, { method: 'DELETE' });
  } catch { /* already gone */ }
}
