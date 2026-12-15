-- platform V1: shared-kernel baseline (spec 01 s3.1). Runs as softwater_owner. Prerequisite: roles softwater_owner and
-- softwater_app exist (docker/postgres/init/01-roles.sql locally, ops runbook in production). Names are normative
-- (06-contracts s6.3). Every other module calls these helpers; hand-written policies are forbidden outside
-- schema/rls-exceptions.txt.

create schema if not exists platform;
create schema if not exists outbox;

-- ---------------------------------------------------------------------------------------------------------------
-- 1. tenant helpers
-- ---------------------------------------------------------------------------------------------------------------
-- An unset or empty app.org_id yields NULL (never an error), so a request without tenant context sees zero rows.
create function platform.current_org() returns uuid
  language sql stable
as $$ select nullif(current_setting('app.org_id', true), '')::uuid $$;

create function platform.is_platform_scope() returns boolean
  language sql stable
as $$ select coalesce(current_setting('app.scope', true), '') = 'ALL' $$;

-- immutability trigger function (append-only tables)
create function platform.forbid_change() returns trigger
  language plpgsql
as $$
begin
  raise exception '% on % is not allowed (append-only table)', tg_op, tg_table_name
    using errcode = '42501';
end
$$;

-- Registry of privilege restrictions that platform.grant_app re-applies on every call, because grant_app re-grants
-- insert/update/delete on every table of a schema (table modes: APPEND_ONLY, NO_DELETE, READ_ONLY).
create table platform.app_restriction (
  schema_name text not null,
  table_name  text not null,
  mode        text not null check (mode in ('APPEND_ONLY', 'NO_DELETE', 'READ_ONLY')),
  primary key (schema_name, table_name)
);

-- ---------------------------------------------------------------------------------------------------------------
-- 2. procedures
-- ---------------------------------------------------------------------------------------------------------------
-- Enables and forces RLS on a table that has a column org_id and installs the single standard policy.
create procedure platform.enable_tenant_rls(p_table regclass)
  language plpgsql
as $$
declare
  v_name text;
begin
  select format('%I.%I', n.nspname, c.relname) into v_name
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where c.oid = p_table;
  if not exists (select 1 from pg_attribute
                  where attrelid = p_table and attname = 'org_id' and attnum > 0 and not attisdropped) then
    raise exception 'platform.enable_tenant_rls: table % has no org_id column', v_name;
  end if;
  execute format('alter table %s enable row level security', v_name);
  execute format('alter table %s force row level security', v_name);
  execute format('drop policy if exists tenant_isolation on %s', v_name);
  execute format($f$create policy tenant_isolation on %s
                      using (org_id = platform.current_org() or platform.is_platform_scope())
                      with check (org_id = platform.current_org() or platform.is_platform_scope())$f$, v_name);
end
$$;

-- Registers a restriction for the runtime role and applies it immediately.
create procedure platform.restrict_app(p_table regclass, p_mode text)
  language plpgsql
as $$
declare
  v_schema text;
  v_table  text;
begin
  if p_mode not in ('APPEND_ONLY', 'NO_DELETE', 'READ_ONLY') then
    raise exception 'platform.restrict_app: unknown mode %', p_mode;
  end if;
  select n.nspname, c.relname into v_schema, v_table
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where c.oid = p_table;
  insert into platform.app_restriction(schema_name, table_name, mode) values (v_schema, v_table, p_mode)
  on conflict (schema_name, table_name) do update set mode = excluded.mode;
  if p_mode = 'APPEND_ONLY' then
    execute format('revoke update, delete, truncate on table %I.%I from softwater_app', v_schema, v_table);
  elsif p_mode = 'NO_DELETE' then
    execute format('revoke delete, truncate on table %I.%I from softwater_app', v_schema, v_table);
  else
    execute format('revoke insert, update, delete, truncate on table %I.%I from softwater_app', v_schema, v_table);
  end if;
end
$$;

-- Grants the runtime role access to a module schema and re-applies registered restrictions. Tables that carry a
-- platform.forbid_change() trigger are treated as APPEND_ONLY automatically. The Flyway history table is never
-- exposed to the runtime role.
create procedure platform.grant_app(p_schema text)
  language plpgsql
