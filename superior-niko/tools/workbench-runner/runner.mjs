#!/usr/bin/env node
// Niko Workbench runner. One small HTTP server, no dependencies (Node 20+). It installs free or open-source packages on
// a throwaway Debian machine, runs the job's script without internet, and hands back what the script wrote to /work/out.
//
//   WB_TOKEN    at least 32 characters; Niko sends it as a bearer token
//   WB_CLAIM    1 to start without a token and take one from the first POST /claim (E2B, where the address itself is
//               locked to Niko with a traffic token and the runner starts before the sandbox's values are known)
//   WB_MODE     docker (default, for your own server: each job gets fresh containers, then they're removed)
//               direct (when this runner is already inside a throwaway machine: Cloudflare Sandbox or E2B)
//   WB_PORT     8080         WB_MAX_JOBS  2 (docker) / 1 (direct)      WB_DIR  /var/lib/niko-workbench
//   WB_IMAGE    debian:trixie-slim      WB_MEMORY 4g      WB_CPUS 2
//
// API: GET /health · POST /jobs (header x-wb-plan: base64url JSON {apt, pip, script, minutes}; body multipart "files")
//      GET /jobs/:id · GET /jobs/:id/files/:name · DELETE /jobs/:id
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, readdir, rm, writeFile, lstat, realpath, chmod } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { randomUUID, timingSafeEqual, createHash } from 'node:crypto';
import { join } from 'node:path';

export const LIMITS = { apt: 12, pip: 12, scriptChars: 8000, files: 10, inBytes: 50_000_000, maxMinutes: 60, keepMinutes: 60, logLines: 200 };
export const aptName = (s) => /^[a-z0-9][a-z0-9.+-]{0,62}$/.test(s);
export const pipName = (s) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}(==[0-9][0-9A-Za-z.]{0,20})?$/.test(s);
export const fileName = (s) => typeof s === 'string' && /^[^/\\\0]{1,120}$/.test(s) && s !== '.' && s !== '..';

/** Checks a plan from Niko; throws a message for anything it won't run. */
export function readPlan(raw) {
  let p;
  try { p = JSON.parse(Buffer.from(String(raw ?? ''), 'base64url').toString('utf8')); } catch { throw new Error('The plan can’t be read.'); }
  const list = (v, ok, n) => { const xs = Array.isArray(v) ? v.map(String) : []; if (xs.length > n || xs.some((x) => !ok(x))) throw new Error('A package name isn’t allowed.'); return xs; };
  const script = typeof p?.script === 'string' ? p.script : '';
  if (!script.trim() || script.length > LIMITS.scriptChars) throw new Error('The script is missing or too long.');
  return { apt: list(p.apt, aptName, LIMITS.apt), pip: list(p.pip, pipName, LIMITS.pip), script, minutes: Math.max(1, Math.min(LIMITS.maxMinutes, Math.round(Number(p.minutes) || 20))) };
}

const env = process.env;
const MODE = env.WB_MODE === 'direct' ? 'direct' : 'docker';
const DIR = env.WB_DIR || (MODE === 'direct' ? '/tmp/niko-workbench' : '/var/lib/niko-workbench');
const MAX_JOBS = Number(env.WB_MAX_JOBS) || (MODE === 'direct' ? 1 : 2);
const IMAGE = env.WB_IMAGE || 'debian:trixie-slim';
const jobs = new Map();
const digest = (s) => createHash('sha256').update(String(s)).digest();
let token = env.WB_TOKEN || '';
const authed = (req) => !!token && timingSafeEqual(digest(req.headers.authorization ?? ''), digest(`Bearer ${token}`));

function run(job, cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], ...opts });
    job.proc = p;
    const add = (b) => { for (const l of b.toString('utf8').split(/\r?\n|\r/)) if (l.trim()) job.log.push(l.slice(0, 300)); if (job.log.length > LIMITS.logLines) job.log.splice(0, job.log.length - LIMITS.logLines); };
    p.stdout.on('data', add); p.stderr.on('data', add);
    p.on('close', (code) => { job.proc = null; resolve(code ?? 1); });
    p.on('error', (e) => { job.log.push(String(e.message)); resolve(1); });
  });
}
const can = (cmd, args) => { try { return spawnSync(cmd, args, { stdio: 'ignore' }).status === 0; } catch { return false; } };

// Install step: packages are passed as arguments, never pasted into a shell line.
const INSTALL = 'set -e; export DEBIAN_FRONTEND=noninteractive; apt-get update -qq; ' +
  'apt-get install -y -qq --no-install-recommends ca-certificates $WB_APT; ' +
  'if [ -n "$WB_PIP" ]; then apt-get install -y -qq --no-install-recommends python3-pip; pip install --no-cache-dir --break-system-packages $WB_PIP; fi';

