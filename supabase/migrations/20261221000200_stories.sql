-- ---------------------------------------------------------------------------
-- Stories: case studies, behind-the-build pieces and studio notes at /stories.
-- Same building blocks and publishing steps as guides, but a story doesn't have to belong to a product.
--
-- Customers: a story can be about nobody, a named customer or an unnamed one. The rules live here, so they
-- hold however a row is written:
--   * a story about a customer can't be published or scheduled until someone confirms they agreed in writing
--   * an unnamed customer's row can't hold a name, website or logo (a published row is readable by anyone)
--   * who agreed, and how, is readable by the studio's staff only
-- ---------------------------------------------------------------------------
create table public.stories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  kind text not null default 'note' check (kind in ('case-study', 'build', 'note')),
  product_id uuid references public.products (id) on delete set null,
  title text not null check (char_length(title) between 1 and 140),
  standfirst text not null default '' check (char_length(standfirst) <= 400),
  cover_path text check (cover_path is null or cover_path ~ '^stories/[a-z0-9-]+\.(webp|png|jpg)$'),
  cover_alt text not null default '' check (char_length(cover_alt) <= 200),
  glance jsonb not null default '[]'::jsonb check (jsonb_typeof(glance) = 'array' and jsonb_array_length(glance) <= 4 and pg_column_size(glance) < 4000),
  blocks jsonb not null default '[]'::jsonb check (jsonb_typeof(blocks) = 'array' and pg_column_size(blocks) < 400000),
  is_lead boolean not null default false,
  show_on_landing boolean not null default true,
  search_visible boolean not null default true,
  meta_title text not null default '' check (char_length(meta_title) <= 70),
  meta_description text not null default '' check (char_length(meta_description) <= 170),
  author_name text not null default 'Midnight Poetry Studio' check (char_length(author_name) between 1 and 80),
  customer_kind text not null default 'none' check (customer_kind in ('none', 'named', 'unnamed')),
  customer_name text not null default '' check (char_length(customer_name) <= 80),
  customer_about text not null default '' check (char_length(customer_about) <= 120),
  customer_url text check (customer_url is null or (customer_url ~ '^https://[^\s]+$' and char_length(customer_url) <= 500)),
  customer_logo_path text check (customer_logo_path is null or customer_logo_path ~ '^stories/[a-z0-9-]+\.(webp|png|jpg)$'),
  customer_agreed boolean not null default false,
  customer_agreed_note text not null default '' check (char_length(customer_agreed_note) <= 200),
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'published', 'archived')),
  publish_at timestamptz,
  published_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  constraint stories_customer_agreed check (status not in ('published', 'scheduled') or customer_kind = 'none' or customer_agreed),
  constraint stories_customer_named check (customer_kind <> 'named' or char_length(customer_name) > 0),
  constraint stories_customer_unnamed check (customer_kind = 'named' or (customer_name = '' and customer_url is null and customer_logo_path is null)),
  constraint stories_customer_none check (customer_kind <> 'none' or (customer_about = '' and not customer_agreed and customer_agreed_note = '')),
  constraint stories_cover_described check (cover_path is null or status not in ('published', 'scheduled') or char_length(cover_alt) > 0)
);
create index stories_public_idx on public.stories (status, published_at desc);

create table public.story_revisions (
  id bigint generated always as identity primary key,
  story_id uuid not null references public.stories (id) on delete cascade,
  version integer not null,
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);
create index story_revisions_story_idx on public.story_revisions (story_id, version desc);

-- Version, dates and who-changed-it are set here, never by the browser (as for guides).
create or replace function public.story_revision()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.version := old.version;
  new.created_at := old.created_at;
  new.published_at := old.published_at;
  if auth.uid() is not null then new.updated_by := auth.uid(); end if;
  if (to_jsonb(new) - array['updated_at', 'version', 'updated_by', 'published_at'])
     is distinct from (to_jsonb(old) - array['updated_at', 'version', 'updated_by', 'published_at']) then
    insert into public.story_revisions (story_id, version, snapshot, created_by)
    values (old.id, old.version, to_jsonb(old), auth.uid());
    new.version := old.version + 1;
  end if;
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end $$;
revoke all on function public.story_revision() from public, anon, authenticated;

