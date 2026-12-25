-- Superior Niko: pictures for reading sxingxian.com's stories aloud. The admin has them made, checks them and approves
-- the whole set; people only ever see an approved set, and only while the story still reads as it did then (words_hash
-- is a hash of its words; the words themselves aren't kept). A picture made again gets a new id. Only adds tables.
create table if not exists story_sets (
  story_id text primary key,
  title text not null,
  words_hash text not null,
  approved_at timestamptz,
  -- Set when someone opens the story and its words no longer match, so the admin's list can say so.
  changed boolean not null default false
);
create table if not exists story_pictures (
  id uuid primary key default gen_random_uuid(),
  story_id text not null references story_sets(story_id) on delete cascade,
  -- The line of the story it appears at.
  at_line integer not null,
  shows text not null,
  -- Both empty until it has been made.
  type text,
  data bytea
);
create index if not exists story_pictures_story on story_pictures (story_id, at_line);
