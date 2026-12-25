import type { Db, User } from '@niko/db';

export interface Env {
  /** 'superior' runs this code as Superior Niko: its own Worker, database and address (wrangler.superior.jsonc). */
  PRODUCT?: string;
  /** The studio site's Supabase address and its public (anon) key: where Superior Niko reads the list of live apps. */
  STUDIO_URL?: string;
  STUDIO_KEY?: string;
  /** Linking Niko to Superior Niko: the same long random secret on both Workers, and where Niko answers (Superior only). */
  LINK_SECRET?: string;
  NIKO_URL?: string;
  ASSETS: Fetcher;
  AI: Ai;
  /** One BrowserKeeper per person: keeps their open browser and closes it when time runs out or the device goes. */
  BROWSER_KEEPER: DurableObjectNamespace;
  /** One AgentKeeper per person: runs their background tasks, one round per alarm. */
  AGENT_KEEPER: DurableObjectNamespace;
  HOME_LINE: DurableObjectNamespace;
  DATABASE_URL: string;
  /** Knowledge's own Neon project (files, search pieces, what Niko learned). Without it, Knowledge stays off. */
  KNOWLEDGE_DATABASE_URL?: string;
  ENCRYPTION_KEY: string;
  BOOTSTRAP_TOKEN?: string;
  RESEND_API_KEY?: string;
  /** Stripe keys for each mode (sk_test_… / sk_live_…) and each mode's webhook signing secret (whsec_…). Admin → Payments
   * chooses which mode new payments use; both are kept working for payments already made. */
  STRIPE_TEST_SECRET_KEY?: string;
  STRIPE_TEST_WEBHOOK_SECRET?: string;
  STRIPE_LIVE_SECRET_KEY?: string;
  STRIPE_LIVE_WEBHOOK_SECRET?: string;
  /** The older single pair, still read for the mode its key belongs to. */
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  EMAIL_FROM: string;
  AI_MODEL: string;
}

export interface Vars {
  db: Db;
  user: User;
  sessionId: string;
  /** This sign-in is behind the screen lock (only the lock's own routes answer). */
  locked?: boolean;
  site: Site;
}

export type AppEnv = { Bindings: Env; Variables: Vars };

/** How one hostname maps onto the three front ends. */
export interface Site {
  host: string;
  /** Registrable domain, used as the passkey relying-party ID. */
  rpId: string;
  /** 'main' hosts serve landing at /, admin at /admin, and (on sxingxian) the app at /app. 'app' hosts serve only the app at /. */
  kind: 'main' | 'app';
  /** Absolute URL of the app for links in emails and redirects. */
  appUrl: string;
  adminUrl: string;
  landingUrl: string;
}

const SITES: Record<string, Omit<Site, 'host'>> = {
  'niko.sxingxian.com': {
    rpId: 'sxingxian.com', kind: 'main',
    appUrl: 'https://niko.sxingxian.com/app', adminUrl: 'https://niko.sxingxian.com/admin', landingUrl: 'https://niko.sxingxian.com',
  },
  'niko.midnightpoetry.studio': {
    rpId: 'midnightpoetry.studio', kind: 'main',
    appUrl: 'https://nikoapp.midnightpoetry.studio', adminUrl: 'https://niko.midnightpoetry.studio/admin', landingUrl: 'https://niko.midnightpoetry.studio',
  },
  'nikoapp.midnightpoetry.studio': {
    rpId: 'midnightpoetry.studio', kind: 'app',
    appUrl: 'https://nikoapp.midnightpoetry.studio', adminUrl: 'https://niko.midnightpoetry.studio/admin', landingUrl: 'https://niko.midnightpoetry.studio',
  },
};

export const isSuperior = (env: Pick<Env, 'PRODUCT'>) => env.PRODUCT === 'superior';

export function siteFor(url: URL, env: Pick<Env, 'PRODUCT'> = {}): Site {
  // Superior Niko has one address: the app at /, the admin at /admin. Its passkeys belong to that exact host, so they
  // never mix with Niko's.
  if (isSuperior(env)) return { host: url.hostname, rpId: url.hostname, kind: 'app', appUrl: url.origin, adminUrl: url.origin + '/admin', landingUrl: url.origin };
  const known = SITES[url.hostname];
  if (known) return { host: url.hostname, ...known };
  // Local development and preview deployments: behave like the first domain.
  const origin = url.origin;
  return { host: url.hostname, rpId: url.hostname, kind: 'main', appUrl: origin + '/app', adminUrl: origin + '/admin', landingUrl: origin };
}

export const ALLOWED_HOSTS = Object.keys(SITES);

/** The return addresses an account registers with Google, Microsoft, Notion and Slack: one for each address the app is served on. */
export function oauthRedirects(url: URL): string[] {
  if (!SITES[url.hostname]) return [`${url.origin}/api/oauth/callback`];
  return [...new Set(Object.values(SITES).map((s) => new URL(s.appUrl).origin + '/api/oauth/callback'))];
}