create trigger stories_touch before update on public.stories for each row execute function public.touch_updated_at();
create trigger stories_revision before update on public.stories for each row execute function public.story_revision();
create trigger stories_first_publish before insert on public.stories for each row execute function public.guide_first_publish();
create trigger audit_stories after insert or update or delete on public.stories for each row execute function public.audit_row();

-- ---------------------------------------------------------------------------
-- Who can read and write
-- ---------------------------------------------------------------------------
alter table public.stories enable row level security;
alter table public.story_revisions enable row level security;

-- Visitors only (anon). A signed-in account that hasn't been given a role gets nothing here, so it can't
-- read the staff-only columns of a published story.
create policy "public reads published stories" on public.stories for select to anon
  using (status = 'published' or (status = 'scheduled' and publish_at is not null and publish_at <= now()));
create policy "admins read stories" on public.stories for select to authenticated using (public.can_view_admin());
create policy "editors insert stories" on public.stories for insert to authenticated with check (public.can_edit());
create policy "editors update stories" on public.stories for update to authenticated using (public.can_edit()) with check (public.can_edit());
-- No delete policy: stories are archived, never hard-deleted.
create policy "admins read story revisions" on public.story_revisions for select to authenticated using (public.can_view_admin());

revoke all on public.stories from anon;
revoke all on public.story_revisions from anon;
revoke insert, update, delete on public.story_revisions from authenticated;
grant select (id, slug, kind, product_id, title, standfirst, cover_path, cover_alt, glance, blocks, is_lead, show_on_landing, search_visible,
              meta_title, meta_description, author_name, customer_kind, customer_name, customer_about, customer_url, customer_logo_path,
              status, publish_at, published_at, version, created_at, updated_at) on public.stories to anon;

-- ---------------------------------------------------------------------------
-- Media: story pictures get their own folder.
-- ---------------------------------------------------------------------------
drop policy "editors upload media" on storage.objects;
create policy "editors upload media" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.can_edit() and name ~ '^(guides|ads|products|demos|stories)/[a-z0-9-]+\.(webp|png|jpg)$');
drop policy "editors update media" on storage.objects;
create policy "editors update media" on storage.objects for update to authenticated
  using (bucket_id = 'media' and public.can_edit())
  with check (bucket_id = 'media' and public.can_edit() and name ~ '^(guides|ads|products|demos|stories)/[a-z0-9-]+\.(webp|png|jpg)$');

-- ---------------------------------------------------------------------------
-- The audit log also says when a customer's permission is confirmed or withdrawn.
-- ---------------------------------------------------------------------------
create or replace function public.audit_row()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  label text := coalesce(rec ->> 'title', rec ->> 'name', rec ->> 'email', rec ->> 'slug', '');
  extra text := '';
  was jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
