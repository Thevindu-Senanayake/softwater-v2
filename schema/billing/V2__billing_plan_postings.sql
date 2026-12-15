-- Billing tables for the responsibilities moved from customers/ledger by the reconciliation (D-004 rows 7-10, 19):
-- income (INC-), fund voucher, credit invoice (+ details) and the meter-reading-and-balance migrator log.
-- Plan-creation postings (loan, fund, recovery, concession, new-connection payment, reconnect) and account-master postings
-- need NO table: they are idempotent through the ledger posting key (PLAN:{kind}:{id}, OPENING:{masterId}).
create table billing.income (
  id                uuid          primary key,
  org_id            uuid          not null,
  code              text          not null,                           -- ReferenceType.INCOME_ID ("INC-0001")
  amount            numeric(20,2) not null default 0,                 -- v1 income.entity.ts: decimal default 0, no sign check
  cash_account_id   uuid          not null,
  income_account_id uuid          not null,
  payment_method    text          not null check (payment_method in ('CASH','CHEQUE','E_TRANSFER','CARD')),
  cheque_reference  text,
  date              date          not null,
  remark            varchar(500)  not null,
  reverse_remark    text,                                              -- v1 ReversibleEntity columns; v1 has no income reverse endpoint
  reversed_by       uuid,
  reversed_at       timestamptz,
  created_by        uuid          not null,
  created_at        timestamptz   not null default now(),
  unique (org_id, code)
);
create index ix_income_date on billing.income (org_id, date);

create table billing.fund_voucher (
  id                   uuid          primary key,
  org_id               uuid          not null,
  code                 text          not null,                        -- v1 FUND_VOUCHER prefix "FNVOU-", 3 digits (Requests to architect R-1)
  fund_category_id     uuid          not null,                        -- customers.fund_category id (no FK across schemas)
  fund_category_code   text          not null,                        -- snapshot: fund category account code (v1 fundCategory.fundCode)
  fund_category_name   text          not null,                        -- snapshot of the display name
  cash_account_id      uuid          not null,
  payment_method       text          not null check (payment_method in ('CASH','CHEQUE','E_TRANSFER','CARD')),
  cheque_reference     text,
  amount               numeric(20,2) not null,
  reason               text          not null default '',
  remark               text,
  payee_account_number text,
  payee_name           text,
  reverse_remark       text,
  reversed_by          uuid,
  reversed_at          timestamptz,
  created_by           uuid          not null,
  created_at           timestamptz   not null default now(),
  unique (org_id, code)
);
create index ix_fund_voucher_cat on billing.fund_voucher (org_id, fund_category_id, created_at);

-- v1 credit invoice posts NO ledger entry: it only stores a printable statement (credit-invoice.service.ts:24-69).
create table billing.credit_invoice (
  id            uuid          primary key,
  org_id        uuid          not null,
  code          text          not null,                               -- v1 CREDIT_INVOICE_ID prefix "CRINV-", 3 digits (R-1)
  connection_id text          not null,
  total         numeric(20,2) not null,
  created_by    uuid          not null,
  created_at    timestamptz   not null default now(),
  unique (org_id, code)
);
create index ix_credit_invoice_conn on billing.credit_invoice (org_id, connection_id);

create table billing.credit_invoice_detail (
  id          uuid          primary key,
  org_id      uuid          not null,
  invoice_id  uuid          not null references billing.credit_invoice (id),
  type        text          not null check (type in ('NEW_CONNECTION_FEE','MATERIAL_CONNECTION','MAINTENANCE_CHARGE','OTHER_CHARGES')),
  amount_type text          not null check (amount_type in ('LENDING_BALANCE','INSTALLMENTS_ON_THE_NEXT_BILL','CUSTOM_AMOUNT')),
  amount      numeric(20,2) not null,
  description text
);
create index ix_credit_invoice_detail_inv on billing.credit_invoice_detail (invoice_id);

-- v1 MeterReadingAndBalanceMigratorLog (meter-reading-and-balance-migrator.entity.ts).
create table billing.meter_reading_balance_migration_log (
  id                    bigint generated always as identity primary key,
  org_id                uuid          not null,
  reference_id          text          not null,                       -- "MI_BAL-nnn", one per request (R-1)
  connection_id         text          not null,
  initial_meter_reading integer,
  account_balance       numeric(20,2),                                -- v1 stores abs(balance) when non-zero (quirk Q15)
  created_by            uuid          not null,
  created_at            timestamptz   not null default now()
);
create index ix_mrbml_conn on billing.meter_reading_balance_migration_log (org_id, connection_id);

call platform.grant_app('billing');
