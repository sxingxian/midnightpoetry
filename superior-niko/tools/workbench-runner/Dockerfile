# Niko Workbench runner image for Cloudflare Sandbox (Containers) and E2B templates: the runner in direct mode, inside
# a machine that is thrown away after one job. For your own server, run runner.mjs on the host with Docker instead.
FROM debian:trixie-slim
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends nodejs ca-certificates util-linux sudo \
 && rm -rf /var/lib/apt/lists/* && useradd -m -u 1000 wb
COPY runner.mjs /opt/niko/runner.mjs
ENV WB_MODE=direct WB_PORT=8080
EXPOSE 8080
CMD ["node", "/opt/niko/runner.mjs"]
