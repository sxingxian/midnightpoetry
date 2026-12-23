-- Learning while away (L1): when someone last used Niko (the app's own use, answers and Telegram replies, never
-- background checks), so Niko studies only while nobody uses the account; and how much of Workers AI's free daily
-- allowance answers and studying have used, across everyone, so studying keeps to its share.
alter table users add column if not exists active_at timestamptz;

create table if not exists ai_day (
  day date not null,
  who text not null,
  neurons double precision not null default 0,
  calls integer not null default 0,
  primary key (day, who)
);
