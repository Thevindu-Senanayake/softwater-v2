-- platform V4: platform-owned technical schemas 'migration' and 'ops' (00-ARCHITECTURE s3, DEV-B12; 07 s3.1 and s7.5).
-- 'migration' is used only by tools/migrate, which connects as softwater_owner with app.scope='ALL' (D-029): the runtime
-- role softwater_app gets NO privileges on it. 'ops' holds the backup-drill marker. None of these tables is tenant data;
-- all are listed in schema/rls-exceptions.txt.

create schema if not exists migration;
create schema if not exists ops;

create table migration.run (
  id                 uuid        primary key,
  started_at         timestamptz not null,
  finished_at        timestamptz,
  mode               text        not null,
  source_fingerprint text        not null,
  orgs               uuid[],
  status             text        not null check (status in ('RUNNING', 'OK', 'FAILED', 'DRY_RUN')),
  notes              text
);

create table migration.id_map (
  source_db    text not null,
  source_table text not null,
  source_id    text not null,
  target_table text not null,
  target_id    text not null,
  primary key (source_db, source_table, source_id)
);

create table migration.checkpoint (
  run_id       uuid not null,
  source_table text not null,
  last_key     text,
  rows_done    bigint,
  primary key (run_id, source_table)
);

create table migration.anomaly (
  id           bigint generated always as identity primary key,
  run_id       uuid,
  severity     text check (severity in ('INFO', 'WARN', 'ERROR')),
  source_table text,
  source_id    text,
  code         text,
  detail       jsonb,
  created_at   timestamptz default now()
);

create table migration.org_state (
  org_id     uuid primary key,
  state      text not null check (state in ('NOT_CUTOVER', 'SHADOW', 'CUTOVER', 'ROLLED_BACK')),
  changed_at timestamptz default now()
);

create table ops.drill_marker (
  marked_at timestamptz primary key default now()
);

-- Only 'ops' is exposed to the runtime role (the drill marker is written by an ops job through the app datasource).
-- The 'migration' schema deliberately receives no call to platform.grant_app.
call platform.grant_app('ops');
