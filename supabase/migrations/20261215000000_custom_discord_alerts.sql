-- Discord alert for each new custom request, so a manager tells the creator.
-- The team reacts ✅ on the alert once she's been told; until then a
-- follow-up is posted every 12 hours (checked by the 15-minute cron).
-- Server-only: written and read with the service-role client.

create table custom_discord_alerts (
  custom_id uuid primary key references outstanding_customs(id) on delete cascade,
  message_id text not null,
  channel_id text,
  posted_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  last_reminder_at timestamptz,
  last_reminder_message_id text,
  reminder_count int not null default 0
);
create index custom_discord_alerts_open_idx on custom_discord_alerts(posted_at) where acknowledged_at is null;

alter table custom_discord_alerts enable row level security;
create policy "staff read" on custom_discord_alerts for select using (public.is_staff());
