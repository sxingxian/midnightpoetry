# Niko Workbench runner

A small HTTP server (Node 20+, no dependencies) that installs free or open-source packages on a throwaway Debian
machine, runs one job's script without internet, and hands back what the script wrote to `out/`. Niko reaches it with a
bearer token. See docs/SECURITY.md · Workbench.

## Your own server or NAS (Docker)

Each job gets a fresh `debian:trixie-slim` container for installs, then a second one with `--network none` for the
script. Both are removed afterwards.

```sh
export WB_TOKEN="$(openssl rand -hex 32)"     # paste the same value in Niko Admin · Tools · Workbench
node runner.mjs                               # listens on :8080
```

Put it behind https (a Cloudflare Tunnel works well) and add the address in Admin. The user running it needs to use
Docker. Optional: `WB_MAX_JOBS` (2), `WB_MEMORY` (4g), `WB_CPUS` (2), `WB_DIR`, `WB_IMAGE`.

## Cloudflare Sandbox

Needs Workers Paid. Deploy `tools/workbench-cloudflare` (it builds this folder's Dockerfile):

```sh
cd tools/workbench-cloudflare && npm install
npx wrangler secret put WB_TOKEN && npx wrangler deploy
```

Add the Worker's address and the same token in Admin. It is a separate Worker so Niko's own stays on the free plan.

## E2B

Build a template from this folder's Dockerfile with the runner as its start command and claim mode on, for example
(run here) `e2b template build --name niko-workbench --cmd "WB_CLAIM=1 node /opt/niko/runner.mjs"`, then add the
template name and your E2B API key in Admin. Each sandbox's address answers only with its own traffic token, which only
Niko holds; Niko then gives the runner a token for that one job. Niko makes a sandbox per job and ends it when the job is stopped or
dismissed. E2B's Hobby plan ends a sandbox after an hour, which caps a job and its download time.
