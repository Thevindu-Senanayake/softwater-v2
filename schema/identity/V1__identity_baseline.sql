-- identity V1: users, roles, organisations, packages, bill print config, geography, complaint reference tables
-- (spec 01 s3.2). Runs as softwater_owner after platform V1..V4. References only schema identity and platform
-- (single allowed cross-schema FK: identity.role_permission.permission -> platform.permission(name), D-006/DEV-B11).
-- Tables without org_id, or with a nullable org_id, are listed in schema/rls-exceptions.txt.

create schema if not exists identity;

-- ---------------------------------------------------------------------------------------------------------------
-- packages (global, read-only for the runtime role except insert/update by admin tooling)
-- ---------------------------------------------------------------------------------------------------------------
create table identity.package (
  id                  integer generated always as identity primary key,
  name                text          not null,
  color               text          not null,
  type                text          not null check (type in ('PREPAID', 'POSTPAID')),
  min_number_of_users integer       not null,
  max_number_of_users integer       not null,
  rental              numeric(20,2) not null,
  created_at          timestamptz   not null default now(),
  updated_at          timestamptz   not null default now(),
  deleted_at          timestamptz
);

-- v1 org-id-store (prefix 'ORG', nextId): code = 'ORG' || nextval. Migration sets the sequence with setval.
create sequence identity.org_code_seq start 1;

-- ---------------------------------------------------------------------------------------------------------------
-- organisations. The tenant key is the primary key itself (there is no org_id column), so the standard
-- enable_tenant_rls helper does not apply: hand-written policy, listed in rls-exceptions.txt. Only platform scope may
-- insert or update (OrgService, AuthService and the resolvers run in platform scope, 01 s4.3 item 5).
-- ---------------------------------------------------------------------------------------------------------------
create table identity.org (
  id                                       uuid        primary key,
  code                                     text        not null unique check (code ~ '^ORG[0-9]+$'),
  name                                     text        not null,
  name_sinhala                             text        not null,
  sms_name                                 text        not null default '',
  address                                  text        not null,
  address_sinhala                          text        not null,
  postal_code                              text        not null,
  telephone_number                         text        not null,
  mobile_number                            text        not null,
  authorized_officer_type                  text        not null,
  authorized_officer_name                  text        not null,
  authorized_officer_nic                   text        not null,
  registration_number_of_department_br     text        not null default '',
  divisional_secretariat                   text        not null default '',
  account_id                               text        not null default '',
  package_id                               integer     references identity.package (id),
  created_by                               text        not null default '',
  require_mobile_number_in_connection_form boolean,
  require_nic_customer_form                boolean,
  must_charge_for_new_connections          boolean     not null default true,
  enable_migration                         boolean     not null default false,
  require_address                          boolean     not null default true,
  payment_status                           text        check (payment_status in ('INVOICE_ISSUED', 'UNDER_THE_WARNING', 'PAYMENT_EXPIRED')),
  special_notice                           text,
  note_expired_date                        timestamptz,
  created_at                               timestamptz not null default now(),
  updated_at                               timestamptz not null default now(),
  deleted_at                               timestamptz
);
create index org_name_idx on identity.org (lower(name));
alter table identity.org enable row level security;
alter table identity.org force row level security;
create policy tenant_isolation on identity.org
  using (id = platform.current_org() or platform.is_platform_scope())
  with check (platform.is_platform_scope());

