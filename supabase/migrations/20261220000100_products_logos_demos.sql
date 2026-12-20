-- Landing page: product logos, placement, filter groups, status labels and Try it demos.
-- Adds nine products (seven apps and two personal sites in "Also from the studio").
-- Safe on a live database: new columns only, new products are inserted if missing,
-- and existing products only get values for the new columns.

-- ---------------------------------------------------------------------------
-- New product columns
-- ---------------------------------------------------------------------------
alter table public.products
  add column section text not null default 'apps' check (section in ('apps', 'also')),
  add column filter_group text not null default 'work' check (filter_group in ('money', 'home', 'work', 'read')),
  add column status_label text not null default 'Live' check (char_length(status_label) between 1 and 20),
  -- Either a logo shipped with the site (/brand/…) or one uploaded in the admin (media bucket, products/…).
  add column logo_path text check (
    logo_path is null
    or logo_path ~ '^/brand/[a-z0-9-]+\.(svg|png|webp)$'
    or logo_path ~ '^products/[a-z0-9-]+\.(webp|png|jpg)$'
  ),
  -- Background behind a logo that is dark on transparent (otherwise it vanishes on the night sky).
  add column logo_tile text check (logo_tile is null or logo_tile ~ '^#[0-9A-Fa-f]{6}$'),
  add column demo_kind text not null default 'none' check (demo_kind in ('builtin', 'steps', 'none')),
  add column demo_key text check (demo_key is null or (demo_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(demo_key) <= 40)),
  -- Words around a demo (button, title, intro, panel button). Validated again by the site on save and on read.
  add column demo_copy jsonb not null default '{}'::jsonb check (jsonb_typeof(demo_copy) = 'object' and pg_column_size(demo_copy) <= 4000);

alter table public.products add constraint products_builtin_demo_has_key check (demo_kind <> 'builtin' or demo_key is not null);

grant select (section, filter_group, status_label, logo_path, logo_tile, demo_kind, demo_key, demo_copy) on public.products to anon;

-- ---------------------------------------------------------------------------
-- Step-through demos made in the admin: up to six screens per product.
-- ---------------------------------------------------------------------------
create table public.product_demo_steps (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  position smallint not null check (position between 1 and 6),
  image_path text not null check (image_path ~ '^demos/[a-z0-9-]+\.(webp|png|jpg)$'),
  alt text not null check (char_length(alt) between 1 and 200),
  caption text not null default '' check (char_length(caption) <= 140),
  tap_x smallint check (tap_x between 0 and 100),
  tap_y smallint check (tap_y between 0 and 100),
  tap_label text not null default '' check (char_length(tap_label) <= 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  unique (product_id, position),
  check ((tap_x is null) = (tap_y is null))
);
create trigger product_demo_steps_touch before update on public.product_demo_steps for each row execute function public.touch_updated_at();
create trigger product_demo_steps_stamp before insert or update on public.product_demo_steps for each row execute function public.stamp_row();
create trigger audit_product_demo_steps after insert or update or delete on public.product_demo_steps for each row execute function public.audit_row();

alter table public.product_demo_steps enable row level security;
create policy "public reads demo steps of live products" on public.product_demo_steps for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and p.status = 'live'));
create policy "admins read demo steps" on public.product_demo_steps for select to authenticated using (public.can_view_admin());
create policy "editors add demo steps" on public.product_demo_steps for insert to authenticated with check (public.can_edit());
create policy "editors change demo steps" on public.product_demo_steps for update to authenticated using (public.can_edit()) with check (public.can_edit());
create policy "editors remove demo steps" on public.product_demo_steps for delete to authenticated using (public.can_edit());
revoke all on public.product_demo_steps from anon;
grant select (id, product_id, position, image_path, alt, caption, tap_x, tap_y, tap_label) on public.product_demo_steps to anon;

