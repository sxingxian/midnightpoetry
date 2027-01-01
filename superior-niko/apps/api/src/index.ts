import { setLook } from './agentKeeper';
import { watchStep } from './alertWatch';
import { appNews, botsToday } from './appNews';
import { dailyCard } from './dailyCard';
import { notice } from './notice';
import { Hono } from 'hono';
import { createDb } from '@niko/db';
import { INSIDE, INSIDE_APPS } from '@niko/shared';
import { isSuperior, siteFor, type AppEnv, type Site } from './env';
import { sameOrigin } from './lib/session';
import { admin } from './routes/admin';
import { aheadFacts, app as appRoutes, dayData, oauthCallback } from './routes/app';
import { auth, myPasskeys } from './routes/auth';
import { billing } from './routes/billing';
import { maybeDaily } from './billing';
import { home } from './routes/home';
import { hooks } from './routes/hooks';
import { link, myLink } from './routes/link';
import { handleEmail } from './nikoMail';

// The Durable Object class must be exported from the Worker's main module.
export { BrowserKeeper } from './browserKeeper';
export { AgentKeeper } from './agentKeeper';
export { HomeLine } from './homeLine';
setLook((env, w, now) => watchStep(env, w, now, (e, db, u, tz, mail) => aheadFacts(e, db, u, tz, undefined, !!mail), dailyCard, { apps: appNews, bots: botsToday, notice }));

const api = new Hono<AppEnv>().basePath('/api');

// Secrets the API can't run without. A missing one is a deploy problem, so say so plainly in the
// Worker log and answer 503 instead of failing later inside a database call with a vague 500.
const REQUIRED_SECRETS = ['DATABASE_URL', 'ENCRYPTION_KEY'] as const;

api.use('*', async (c, next) => {
  const missing = REQUIRED_SECRETS.filter((k) => !c.env[k]);
  if (missing.length) {
    console.error(`niko not configured: Worker secret(s) missing: ${missing.join(', ')}. See docs/DEPLOYMENT.md section 2.`);
    return c.json({ error: 'Niko’s server isn’t fully set up yet. Try again in a few minutes.', code: 'not_configured' }, 503, { 'cache-control': 'no-store', 'retry-after': '60' });
  }
  c.set('db', createDb(c.env.DATABASE_URL));
  c.set('site', siteFor(new URL(c.req.url), c.env));
  await next();
  if (c.res.status === 101) return; // a home's line: a new header would rebuild the answer and drop its socket
  c.header('cache-control', 'no-store');
  // Which account answered, so a page that was showing another account (one signed in another tab since) reloads
  // instead of mixing the two. Same-origin only; the id is already the account's own.
  const who = (c.get('user') as { id?: string } | undefined)?.id;
  if (who) c.header('x-niko-account', who);
  // After the answer: the daily job (unpaid sign-ups, reminders), at most once an hour. See maybeDaily.
  try {
    const env = c.env, db = c.get('db');
    c.executionCtx.waitUntil(maybeDaily(env, db).catch((e) => console.error('daily tasks failed', e)));
  } catch { /* no execution context (tests) */ }
});

// Webhooks and the OAuth return leg come from other sites, so they sit before the same-origin check.
api.route('/hooks', hooks);
api.get('/oauth/callback', oauthCallback);
// Superior Niko's server asking about a linked account (its own secret and token; no browser, no cookies).
api.route('/link', link);
// A home's hub sending its person's sentences to Superior Niko (its own token; no browser, no cookies).
api.route('/home', home);

api.use('*', sameOrigin);
api.route('/auth', auth);
api.route('/me/passkeys', myPasskeys);
api.route('/me/link', myLink);
api.route('/billing', billing);
api.route('/admin', admin);
api.route('/', appRoutes);

api.notFound((c) => c.json({ error: 'Not found.' }, 404));
/** One log line with the real reason. Drizzle wraps the Postgres error as `cause`, and logging only the
 * wrapper prints a bare stack. Query text and parameters are left out (they can hold emails and hashes). */
function describe(err: unknown): string {
  const parts: string[] = [];
  let e: any = err;
  for (let depth = 0; e && depth < 4; depth++, e = e.cause) {
    const msg = typeof e.message === 'string' ? e.message.replace(/^Failed query:[\s\S]*?(\nparams:[\s\S]*)?$/, 'Failed query') : String(e);
    parts.push([e.name, e.code && `code ${e.code}`, msg.slice(0, 300)].filter(Boolean).join(' · '));
  }
  return parts.join(' ← caused by ');
}

api.onError((err, c) => {
  console.error(`api error ${c.req.method} ${new URL(c.req.url).pathname}: ${describe(err)}`, err);
  return c.json({ error: 'Something went wrong on the server.' }, 500);
});

