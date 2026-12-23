// Niko Workbench on Cloudflare Sandbox (Containers). A separate Worker, deployed on Workers Paid, so Niko's own Worker
// stays on the free plan. Each job gets its own container running the Workbench runner (tools/workbench-runner) in
// direct mode; DELETE, or the runner's one-hour keep, ends it. Niko calls this Worker with WB_TOKEN as a bearer token.
interface Env { BOX: DurableObjectNamespace<Box>; WB_TOKEN: string }

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
async function same(a: string, b: string) {
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));
  return crypto.subtle.timingSafeEqual(x, y);
}

/** One throwaway machine per job. Its runner gets a token only this Durable Object knows. */
export class Box implements DurableObject {
  constructor(private ctx: DurableObjectState, private env: Env) {}
  private async token() {
    let t = await this.ctx.storage.get<string>('token');
    if (!t) { t = crypto.randomUUID() + crypto.randomUUID(); await this.ctx.storage.put('token', t); }
    return t;
  }
  async fetch(req: Request): Promise<Response> {
    const c = this.ctx.container!;
    const url = new URL(req.url);
    if (req.method === 'DELETE' && url.pathname === '/destroy') {
      if (c.running) await c.destroy().catch(() => undefined);
      await this.ctx.storage.deleteAll();
      return json({ ok: true });
    }
    const token = await this.token();
    if (!c.running) {
      c.start({ env: { WB_TOKEN: token, WB_MODE: 'direct', WB_PORT: '8080' }, enableInternet: true });
      await this.ctx.storage.setAlarm(Date.now() + 2 * 3600_000); // a forgotten machine is ended after two hours
    }
    const port = c.getTcpPort(8080);
    const headers = new Headers(req.headers);
    headers.set('authorization', `Bearer ${token}`);
    const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.arrayBuffer();
    // start() returns before the runner listens; try for up to about 20 seconds.
    for (let i = 0; ; i++) {
      try { return await port.fetch(`http://box${url.pathname}`, { method: req.method, headers, body }); }
      catch (e) { if (i >= 40) return json({ error: 'The machine didn’t start.' }, 503); await new Promise((r) => setTimeout(r, 500)); }
    }
  }
  async alarm() {
    if (this.ctx.container?.running) await this.ctx.container.destroy().catch(() => undefined);
    await this.ctx.storage.deleteAll();
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (!env.WB_TOKEN || env.WB_TOKEN.length < 32 || !(await same(req.headers.get('authorization') ?? '', `Bearer ${env.WB_TOKEN}`))) return json({ error: 'Not allowed.' }, 401);
    const url = new URL(req.url), parts = url.pathname.split('/').filter(Boolean);
    if (req.method === 'GET' && url.pathname === '/health') return json({ ok: true, mode: 'cloudflare' });
    if (req.method === 'POST' && url.pathname === '/jobs') {
      const box = crypto.randomUUID().replace(/-/g, '');
      const res = await env.BOX.get(env.BOX.idFromName(box)).fetch(new Request('http://box/jobs', req));
      if (!res.ok) { await env.BOX.get(env.BOX.idFromName(box)).fetch('http://box/destroy', { method: 'DELETE' }); return res; }
      const { id } = await res.json<{ id: string }>();
      return json({ id: `${box}.${id}` }, 201); // the job id carries its machine
    }
    const [box, job] = (parts[1] ?? '').split('.');
    if (parts[0] !== 'jobs' || !/^[a-f0-9]{32}$/.test(box ?? '') || !/^[A-Za-z0-9]{1,40}$/.test(job ?? '')) return json({ error: 'Not found.' }, 404);
    const stub = env.BOX.get(env.BOX.idFromName(box));
    if (req.method === 'DELETE' && parts.length === 2) { await stub.fetch('http://box/destroy', { method: 'DELETE' }); return json({ ok: true }); }
    if (req.method !== 'GET') return json({ error: 'Not found.' }, 404);
    return stub.fetch(new Request(`http://box/${['jobs', job, ...parts.slice(2)].map(encodeURIComponent).join('/')}`, { method: 'GET' }));
  },
};
