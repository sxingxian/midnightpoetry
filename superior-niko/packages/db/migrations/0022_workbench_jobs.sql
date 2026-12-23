-- Workbench jobs (Smarter Niko S8): a throwaway machine on one of the admin's Workbench services installs free or
-- open-source tools, runs the job the person approved, and returns files. Niko keeps only what's needed to show the
-- job: never the files, the log or the results.
create table if not exists workbench_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  service_id text not null,
  remote_id text not null,
  secret_enc text, -- E2B: the sandbox address's traffic token, sealed
  title text not null,
  status text not null default 'running',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists workbench_jobs_user on workbench_jobs (user_id, created_at desc);