-- ---------------------------------------------------------------------------------------------------------------
-- roles and permissions (v1 user_role with 65 boolean columns, normalised)
-- ---------------------------------------------------------------------------------------------------------------
create table identity.role (
  id         uuid        primary key,
  org_id     uuid        not null references identity.org (id),
  name       text        not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index role_org_idx on identity.role (org_id) where deleted_at is null;
call platform.enable_tenant_rls('identity.role');

create table identity.role_permission (
  role_id    uuid not null references identity.role (id) on delete cascade,
  org_id     uuid not null,
  permission text not null references platform.permission (name),
  primary key (role_id, permission)
);
create index role_permission_org_idx on identity.role_permission (org_id);
call platform.enable_tenant_rls('identity.role_permission');

-- ---------------------------------------------------------------------------------------------------------------
-- users. org_id is NULL for ADMIN and OBSERVER (v1: '' / undefined). The nullable column means the table is listed in
-- rls-exceptions.txt for the "org_id not null" rule, but it still uses the standard policy: rows with a null org_id
-- are visible and writable in platform scope only.
-- ---------------------------------------------------------------------------------------------------------------
create table identity.app_user (
  id                uuid        primary key,
  org_id            uuid        references identity.org (id),
  firebase_uid      text,
  name              text        not null,
  email             text        not null default '',
  mobile_number1    text,
  mobile_number2    text,
  mobile_number3    text,
  fixed_line_number text,
  address           text,
  is_reader         boolean     not null default false,
  role              text        not null check (role in ('USER', 'ADMIN', 'AGENT', 'OBSERVER')),
  role_id           uuid        references identity.role (id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz
);
create unique index app_user_firebase_uid_uq
  on identity.app_user (coalesce(org_id, '00000000-0000-0000-0000-000000000000'::uuid), firebase_uid)
  where firebase_uid is not null and deleted_at is null;
create index app_user_org_role_idx on identity.app_user (org_id, role) where deleted_at is null;
create index app_user_email_idx on identity.app_user (org_id, lower(email)) where deleted_at is null;
create index app_user_role_idx on identity.app_user (role_id);
call platform.enable_tenant_rls('identity.app_user');

-- ---------------------------------------------------------------------------------------------------------------
-- bill print configuration (v1 table bill_print with 141 embedded BillParam columns, unpivoted)
-- ---------------------------------------------------------------------------------------------------------------
create table identity.bill_print_field (
  name       text     primary key,
  sort_order smallint not null unique
);

create table identity.bill_print_config (
  id         uuid             primary key,
  org_id     uuid             not null unique references identity.org (id),
  width      integer          not null default 297,
  height     integer          not null default 210,
  font_size  double precision not null default 14,
  created_at timestamptz      not null default now(),
  updated_at timestamptz      not null default now(),
  deleted_at timestamptz
);
call platform.enable_tenant_rls('identity.bill_print_config');

create table identity.bill_print_param (
  config_id uuid             not null references identity.bill_print_config (id) on delete cascade,
  org_id    uuid             not null,
  name      text             not null references identity.bill_print_field (name),
  x         double precision not null default 0,
  y         double precision not null default 0,
  enabled   boolean          not null default false,
  primary key (config_id, name)
);
create index bill_print_param_org_idx on identity.bill_print_param (org_id);
call platform.enable_tenant_rls('identity.bill_print_param');

-- ---------------------------------------------------------------------------------------------------------------
-- geography. v1 "state" is the village level: post office -> area -> state(village) -> street
-- ---------------------------------------------------------------------------------------------------------------
create table identity.post_office (
  id         uuid        primary key,
  org_id     uuid        not null references identity.org (id),
  name       text        not null,
  code       text        not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create table identity.area (
  id             uuid        primary key,
  org_id         uuid        not null references identity.org (id),
  name           text        not null,
  post_office_id uuid        references identity.post_office (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz
);
create table identity.state (
  id         uuid        primary key,
  org_id     uuid        not null references identity.org (id),
  name       text        not null,
  area_id    uuid        references identity.area (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create table identity.street (
  id         uuid        primary key,
  org_id     uuid        not null references identity.org (id),
  name       text        not null,
  state_id   uuid        references identity.state (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create table identity.gn_division (
  id              uuid         primary key,
  org_id          uuid         not null references identity.org (id),
  name            text         not null,
  division_number text         not null,
  description     varchar(500) not null,
  created_at      timestamptz  not null default now(),
  updated_at      timestamptz  not null default now(),
  deleted_at      timestamptz
);
create table identity.billing_zone (
  id          uuid         primary key,
  org_id      uuid         not null references identity.org (id),
  name        text         not null,
  description varchar(500) not null,
  created_at  timestamptz  not null default now(),
  updated_at  timestamptz  not null default now(),
  deleted_at  timestamptz
);
create table identity.valve (
  id          uuid         primary key,
  org_id      uuid         not null references identity.org (id),
  name        text         not null,
  description varchar(500) not null,
  created_at  timestamptz  not null default now(),
  updated_at  timestamptz  not null default now(),
  deleted_at  timestamptz
);
create index post_office_org_idx  on identity.post_office (org_id) where deleted_at is null;
create index area_org_po_idx      on identity.area (org_id, post_office_id) where deleted_at is null;
create index state_org_area_idx   on identity.state (org_id, area_id) where deleted_at is null;
create index street_org_state_idx on identity.street (org_id, state_id) where deleted_at is null;
create index gn_division_org_idx  on identity.gn_division (org_id) where deleted_at is null;
create index billing_zone_org_idx on identity.billing_zone (org_id) where deleted_at is null;
create index valve_org_idx        on identity.valve (org_id) where deleted_at is null;
call platform.enable_tenant_rls('identity.post_office');
call platform.enable_tenant_rls('identity.area');
call platform.enable_tenant_rls('identity.state');
call platform.enable_tenant_rls('identity.street');
call platform.enable_tenant_rls('identity.gn_division');
call platform.enable_tenant_rls('identity.billing_zone');
call platform.enable_tenant_rls('identity.valve');

-- ---------------------------------------------------------------------------------------------------------------
-- global complaint reference data (no org_id, no RLS; read-only for the runtime role). v1 complaint_category.id is an
-- integer (increment, complaint-category.entity.ts); kept as integer (D-069).
-- ---------------------------------------------------------------------------------------------------------------
create table identity.complaint_category (
  id   integer primary key,
  name text    not null
);
create table identity.complaint_solution (
  id   uuid primary key,
  name text not null
);
create table identity.complaint_work_order_action (
  id   uuid primary key,
  name text not null
);

-- ---------------------------------------------------------------------------------------------------------------
-- privileges
-- ---------------------------------------------------------------------------------------------------------------
call platform.grant_app('identity');
call platform.restrict_app('identity.package', 'NO_DELETE');
call platform.restrict_app('identity.bill_print_field', 'READ_ONLY');
call platform.restrict_app('identity.complaint_category', 'READ_ONLY');
call platform.restrict_app('identity.complaint_solution', 'READ_ONLY');
call platform.restrict_app('identity.complaint_work_order_action', 'READ_ONLY');
