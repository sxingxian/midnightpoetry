-- Superior Niko: the link with Niko at home (irori). The home's hub sends the person's own sentences here; this service
-- never calls into the home. Code and token are kept only as hashes, the sentences encrypted, and only those not yet
-- answered are offered. Only adds a table.
create table if not exists home_nikos (
  user_id uuid primary key references users(id) on delete cascade,
  code_hash text unique,
  code_expires_at timestamptz,
  token_hash text unique,
  notes text,
  answered jsonb not null default '[]'::jsonb,
  linked_at timestamptz,
  sent_at timestamptz
);
