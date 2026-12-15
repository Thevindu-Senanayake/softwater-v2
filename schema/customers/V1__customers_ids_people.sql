-- customers V1: id stores and people (customer, agent, employee, supplier, committee member).
-- Spec: specs/03-customers.md s2.1. Audit columns on tables marked [A] in the spec are written out in full:
-- created_at, updated_at, deleted_at (v1 WithCreatedUpdatedDeletedDateWrapper), created_by, updated_by.
-- RLS is enabled in V5 only through platform.enable_tenant_rls. No reference to any other module schema.

create schema if not exists customers;

-- v1 customer_id_store: one row per org, prefix globally unique.
create table customers.customer_id_store (
  id          uuid        primary key,
  org_id      uuid        not null unique,
  prefix      text        not null unique,
  next_id     bigint      not null check (next_id >= 1),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  created_by  uuid,
  updated_by  uuid
);

-- v1 connection_id_store.
create table customers.connection_id_store (
  id          uuid        primary key,
  org_id      uuid        not null unique,
  prefix      text        not null unique,
  next_id     bigint      not null check (next_id >= 1),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  created_by  uuid,
  updated_by  uuid
);

-- v1 connection_common_id_store + auth_service_id_store. FUND_VOUCHER, CREDIT_INVOICE_ID and
-- METER_READING_AND_BALANCE_MIGRATOR codes are allocated by billing via ledger ReferenceSequenceApi (D-049). v1 had the (org, type) unique commented out; v2 enforces it.
create table customers.common_id_store (
  id          uuid        primary key,
  org_id      uuid        not null,
  type        text        not null check (type in (
                'LOAN_ID', 'CONNECTION_PAYMENT_ID', 'FUND_CATEGORY_ID', 'FUND_ID',
                'CONCESSION_ID', 'RECOVERY_CODE', 'CONNECTION_PAYMENT_CODE', 'RECONNECT_CONNECTION',
                'SUPPLIER_ID', 'AGENT_ID', 'AGENT_SUBSCRIPTION_CODE')),
  prefix      text        not null,
  next_id     bigint      not null check (next_id >= 1),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint ux_common_id_store_org_type unique (org_id, type)
);

-- v1 customer (auth-user-service) without the user columns; user_id is identity.app_user.id (no FK across schemas).
create table customers.customer (
  id                uuid        primary key,
  org_id            uuid        not null,
  user_id           uuid        not null unique,
  cus_id            text        not null unique,
  salutation        text        not null check (salutation in ('mr', 'mrs', 'miss', 'rev', 'none')),
  name              text        not null,
  surname           text        default '',
  nic               text,
  new_nic           text,
  telephone_number  text,
  nic_front         text,
  nic_rear          text,
  profile_picture   text,
  signature         text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz,
  created_by        uuid,
  updated_by        uuid
);
create index ix_customer_org_nic    on customers.customer (org_id, nic) where deleted_at is null;
create index ix_customer_org_newnic on customers.customer (org_id, new_nic);

-- v1 customer_log: audit of customer edits.
create table customers.customer_log (
  id               uuid        primary key,
  org_id           uuid        not null,
  customer_id      uuid        references customers.customer (id),
  created_by       uuid,
  created_at       timestamptz not null default now(),
  name             text,
  surname          text,
  email            text,
  mobile_number1   text,
  mobile_number2   text,
  mobile_number3   text,
  fixed_line_number text,
  address          text,
  salutation       text,
  nic              text,
  status           text        not null default 'created' check (status in ('created', 'edited')),
  nic_front        text        check (nic_front in ('ADDED', 'UPDATED', 'REMOVED')),
  nic_rear         text        check (nic_rear in ('ADDED', 'UPDATED', 'REMOVED')),
  profile_picture  text        check (profile_picture in ('ADDED', 'UPDATED', 'REMOVED')),
  signature        text        check (signature in ('ADDED', 'UPDATED', 'REMOVED'))
);
create index ix_customer_log_customer on customers.customer_log (customer_id, created_at desc);

create table customers.agent (
  user_id                  uuid          primary key,
  org_id                   uuid          not null,
  agent_code               text          not null,
  agent_subscription_code  text          not null,
  service_charge           numeric(20,2) not null default 0,
  br_number                text,
  nic                      text,
  owner_name               text,
  status                   text          check (status in ('ACTIVE', 'DEACTIVATED')),
  commission               numeric(20,2) not null,
  credit_limit             numeric(20,2) not null,
  created_at               timestamptz   not null default now(),
  updated_at               timestamptz   not null default now(),
  deleted_at               timestamptz,
  created_by               uuid,
  updated_by               uuid,
  constraint ux_agent_org_code unique (org_id, agent_code)
);

create table customers.employee (
  user_id              uuid        primary key,
  org_id               uuid        not null,
  job_title            text        not null check (job_title in (
                         'MANAGER', 'ACCOUNTS_CLERK', 'CASHIER', 'TECHNICAL_ASSISTANT', 'MAINTENANCE_STAFF',
                         'PUMP_OPERATOR', 'METER_READER', 'ELECTRICIAN', 'OTHER')),
  nic                  text        not null,
  sur_name             text        not null,
  dob                  date,
  date_of_appointment  timestamptz not null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  deleted_at           timestamptz,
  created_by           uuid,
  updated_by           uuid
);

create table customers.supplier (
  user_id       uuid        primary key,
  org_id        uuid        not null,
  account_code  text        not null,
  salutation    text        not null,
  postal_code   text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  created_by    uuid,
  updated_by    uuid,
  constraint ux_supplier_org_account unique (org_id, account_code)
);

-- connection_id foreign key is added in V2 (connection is created there).
-- COMMITTEE_MEMBER_ALREADY_EXISTS (same org + nic + position) is enforced in the service, as in v1.
create table customers.committee_member (
  id                        uuid        primary key,
  org_id                    uuid        not null,
  salutation                text        not null,
  sur_name                  text        not null,
  name                      text        not null,
  nic                       text        not null,
  address                   text        not null,
  mobile_number1            text,
  mobile_number2            text,
  fixed_line_number         text,
  email                     text        not null,
  connection_id             text,
  date_of_general_assembly  date,
  position                  text        not null check (position in (
                              'HON_CHAIRMAN', 'HON_SECRETARY', 'HON_TREASURER', 'HON_VICE_CHAIRMAN',
                              'HON_VICE_SECRETARY', 'HON_VICE_TREASURER', 'HON_EXECUTIVE_MEMBER')),
  duty                      text        not null check (duty in (
                              'INHERENT_DUTIES', 'DEVELOPMENT_NEW_CONNECTION', 'BILLS_AND_ALL_REVENUE',
                              'VOUCHERS_AND_ALL_PAYMENTS', 'COMPLAINTS_AND_MAINTENANCE',
                              'WELFARE_AND_EMPLOYEE_AFFAIRS', 'PURCHASING', 'CORPORATE_AFFAIRS',
                              'PRODUCTION_AND_DISTRIBUTION', 'OTHER')),
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  deleted_at                timestamptz,
  created_by                uuid        not null,
  updated_by                uuid
);
create index ix_committee_org_nic on customers.committee_member (org_id, nic, position) where deleted_at is null;

call platform.grant_app('customers');