as $$
declare
  r record;
begin
  if not exists (select 1 from pg_roles where rolname = 'softwater_app') then
    raise exception 'role softwater_app does not exist; run docker/postgres/init/01-roles.sql (ops runbook in production)';
  end if;
  execute format('grant usage on schema %I to softwater_app', p_schema);
  execute format('grant select, insert, update, delete on all tables in schema %I to softwater_app', p_schema);
  execute format('grant usage, select on all sequences in schema %I to softwater_app', p_schema);
  execute format('alter default privileges in schema %I grant select, insert, update, delete on tables to softwater_app', p_schema);
  execute format('alter default privileges in schema %I grant usage, select on sequences to softwater_app', p_schema);

  if to_regclass(format('%I.flyway_schema_history', p_schema)) is not null then
    execute format('revoke all on table %I.flyway_schema_history from softwater_app', p_schema);
  end if;

  for r in
    select ar.schema_name, ar.table_name, ar.mode
      from platform.app_restriction ar
     where ar.schema_name = p_schema
    union
    select n.nspname, c.relname, 'APPEND_ONLY'
      from pg_trigger t
      join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = p_schema
       and not t.tgisinternal
       and t.tgfoid = 'platform.forbid_change()'::regprocedure
  loop
    if to_regclass(format('%I.%I', r.schema_name, r.table_name)) is null then
      continue;
    end if;
    if r.mode = 'APPEND_ONLY' then
      execute format('revoke update, delete, truncate on table %I.%I from softwater_app', r.schema_name, r.table_name);
    elsif r.mode = 'NO_DELETE' then
      execute format('revoke delete, truncate on table %I.%I from softwater_app', r.schema_name, r.table_name);
    else
      execute format('revoke insert, update, delete, truncate on table %I.%I from softwater_app', r.schema_name, r.table_name);
    end if;
  end loop;
end
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. permission lookup (kept in sync with platform.api.security.Permission by PermissionSyncTest; 65 rows)
-- ---------------------------------------------------------------------------------------------------------------
create table platform.permission (
  name text primary key
);
insert into platform.permission(name) values
  ('CONCESSION_APPROVE'), ('CONCESSION_FULL'), ('CONCESSION_READ'),
  ('OPERATOR_LEDGER_ENTRY_FULL'), ('OPERATOR_LEDGER_ENTRY_READ'), ('OPERATOR_LEDGER_ENTRY_APPROVE'),
  ('CUSTOMER_FULL'), ('CUSTOMER_READ'), ('USER_FULL'), ('USER_READ'), ('EMPLOYEE_FULL'), ('EMPLOYEE_READ'),
  ('COMMITTEE_MEMBER_FULL'), ('COMMITTEE_MEMBER_READ'), ('RECOVERY_FULL'), ('RECOVERY_READ'),
  ('COMPLAINT_FULL'), ('COMPLAINT_READ'), ('SUPPLIER_FULL'), ('SUPPLIER_READ'), ('CONNECTION_FULL'), ('CONNECTION_READ'),
  ('CHANGE_OWN_PASSWORD'), ('CHANGE_OTHER_USER_PASSWORD'), ('ROLE_FULL'), ('ROLE_READ'), ('META_FULL'), ('META_READ'),
  ('EXPENSE_FULL'), ('EXPENSE_READ'), ('LEDGER_FULL'), ('LEDGER_READ'), ('PRODUCT_FULL'), ('PRODUCT_READ'),
  ('CASH_ACCOUNT_FULL'), ('CASH_ACCOUNT_READ'), ('GRN_RETURN_FULL'), ('GRN_RETURN_READ'), ('GRN_FULL'), ('GRN_READ'),
  ('PO_TO_GRN'), ('FUND_FULL'), ('FUND_READ'), ('LOAN_FULL'), ('LOAN_READ'), ('INVOICE_FULL'), ('INVOICE_READ'),
  ('PO_FULL'), ('PO_READ'), ('BILL_READ'), ('BILL_FULL'), ('TARIFF_FULL'), ('TARIFF_READ'), ('AGENT_FULL'), ('AGENT_READ'),
  ('CONNECTION_RECEIPT_FULL'), ('GIN_FULL'), ('GIN_READ'), ('P_AND_L_READ'), ('CHART_OF_ACCOUNT'), ('READ_ERROR_STACK'),
  ('BILL_DISCOUNT_FULL'), ('BILL_DISCOUNT_READ'), ('RECEIPT_REVERSAL_AFTER_POSTED'), ('VOUCHER_REVERSAL');