begin
  if tg_table_name = 'profiles' and tg_op = 'UPDATE' then
    extra := ' role ' || (old.role)::text || ' → ' || (new.role)::text;
  elsif tg_table_name = 'site_settings' and tg_op = 'UPDATE' and (was ->> 'landing_world') is distinct from (rec ->> 'landing_world') then
    extra := 'landing scene ' || coalesce(was ->> 'landing_world', '') || ' → ' || coalesce(rec ->> 'landing_world', '');
  elsif tg_table_name = 'site_settings' and tg_op = 'UPDATE' and (rec ->> 'landing_world_next') is not null
        and ((was ->> 'landing_world_next') is distinct from (rec ->> 'landing_world_next')
             or (was ->> 'landing_world_switch_at') is distinct from (rec ->> 'landing_world_switch_at')) then
    extra := 'landing scene ' || (rec ->> 'landing_world_next') || ' scheduled for '
             || to_char((rec ->> 'landing_world_switch_at')::timestamptz at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC';
  elsif tg_table_name = 'site_settings' and tg_op = 'UPDATE' and (was ->> 'landing_world_next') is not null and (rec ->> 'landing_world_next') is null then
    extra := 'landing scene schedule cancelled';
  elsif tg_op = 'UPDATE' and (was ? 'status') and (was ->> 'status') is distinct from (rec ->> 'status') then
    extra := ' status ' || coalesce(was ->> 'status', '') || ' → ' || coalesce(rec ->> 'status', '');
  end if;
  if tg_table_name = 'stories' and tg_op <> 'DELETE' and coalesce(was ->> 'customer_agreed', 'false') is distinct from (rec ->> 'customer_agreed') then
    extra := extra || ' · customer permission ' || case when rec ->> 'customer_agreed' = 'true' then 'confirmed' else 'withdrawn' end;
  end if;
  insert into public.audit_events (actor, actor_email, action, entity, entity_id, summary)
  values (
    auth.uid(),
    (select email from public.profiles where id = auth.uid()),
    lower(tg_op),
    tg_table_name,
    rec ->> 'id',
    left(label || extra, 300)
  );
  return null;
end $$;

-- ---------------------------------------------------------------------------
-- One finished draft to start from. It stays a draft until someone adds pictures, edits and publishes it.
-- ---------------------------------------------------------------------------
insert into public.stories (slug, kind, title, standfirst, glance, blocks, meta_title, meta_description)
values (
  'seven-worlds-one-switch', 'case-study', 'Seven worlds, one switch',
  'We built seven 3D front doors for this site, then kept the old one as the default.',
  $json$[
    {"label":"The aim","value":"Turn the landing page into a place you can explore."},
    {"label":"The catch","value":"It has to run on every device, on a free hosting plan."},
    {"label":"What we did","value":"Built seven worlds and one switch to choose between them."},
    {"label":"Where it stands","value":"The original page is still the default."}
  ]$json$::jsonb,
  $json$[
    {"type":"heading","text":"The brief"},
    {"type":"paragraph","text":"The landing page tells its story as a poem, from dusk to dawn, with the apps waiting at the end. We wanted to try something bolder: a place you could walk around, where every app has its own spot."},
    {"type":"paragraph","text":"Three rules came with it. Keep the poem. Work on every device. Stay inside our host’s free plan."},
    {"type":"heading","text":"Three tries, then four more"},
    {"type":"paragraph","text":"The first world was a set of floating snow islands. The second was a whole valley, from summit to sea. The third went the other way: one quiet room, cut open like a doll’s house, with each app as an object on a shelf."},
    {"type":"paragraph","text":"Then we built four more, on one shared engine, so that each new idea only needed its own scene and its own camera path."},
    {"type":"numbers","items":[
      {"value":"7","label":"worlds built, each a working prototype"},
      {"value":"1","label":"world sent to your device, whichever is live"},
      {"value":"753 KB","label":"of 3D models in the studio room, down from 889 KB in the valley"}
    ]},
    {"type":"heading","text":"The swipe that moved nothing"},
    {"type":"paragraph","text":"On a phone, the new page was hard to scroll. Your finger moved, and the world just sat there."},
    {"type":"paragraph","text":"The 3D library’s camera controls had switched off touch scrolling for anything drawn under your finger, and the scene filled the whole screen. Now only the “Look around” mode takes touch. Everywhere else, a swipe is a scroll again."},
    {"type":"quote","text":"A swipe across the scene moved the page by exactly zero pixels.","who":"","role":""},
    {"type":"heading","text":"What we shipped"},
    {"type":"paragraph","text":"We kept the original page as the default. The seven worlds sit behind a switch in our admin, and only the studio’s owner can turn it, now or at a set time."},
    {"type":"paragraph","text":"If a world can’t load, because the device can’t draw 3D or something fails on the way, visitors get the original page."},
    {"type":"heading","text":"What we still don’t know"},
    {"type":"paragraph","text":"We haven’t yet measured how smoothly each world runs on real phones. Until we have, the poem stays in front."}
  ]$json$::jsonb,
  'Seven worlds, one switch: a landing page story',
  'We built seven 3D landing pages for our studio, then kept the original as the default. Here’s what broke, what we fixed and what shipped.'
)
on conflict (slug) do nothing;