const SECURITY_HEADERS: Record<string, string> = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  // An app open inside Niko may ask for what it would ask for in its own tab; the screen itself stays Niko's alone.
  'permissions-policy': ['display-capture=(self)', ...['microphone', 'camera', 'geolocation', 'fullscreen', 'screen-wake-lock', 'clipboard-read', 'clipboard-write', 'web-share', 'publickey-credentials-get', 'publickey-credentials-create'].map((p) => `${p}=(self ${INSIDE_APPS.map((o) => `"${o}"`).join(' ')})`)].join(', '),
  'content-security-policy': [
    // 'wasm-unsafe-eval' lets WebAssembly run (the on-device voice) without allowing eval() of scripts.
    "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline'", "font-src 'self'",
    // Hugging Face: only the on-device voice's model and voice files, which the app checks before use.
    // blob: shows the pictures Niko makes, which are kept only in the page's memory.
    // OpenFreeMap: the map picture (style, tiles, labels and icons) only; places and routes come through Niko's server.
    // live.browser.run: the built-in browser's live picture, opened with a short-lived pass Niko's server hands out.
    "img-src 'self' data: blob:", "media-src 'self' blob:", "connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co https://tiles.openfreemap.org wss://live.browser.run", "worker-src 'self'",
    // The studio's apps, open inside Niko. Each lets only this address frame it.
    `frame-src 'self' ${Object.values(INSIDE).join(' ')}`, "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'",
  ].join('; '),
};

/** Which built front end, and which file in it, a request maps to. */
function assetPath(site: Site, pathname: string, superior: boolean): { path: string; spa: string } {
  const under = (prefix: string) => pathname === prefix || pathname.startsWith(prefix + '/');
  if (superior && under('/admin')) return { path: pathname, spa: '/admin/index.html' };
  if (site.kind === 'app') {
    // nikoapp.*: the app lives at the root. Its built files still sit under /app/.
    return under('/app') ? { path: pathname, spa: '/app/index.html' } : { path: '/app' + pathname, spa: '/app/index.html' };
  }
  if (under('/admin')) return { path: pathname, spa: '/admin/index.html' };
  if (under('/app')) {
    return { path: pathname, spa: '/app/index.html' };
  }
  if (under('/landing')) return { path: pathname, spa: '/landing/index.html' };
  return { path: '/landing' + pathname, spa: '/landing/index.html' };
}

function manifest(site: Site, name: string): Response {
  const start = site.kind === 'app' ? '/' : '/app/';
  return Response.json({
    name, short_name: name, description: 'Your voice assistant across mail, calendars, notes and chats.',
    start_url: start, scope: start, display: 'fullscreen', display_override: ['fullscreen', 'standalone'], orientation: 'any', background_color: '#05070d', theme_color: '#05070d',
    icons: [{ src: '/app/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }, ...[192, 512].map((n) => ({ src: `/app/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any' }))],
  }, { headers: { 'content-type': 'application/manifest+json' } });
}

export default {
  /** Mail to Niko's own addresses, from Cloudflare Email Routing (both Niko mail domains route here). */
  async email(message: ForwardableEmailMessage, env: AppEnv['Bindings'], ctx: ExecutionContext): Promise<void> {
    if (!env.DATABASE_URL || !env.ENCRYPTION_KEY) throw new Error('niko not configured'); // the sender retries later
    await handleEmail(message, env, ctx, dayData);
  },
  async fetch(request: Request, env: AppEnv['Bindings'], ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return api.fetch(request, env, ctx);

    const site = siteFor(url, env);
    // On the second domain the app has its own host: send /app there instead of serving it twice.
    if (site.kind === 'main' && site.appUrl !== url.origin + '/app' && (url.pathname === '/app' || url.pathname.startsWith('/app/')) && !/\.[a-z0-9]+$/i.test(url.pathname)) {
      return Response.redirect(site.appUrl + url.pathname.slice(4) + url.search, 302);
    }
    if (url.pathname === '/app/manifest.webmanifest') return manifest(site, isSuperior(env) ? 'Superior Niko' : 'Niko');

    const { path, spa } = assetPath(site, url.pathname, isSuperior(env));
    const isFile = /\.[a-z0-9]+$/i.test(path);
    let res = await env.ASSETS.fetch(new Request(new URL(isFile ? path : spa, url.origin), request));
    if (res.status === 404 && !isFile) res = await env.ASSETS.fetch(new Request(new URL(spa, url.origin), request));
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
    // The app is isolated: it lets the on-device voice use several processor cores (WebAssembly
    // threads need SharedArrayBuffer), and it also stops other sites' windows and resources from reaching into it.
    // Everything the app loads is its own, except the voice files fetched with CORS from Hugging Face.
    if (path === '/app' || path.startsWith('/app/')) {
      out.headers.set('cross-origin-opener-policy', 'same-origin');
      // Not Cross-Origin-Embedder-Policy: that would also bind the apps open inside, whose maps and sign-in checks come from
      // elsewhere. A browser without this newer one (phones, today) runs the on-device voice on one core.
      out.headers.set('document-isolation-policy', 'isolate-and-require-corp');
      out.headers.set('cross-origin-resource-policy', 'same-origin');
    }
    if (path.endsWith('/sw.js')) out.headers.set('service-worker-allowed', '/');
    // Pages are never kept by the browser (no-store): after signing out, Back can't bring up a page the last account had
    // open. Files with a hash in their name are cached as usual.
    if (!isFile || path.endsWith('.html')) out.headers.set('cache-control', 'no-store');
    return out;
  },
};
