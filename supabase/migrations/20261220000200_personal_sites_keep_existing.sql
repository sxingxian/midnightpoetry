-- The live site already had the two personal sites as products, added in the admin
-- (with their own names, words and slugs). 20261220000100 assumed they didn't exist.
-- Keep the admin's rows, drop any copy that migration added, and move them to
-- "Also from the studio" with their logos. Their names and words are left alone.

-- 1. If a product for the same site already existed, remove the copy added by 20261220000100
--    (recognised by its slug and its exact words, so a row someone edited is never touched).
delete from public.products mine
where mine.slug = 'theseahfamily'
  and mine.name = 'The Seah Family'
  and mine.description = 'A private home for one family''s name, lineage and stories.'
  and exists (
    select 1 from public.products other
    where other.id <> mine.id and other.site_url ~* '^https://(www\.)?theseahfamily\.com(/|$)'
  );

delete from public.products mine
where mine.slug = 'sxingxian'
  and mine.name = 'sxingxian.com'
  and mine.description = 'Stories, work, photos and film, written after dark.'
  and exists (
    select 1 from public.products other
    where other.id <> mine.id and other.site_url ~* '^https://(www\.)?sxingxian\.com(/|$)'
  );

-- 2. Place every product for these two sites in "Also from the studio", with its logo.
--    Only fills the new columns while they still hold their defaults.
update public.products set
  section = 'also', filter_group = 'home', status_label = 'Invite only',
  logo_path = '/brand/theseahfamily.svg', demo_kind = 'none', demo_key = null
where site_url ~* '^https://(www\.)?theseahfamily\.com(/|$)' and logo_path is null;

update public.products set
  section = 'also', filter_group = 'read', status_label = 'Personal site',
  logo_path = '/brand/sxingxian.svg', demo_kind = 'none', demo_key = null
where site_url ~* '^https://(www\.)?sxingxian\.com(/|$)' and logo_path is null;

-- The copies 20261220000100 added (when nothing existed before) already have these values.
