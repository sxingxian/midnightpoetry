-- Superior Niko: the settings a person's linked Nikos share (sealed), which of them it uses now and why, and which ones
-- the person chose here themselves; and when Niko was last asked for them. Only adds.
create table if not exists taken_settings (
  user_id uuid primary key references users(id) on delete cascade,
  niko text,
  home text,
  seen jsonb not null default '{}',   -- when each Niko last changed each setting
  own jsonb not null default '[]',    -- settings chosen here
  used jsonb not null default '{}',   -- { setting: { from, why, label } }
  ids jsonb not null default '[]',    -- the keys here that came from a linked Niko
  before jsonb not null default '{}', -- what was here before, for when a link ends
  news jsonb not null default '[]'    -- what changed since the person last looked
);
alter table linked_nikos add column if not exists settings_v text;
alter table linked_nikos add column if not exists settings_at timestamptz;