-- ---------------------------------------------------------------------------
-- Media: logos and demo screens get their own folders.
-- ---------------------------------------------------------------------------
drop policy "editors upload media" on storage.objects;
create policy "editors upload media" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.can_edit() and name ~ '^(guides|ads|products|demos)/[a-z0-9-]+\.(webp|png|jpg)$');
drop policy "editors update media" on storage.objects;
create policy "editors update media" on storage.objects for update to authenticated
  using (bucket_id = 'media' and public.can_edit())
  with check (bucket_id = 'media' and public.can_edit() and name ~ '^(guides|ads|products|demos)/[a-z0-9-]+\.(webp|png|jpg)$');

-- ---------------------------------------------------------------------------
-- The seven products already on the site: logo, group, label and demo.
-- ---------------------------------------------------------------------------
update public.products as p set
  filter_group = v.grp, status_label = v.label, logo_path = v.logo, logo_tile = v.tile,
  demo_kind = 'builtin', demo_key = v.demo
from (values
  ('zyra',    'work',  'Live',        '/brand/zyra.svg',    null,      'zyra-swap'),
  ('zeno',    'money', 'Live',        '/brand/zeno.png',    null,      'zeno-receipt'),
  ('zora',    'home',  'Live',        '/brand/zora.svg',    '#F4F1EC', 'zora-sky'),
  ('zotikos', 'money', 'Live',        '/brand/zotikos.svg', null,      'zotikos-settle'),
  ('niko',    'work',  'Invite only', '/brand/niko.svg',    null,      'niko-morning'),
  ('zorion',  'money', 'Live',        '/brand/zorion.svg',  null,      'zorion-middle'),
  ('morpho',  'work',  'Live',        '/brand/morpho.svg',  null,      'morpho-poll')
) as v(slug, grp, label, logo, tile, demo)
where p.slug = v.slug and p.demo_kind = 'none' and p.logo_path is null;

-- ---------------------------------------------------------------------------
-- Nine new products.
-- ---------------------------------------------------------------------------
insert into public.products (slug, name, kind, headline, headline_em, headline_style, description, highlights, cta_label, cta_url, site_url,
                             accent_dark, accent_light, button_dark, button_light, status, sort_order,
                             section, filter_group, status_label, logo_path, logo_tile, demo_kind, demo_key)
