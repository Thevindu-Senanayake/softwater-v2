-- customers V3: water meters, connected meters, meter readings (integer, D-015), reading rate rows, reconnect fees.
-- Spec: specs/03-customers.md s2.3. v1 evidence: connection-service/src/common/schema/meter-reading.entity.ts:30-31.

create table customers.water_meter (
  id             uuid        primary key,
  org_id         uuid        not null,
  serial_number  text        not null,
  status         text        not null check (status in ('ACTIVE', 'UNINSTALLED')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  created_by     uuid        not null,
  updated_by     uuid
);

create table customers.connected_meter (
  id              uuid        primary key,
  org_id          uuid        not null,
  connection_id   text        not null references customers.connection (id),
  water_meter_id  uuid        not null references customers.water_meter (id),
  is_active       boolean     not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  created_by      uuid        not null,
  updated_by      uuid
);
-- v1 July-2026 index
create index idx_connected_meter_connection_active on customers.connected_meter (connection_id, is_active);
-- v2 invariant: at most one active meter per connection
create unique index ux_connected_meter_one_active on customers.connected_meter (connection_id) where is_active;

-- id is supplied by the mobile app (idempotency). Never soft-deleted, hence no deleted_at.
create table customers.meter_reading (
  id                 uuid        primary key,
  org_id             uuid        not null,
  connected_meter_id uuid        not null references customers.connected_meter (id),
  connection_id      text        not null references customers.connection (id),
  is_estimated       boolean     not null,
  value              integer     not null check (value >= 0),
  is_initial         boolean     not null default false,
  created_by         uuid        not null,
  reference_id       text,
  reversed_by        uuid,
  reversed_at        timestamptz,
  reverse_remark     text,
  status             text        not null default 'READ' check (status in (
                       'REPLACED', 'READ', 'REPAIRED', 'INSTALLED', 'UNINSTALLED', 'REINSTALLED', 'MIGRATED', 'REVERSED')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  updated_by         uuid
);
-- v1 July-2026 indexes
create index idx_meter_reading_meter_created on customers.meter_reading (connected_meter_id, created_at desc, status);
create index idx_meter_reading_reference     on customers.meter_reading (reference_id, org_id);
-- v2: ReadingQuery.latestByConnection (LATERAL)
create index ix_meter_reading_conn_latest    on customers.meter_reading (connection_id, created_at desc, id desc) where status <> 'REVERSED';

create table customers.meter_reading_rate (
  id                uuid          primary key,
  org_id            uuid          not null,
  meter_reading_id  uuid          not null references customers.meter_reading (id),
  amount            numeric(20,2) not null,
  difference        integer       not null,
  from_unit         integer       not null,
  to_unit           integer       not null,
  charge            numeric(20,2) not null,
  type              text          not null default 'CONSUMPTION' check (type in ('FIXED_RENTAL', 'CONSUMPTION')),
  created_at        timestamptz   not null default now()
);
create index ix_mrr_reading on customers.meter_reading_rate (meter_reading_id);

-- Reconnect fee. prior_status (v2) is the status before ChargePlanPosting.markPosted, restored by unpostByBills.
-- bill_run_id replaces v1 bill_task_id (holds MarkPostedCommand.runId = billing.bill_run.id; v1 billTaskId is a uuid copied unchanged, D-063).
create table customers.connection_reconnect (
  id                  uuid          primary key,
  org_id              uuid          not null,
  code                text          not null,
  amount              numeric(20,2) not null,
  connection_id       text          not null references customers.connection (id),
  status              text          not null default 'SCHEDULE' check (status in ('SCHEDULE', 'POSTED', 'CANCELED')),
  prior_status        text          check (prior_status in ('SCHEDULE', 'CANCELED')),
  posted_at           timestamptz,
  reposted_at         timestamptz,
  bill_id             uuid,
  bill_run_id         uuid,
  transaction_status  text          not null default 'SUCCESS' check (transaction_status in ('SUCCESS', 'REVERSED')),
  reversed_by         uuid,
  reversed_at         timestamptz,
  reverse_remark      text,
  created_at          timestamptz   not null default now(),
  updated_at          timestamptz   not null default now(),
  deleted_at          timestamptz,
  created_by          uuid,
  updated_by          uuid
);
-- v1 index bill_optimizing_index
create index bill_optimizing_index on customers.connection_reconnect (org_id, connection_id, status);
create index ix_reconnect_bill on customers.connection_reconnect (org_id, bill_id) where bill_id is not null;

call platform.grant_app('customers');
