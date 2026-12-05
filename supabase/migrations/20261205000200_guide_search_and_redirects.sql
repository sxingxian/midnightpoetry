-- Search visibility and redirects for guides.
--
-- 1. guides.search_visible: when false the guide page says "noindex", the sitemap leaves it out
--    and no ads are shown on it. Visitors can still open it from the guides page and from links.
-- 2. guide_redirects: when a guide is archived (merged into another, or replaced by a rewrite),
--    its old address sends visitors and search engines to the guide that replaced it.
--    Written by migrations only: no insert/update/delete policy, so the API can't change it.
-- 3. Hides the pricing and account guides from search (they're help pages, not articles).

alter table public.guides add column search_visible boolean not null default true;
grant select (search_visible) on public.guides to anon;

create table public.guide_redirects (
  product_id uuid not null references public.products (id) on delete cascade,
  from_slug text not null check (from_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(from_slug) <= 80),
  to_slug text not null check (to_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(to_slug) <= 80),
  created_at timestamptz not null default now(),
  primary key (product_id, from_slug),
  check (from_slug <> to_slug)
);

alter table public.guide_redirects enable row level security;
create policy "public reads guide redirects" on public.guide_redirects for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and p.status = 'live'));
revoke insert, update, delete on public.guide_redirects from anon, authenticated;
revoke select on public.guide_redirects from anon;
grant select (product_id, from_slug, to_slug) on public.guide_redirects to anon;

-- Pricing and account guides: keep them for users, out of search, no ads.
update public.guides g
set search_visible = false, ads_enabled = false
from public.products p
where p.id = g.product_id
  and (p.slug, g.slug) in (
    ('zeno', 'guest-free-or-plus'),
    ('zyra', 'plans-seats-and-unlimited'),
    ('zyra', 'keeping-your-account-safe'),
    ('zora', 'going-ad-free'),
    ('zorion', 'free-and-pro-what-you-get'),
    ('zorion', 'sign-in-passwords-and-two-step'),
    ('niko', 'colours-passkeys-and-your-account'),
    ('morpho', 'plans-api-keys-and-your-account'),
    ('zotikos', 'guest-free-and-pro'),
    ('zotikos', 'your-pro-tag-and-welcome-to-pro'),
    ('zotikos', 'sign-in-security-and-your-data'),
    ('zotikos', 'your-picture-and-avatar')
  );
