-- Superior Niko: a free trial before the plan, the studio's apps each person switched off, and the link that lets
-- Superior Niko read what someone's Niko learned. Only adds things, so the code that is live keeps working.

alter table users drop constraint if exists users_access_kind_check;
alter table users add constraint users_access_kind_check check (access_kind in ('paid','free','unlocked','trial'));
alter table invites drop constraint if exists invites_access_check;
alter table invites add constraint invites_access_check check (access in ('paid','free','life','trial'));

-- One free trial per person. Only a keyed hash of the address is kept, and it stays when the account goes.
create table if not exists trials (
  email_hash text primary key,
  created_at timestamptz not null default now()
);

-- Apps this person switched off for themselves (by slug). Everything else, new apps included, is on.
alter table users add column if not exists apps_off jsonb not null default '[]'::jsonb;

-- On Niko: the person's permission for Superior Niko to read their notes. A short code (10 minutes, once) becomes a
-- token; both are kept only as hashes. One link per person; making a new code ends the old link.
create table if not exists link_grants (
  user_id uuid primary key references users(id) on delete cascade,
  code_hash text unique,
  code_expires_at timestamptz,
  token_hash text unique,
  created_at timestamptz not null default now(),
  linked_at timestamptz,
  last_read_at timestamptz
);

-- On Superior Niko: the token (encrypted) and which notes the person already answered, so none is offered twice.
create table if not exists linked_nikos (
  user_id uuid primary key references users(id) on delete cascade,
  token text not null,
  answered jsonb not null default '[]'::jsonb,
  -- 'learn': new notes are offered to keep. 'ask': notes are looked up for a question and nothing is offered or kept.
  mode text not null default 'learn' check (mode in ('learn','ask')),
  linked_at timestamptz not null default now()
);
