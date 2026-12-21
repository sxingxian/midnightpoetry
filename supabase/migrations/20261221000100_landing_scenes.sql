-- ---------------------------------------------------------------------------
-- Landing scene: which landing page visitors see.
--   'classic' is today's page (Dusk to Dawn) and always the default. The others are the 3D worlds.
--   An owner can switch now, or schedule one switch (landing_world_next at landing_world_switch_at).
--   The site applies a due schedule when it reads the setting, so no timer is needed.
-- Everyone can read the three columns (the public page needs them); only owners with a second step can
-- change them (the existing "owners update site settings" policy). Every change is in the audit log.
-- ---------------------------------------------------------------------------
alter table public.site_settings
  add column landing_world text not null default 'classic',
  add column landing_world_next text,
  add column landing_world_switch_at timestamptz;

alter table public.site_settings
  add constraint site_settings_landing_world_check
    check (landing_world in ('classic', 'isles', 'valley', 'studio', 'planet', 'train', 'book', 'sky')),
  add constraint site_settings_landing_world_next_check
    check (landing_world_next is null or landing_world_next in ('classic', 'isles', 'valley', 'studio', 'planet', 'train', 'book', 'sky')),
  add constraint site_settings_landing_schedule_check
    check ((landing_world_next is null) = (landing_world_switch_at is null));

grant select (landing_world, landing_world_next, landing_world_switch_at) on public.site_settings to anon;

-- The audit log says what changed on the landing page, instead of an empty "update site_settings".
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
