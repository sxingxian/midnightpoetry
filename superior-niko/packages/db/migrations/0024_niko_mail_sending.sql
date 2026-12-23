-- Niko's email, sending (E3): how many emails each sending service has sent today, so Niko mail stops using Resend
-- before the part kept for sign-in and invite mail is touched, and moves on to the next service.
create table if not exists mail_service_daily (
  service text not null,
  day date not null,
  sent integer not null default 0,
  primary key (service, day)
);
