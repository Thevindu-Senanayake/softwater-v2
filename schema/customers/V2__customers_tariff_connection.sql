-- customers V2: tariffs, connections and connection satellites.
-- Spec: specs/03-customers.md s2.2. No tariff versioning (D-032): unique (org_id, name) as v1 tariff.entity.ts:18.
-- Geography ids (post_office_id ... billing_zone_id) are identity ids, deliberately without FK (cross-schema).

create table customers.tariff (
  id                             uuid          primary key,
  org_id                         uuid          not null,
  name                           text          not null,
  has_penalty                    boolean       not null default false,
  penalty_type                   text          default 'NONE' check (penalty_type in ('PERCENTAGE', 'FIXED_AMOUNT', 'NONE')),
  penalty_credit_limit           numeric(20,2) default 0,
  penalty_percentage             numeric(9,4),
  penalty_amount                 numeric(20,2) default 0,
  penalty_other_charge           numeric(20,2) default 0,
  reconnect_price                numeric(20,2) not null default 0,
  has_red_bill_penalty           boolean       default false,
  red_bill_penalty_condition     text          check (red_bill_penalty_condition in ('NOT_PAID_IN_3_MONTHS', 'NONE')),
  red_bill_penalty_type          text          check (red_bill_penalty_type in ('PERCENTAGE', 'FIXED_AMOUNT', 'NONE')),
  connection_payment             numeric(20,2) not null default 0,
  red_bill_penalty_credit_limit  numeric(20,2) default 0,
  red_bill_penalty_percentage    numeric(9,4),
  red_bill_penalty_amount        numeric(20,2) default 0,
  red_bill_penalty_other_charge  numeric(20,2) default 0,
  created_at                     timestamptz   not null default now(),
  updated_at                     timestamptz   not null default now(),
  deleted_at                     timestamptz,
  created_by                     uuid,
  updated_by                     uuid,
  constraint unique_name_org_id unique (org_id, name)
);

-- v1 columns were int; numeric(20,2) is a lossless widening for rental/charge. from/to are meter units (int, D-015).
create table customers.tariff_rate (
  id          uuid          primary key,
  org_id      uuid          not null,
  tariff_id   uuid          not null references customers.tariff (id),
  from_unit   integer       not null check (from_unit >= 0),
  to_unit     integer       not null check (to_unit >= 0),
  rental      numeric(20,2) not null,
  charge      numeric(20,2) not null,
  created_at  timestamptz   not null default now(),
  updated_at  timestamptz   not null default now(),
  deleted_at  timestamptz,
  created_by  uuid,
  updated_by  uuid
);
create index ix_tariff_rate_tariff on customers.tariff_rate (tariff_id, from_unit) where deleted_at is null;

-- id is the v1 business key "<prefix><n>" (DEV-B06); cus_id is customers.customer.cus_id (no FK, as v1 data allows gaps).
create table customers.connection (
  id                 text        primary key,
  org_id             uuid        not null,
  cus_id             text        not null,
  tariff_id          uuid        not null references customers.tariff (id),
  active_status      text        not null default 'PENDING' check (active_status in ('ACTIVE', 'PENDING', 'DEACTIVATED')),
  mobile_number1     text        default '',
  mobile_number2     text,
  fixed_line_number  text,
  post_office_id     uuid,
  area_id            uuid,
  state_id           uuid,
  street_id          uuid,
  valve_id           uuid,
  gn_division_id     uuid,
  billing_zone_id    uuid,
  house_number       text,
  house_name         text,
  premises_number    integer     not null,
  is_default         boolean     not null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz,
  created_by         uuid        not null,
  updated_by         uuid        not null
);
create index ix_connection_org_cus      on customers.connection (org_id, cus_id);
create index ix_connection_org_premises on customers.connection (org_id, premises_number);
-- keyset for ConnectionQuery.pageBillable (zone filter, status filter, order premises_number asc, id asc)
create index ix_connection_billable     on customers.connection (org_id, billing_zone_id, active_status, premises_number, id);
create index ix_connection_org_tariff   on customers.connection (org_id, tariff_id);
-- GeographyReferenceGuard lookups (identity blocks deleting a referenced geography row)
create index ix_connection_geo_post_office on customers.connection (org_id, post_office_id) where post_office_id is not null;
create index ix_connection_geo_area        on customers.connection (org_id, area_id) where area_id is not null;
create index ix_connection_geo_state       on customers.connection (org_id, state_id) where state_id is not null;
create index ix_connection_geo_street      on customers.connection (org_id, street_id) where street_id is not null;
create index ix_connection_geo_valve       on customers.connection (org_id, valve_id) where valve_id is not null;
create index ix_connection_geo_gn          on customers.connection (org_id, gn_division_id) where gn_division_id is not null;

alter table customers.committee_member
  add constraint fk_committee_connection foreign key (connection_id) references customers.connection (id);

-- Replaces the v1 triggers onCreateConnection / onUpdateConnection (written by ConnectionAuditListener).
create table customers.connection_log (
  id                 uuid        primary key,
  org_id             uuid        not null,
  connection_id      text        not null,
  status             text        not null check (status in ('created', 'edited')),
  mobile_number1     text,
  mobile_number2     text,
  fixed_line_number  text,
  cus_id             text,
  active_status      text,
  post_office_id     uuid,
  area_id            uuid,
  state_id           uuid,
  street_id          uuid,
  house_number       text,
  house_name         text,
  valve_id           uuid,
  gn_division_id     uuid,
  billing_zone_id    uuid,
  premises_number    integer,
  is_default         boolean,
  created_by         uuid,
  created_at         timestamptz not null default now()
);
create index ix_connection_log_conn on customers.connection_log (connection_id, created_at desc);

create table customers.beneficiary (
  id             uuid        primary key,
  org_id         uuid        not null,
  connection_id  text        not null references customers.connection (id),
  name           text        not null,
  relationship   text        not null check (relationship in (
                   'husband', 'wife', 'father', 'mother', 'son', 'daughter', 'brother', 'sister',
                   'grandfather', 'grandmother', 'fatherInLaw', 'motherInLaw', 'other')),
  nic_number     text,
  contact_number text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  created_by     uuid,
  updated_by     uuid
);
create index ix_beneficiary_connection on customers.beneficiary (connection_id) where deleted_at is null;

create table customers.connection_document (
  id              uuid        primary key,
  org_id          uuid        not null,
  connection_id   text        not null references customers.connection (id),
  path            text        not null,
  uploaded_by_id  uuid        not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  created_by      uuid,
  updated_by      uuid
);
create index ix_connection_document_connection on customers.connection_document (connection_id) where deleted_at is null;

create table customers.connection_document_log (
  id              uuid        primary key,
  org_id          uuid        not null,
  connection_id   text        not null references customers.connection (id),
  path            text        not null,
  uploaded_by_id  uuid        not null,
  created_by      uuid        not null,
  status          text        not null check (status in ('CREATED', 'DELETED')),
  created_at      timestamptz not null default now()
);

create table customers.customer_serving_log (
  id               uuid        primary key,
  org_id           uuid        not null,
  connection_id    text        not null references customers.connection (id),
  final_action     text        check (final_action in ('INQUIRY', 'COMPLAINT')),
  member_name      boolean,
  nic_brc_number   boolean,
  member_id_number boolean,
  premises_number  boolean,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz,
  created_by       uuid        not null,
  updated_by       uuid
);

call platform.grant_app('customers');
