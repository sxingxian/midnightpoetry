-- Learning while away (L5): what each person likes and likes to do, and the daily finds on those topics.
-- kn_interests: a topic they follow (told, added by hand) or that Niko noticed (topic word only, on 3 different days;
-- a suggestion until they follow it, gone after 60 days). Never the question it came from.
create table if not exists kn_interests (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  key text not null check (char_length(key) between 1 and 60),
  topic text not null check (char_length(topic) between 1 and 60),
  state text not null default 'follow' check (state in ('follow', 'suggested', 'muted', 'seen')),
  how text not null default 'added' check (how in ('told', 'added', 'noticed')),
  weight real not null default 1 check (weight >= 0 and weight <= 5),
  days text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, key)
);
create index if not exists kn_interests_account on kn_interests (account_id, state);

-- kn_findings: up to 5 a day, each Niko's own short summary with the source's name and link (never the article text).
-- Unsaved rows go after 7 days. kn_found_links keeps only a hash of each link for 30 days so none repeats.
create table if not exists kn_findings (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  day date not null,
  topic text not null check (char_length(topic) between 1 and 60),
  title text not null check (char_length(title) between 1 and 200),
  summary text not null check (char_length(summary) between 1 and 500),
  link text not null check (char_length(link) between 9 and 1000 and link like 'https://%'),
  source text not null default '' check (char_length(source) <= 120),
  is_new boolean not null default false,
  state text not null default 'new' check (state in ('new', 'saved', 'more', 'no')),
  created_at timestamptz not null default now()
);
create index if not exists kn_findings_account on kn_findings (account_id, day);
create table if not exists kn_found_links (
  account_id uuid not null,
  hash text not null check (char_length(hash) = 64),
  seen_at timestamptz not null default now(),
  primary key (account_id, hash)
);

-- The same row-level security as every Knowledge table (see 0006).
do $$ declare t text; begin
  foreach t in array array['kn_interests', 'kn_findings', 'kn_found_links'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('drop policy if exists kn_own on %I', t);
    execute format($p$create policy kn_own on %I using (
        current_setting('niko.all', true) = 'on' or account_id = nullif(current_setting('niko.account', true), '')::uuid)
      with check (
        current_setting('niko.all', true) = 'on' or account_id = nullif(current_setting('niko.account', true), '')::uuid)$p$, t);
    execute format('grant select, insert, update, delete on %I to niko_kn_app', t);
  end loop;
end $$;
