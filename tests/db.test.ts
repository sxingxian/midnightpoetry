import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * Runs the real migration + seed in an in-memory Postgres (PGlite) with small
 * stand-ins for Supabase's auth and storage schemas, then checks the security
 * rules from the point of view of anon, a pending user, an editor and an owner.
 */

const STUBS = `
create schema if not exists auth;
create schema if not exists storage;
create schema if not exists extensions;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb default '{}'::jsonb);
create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid, factor_type text, status text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
grant usage on schema public, auth, storage to anon, authenticated;
grant execute on all functions in schema auth to anon, authenticated;
grant select, insert, update, delete on storage.objects to authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
`;

const OWNER = "00000000-0000-0000-0000-000000000001";
const EDITOR = "00000000-0000-0000-0000-000000000002";
const PENDING = "00000000-0000-0000-0000-000000000003";

const CLICK_KEY = "k".repeat(40);
const VISITOR_A = "a".repeat(64);
const VISITOR_B = "b".repeat(64);

let db: PGlite;

async function as(role: "anon" | "authenticated" | "postgres", uid?: string, aal: "aal1" | "aal2" = "aal2") {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)", [
    uid ?? "",
    uid ? JSON.stringify({ sub: uid, aal, role: role }) : "",
  ]);
  if (role !== "postgres") await db.exec(`set role ${role}`);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUBS);
  // Every migration, in order (the pgcrypto line is a no-op here: gen_random_uuid is built in).
  for (const file of readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8").replace(/create extension if not exists pgcrypto[^;]*;/, ""));
  }
  await db.exec(readFileSync("supabase/seed.sql", "utf8"));
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${OWNER}', 'owner@example.com', '{"display_name":"Owner"}'),
      ('${EDITOR}', 'editor@example.com', '{}'),
      ('${PENDING}', 'new@example.com', '{"display_name":"${"x".repeat(200)}"}');
    select public.promote_owner('owner@example.com');
    update public.profiles set role = 'editor' where id = '${EDITOR}';
    update auth.users set email_confirmed_at = now() where id in ('${OWNER}', '${EDITOR}');
    insert into auth.mfa_factors (user_id, factor_type, status) values ('${OWNER}', 'totp', 'verified'), ('${EDITOR}', 'totp', 'verified');
    select public.set_click_secret('${CLICK_KEY}');
  `);
});

describe("database security", () => {
  it("creates a pending profile for every new user and trims long names", async () => {
    await as("postgres");
    const r = await db.query<{ role: string; n: number }>(`select role, char_length(display_name) as n from public.profiles where id = '${PENDING}'`);
    expect(r.rows[0]).toEqual({ role: "pending", n: 80 });
  });

  it("lets anyone read live products and published guides, but not drafts", async () => {
    await as("postgres");
    await db.exec(`insert into public.guides (product_id, slug, title, status) select id, 'draft-one', 'Draft', 'draft' from public.products where slug = 'zeno'`);
    await as("anon");
    const products = await db.query(`select slug from public.products order by sort_order`);
    expect((products.rows as { slug: string }[]).map((r) => r.slug)).toEqual(["zyra", "zeno", "zora", "zotikos", "niko", "zorion", "morpho", "irori", "zia", "digibook", "astro", "zephyr", "zorix", "metadosi", "sxingxian", "theseahfamily"]);
    const guides = (await db.query<{ slug: string }>(`select slug from public.guides`)).rows.map((r) => r.slug);
    expect(guides).toContain("split-gst-service-charge");
    expect(guides).not.toContain("draft-one");
    expect(guides.length).toBe(91); // 102 shipped studio guides, less the 11 merged into others (the 7 flagship drafts aren't public)
  });

  it("shows scheduled guides only once they are due", async () => {
    await as("postgres");
    await db.exec(`
      insert into public.guides (product_id, slug, title, status, publish_at) select id, 'later', 'Later', 'scheduled', now() + interval '1 day' from public.products where slug = 'zeno';
      insert into public.guides (product_id, slug, title, status, publish_at) select id, 'due', 'Due', 'scheduled', now() - interval '1 minute' from public.products where slug = 'zeno';`);
    await as("anon");
    const r = await db.query(`select slug from public.guides where status = 'scheduled'`);
    expect((r.rows as { slug: string }[]).map((x) => x.slug)).toEqual(["due"]);
  });

  it("blocks writes from anon and from editors without a second factor", async () => {
    await as("anon");
    await expect(db.exec(`insert into public.products (slug, name) values ('x', 'X')`)).rejects.toThrow();
    await as("authenticated", EDITOR, "aal1");
    await expect(db.exec(`insert into public.products (slug, name) values ('x', 'X')`)).rejects.toThrow();
    await as("authenticated", EDITOR, "aal2");
    await db.exec(`insert into public.products (slug, name) values ('x', 'X')`);
  });

  it("stops pending users and editors from changing roles", async () => {
    await as("authenticated", PENDING, "aal2");
    const r = await db.query(`update public.profiles set role = 'owner' where id = '${PENDING}' returning id`);
    expect(r.rows.length).toBe(0); // RLS: no update policy for non-owners
    await as("authenticated", EDITOR, "aal2");
    const r2 = await db.query(`update public.profiles set role = 'owner' where id = '${EDITOR}' returning id`);
    expect(r2.rows.length).toBe(0);
  });

  it("lets owners change roles but never remove the last owner", async () => {
    await as("authenticated", OWNER, "aal2");
    await db.exec(`update public.profiles set role = 'viewer' where id = '${PENDING}'`);
    await expect(db.exec(`update public.profiles set role = 'editor' where id = '${OWNER}'`)).rejects.toThrow(/last owner/);
    await expect(db.exec(`update public.profiles set email = 'x@y.z' where id = '${PENDING}'`)).rejects.toThrow(/read-only/);
  });

  it("keeps a revision for every edit and bumps the version", async () => {
    await as("authenticated", EDITOR, "aal2");
    await db.exec(`update public.guides set title = 'Even split or itemised?' where slug = 'even-split-or-itemised'`);
    await as("postgres");
    const g = await db.query<{ version: number }>(`select version from public.guides where slug = 'even-split-or-itemised'`);
    expect(g.rows[0]?.version).toBe(2);
    const rev = await db.query(`select r.version from public.guide_revisions r join public.guides g on g.id = r.guide_id where g.slug = 'even-split-or-itemised'`);
    expect(rev.rows.length).toBe(1);
  });

  it("has no way to hard-delete guides", async () => {
    await as("authenticated", OWNER, "aal2");
    const r = await db.query(`delete from public.guides returning id`);
    expect(r.rows.length).toBe(0);
  });

  it("only owners read the audit log, and nobody can write it directly", async () => {
    await as("authenticated", EDITOR, "aal2");
    expect((await db.query(`select * from public.audit_events`)).rows.length).toBe(0);
    await expect(db.exec(`insert into public.audit_events (action, entity) values ('x', 'y')`)).rejects.toThrow();
    await as("authenticated", OWNER, "aal2");
    expect((await db.query(`select * from public.audit_events`)).rows.length).toBeGreaterThan(0);
  });

  it("redirects only for running ads, and counts verified clicks once per visitor", async () => {
    await as("anon");
    const live = await db.query<{ id: string }>(`select id from public.ads limit 1`);
    const id = live.rows[0]!.id;
    const click = async (visitor: string, key: string) =>
      (await db.query<{ url: string | null }>(`select public.record_ad_click($1, $2, $3) as url`, [id, visitor, key])).rows[0]?.url;
    expect(await click(VISITOR_A, "wrong")).toBe("https://zyra.midnightpoetry.studio/"); // still redirects…
    expect(await click(VISITOR_A, CLICK_KEY)).toBe("https://zyra.midnightpoetry.studio/");
    await click(VISITOR_A, CLICK_KEY); // same visitor again
    await click(VISITOR_B, CLICK_KEY);
    await as("postgres");
    const n = await db.query<{ clicks: number }>(`select clicks from public.ad_clicks where ad_id = $1`, [id]);
    expect(n.rows[0]?.clicks).toBe(2); // …but only A once and B once are counted
    await db.exec(`update public.ads set status = 'paused' where id = '${id}'`);
    await as("anon");
    expect(await click(VISITOR_B, CLICK_KEY)).toBeNull();
    expect((await db.query(`select * from public.ad_clicks`)).rows.length).toBe(0); // anon can't read clicks
    await expect(db.query(`select * from public.click_secret`)).rejects.toThrow();
    await expect(db.query(`select public.set_click_secret('${"z".repeat(40)}')`)).rejects.toThrow();
  });

  it("only owners can change ad settings, and AdSense IDs must look real", async () => {
    await as("authenticated", EDITOR, "aal2");
    const r = await db.query(`update public.ad_settings set network_enabled = true returning id`);
    expect(r.rows.length).toBe(0);
    await as("authenticated", OWNER, "aal2");
    await expect(db.exec(`update public.ad_settings set adsense_client = 'ca-pub-123'`)).rejects.toThrow();
    await db.exec(`update public.ad_settings set adsense_client = 'ca-pub-0000000000000000'`);
  });

  it("ships with guide ads switched off until an owner turns them on", async () => {
    await as("postgres");
    const r = await db.query<{ enabled: boolean }>(`select enabled from public.ad_settings where id = 1`);
    expect(r.rows[0]!.enabled).toBe(false);
    await as("authenticated", OWNER, "aal2");
    expect((await db.query(`update public.ad_settings set enabled = true where id = 1 returning id`)).rows.length).toBe(1);
    await db.exec(`update public.ad_settings set enabled = false where id = 1`);
  });

  it("lets everyone read the standing pages, and only owners with a second step edit them, keeping every version", async () => {
    await as("anon");
    const pages = await db.query<{ slug: string }>(`select slug, title, body, updated_at from public.site_pages order by slug`);
    expect(pages.rows.map((p) => p.slug)).toEqual(["about", "contact", "privacy", "terms"]);
    await expect(db.query(`select updated_by from public.site_pages`)).rejects.toThrow();
    await expect(db.query(`select * from public.site_page_revisions`)).rejects.toThrow();
    expect((await db.query(`update public.site_pages set title = 'Hacked' returning slug`)).rows.length).toBe(0);

    await as("authenticated", EDITOR, "aal2");
    expect((await db.query(`update public.site_pages set title = 'Hacked' returning slug`)).rows.length).toBe(0);
    await as("authenticated", OWNER, "aal1");
    expect((await db.query(`update public.site_pages set title = 'Hacked' returning slug`)).rows.length).toBe(0);

    await as("authenticated", OWNER, "aal2");
    await expect(db.exec(`insert into public.site_pages (slug, title, body) values ('about', 'x', 'y')`)).rejects.toThrow();
    await expect(db.exec(`delete from public.site_pages where slug = 'terms'`)).rejects.toThrow();
    await expect(db.exec(`update public.site_pages set slug = 'contact2' where slug = 'about'`)).rejects.toThrow();
    await expect(db.exec(`update public.site_pages set body = '' where slug = 'about'`)).rejects.toThrow();
    await db.exec(`update public.site_pages set title = 'About the studio' where slug = 'about'`);
    await db.exec(`update public.site_pages set title = 'About the studio' where slug = 'about'`); // unchanged: no new version
    const rev = await db.query<{ title: string }>(`select title from public.site_page_revisions where slug = 'about'`);
    expect(rev.rows).toEqual([{ title: "About" }]);
    await as("postgres");
    const who = await db.query<{ updated_by: string }>(`select updated_by from public.site_pages where slug = 'about'`);
    expect(who.rows[0]!.updated_by).toBe(OWNER);
    expect((await db.query(`select 1 from public.audit_events where entity = 'site_pages'`)).rows.length).toBeGreaterThan(0);
    await db.exec(`update public.site_pages set title = 'About' where slug = 'about'`);
  });

  it("only owners set the public contact email, and it must be a plain address", async () => {
    await as("anon");
    expect((await db.query(`select contact_email from public.site_settings`)).rows).toEqual([{ contact_email: null }]);
    await expect(db.query(`select updated_by from public.site_settings`)).rejects.toThrow();
    await as("authenticated", EDITOR, "aal2");
    expect((await db.query(`update public.site_settings set contact_email = 'e@example.com' returning id`)).rows.length).toBe(0);
    await as("authenticated", OWNER, "aal2");
    await expect(db.exec(`update public.site_settings set contact_email = 'not an email'`)).rejects.toThrow();
    await expect(db.exec(`update public.site_settings set contact_email = E'a@b.com\\nBcc: c@d.com'`)).rejects.toThrow();
    await db.exec(`update public.site_settings set contact_email = 'hello@example.com'`);
    await as("anon");
    expect((await db.query(`select contact_email from public.site_settings`)).rows).toEqual([{ contact_email: "hello@example.com" }]);
  });

  it("landing scene: anyone reads it, only owners switch it, to known scenes only, and the audit log says what changed", async () => {
    await as("anon");
    expect((await db.query(`select landing_world, landing_world_next, landing_world_switch_at from public.site_settings`)).rows).toEqual([
      { landing_world: "classic", landing_world_next: null, landing_world_switch_at: null },
    ]);
    expect((await db.query(`update public.site_settings set landing_world = 'planet' returning id`)).rows.length).toBe(0);
    await as("authenticated", EDITOR, "aal2");
    expect((await db.query(`update public.site_settings set landing_world = 'planet' returning id`)).rows.length).toBe(0);
    await as("authenticated", OWNER, "aal1");
    expect((await db.query(`update public.site_settings set landing_world = 'planet' returning id`)).rows.length).toBe(0);
    await as("authenticated", OWNER, "aal2");
    await expect(db.exec(`update public.site_settings set landing_world = 'nope'`)).rejects.toThrow();
    await expect(db.exec(`update public.site_settings set landing_world_next = 'book'`)).rejects.toThrow(); // a schedule needs a time
    await db.exec(`update public.site_settings set landing_world = 'planet'`);
    await db.exec(`update public.site_settings set landing_world_next = 'book', landing_world_switch_at = '2026-12-24 12:00+00'`);
    await db.exec(`update public.site_settings set landing_world_next = null, landing_world_switch_at = null`);
    await db.exec(`update public.site_settings set landing_world = 'classic'`);
    const log = await db.query<{ summary: string }>(`select summary from public.audit_events where entity = 'site_settings' and summary like 'landing scene%' order by id`);
    expect(log.rows.map((r) => r.summary)).toEqual([
      "landing scene classic → planet",
      "landing scene book scheduled for 2026-12-24 12:00 UTC",
      "landing scene schedule cancelled",
      "landing scene planet → classic",
    ]);
  });

  it("rejects non-https links and bad slugs", async () => {
    await as("authenticated", EDITOR, "aal2");
    await expect(db.exec(`insert into public.ads (name, kind, headline, url) values ('a', 'house', 'h', 'javascript:alert(1)')`)).rejects.toThrow();
    await expect(db.exec(`insert into public.products (slug, name) values ('Bad Slug', 'X')`)).rejects.toThrow();
  });

  it("hides internal columns and guides of products that aren't live", async () => {
    await as("anon");
    await expect(db.query(`select updated_by from public.guides`)).rejects.toThrow(/permission/);
    await expect(db.query(`select name from public.ads`)).rejects.toThrow(/permission/);
    await expect(db.query(`select * from public.products`)).rejects.toThrow(/permission/);
    await as("postgres");
    await db.exec(`insert into public.products (slug, name, status) values ('secret-app', 'Secret', 'draft');
      insert into public.categories (product_id, name, slug) select id, 'Hidden', 'hidden' from public.products where slug = 'secret-app';
      insert into public.guides (product_id, slug, title, status) select id, 'teaser', 'Teaser', 'published' from public.products where slug = 'secret-app';`);
    await as("anon");
    expect((await db.query(`select slug from public.guides where slug = 'teaser'`)).rows.length).toBe(0);
    expect((await db.query(`select slug from public.categories where slug = 'hidden'`)).rows.length).toBe(0);
    await as("authenticated", EDITOR, "aal2");
    expect((await db.query(`select slug from public.guides where slug = 'teaser'`)).rows.length).toBe(1);
  });

  it("sets who-changed-what and version numbers itself", async () => {
    await as("authenticated", EDITOR, "aal2");
    await db.exec(`update public.guides set title = 'Forged', version = 99, updated_by = '${OWNER}', published_at = '2000-01-01' where slug = 'split-gst-service-charge'`);
    await db.exec(`update public.products set name = 'Zeno', updated_by = '${OWNER}', created_at = '2000-01-01' where slug = 'zeno'`);
    await as("postgres");
    const g = await db.query<{ version: number; updated_by: string; y: number }>(
      `select version, updated_by, extract(year from published_at)::int as y from public.guides where slug = 'split-gst-service-charge'`,
    );
    expect(g.rows[0]?.version).toBeLessThan(99);
    expect(g.rows[0]?.updated_by).toBe(EDITOR);
    expect(g.rows[0]?.y).not.toBe(2000);
    const p = await db.query<{ updated_by: string; y: number }>(`select updated_by, extract(year from created_at)::int as y from public.products where slug = 'zeno'`);
    expect(p.rows[0]?.updated_by).toBe(EDITOR);
    expect(p.rows[0]?.y).not.toBe(2000);
  });

  it("only owners see other people's profiles and sign-in status", async () => {
    await as("authenticated", EDITOR, "aal2");
    const mine = await db.query<{ id: string }>(`select id from public.profiles`);
    expect(mine.rows.map((r) => r.id)).toEqual([EDITOR]);
    await expect(db.query(`select * from public.admin_user_status()`)).rejects.toThrow(/owners only/);
    await as("authenticated", OWNER, "aal2");
    const st = await db.query<{ id: string; email_confirmed: boolean; has_totp: boolean }>(`select * from public.admin_user_status() order by id`);
    expect(st.rows.find((r) => r.id === PENDING)).toEqual({ id: PENDING, email_confirmed: false, has_totp: false });
    expect(st.rows.find((r) => r.id === EDITOR)).toEqual({ id: EDITOR, email_confirmed: true, has_totp: true });
  });

  it("keeps the file-name rule when media is renamed", async () => {
    await as("postgres");
    await db.exec(`insert into storage.objects (bucket_id, name) values ('media', 'guides/abc.webp');
      create policy "test reads media" on storage.objects for select to authenticated using (bucket_id = 'media');`);
    await as("authenticated", EDITOR, "aal2");
    await expect(db.exec(`update storage.objects set name = '../evil.svg' where name = 'guides/abc.webp'`)).rejects.toThrow();
    await db.exec(`update storage.objects set name = 'guides/abd.webp' where name = 'guides/abc.webp'`);
  });

  it("hosts Zyra's guides here like any other product's", async () => {
    await as("authenticated", EDITOR, "aal2");
    await db.exec(`insert into public.guides (product_id, slug, title, status) select id, 'swap-a-shift', 'Swap a shift', 'published' from public.products where slug = 'zyra'`);
    await as("anon");
    const r = await db.query<{ slug: string }>(`select g.slug from public.guides g join public.products p on p.id = g.product_id where p.slug = 'zyra'`);
    expect(r.rows.map((x) => x.slug)).toContain("swap-a-shift");
    expect(r.rows.length).toBe(12); // 11 published Zyra guides + this one
    await expect(db.query(`select guides_url from public.products`)).rejects.toThrow();
  });

  it("the Zotikos update migration replaces untouched guides, keeps their history, and never overwrites an editor's changes", async () => {
    await as("postgres");
    const sql = readFileSync("supabase/migrations/20261102000300_zotikos_after_app_fixes.sql", "utf8");
    const slug = "start-your-first-trip";
    const other = "use-the-map-tab";
    // Untouched guides were replaced when the migrations ran: they have a history, and the new map guides exist.
    const hist = await db.query<{ n: number }>(`select count(*)::int as n from public.guide_revisions r join public.guides g on g.id = r.guide_id where g.slug = '${slug}'`);
    expect(hist.rows[0]?.n).toBeGreaterThanOrEqual(1);
    const maps = await db.query(`select 1 from public.guides where slug = '${other}'`);
    expect(maps.rows.length).toBe(1);
    // An editor changes one (the admin records who), and a different one is hand-edited without a name left behind.
    await db.exec(`update public.guides set title = 'Edited by hand', updated_by = '${OWNER}' where slug = '${slug}'`);
    await db.exec(`update public.guides set title = 'Not mine' where slug = 'how-exchange-rates-work'`);
    await db.exec(sql); // running it again
    const t = await db.query<{ slug: string; title: string }>(`select slug, title from public.guides where slug in ('${slug}', 'how-exchange-rates-work')`);
    expect(t.rows.find((r) => r.slug === slug)?.title).toBe("Edited by hand");
    expect(t.rows.find((r) => r.slug === "how-exchange-rates-work")?.title).toBe("How exchange rates work in Zotikos");
  });

  it("hides pricing and account guides from search, with no ads, and anon can read the flag", async () => {
    await as("anon");
    const r = await db.query<{ slug: string; search_visible: boolean; ads_enabled: boolean }>(`select slug, search_visible, ads_enabled from public.guides where not search_visible order by slug`);
    expect(r.rows.length).toBe(12);
    expect(r.rows.every((g) => !g.ads_enabled)).toBe(true);
    expect(r.rows.map((g) => g.slug)).toContain("guest-free-or-plus");
  });

  it("archives merged guides and redirects their old addresses; only migrations write redirects", async () => {
    await as("anon");
    const gone = await db.query(`select 1 from public.guides where slug in ('discounts-tips-and-other-charges', 'connect-discord-and-slack')`);
    expect(gone.rows.length).toBe(0);
    const r = await db.query<{ to_slug: string }>(
      `select r.to_slug from public.guide_redirects r join public.products p on p.id = r.product_id where p.slug = 'zeno' and r.from_slug = 'discounts-tips-and-other-charges'`,
    );
    expect(r.rows[0]?.to_slug).toBe("split-gst-service-charge");
    await expect(db.query(`select created_at from public.guide_redirects`)).rejects.toThrow();
    const ins = `insert into public.guide_redirects (product_id, from_slug, to_slug) select id, 'a', 'b' from public.products where slug = 'zeno'`;
    await expect(db.exec(ins)).rejects.toThrow();
    await as("authenticated", OWNER, "aal2");
    await expect(db.exec(ins)).rejects.toThrow();
    await expect(db.exec(`delete from public.guide_redirects`)).rejects.toThrow();
  });

  it("adds the flagship rewrites as drafts, ready to redirect once the old guide is archived", async () => {
    await as("postgres");
    const d = await db.query<{ n: number }>(`select count(*)::int as n from public.guides where status = 'draft' and slug in ('how-to-split-a-restaurant-bill-with-service-charge-and-tax', 'how-to-build-a-fair-volunteer-roster', 'what-chance-of-rain-feels-like-and-uv-index-mean', 'how-to-pick-a-fair-meeting-point-for-a-group', 'cron-vs-rrule-for-monthly-and-nth-weekday-schedules', 'how-to-settle-group-trip-debts-in-the-fewest-transfers', 'how-exchange-rates-work-for-travel-expenses')`);
    expect(d.rows[0]?.n).toBe(7);
    const r = await db.query(`select 1 from public.guide_redirects where from_slug = 'settle-up-with-fewer-transfers' and to_slug = 'how-to-settle-group-trip-debts-in-the-fewest-transfers'`);
    expect(r.rows.length).toBe(1);
  });

  it("gives every product a logo and placement, and every app a built-in demo; the personal sites have none", async () => {
    await as("anon");
    const r = await db.query<{ slug: string; section: string; logo_path: string | null; demo_kind: string; demo_key: string | null }>(
      `select slug, section, logo_path, demo_kind, demo_key from public.products order by sort_order`,
    );
    expect(r.rows).toHaveLength(16);
    for (const p of r.rows) {
      expect(p.logo_path).toMatch(/^\/brand\/[a-z0-9-]+\.(svg|png|webp)$/);
      if (p.section === "apps") expect([p.demo_kind, p.demo_key]).toEqual(["builtin", expect.stringMatching(/^[a-z]+-[a-z]+$/)]);
      else expect([p.slug, p.demo_kind]).toEqual([expect.stringMatching(/^(sxingxian|theseahfamily)$/), "none"]);
    }
  });

  it("checks logo paths, demo words and that a built-in demo names its demo", async () => {
    await as("postgres");
    await expect(db.exec(`update public.products set logo_path = 'https://evil.example/x.svg' where slug = 'zeno'`)).rejects.toThrow();
    await expect(db.exec(`update public.products set logo_path = 'products/x.svg' where slug = 'zeno'`)).rejects.toThrow();
    await expect(db.exec(`update public.products set demo_key = null where slug = 'zeno'`)).rejects.toThrow();
    await expect(db.exec(`update public.products set demo_copy = '[]' where slug = 'zeno'`)).rejects.toThrow();
    await expect(db.exec(`update public.products set section = 'side' where slug = 'zeno'`)).rejects.toThrow();
    await db.exec(`update public.products set logo_path = 'products/0b5a-logo.webp' where slug = 'zeno'`);
    await db.exec(`update public.products set logo_path = '/brand/zeno.png' where slug = 'zeno'`);
  });

  it("demo screens: anyone reads those of live products, only editors with a second step write them", async () => {
    await as("postgres");
    await db.exec(`insert into public.products (slug, name, status) values ('draft-app', 'Draft app', 'draft')`);
    const step = (slug: string, pos: number) =>
      `insert into public.product_demo_steps (product_id, position, image_path, alt) select id, ${pos}, 'demos/abc-1.webp', 'A screen' from public.products where slug = '${slug}'`;
    await as("anon");
    await expect(db.exec(step("zeno", 1))).rejects.toThrow();
    await as("authenticated", PENDING);
    await expect(db.exec(step("zeno", 1))).rejects.toThrow();
    await as("authenticated", EDITOR, "aal1");
    await expect(db.exec(step("zeno", 1))).rejects.toThrow();
    await as("authenticated", EDITOR);
    await db.exec(step("zeno", 1));
    await db.exec(step("draft-app", 1));
    await expect(db.exec(step("zeno", 7))).rejects.toThrow();
    await expect(db.exec(step("zeno", 1))).rejects.toThrow(); // one screen per number
    await expect(db.exec(`insert into public.product_demo_steps (product_id, position, image_path, alt) select id, 2, 'guides/abc.webp', 'x' from public.products where slug = 'zeno'`)).rejects.toThrow();
    await expect(db.exec(`insert into public.product_demo_steps (product_id, position, image_path, alt, tap_x) select id, 2, 'demos/abc.webp', 'x', 50 from public.products where slug = 'zeno'`)).rejects.toThrow();
    await as("anon");
    const seen = await db.query<{ n: number }>(`select count(*)::int as n from public.product_demo_steps`);
    expect(seen.rows[0]!.n).toBe(1); // the draft product's screen stays hidden
    await expect(db.query(`select updated_by from public.product_demo_steps`)).rejects.toThrow(/permission/);
    await as("postgres");
    const audit = await db.query<{ n: number }>(`select count(*)::int as n from public.audit_events where entity = 'product_demo_steps'`);
    expect(audit.rows[0]!.n).toBeGreaterThanOrEqual(2);
  });

  it("lets editors upload logos and demo screens into their own folders only", async () => {
    await as("postgres");
    const r = await db.query<{ ok: boolean }>(`
      select (('products/abc-1.webp' ~ '^(guides|ads|products|demos)/[a-z0-9-]+\.(webp|png|jpg)$')
          and not ('brand/x.svg' ~ '^(guides|ads|products|demos)/[a-z0-9-]+\.(webp|png|jpg)$')) as ok`);
    expect(r.rows[0]!.ok).toBe(true);
    const pol = await db.query<{ n: number }>(`select count(*)::int as n from pg_policies where tablename = 'objects' and qual is null and with_check like '%products|demos%'`);
    expect(pol.rows[0]!.n).toBe(1);
  });

  const story = (slug: string, extra: Record<string, string> = {}) => {
    const row: Record<string, string> = { slug: `'${slug}'`, title: `'${slug}'`, ...extra };
    return `insert into public.stories (${Object.keys(row).join(", ")}) values (${Object.values(row).join(", ")})`;
  };

  it("stories: anyone reads published and due ones, only editors with a second step write, and nobody deletes", async () => {
    await as("anon");
    await expect(db.exec(story("by-anon"))).rejects.toThrow();
    await as("authenticated", PENDING);
    await expect(db.exec(story("by-pending"))).rejects.toThrow();
    await as("authenticated", EDITOR, "aal1");
    await expect(db.exec(story("by-aal1"))).rejects.toThrow();
    await as("authenticated", EDITOR);
    await db.exec(story("live", { status: "'published'" }));
    await db.exec(story("a-draft"));
    await db.exec(story("due", { status: "'scheduled'", publish_at: "now() - interval '1 minute'" }));
    await db.exec(story("later", { status: "'scheduled'", publish_at: "now() + interval '1 day'" }));
    expect((await db.query(`delete from public.stories where slug = 'live' returning id`)).rows.length).toBe(0);
    await as("anon");
    const seen = await db.query<{ slug: string }>(`select slug from public.stories order by slug`);
    expect(seen.rows.map((r) => r.slug)).toEqual(["due", "live"]); // the shipped "Seven worlds" story is a draft
  });

  it("stories: staff-only columns and other accounts stay out of reach", async () => {
    await as("anon");
    for (const col of ["customer_agreed", "customer_agreed_note", "updated_by"]) await expect(db.query(`select ${col} from public.stories`)).rejects.toThrow(/permission/);
    await expect(db.query(`select * from public.story_revisions`)).rejects.toThrow(/permission/);
    // Registration is open, so a new account must see nothing here, not even published rows with their staff columns.
    const STRANGER = "00000000-0000-0000-0000-000000000004";
    await as("postgres");
    await db.exec(`insert into auth.users (id, email) values ('${STRANGER}', 'stranger@example.com')`);
    await as("authenticated", STRANGER);
    expect((await db.query(`select customer_agreed_note from public.stories`)).rows.length).toBe(0);
    expect((await db.query(`select * from public.story_revisions`)).rows.length).toBe(0);
  });

  it("stories: a customer story needs a written yes before it goes live, and an unnamed customer stays unnamed", async () => {
    await as("authenticated", EDITOR);
    const named = { customer_kind: "'named'", customer_name: "'Test Café'" };
    await expect(db.exec(story("c1", { ...named, status: "'published'" }))).rejects.toThrow(/stories_customer_agreed/);
    await expect(db.exec(story("c1", { ...named, status: "'scheduled'", publish_at: "now() + interval '1 day'" }))).rejects.toThrow(/stories_customer_agreed/);
    await db.exec(story("c1", named));
    await expect(db.exec(`update public.stories set status = 'published' where slug = 'c1'`)).rejects.toThrow(/stories_customer_agreed/);
    await db.exec(`update public.stories set status = 'published', customer_agreed = true, customer_agreed_note = 'Email, 5 January' where slug = 'c1'`);
    // Withdrawn: it can't stay live.
    await expect(db.exec(`update public.stories set customer_agreed = false where slug = 'c1'`)).rejects.toThrow(/stories_customer_agreed/);
    await db.exec(`update public.stories set customer_agreed = false, status = 'draft' where slug = 'c1'`);
    await expect(db.exec(story("c2", { customer_kind: "'named'" }))).rejects.toThrow(/stories_customer_named/);
    await expect(db.exec(story("c3", { customer_kind: "'unnamed'", customer_name: "'Oops'" }))).rejects.toThrow(/stories_customer_unnamed/);
    await expect(db.exec(story("c4", { customer_name: "'Left behind'" }))).rejects.toThrow(/stories_customer_unnamed/);
    await expect(db.exec(story("c5", { customer_agreed: "true" }))).rejects.toThrow(/stories_customer_none/);
    await as("authenticated", OWNER);
    const log = await db.query<{ summary: string }>(`select summary from public.audit_events where entity = 'stories' and summary like 'c1%' order by id`);
    expect(log.rows.map((r) => r.summary)).toEqual(["c1", "c1 status draft → published · customer permission confirmed", "c1 status published → draft · customer permission withdrawn"]);
  });

  it("stories: signed by the studio unless changed; versions and dates are the database's own", async () => {
    await as("authenticated", EDITOR);
    await db.exec(story("signed", { version: "99", published_at: "'2020-01-01'" }));
    await db.exec(`update public.stories set author_name = 'A. Writer', version = 50 where slug = 'signed'`);
    const r = await db.query<{ author_name: string; version: number; published_at: string | null; updated_by: string }>(`select author_name, version, published_at, updated_by from public.stories where slug = 'signed'`);
    expect(r.rows[0]).toEqual({ author_name: "A. Writer", version: 2, published_at: null, updated_by: EDITOR });
    const rev = await db.query<{ was: string }>(`select v.snapshot ->> 'author_name' as was from public.story_revisions v join public.stories s on s.id = v.story_id where s.slug = 'signed'`);
    expect(rev.rows).toEqual([{ was: "Midnight Poetry Studio" }]);
    await expect(db.exec(`insert into public.story_revisions (story_id, version, snapshot) select id, 9, '{}' from public.stories limit 1`)).rejects.toThrow();
  });

  it("stories: pictures only from their own folder, and a live cover is described", async () => {
    await as("authenticated", EDITOR);
    await expect(db.exec(story("p1", { cover_path: "'https://evil.example/x.png'" }))).rejects.toThrow();
    await expect(db.exec(story("p1", { cover_path: "'stories/a.webp'", status: "'published'" }))).rejects.toThrow(/stories_cover_described/);
    await db.exec(`insert into storage.objects (bucket_id, name) values ('media', 'stories/abc-1.webp')`);
    await expect(db.exec(`insert into storage.objects (bucket_id, name) values ('media', 'stories/x.svg')`)).rejects.toThrow();
    await as("authenticated", PENDING);
    await expect(db.exec(`insert into storage.objects (bucket_id, name) values ('media', 'stories/abc-2.webp')`)).rejects.toThrow();
  });
});
