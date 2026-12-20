import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";

/**
 * The live database already had the two personal sites as products (added in the admin,
 * with their own slugs and words) before the products/logos/demos migrations ran.
 * Replays that: every migration before 20261220000100, the admin's rows, then the rest.
 */
const STUBS = `
create schema if not exists auth; create schema if not exists storage; create schema if not exists extensions;
create role anon nologin; create role authenticated nologin;
create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb default '{}'::jsonb);
create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid, factor_type text, status text);
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
`;

async function run(db: PGlite, files: string[]) {
  for (const f of files) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8").replace(/create extension if not exists pgcrypto[^;]*;/, ""));
}

describe("upgrading a database that already lists the personal sites", () => {
  it("keeps the admin's rows, adds no duplicates, and moves them to Also from the studio", async () => {
    const all = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort();
    const cut = all.indexOf("20261220000100_products_logos_demos.sql");
    const db = new PGlite();
    await db.exec(STUBS);
    await run(db, all.slice(0, cut));
    await db.exec(`
      insert into public.products (slug, name, kind, headline, headline_em, description, site_url, cta_url, status, sort_order) values
        ('seah-family', 'Seah Family', 'A private family site', 'Home,', 'is where it starts', 'Our words.', 'https://theseahfamily.com', 'https://theseahfamily.com', 'live', 5),
        ('sxingxian', 'sxingxian', 'A personal blog/vlog', 'Hey!', 'sxingxian', 'My blog.', 'https://sxingxian.com/', 'https://sxingxian.com/', 'live', 6);`);
    await run(db, all.slice(cut));

    const r = await db.query<{ slug: string; name: string; description: string; section: string; logo_path: string }>(
      `select slug, name, description, section, logo_path from public.products where site_url ~* '(theseahfamily|sxingxian)\\.com' order by slug`,
    );
    expect(r.rows).toEqual([
      { slug: "seah-family", name: "Seah Family", description: "Our words.", section: "also", logo_path: "/brand/theseahfamily.svg" },
      { slug: "sxingxian", name: "sxingxian", description: "My blog.", section: "also", logo_path: "/brand/sxingxian.svg" },
    ]);
    const n = await db.query<{ n: number }>(`select count(*)::int as n from public.products`);
    expect(n.rows[0]!.n).toBe(16); // 7 apps + 7 new apps + the two existing personal sites
  });
});