-- ---------------------------------------------------------------------------------------------------------------
-- 4. idempotency (spec 01 s4.9). org_id is the tenant; requests with no tenant (ADMIN-level calls such as
--    POST /v1/orgs and POST /v1/observers) use the sentinel org 00000000-0000-0000-0000-000000000000 and run in
--    platform scope.
-- ---------------------------------------------------------------------------------------------------------------
create table platform.idempotency_key (
  org_id          uuid        not null,
  key             text        not null,
  request_hash    text        not null,
  status          text        not null check (status in ('IN_PROGRESS', 'COMPLETED')),
  response_status integer,
  response_body   jsonb,
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null,
  primary key (org_id, key)
);
create index idempotency_key_expires_idx on platform.idempotency_key (expires_at);
call platform.enable_tenant_rls('platform.idempotency_key');

-- ---------------------------------------------------------------------------------------------------------------
-- 5. audit log (append-only). org_id is nullable (login failures, platform actions); the table is listed in
--    schema/rls-exceptions.txt because its policy allows org_id IS NULL on insert. INSERT ... RETURNING must not be
--    used for rows with a null org_id (the select side of the policy hides them).
-- ---------------------------------------------------------------------------------------------------------------
create table platform.audit_log (
  id          bigint generated always as identity primary key,
  org_id      uuid,
  actor_id    uuid,
  actor_role  text,
  action      text        not null,
  entity_type text        not null,
  entity_id   text        not null,
  details     jsonb       not null default '{}'::jsonb,
  trace_id    text,
  occurred_at timestamptz not null default now()
);
create index audit_log_org_time_idx on platform.audit_log (org_id, occurred_at desc);
create index audit_log_entity_idx on platform.audit_log (entity_type, entity_id);
alter table platform.audit_log enable row level security;
alter table platform.audit_log force row level security;
create policy tenant_isolation on platform.audit_log
  using (org_id = platform.current_org() or platform.is_platform_scope())
  with check (org_id is null or org_id = platform.current_org() or platform.is_platform_scope());
create trigger audit_log_immutable before update or delete on platform.audit_log
  for each row execute function platform.forbid_change();

-- ---------------------------------------------------------------------------------------------------------------
-- 6. transactional outbox (spec 01 s4.8). Listed in schema/rls-exceptions.txt (nullable org_id, hand-written policy).
-- ---------------------------------------------------------------------------------------------------------------
create table outbox.event (
  id             uuid        primary key,
  org_id         uuid,
  aggregate_type text        not null,
  aggregate_id   text        not null,
  event_type     text        not null,
  schema_version smallint    not null default 1,
  payload        jsonb       not null,
  trace_id       text,
  occurred_at    timestamptz not null,
  created_at     timestamptz not null default now(),
  published_at   timestamptz,
  attempts       integer     not null default 0,
  last_error     text
);
create index outbox_event_unpublished_idx on outbox.event (created_at) where published_at is null;
create index outbox_event_published_idx on outbox.event (published_at) where published_at is not null;
alter table outbox.event enable row level security;
alter table outbox.event force row level security;
create policy tenant_isolation on outbox.event
  using (org_id = platform.current_org() or platform.is_platform_scope())
  with check (org_id is null or org_id = platform.current_org() or platform.is_platform_scope());

-- ---------------------------------------------------------------------------------------------------------------
-- 7. privileges for the runtime role
-- ---------------------------------------------------------------------------------------------------------------
call platform.grant_app('platform');
call platform.grant_app('outbox');
call platform.restrict_app('platform.app_restriction', 'READ_ONLY');
call platform.restrict_app('platform.permission', 'READ_ONLY');
call platform.restrict_app('platform.audit_log', 'APPEND_ONLY');
