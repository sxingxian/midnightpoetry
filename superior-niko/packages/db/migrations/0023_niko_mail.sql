-- Niko's own email (E1). Each person's Niko may have one address on either Niko mail domain. Mail is received by the
-- Worker's email() handler (Cloudflare Email Routing). Only the text is kept, sealed with ENCRYPTION_KEY; attachments
-- are never stored. Old mail is deleted when new mail arrives or the inbox opens (no schedule).
create table if not exists mail_boxes (
  user_id uuid primary key references users(id) on delete cascade,
  handle text not null,
  domain text not null,
  prefs jsonb not null default '{}',
  changed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
-- One name across both domains, so ava@ on one is never someone else's ava@ on the other.
create unique index if not exists mail_boxes_handle on mail_boxes (handle);
-- A changed address still reaches its owner for 30 days, and nobody else can take it meanwhile.
create table if not exists mail_old (
  handle text primary key,
  user_id uuid not null references users(id) on delete cascade,
  until timestamptz not null
);
-- The person's own addresses. Only these, signed by their domain, can ask Niko to do things by email.
create table if not exists mail_own (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  address text not null,
  verified_at timestamptz,
  code_hash text,
  code_expires timestamptz,
  tries integer not null default 0,
  created_at timestamptz not null default now()
);
create unique index if not exists mail_own_address on mail_own (user_id, address);
-- People the person deals with: added when Niko sends to them for the person, or when the person says a sender is safe.
create table if not exists mail_contacts (
  user_id uuid not null references users(id) on delete cascade,
  address text not null,
  blocked boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, address)
);
create table if not exists mail_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  folder text not null,
  trust text not null,
  from_addr text not null,
  to_addr text not null,
  -- {fromName, subject, text}, sealed.
  content_enc text not null,
  message_id text,
  in_reply_to text,
  flags jsonb not null default '{}',
  state text not null default 'new',
  created_at timestamptz not null default now()
);
create index if not exists mail_items_user on mail_items (user_id, folder, created_at desc);
create index if not exists mail_items_msgid on mail_items (user_id, message_id);
-- Counts per person per day (Singapore day): sent and received, for the daily send limit and the Settings screen.
create table if not exists mail_daily (
  user_id uuid not null references users(id) on delete cascade,
  day date not null,
  sent integer not null default 0,
  received integer not null default 0,
  primary key (user_id, day)
);
