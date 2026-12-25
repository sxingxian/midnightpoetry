-- Superior Niko: the person's browsers that get alerts while Niko is closed. A device belongs to one sign-in, so signing
-- out (or an admin ending the sign-in) ends its alerts. Where and how to reach it is kept encrypted. Only adds a table.
create table if not exists push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  session_id uuid not null unique references sessions(id) on delete cascade,
  endpoint_hash text not null unique,
  sub text not null,
  name text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_devices_user on push_devices (user_id);