async function work(job, plan) {
  const t0 = Date.now(), tick = () => { job.seconds = Math.round((Date.now() - t0) / 1000); };
  const timer = setInterval(tick, 1000);
  const pkgs = { WB_APT: plan.apt.join(' '), WB_PIP: plan.pip.join(' ') };
  try {
    job.status = 'installing';
    job.log.push(plan.apt.length || plan.pip.length ? `Installing ${[...plan.apt, ...plan.pip].join(', ')}` : 'Nothing to install');
    const installs = plan.apt.length + plan.pip.length > 0;
    let code = 0;
    if (!installs) { /* nothing to install */ } else if (MODE === 'docker') {
      code = await run(job, 'docker', ['run', '--name', `wb-${job.id}-i`, '--memory', env.WB_MEMORY || '4g', '--cpus', env.WB_CPUS || '2', '-e', `WB_APT=${pkgs.WB_APT}`, '-e', `WB_PIP=${pkgs.WB_PIP}`, IMAGE, 'bash', '-c', INSTALL]);
      if (code === 0) code = await run(job, 'docker', ['commit', `wb-${job.id}-i`, `niko-wb:${job.id}`]);
      await run(job, 'docker', ['rm', '-f', `wb-${job.id}-i`]);
    } else {
      const sudo = process.getuid?.() === 0 ? [] : ['sudo', '-n', '-E'];
      code = await run(job, sudo[0] ?? 'bash', [...sudo.slice(1), ...(sudo.length ? ['bash'] : []), '-c', INSTALL], { env: { ...env, ...pkgs } });
    }
    if (code !== 0) throw new Error('Installing failed.');
    if (job.stopped) return;
    job.status = 'running';
    const limit = `${plan.minutes}m`;
    if (MODE === 'docker') {
      job.log.push('Internet off · running the script');
      code = await run(job, 'docker', ['run', '--rm', '--name', `wb-${job.id}`, '--network', 'none', '--memory', env.WB_MEMORY || '4g', '--cpus', env.WB_CPUS || '2', '--pids-limit', '512',
        '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--user', '1000:1000', '-e', 'HOME=/tmp', '-v', `${job.dir}:/work`, '-w', '/work', installs ? `niko-wb:${job.id}` : IMAGE, 'timeout', '-k', '10', limit, 'bash', '/work/job.sh']);
    } else {
      // Inside a throwaway machine: drop the network with a namespace when the machine allows it.
      // As root, the script runs as the image's unprivileged wb user, so it can't read the runner or its token.
      const asWb = process.getuid?.() === 0 && can('id', ['wb']) ? ['runuser', '-u', 'wb', '--'] : [];
      const noNet = can(asWb[0] ?? 'unshare', [...asWb.slice(1), ...(asWb.length ? ['unshare'] : []), '-rn', 'true']);
      job.netOff = noNet;
      job.log.push(noNet ? 'Internet off · running the script' : 'This machine can’t switch the internet off · running the script');
      code = await run(job, 'timeout', ['-k', '10', limit, ...asWb, ...(noNet ? ['unshare', '-rn'] : []), 'bash', `${job.dir}/job.sh`], { cwd: job.dir, env: { PATH: env.PATH, HOME: '/tmp', LANG: 'C.UTF-8' } });
    }
    if (job.stopped) return;
    job.status = code === 0 ? 'done' : 'failed';
    job.log.push(code === 0 ? 'Finished' : code === 124 ? `Stopped at the ${plan.minutes}-minute limit` : `The script ended with code ${code}`);
  } catch (e) {
    if (!job.stopped) { job.status = 'failed'; job.log.push(e.message); }
  } finally {
    clearInterval(timer); tick();
    if (MODE === 'docker') spawnSync('docker', ['rmi', '-f', `niko-wb:${job.id}`], { stdio: 'ignore' });
    job.outputs = await outputs(job);
    job.ended = Date.now();
  }
}

async function outputs(job) {
  const dir = join(job.dir, 'out');
  const names = await readdir(dir).catch(() => []);
  const out = [];
  for (const name of names.slice(0, 50)) {
    const st = await lstat(join(dir, name)).catch(() => null);
    if (st?.isFile() && fileName(name)) out.push({ name, size: st.size });
  }
  return out.slice(0, 20);
}

async function wipe(job) {
  job.stopped = true;
  job.proc?.kill('SIGKILL');
  if (MODE === 'docker') for (const n of [`wb-${job.id}`, `wb-${job.id}-i`]) spawnSync('docker', ['rm', '-f', n], { stdio: 'ignore' });
  await rm(job.dir, { recursive: true, force: true }).catch(() => {});
  jobs.delete(job.id);
}
setInterval(() => { for (const j of jobs.values()) if (j.ended && Date.now() - j.ended > LIMITS.keepMinutes * 60_000) wipe(j); }, 60_000).unref();

