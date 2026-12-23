// Home · Workbench jobs (start one from an approved plan, watch it, download its files, stop it) and Admin · Tools ·
// Workbench (the services Niko may use, in order, and the time limit). Tokens are sealed and never sent back.
import { and, desc, eq, inArray } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { workbenchJobs } from '@niko/db';
import { aiAllowed, WB_LIMITS, type WorkbenchJob, type WorkbenchPlan } from '@niko/shared';
import type { AppEnv } from '../env';
import { audit, requireAdmin, tooMany } from '../lib/session';
import { offFor } from '../access';
import { jobFile, jobStatus, probeService, newService, planOk, saveWbSettings, shownService, startJob, stopJob, WbProblem, wbSettings, WB_KIND_NAMES } from '../workbench';

type C = Context<AppEnv>;
const fail = (c: C, e: unknown) => { if (e instanceof WbProblem) return c.json({ error: e.message }, 400); throw e; };
const RUNNING = 2, KEPT = 10;
const final = (s: string) => s === 'done' || s === 'failed' || s === 'stopped';

export const workbench = new Hono<AppEnv>();
workbench.get('/jobs', async (c) => {
  const db = c.get('db'), u = c.get('user');
  const set = await wbSettings(db);
  const rows = await db.select().from(workbenchJobs).where(eq(workbenchJobs.userId, u.id)).orderBy(desc(workbenchJobs.createdAt)).limit(KEPT);
  const jobs: WorkbenchJob[] = await Promise.all(rows.map(async (r) => {
    const s = set.services.find((x) => x.id === r.serviceId);
    const base = { id: r.id, title: r.title, service: s?.name ?? 'A removed service' };
    if (!s) return { ...base, status: final(r.status) ? r.status : 'stopped', log: [], outputs: [], seconds: 0, netOff: false } as WorkbenchJob;
    try {
      const st = await jobStatus(c.env, s, r.remoteId, r.secretEnc);
      if (st.status !== r.status) await db.update(workbenchJobs).set({ status: st.status, updatedAt: new Date() }).where(eq(workbenchJobs.id, r.id));
      return { ...base, ...st };
    } catch {
      // The runner forgets a job an hour after it ends (and E2B ends the machine), so its files are gone too.
      const status = final(r.status) ? r.status : 'failed';
      if (status !== r.status) await db.update(workbenchJobs).set({ status, updatedAt: new Date() }).where(eq(workbenchJobs.id, r.id));
      return { ...base, status, log: [final(r.status) ? 'Its files have been wiped.' : 'The machine stopped answering.'], outputs: [], seconds: 0, netOff: false } as WorkbenchJob;
    }
  }));
  return c.json({ jobs });
});

/** Starts an approved plan. The plan comes back in a header (signed when Niko made it); the body is the files, sent
 *  on to the service as they are, so Niko doesn't hold them. */
workbench.post('/jobs', async (c) => {
  const db = c.get('db'), u = c.get('user');
  if (!aiAllowed(await offFor(db, u), 'ag:workbench')) return c.json({ error: 'The Workbench isn’t on for this account.' }, 403);
  let plan: WorkbenchPlan;
  try { plan = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(String(c.req.header('x-wb-plan') ?? '').replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0)))); }
  catch { return c.json({ error: 'The plan can’t be read.' }, 400); }
  if (!(await planOk(c.env, u.id, plan))) return c.json({ error: 'This plan has expired or was changed. Ask Niko again.' }, 400);
  const length = Number(c.req.header('content-length') ?? 0), type = c.req.header('content-type') ?? '';
  if (!Number.isFinite(length) || length > WB_LIMITS.inBytes + 1_000_000) return c.json({ error: 'The files are too big (50 MB in all).' }, 413);
  if (length && !/^multipart\/form-data;\s*boundary=/i.test(type)) return c.json({ error: 'Send the files as a form.' }, 400);
  if (await tooMany(c, `wb-start:${u.id}`, 10, 60)) return c.json({ error: 'That’s a lot of Workbench jobs. Wait a while.' }, 429);
  const running = await db.select({ id: workbenchJobs.id }).from(workbenchJobs).where(and(eq(workbenchJobs.userId, u.id), inArray(workbenchJobs.status, ['starting', 'installing', 'running'])));
  if (running.length >= RUNNING) return c.json({ error: `${RUNNING} jobs are already running. Wait for one to finish.` }, 429);
  try {
    const { service, remoteId, gateEnc } = await startJob(c.env, await wbSettings(db), plan, { body: length ? c.req.raw.body : null, type, length });
    const [row] = await db.insert(workbenchJobs).values({ userId: u.id, serviceId: service.id, remoteId, secretEnc: gateEnc, title: plan.title, status: 'starting' }).returning();
    // Keep the list short: older finished jobs are dropped (their files were wiped by then).
    const old = (await db.select({ id: workbenchJobs.id }).from(workbenchJobs).where(eq(workbenchJobs.userId, u.id)).orderBy(desc(workbenchJobs.createdAt))).slice(KEPT).map((r) => r.id);
    if (old.length) await db.delete(workbenchJobs).where(inArray(workbenchJobs.id, old));
    await audit(c, 'workbench.started', { service: service.name, apt: plan.apt, pip: plan.pip, minutes: plan.minutes }, u.id);
    return c.json({ id: row!.id });
  } catch (e) { return fail(c, e); }
});

