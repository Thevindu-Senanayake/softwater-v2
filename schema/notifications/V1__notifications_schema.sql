-- Notifications module tables (spec 05 part B, B2). References only schema notifications and platform.
-- RLS is enabled in V2. processed_event has no org_id (consumer idempotency infrastructure) and is listed in schema/rls-exceptions.txt.
create schema if not exists notifications;

-- unique per organisation: v1 task ids are random integers (0..1,000,000,000) generated per process, so a global
-- unique key could collide across tenants (spec 05 D-NOT-05)
create table notifications.task_notification (
  id uuid primary key,
  org_id uuid not null,
  task_id bigint not null,
  task_type text not null check (task_type in ('WATER_BILL','INVOICE','FUND','LOAN','RECOVERY')),
  status text not null check (status in ('PROCESSING','SUCCESS','ERROR')),
  payload jsonb not null,
  error text,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, task_id)
);
create index ix_task_notification_org on notifications.task_notification (org_id, created_at desc, id);

create table notifications.sms_settings (
  org_id uuid not null primary key,
  api_key_enc text,
  sms_mask text,
  agency_receipt boolean not null default false,
  bank_receipt boolean not null default false,
  cash_receipt boolean not null default false,
  complain_create boolean not null default false,
  complain_attend boolean not null default false,
  complain_closed boolean not null default false,
  maintenance_request_create boolean not null default false,
  maintenance_request_attend boolean not null default false,
  maintenance_request_closed boolean not null default false,
  meter_read boolean not null default false,
  updated_at timestamptz not null default now()
);

create table notifications.processed_event (
  consumer text not null,
  event_id uuid not null,
  processed_at timestamptz not null default now(),
  primary key (consumer, event_id)
);

-- payload: rendered message + provider parameters, never API keys
create table notifications.delivery (
  id uuid primary key,
  org_id uuid not null,
  channel text not null check (channel in ('SMS','EMAIL')),
  template text not null,
  recipient text not null,
  payload jsonb not null,
  status text not null default 'PENDING' check (status in ('PENDING','SENT','FAILED','DEAD')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  provider_message_id text,
  source_event_id uuid not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (source_event_id, channel, template, recipient)
);
create index ix_delivery_due on notifications.delivery (next_attempt_at) where status in ('PENDING','FAILED');
create index ix_delivery_org_status on notifications.delivery (org_id, status, created_at desc);
create index ix_delivery_retention on notifications.delivery (created_at) where status = 'SENT';

call platform.grant_app('notifications');
