// A temporary local PostgreSQL with every migration applied, for tests that run the real Worker against a database.
// Needs PostgreSQL's initdb and pg_ctl (installed on GitHub's Ubuntu runners); returns null where they are missing.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';

function pgBin() {
  if (process.env.PG_BIN && existsSync(join(process.env.PG_BIN, 'initdb'))) return process.env.PG_BIN;
  const root = '/usr/lib/postgresql';
  if (!existsSync(root)) return null;
  for (const v of readdirSync(root).sort((a, b) => Number(b) - Number(a))) if (existsSync(join(root, v, 'bin', 'initdb'))) return join(root, v, 'bin');
  return null;
}
export async function startPg() {
  const bin = pgBin();
  if (!bin) return null;
  const asRoot = process.getuid?.() === 0;
  const dir = mkdtempSync(join(tmpdir(), 'niko-pg-'));
  if (asRoot) execFileSync('chown', ['-R', 'postgres', dir]);
  const run = (tool, args) => execFileSync(asRoot ? 'runuser' : join(bin, tool), asRoot ? ['-u', 'postgres', '--', join(bin, tool), ...args] : args, { stdio: 'pipe' });
  const port = 20000 + Math.floor(Math.random() * 20000);
  run('initdb', ['-D', join(dir, 'data'), '-A', 'trust', '-U', 'niko', '--no-sync']);
  run('pg_ctl', ['-D', join(dir, 'data'), '-o', `-p ${port} -k ${dir} -c listen_addresses=127.0.0.1 -c fsync=off`, '-w', '-l', join(dir, 'log'), 'start']);
  const url = `postgresql://niko@127.0.0.1:${port}/postgres`;
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  const migDir = new URL('../packages/db/migrations/', import.meta.url).pathname;
  for (const f of readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort()) await client.query(readFileSync(join(migDir, f), 'utf8'));
  return {
    url, q: async (text, params) => (await client.query(text, params)).rows,
    stop: async () => { await client.end(); try { run('pg_ctl', ['-D', join(dir, 'data'), '-m', 'immediate', 'stop']); } catch { /* already stopped */ } rmSync(dir, { recursive: true, force: true }); },
  };
}