const jobRow = async (c: C) => (await c.get('db').select().from(workbenchJobs).where(and(eq(workbenchJobs.id, c.req.param('id') ?? ''), eq(workbenchJobs.userId, c.get('user').id))).limit(1))[0];
const serviceOf = async (c: C, serviceId: string) => (await wbSettings(c.get('db'))).services.find((s) => s.id === serviceId);

workbench.get('/jobs/:id/files/:name', async (c) => {
  const r = await jobRow(c), s = r && await serviceOf(c, r.serviceId);
  const name = c.req.param('name');
  if (!r || !s || !/^[^/\\]{1,120}$/.test(name)) return c.json({ error: 'Not found.' }, 404);
  try {
    const f = await jobFile(c.env, s, r.remoteId, r.secretEnc, name);
    // Always a download, never shown on Niko's own address.
    return new Response(f.body, { headers: { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', ...(f.headers.get('content-length') ? { 'content-length': f.headers.get('content-length')! } : {}) } });
  } catch (e) { return fail(c, e); }
});
workbench.post('/jobs/:id/stop', async (c) => {
  const r = await jobRow(c);
  if (!r) return c.json({ error: 'Not found.' }, 404);
  const s = await serviceOf(c, r.serviceId);
  if (s) await stopJob(c.env, s, r.remoteId, r.secretEnc);
  await c.get('db').update(workbenchJobs).set({ status: 'stopped', updatedAt: new Date() }).where(eq(workbenchJobs.id, r.id));
  return c.json({ ok: true });
});
workbench.delete('/jobs/:id', async (c) => {
  const r = await jobRow(c);
  if (!r) return c.json({ error: 'Not found.' }, 404);
  const s = await serviceOf(c, r.serviceId);
  if (s) await stopJob(c.env, s, r.remoteId, r.secretEnc); // dismissing also wipes the machine and its files
  await c.get('db').delete(workbenchJobs).where(eq(workbenchJobs.id, r.id));
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- Admin · Tools · Workbench
export const adminWorkbench = new Hono<AppEnv>();
adminWorkbench.use('*', requireAdmin);
const shownSet = (set: Awaited<ReturnType<typeof wbSettings>>) => ({ minutes: set.minutes, maxMinutes: WB_LIMITS.maxMinutes, kinds: WB_KIND_NAMES, services: set.services.map(shownService) });
adminWorkbench.get('/', async (c) => c.json(shownSet(await wbSettings(c.get('db')))));
adminWorkbench.post('/', async (c) => {
  const set = await wbSettings(c.get('db'));
  if (set.services.length >= 6) return c.json({ error: 'Six services is the most.' }, 400);
  try {
    const s = await newService(c.env, await c.req.json());
    set.services.push(s);
    await saveWbSettings(c.get('db'), set);
    await audit(c, 'admin.workbench.added', { kind: s.kind, name: s.name });
    return c.json(shownSet(set));
  } catch (e) { return fail(c, e); }
});
/** Checks a service answers with its token (for E2B: that the key works, without making a machine). */
adminWorkbench.post('/:id/test', async (c) => {
  const s = await serviceOf(c, c.req.param('id'));
  if (!s) return c.json({ error: 'Not found.' }, 404);
  const t0 = Date.now();
  try { await probeService(c.env, s); return c.json({ ok: true, ms: Date.now() - t0 }); } catch (e) { return fail(c, e); }
});
adminWorkbench.patch('/', async (c) => {
  const b = await c.req.json<{ order?: unknown; minutes?: unknown }>();
  const set = await wbSettings(c.get('db'));
  if (Array.isArray(b.order)) {
    const ids = b.order.map(String);
    if (ids.length !== set.services.length || !set.services.every((s) => ids.includes(s.id))) return c.json({ error: 'The order doesn’t match the services.' }, 400);
    set.services.sort((a, z) => ids.indexOf(a.id) - ids.indexOf(z.id));
  }
  if (b.minutes !== undefined) set.minutes = Math.max(1, Math.min(WB_LIMITS.maxMinutes, Math.round(Number(b.minutes) || WB_LIMITS.minutes)));
  await saveWbSettings(c.get('db'), set);
  await audit(c, 'admin.workbench.changed', { order: set.services.map((s) => s.name), minutes: set.minutes });
  return c.json(shownSet(set));
});
adminWorkbench.delete('/:id', async (c) => {
  const set = await wbSettings(c.get('db'));
  set.services = set.services.filter((s) => s.id !== c.req.param('id'));
  await saveWbSettings(c.get('db'), set);
  await audit(c, 'admin.workbench.removed', {});
  return c.json(shownSet(set));
});
