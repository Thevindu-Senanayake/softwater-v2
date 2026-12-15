-- identity V4: account masters owned by identity (D-004 row 16, D-005, D-048): cash/bank accounts, expense categories,
-- income accounts, and their account-code stores. Source: v1 org-service entities current-asset-account.entity.ts,
-- expense-category.entity.ts, income-account.entity.ts and org-service-id-store (OrgServiceIdType.ts,
-- org-service-id-store.repo.ts:15-88). The ledger registry is fed by billing from the AccountDefined/Renamed/Deactivated
-- events; no table here references another module.

-- ---------------------------------------------------------------------------------------------------------------
-- account code allocation. v1 keeps one row per (orgId, type) with nextId and a prefix; the code is
-- prefix || lpad(nextId, 3, '0') for nextId < 999, else prefix || nextId. Lookup table (global, read-only):
-- ---------------------------------------------------------------------------------------------------------------
create table identity.account_code_type (
  store_type text primary key,
  prefix     text not null
);
insert into identity.account_code_type (store_type, prefix) values
  ('CASH_ACCOUNT', '101'),
  ('BANK_ACCOUNT', '102'),
  ('INVENTORY', '103'),
  ('FIXED_ASSETS', '105'),
  ('INCOME_OPERATION_ID', '430'),
  ('INCOME_NON_OPERATION_ID', '450'),
  ('PRODUCTION_ID', '501'),
  ('ADMINISTRATION_ID', '502'),
  ('MARKETING_ID', '503'),
  ('FINANCE_ID', '504'),
  ('MAINTENANCE_ID', '505'),
  ('OTHER_ID_ID', '506'),
  ('CURRENT_ASSET_ACCOUNT_INITIAL_BALANCE', 'IN_BAL-');

-- per organisation counters (v1 org_service_id_store). store_type values are the v1 OrgServiceIdType strings
-- (including the v1 spelling 'OTHER_ID_ID') so the migration copies nextId unchanged.
create table identity.account_code_store (
  org_id     uuid    not null references identity.org (id),
  store_type text    not null references identity.account_code_type (store_type),
  next_id    integer not null check (next_id >= 1),
  primary key (org_id, store_type)
);
call platform.enable_tenant_rls('identity.account_code_store');

-- Atomic replacement of v1 getNextId + increaseNextId (two unlocked statements in v1). Returns the formatted code and
-- advances the counter in the same statement. Runs as the caller, so the store row must belong to the current tenant.
create function identity.next_account_code(p_org uuid, p_store_type text) returns text
  language plpgsql
as $$
declare
  v_prefix text;
  v_n      integer;
begin
  select prefix into v_prefix from identity.account_code_type where store_type = p_store_type;
  if v_prefix is null then
    raise exception 'unknown account code store type %', p_store_type;
  end if;
  insert into identity.account_code_store (org_id, store_type, next_id)
  values (p_org, p_store_type, 2)
  on conflict (org_id, store_type) do update set next_id = identity.account_code_store.next_id + 1
  returning next_id - 1 into v_n;
  if v_n < 999 then
    return v_prefix || lpad(v_n::text, 3, '0');
  end if;
  return v_prefix || v_n::text;
end
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- cash / bank accounts (v1 current_asset_account). Soft delete is kept for migrated rows although v1 has no working
-- delete endpoint (remove() is a stub).
-- ---------------------------------------------------------------------------------------------------------------
create table identity.cash_account (
  id                     uuid          primary key,
  org_id                 uuid          not null references identity.org (id),
  account_code           text          not null,
  name                   varchar(100)  not null,
  account_number         varchar(50),
  branch_name            varchar(100),
  branch_code            varchar(100),
  branch_contact_number  varchar(20),
  account_type           text          not null check (account_type in ('PRIMARY', 'CASHIER', 'SAVING', 'CURRENT', 'FIXED')),
  cash                   boolean       not null default true,
  cheque                 boolean       not null default false,
  e_transfer             boolean       not null default false,
  card                   boolean       not null default false,
  opening_balance        numeric(20,2),
  opening_reference_id   text,
  description            varchar(200),
  created_by             uuid,
  created_at             timestamptz   not null default now(),
  updated_at             timestamptz   not null default now(),
  deleted_at             timestamptz
);
create unique index cash_account_code_uq on identity.cash_account (org_id, account_code);
create index cash_account_org_idx on identity.cash_account (org_id) where deleted_at is null;
call platform.enable_tenant_rls('identity.cash_account');

-- ---------------------------------------------------------------------------------------------------------------
-- expense categories (v1 expense_category). description is NOT NULL in v1; the DTO made it optional, v2 stores ''.
-- ---------------------------------------------------------------------------------------------------------------
create table identity.expense_category (
  id           uuid        primary key,
  org_id       uuid        not null references identity.org (id),
  type         text        not null check (type in ('PRODUCTION', 'ADMINISTRATION', 'MARKETING', 'FINANCE', 'MAINTENANCE', 'OTHER')),
  name         text        not null,
  description  text        not null default '',
  account_code text        not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz
);
create unique index expense_category_code_uq on identity.expense_category (org_id, account_code);
create index expense_category_org_idx on identity.expense_category (org_id) where deleted_at is null;
call platform.enable_tenant_rls('identity.expense_category');

-- ---------------------------------------------------------------------------------------------------------------
-- income accounts (v1 income_account)
-- ---------------------------------------------------------------------------------------------------------------
create table identity.income_account (
  id           uuid        primary key,
  org_id       uuid        not null references identity.org (id),
  type         text        not null check (type in ('OPERATION', 'NON_OPERATION')),
  name         text        not null,
  description  text        not null default '',
  account_code text        not null,
  created_by   uuid,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz
);
create unique index income_account_code_uq on identity.income_account (org_id, account_code);
create index income_account_org_idx on identity.income_account (org_id) where deleted_at is null;
call platform.enable_tenant_rls('identity.income_account');

-- ---------------------------------------------------------------------------------------------------------------
-- privileges (re-run of grant_app is idempotent; restrictions are re-applied by the helper)
-- ---------------------------------------------------------------------------------------------------------------
call platform.grant_app('identity');
call platform.restrict_app('identity.account_code_type', 'READ_ONLY');
