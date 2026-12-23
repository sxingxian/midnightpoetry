-- Learning while away (L2): what Niko worked out while the person was away, waiting for them to check it. A row is a
-- choice between notes ("pick") or a note Niko suggests keeping ("note"); nothing here is used in answers. `key` stops
-- the same suggestion being made twice (rows that were kept or said no to stay for 60 days, then go).
create table if not exists kn_checks (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  kind text not null check (kind in ('pick', 'note')),
  key text not null check (char_length(key) between 1 and 200),
  tag text not null default '' check (char_length(tag) <= 40),
  title text not null check (char_length(title) between 1 and 400),
  detail text not null default '' check (char_length(detail) <= 600),
  source text not null default '' check (char_length(source) <= 200),
  payload jsonb not null default '{}'::jsonb,
  state text not null default 'open' check (state in ('open', 'kept', 'no')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, key)
);
create index if not exists kn_checks_account on kn_checks (account_id, state);

-- The same row-level security as every Knowledge table (see 0006).
alter table kn_checks enable row level security;
alter table kn_checks force row level security;
drop policy if exists kn_own on kn_checks;
create policy kn_own on kn_checks using (
    current_setting('niko.all', true) = 'on' or account_id = nullif(current_setting('niko.account', true), '')::uuid)
  with check (
    current_setting('niko.all', true) = 'on' or account_id = nullif(current_setting('niko.account', true), '')::uuid);
grant select, insert, update, delete on kn_checks to niko_kn_app;
