-- Tools from MCP servers (Smarter Niko S7). A server the admin offers (owner_id null) or a person's own (when the admin
-- allows it). Remote servers over Streamable HTTP only; the key is sealed with ENCRYPTION_KEY and never sent to a
-- device. Each tool keeps a fingerprint of its name, description and inputs: a tool that changes is switched off.
create table if not exists mcp_servers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references users(id) on delete cascade,
  name text not null,
  url text not null,
  auth text not null default 'none',
  header_name text not null default 'Authorization',
  key_enc text,
  protocol text not null default '',
  tools jsonb not null default '[]',
  offer text not null default 'nobody',
  chosen jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mcp_servers_owner on mcp_servers (owner_id);
-- Approvals that were used, so an OK for a tool that changes things works once.
create table if not exists mcp_done (
  hash text primary key,
  at timestamptz not null default now()
);