async function body(req) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > LIMITS.inBytes + 1_000_000) throw new Error('The files are too big.'); chunks.push(c); }
  return Buffer.concat(chunks);
}

async function start(req) {
  if ([...jobs.values()].filter((j) => !j.ended).length >= MAX_JOBS) return [429, { error: 'The Workbench is busy.' }];
  if (MODE === 'direct' && jobs.size) return [409, { error: 'This machine already ran a job.' }];
  const plan = readPlan(req.headers['x-wb-plan']);
  const buf = await body(req);
  const files = buf.length ? [...(await new Response(buf, { headers: { 'content-type': req.headers['content-type'] ?? '' } }).formData()).getAll('files')].filter((f) => typeof f === 'object') : [];
  if (files.length > LIMITS.files || files.some((f) => !fileName(f.name))) throw new Error('Too many files, or a file name isn’t allowed.');
  const id = randomUUID().replace(/-/g, '').slice(0, 16), dir = join(DIR, id);
  await mkdir(join(dir, 'in'), { recursive: true }); await mkdir(join(dir, 'out'), { recursive: true });
  for (const f of files) await writeFile(join(dir, 'in', f.name), Buffer.from(await f.arrayBuffer()));
  await writeFile(join(dir, 'job.sh'), `set -e\ncd "$(dirname "$0")"\n${plan.script}\n`);
  for (const d of [dir, join(dir, 'in'), join(dir, 'out')]) await chmod(d, 0o777); // the script runs as an unprivileged user
  const job = { id, dir, status: 'starting', log: [], outputs: [], seconds: 0, netOff: MODE === 'docker' };
  jobs.set(id, job);
  work(job, plan);
  return [201, { id }];
}

async function file(res, job, name) {
  if (!fileName(name)) return send(res, 400, { error: 'Bad name.' });
  const outDir = await realpath(join(job.dir, 'out'));
  const p = join(outDir, name);
  const st = await lstat(p).catch(() => null);
  // A script can leave a link to a file outside its folder; only plain files inside /work/out go back.
  if (!st?.isFile() || (await realpath(p)) !== p) return send(res, 404, { error: 'No such file.' });
  res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': st.size, 'x-content-type-options': 'nosniff' });
  createReadStream(p).pipe(res);
}

const send = (res, code, json) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(json)); };

export function server() {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://runner'), parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      if (req.method === 'POST' && url.pathname === '/claim' && env.WB_CLAIM === '1' && !token) {
        const t = String(JSON.parse((await body(req)).toString('utf8') || '{}')?.token ?? '');
        if (t.length < 32) return send(res, 400, { error: 'The token is too short.' });
        token = t;
        return send(res, 200, { ok: true });
      }
      if (url.pathname === '/claim' && authed(req)) return send(res, 200, { ok: true }); // already claimed with this token
      if (!authed(req)) return send(res, 401, { error: 'Not allowed.' });
      if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true, mode: MODE, running: [...jobs.values()].filter((j) => !j.ended).length, max: MAX_JOBS });
      if (req.method === 'POST' && url.pathname === '/jobs') { const [code, j] = await start(req); return send(res, code, j); }
      if (parts[0] !== 'jobs' || !parts[1]) return send(res, 404, { error: 'Not found.' });
      const job = jobs.get(parts[1]);
      if (!job) return send(res, 404, { error: 'No such job.' });
      if (req.method === 'DELETE' && parts.length === 2) { await wipe(job); return send(res, 200, { ok: true }); }
      if (req.method === 'GET' && parts.length === 2) return send(res, 200, { status: job.status, seconds: job.seconds, log: job.log.slice(-12), outputs: job.ended ? job.outputs : [], netOff: job.netOff });
      if (req.method === 'GET' && parts[2] === 'files' && parts.length === 4) return file(res, job, parts[3]);
      return send(res, 404, { error: 'Not found.' });
    } catch (e) { send(res, 400, { error: String(e?.message ?? 'Bad request.').slice(0, 200) }); }
  });
}

if (import.meta.url === `file://${process.argv[1]}` && /runner\.mjs$/.test(process.argv[1] ?? '')) {
  if (env.WB_CLAIM !== '1' && (!env.WB_TOKEN || env.WB_TOKEN.length < 32)) { console.error('Set WB_TOKEN to a random value of at least 32 characters.'); process.exit(1); }
  await mkdir(DIR, { recursive: true });
  server().listen(Number(env.WB_PORT) || 8080, () => console.log(`Niko Workbench runner (${MODE}) on :${Number(env.WB_PORT) || 8080}`));
}
