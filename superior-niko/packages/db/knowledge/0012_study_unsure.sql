-- Learning while away (L3): questions Niko wasn't sure of, to look at again while the person is away. Only the
-- question is kept (never Niko's reply or the conversation), at most 20 per account, each for 14 days; a row goes once
-- it has been followed up. `skip` holds the file piece the person said "Not this one" to, so it isn't offered again.
create table if not exists kn_unsure (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  key text not null check (char_length(key) between 1 and 200),
  question text not null check (char_length(question) between 1 and 300),
  why text not null check (why in ('similar', 'not-this', 'not-found')),
  skip jsonb,
  tries integer not null default 0,
  tried_at timestamptz,
  created_at timestamptz not null default now(),
  unique (account_id, key)
);
create index if not exists kn_unsure_account on kn_unsure (account_id, created_at);

-- The same row-level security as every Knowledge table (see 0006).
alter table kn_unsure enable row level security;
alter table kn_unsure force row level security;
drop policy if exists kn_own on kn_unsure;
create policy kn_own on kn_unsure using (
    current_setting('niko.all', true) = 'on' or account_id = nullif(current_setting('niko.account', true), '')::uuid)
  with check (
    current_setting('niko.all', true) = 'on' or account_id = nullif(current_setting('niko.account', true), '')::uuid);
grant select, insert, update, delete on kn_unsure to niko_kn_app;
