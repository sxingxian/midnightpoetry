-- Superior Niko: a studio app this person lets Niko read, with a read-only key they made in that app (kept encrypted).
-- Only the key and what is needed to ask for their own entries is kept, never what the app answers. Only adds a table.
create table if not exists linked_apps (
  user_id uuid not null references users(id) on delete cascade,
  slug text not null,
  token text not null,
  person text not null,
  zone text not null,
  expires_at timestamptz,
  linked_at timestamptz not null default now(),
  primary key (user_id, slug)
);
