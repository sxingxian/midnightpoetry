# Deploying Superior Niko

Never commit any of these keys or paste them into a chat. Keep a copy in your password manager.

## 1. Before the first deploy

### 1a. Databases
Two Neon projects, created 24 Dec 2026 (Singapore, PostgreSQL 18): `superior-niko` → `DATABASE_URL`, and `superior-niko-knowledge` → `KNOWLEDGE_DATABASE_URL`. **Never Niko's databases.** In each: Connect → Connection pooling on → copy the connection string. Move them to a paid Neon plan before charging people: on Free, a project that uses its monthly compute stops until the next month. The tables are created on every release by `npm run migrate`.

### 1b. Address and email
Check that nothing else answers at `app.midnightpoetry.studio` (Cloudflare → DNS). Mail records (MX, TXT) can stay; an A, AAAA or CNAME record there has to go first, or the deploy stops. Email is sent from `EMAIL_FROM` in `apps/api/wrangler.jsonc`; its domain must be verified in Resend.

### 1c. Stripe
Only each mode's **secret key** is copied from Stripe (Developers → API keys). The same Stripe account as Niko is fine; the two never touch each other's webhooks. After the first sign-in: Admin → Payments → **Connect** for Test, set the monthly and yearly prices, check a payment with card `4242 4242 4242 4242`, then do the same for Live and switch to it. While Test is on, anyone paying with a test card gets real access.

Set the prices before inviting anyone: without one, people can't continue when their trial ends.

## 2. Worker secrets
Cloudflare → Workers & Pages → `superior-niko` → Settings → Variables and secrets → type **Secret**. Every one is new, never Niko's, except the Stripe and Resend keys, which may be the same.

| Secret | Value |
|---|---|
| `ENCRYPTION_KEY` | `openssl rand -base64 32`. If it is lost or changed, every saved connection and admin second factor has to be set up again |
| `BOOTSTRAP_TOKEN` | `openssl rand -hex 24`. Needed once, to create the owner |
| `RESEND_API_KEY` | Resend, sending access only |
| `STRIPE_TEST_SECRET_KEY`, `STRIPE_LIVE_SECRET_KEY` | section 1c |
| `STUDIO_URL`, `STUDIO_KEY` | the studio site's `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (public values) |
| `LINK_SECRET` | `openssl rand -hex 32`. The same value on Niko's Worker (`niko`): lets people link the two. Without it on both, linking is off |

`DATABASE_URL` and `KNOWLEDGE_DATABASE_URL` are set by the release itself, from the build secrets below.

## 3. Cloudflare build
A second Worker from the same repository; the studio site's Worker keeps its settings. Workers & Pages → Create → Import a repository → `sxingxian/midnightpoetry`:

| Setting | Value |
|---|---|
| Project name | `superior-niko` |
| Production branch | `main` |
| Root directory | `superior-niko` |
| Build command | `npm ci && npm run build` |
| Deploy command | `npm run release` |
| Builds for non-production branches | off |
| Build watch paths | include `superior-niko/*` |
| Build variables | `NODE_VERSION=22`; `DATABASE_URL` and `KNOWLEDGE_DATABASE_URL` as **Secret** |

On the studio site's own Worker (`midnightpoetry`), add `superior-niko/*` under Build watch paths → **exclude**, so changes here never redeploy the landing page.

**The first build is expected to end in "Release check failed".** It creates the Worker, which can't answer until it has its secrets. Add them (section 2), then press Retry build. The second build should pass.

`npm run release` runs the tests, updates the databases, deploys, checks the site answers, and puts the previous version back if it doesn't.

## 4. First sign-in
1. Open https://app.midnightpoetry.studio and create the owner with `BOOTSTRAP_TOKEN`.
2. Open https://app.midnightpoetry.studio/admin, add the authenticator app and save the ten recovery codes.
3. Delete `BOOTSTRAP_TOKEN`.
4. Payments: section 1c. Apps: press **Check now**. Users: send the first invite.

## Account recovery
`npm run user`, with `DATABASE_URL` set in that terminal only, resets a password or second factor and clears locks. Run it without arguments to see the commands.