values
  ('irori', 'irori', 'Home command center', 'Pull the plug.', 'Nothing stops.', 'serif',
   'A calm command center for everyone at home. Runs on a small hub beside Home Assistant and keeps what it learns inside your walls.',
   '[{"label":"Internet down","value":"Still works"},{"label":"Built on","value":"Home Assistant"},{"label":"Price","value":"Free, open source"}]',
   'Visit irori', 'https://irori.midnightpoetry.studio/', 'https://irori.midnightpoetry.studio/',
   '#FFCF70', '#8A5A00', '#FFCF70', '#8A5A00', 'live', 8, 'apps', 'home', 'Open source', '/brand/irori.svg', null, 'builtin', 'irori-house'),
  ('zia', 'Zia', 'Private family app', 'Bring', 'everyone home.', 'serif',
   'See who''s on the way, pin the day''s moments where they happened, and send an SOS that always reaches your people. No ads, and your data is never sold.',
   '[{"label":"Family map","value":"Live"},{"label":"SOS","value":"Always shares"},{"label":"Ads","value":"None"}]',
   'Open Zia', 'https://ziaapp.midnightpoetry.studio/', 'https://zia.midnightpoetry.studio/',
   '#5EE6C8', '#0B6E5C', '#5EE6C8', '#0B6E5C', 'live', 9, 'apps', 'home', 'Coming soon', '/brand/zia.webp', null, 'builtin', 'zia-home'),
  ('digibook', 'digibook', 'Private ebook library', 'Pick up on', 'the exact line you left.', 'serif',
   'Upload EPUB and PDF, keep the files on storage you choose, and read on any screen with your place synced. It can read DRM-free books aloud.',
   '[{"label":"Formats","value":"EPUB and PDF"},{"label":"Files","value":"Your storage"},{"label":"Listen","value":"Read aloud"}]',
   'Open digibook', 'https://digibookapp.midnightpoetry.studio/', 'https://digibook.midnightpoetry.studio/',
   '#FF7A5C', '#B8381C', '#FF5533', '#B8381C', 'live', 10, 'apps', 'read', 'New', '/brand/digibook.svg', null, 'builtin', 'digibook-page'),
  ('astro', 'Astro', 'Daily tarot and Zi Wei charts', 'A card for today.', 'A chart for your life.', 'serif',
   'Draw a free card every day from a shuffle you can check, or build your Zi Wei Dou Shu chart from your birth time. No ads or trackers.',
   '[{"label":"Daily card","value":"Free"},{"label":"Shuffle","value":"Verifiable"},{"label":"Languages","value":"English, 简体中文"}]',
   'Open Astro', 'https://astroapp.midnightpoetry.studio/', 'https://astro.midnightpoetry.studio/',
   '#8CB2FF', '#2F4E9E', '#E9B44C', '#2F4E9E', 'live', 11, 'apps', 'read', 'New', '/brand/astro.svg', null, 'builtin', 'astro-card'),
  ('zephyr', 'Zephyr', 'AI photo editing and galleries', 'Five hundred photos.', 'One breeze.', 'serif',
   'Drop a whole shoot, let Zephyr AI grade it, and hand it to your client in a gallery behind a 6-digit passcode.',
   '[{"label":"Grading","value":"Whole shoot"},{"label":"Galleries","value":"Passcode"},{"label":"Access","value":"Invite only"}]',
   'Visit Zephyr', 'https://zephyr.midnightpoetry.studio/', 'https://zephyr.midnightpoetry.studio/',
   '#9FBDEB', '#2E5490', '#C8DAF6', '#2E5490', 'live', 12, 'apps', 'read', 'Invite only', '/brand/zephyr.svg', '#F4F1EC', 'builtin', 'zephyr-grade'),
  ('zorix', 'Zorix', 'AI marketing desk', 'Your apps get marketed.', 'You get the receipts.', 'serif',
   'A small office of AI agents researches trends, drafts posts and asks you on Telegram before anything goes out. Use any AI provider and run your own copy.',
   '[{"label":"AI","value":"Any provider"},{"label":"Posting","value":"Asks you first"},{"label":"Hosting","value":"Your own copy"}]',
   'Visit Zorix', 'https://zorix.midnightpoetry.studio/', 'https://zorix.midnightpoetry.studio/',
   '#7C9CFF', '#3048A8', '#6EE7B7', '#1F6B4E', 'live', 13, 'apps', 'work', 'Run your own', '/brand/zorix.svg', null, 'builtin', 'zorix-day'),
  ('metadosi', 'Metadosi', 'Shared account emails', 'Sign-in codes,', 'only for the right people.', 'serif',
   'Shared account emails land in one inbox. Metadosi hands each one, on Telegram, only to verified members assigned to that service.',
   '[{"label":"Delivered on","value":"Telegram"},{"label":"Members","value":"Verified"},{"label":"Forwarding","value":"Blocked"}]',
   'Visit Metadosi', 'https://metadosi.midnightpoetry.studio/', 'https://metadosi.midnightpoetry.studio/',
   '#8EA8FF', '#3A4FA8', '#B9C8FF', '#3A4FA8', 'live', 14, 'apps', 'work', 'Private bot', '/brand/metadosi.svg', null, 'builtin', 'metadosi-code'),
  ('sxingxian', 'sxingxian.com', 'Personal site', 'Stories, work, photos and film,', 'written after dark.', 'serif',
   'Stories, work, photos and film, written after dark.', '[]',
   'Visit sxingxian.com', 'https://sxingxian.com/', 'https://sxingxian.com/',
   '#5FB3A2', '#1E5B4F', '#5FB3A2', '#1E5B4F', 'live', 20, 'also', 'read', 'Personal site', '/brand/sxingxian.svg', null, 'none', null),
  ('theseahfamily', 'The Seah Family', 'Family site', 'One family''s name,', 'lineage and stories.', 'serif',
   'A private home for one family''s name, lineage and stories.', '[]',
   'Visit The Seah Family', 'https://theseahfamily.com/', 'https://theseahfamily.com/',
   '#E0705E', '#B5322A', '#E0705E', '#B5322A', 'live', 21, 'also', 'home', 'Invite only', '/brand/theseahfamily.svg', null, 'none', null)
on conflict (slug) do nothing;
