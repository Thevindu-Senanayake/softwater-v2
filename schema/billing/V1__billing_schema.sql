-- Billing module core tables (spec 04 s3). Schema owner: softwater_owner (Flyway). Depends only on schema platform.
-- Money numeric(20,2); meter readings integer (D-015); org_id uuid not null on every table (RLS is enabled in V3).
-- connection_id is text: the v1 connection id IS the water account number and the ledger account code (DEV-B06).
-- Enumerations are text + check. No reference-sequence table: codes come from ledger.api.ReferenceSequenceApi (D-023).
-- No cross-schema references: identity/customers ids (cash_account_id, agent_id, supplier_id, ...) are plain uuid columns.
create schema if not exists billing;

-- ---------------------------------------------------------------- bill run
create table billing.bill_run (
  id                     uuid        primary key,
  org_id                 uuid        not null,
  task_id                bigint      not null,                       -- notification task id: TaskIds.next(), published in BillRun* events; NEW in v2 (v1 bill_task.id is a uuid and becomes bill_run.id)
  operation_month        smallint    not null check (operation_month between 1 and 12),
  operation_year         smallint    not null,
  billing_zone_id        uuid,
  date_to_print          date        not null,
  request                jsonb       not null default '{}'::jsonb,   -- original request, replayed by TaskRetryHandler(WATER_BILL)
  status                 text        not null
                         check (status in ('PLANNED','PROCESSING','COMPLETED','COMPLETED_WITH_ERRORS','FAILED','CANCELLING','CANCELLED')),
  total_items            integer     not null default 0,
  done_items             integer     not null default 0,
  failed_items           integer     not null default 0,
  code_first             bigint,
  code_last              bigint,
  error_summary          text,
  batch_job_execution_id bigint,                                     -- platform.batch_job_execution id (no FK across schemas)
  created_by             uuid        not null,
  created_at             timestamptz not null default now(),
  started_at             timestamptz,
  finished_at            timestamptz,
  cancelled_by           uuid,
  cancelled_at           timestamptz,
  version                bigint      not null default 0,
  unique (org_id, task_id)
);
-- one active run per ORGANISATION (D-042; v1 bill-task.service.ts:109-115)
create unique index ux_bill_run_one_active on billing.bill_run (org_id) where status in ('PLANNED','PROCESSING','CANCELLING');
create index ix_bill_run_org_created on billing.bill_run (org_id, created_at desc);

create table billing.bill_run_item (
  id              bigint generated always as identity primary key,
  org_id          uuid     not null,
  run_id          uuid     not null references billing.bill_run (id),
  connection_id   text     not null,
  billing_zone_id uuid     not null,
  premises_number integer  not null,
  bill_id         uuid     not null,
  bill_code       text     not null,
  status          text     not null default 'PENDING' check (status in ('PENDING','DONE','FAILED')),
  attempts        smallint not null default 0,
  error           text,
  unique (run_id, connection_id),
  unique (bill_id)
);
create index ix_bri_pending on billing.bill_run_item (run_id, billing_zone_id, premises_number, id) where status = 'PENDING';

-- ---------------------------------------------------------------- bill
create table billing.bill (
  id                                   uuid        primary key,
  org_id                               uuid        not null,
  bill_code                            text        not null,
  run_id                               uuid        references billing.bill_run (id),   -- v1 `taskId`
  connection_id                        text        not null,
  billing_zone_id                      uuid        not null,
  premises_number                      integer     not null,
  is_red_bill                          boolean     not null,
  is_old                               boolean     not null default false,             -- migrated v1 legacy rows
  status                               text        not null default 'OPEN' check (status in ('OPEN','CLOSED','REVERSED','CANCELLED')),
  date_to_print                        date        not null,
  operation_month                      smallint    not null check (operation_month between 1 and 12),
  operation_year                       smallint    not null,
  previous_bill_due_amount             numeric(20,2) not null default 0,
  running_balance                      numeric(20,2) not null,
  posted_receipt_amount                numeric(20,2) not null default 0,
  last_paid_receipt_date               date,
  connection_reconnect_amount          numeric(20,2) not null default 0,
  red_bill_penalty_amount              numeric(20,2) not null default 0,
  red_bill_other_chargers              numeric(20,2) not null default 0,
  penalty_amount                       numeric(20,2) not null default 0,
  penalty_other_chargers               numeric(20,2) not null default 0,
  total_loan_amount                    numeric(20,2) not null default 0,
  total_fund_amount                    numeric(20,2) not null default 0,
  total_concession_amount              numeric(20,2) not null default 0,
  recovery_amount                      numeric(20,2) not null default 0,
  invoice_amount                       numeric(20,2) not null default 0,
  new_connection_amount                numeric(20,2) not null default 0,
  bill_adjustment                      numeric(20,2) not null default 0,
  bill_discount                        numeric(20,2) not null default 0,
  consumption_charge                   numeric(20,2) not null default 0,
  current_reading_fixed_charge         numeric(20,2) not null default 0,
  current_reading                      integer,                                         -- D-015: int, not numeric
  previous_reading                     integer,
  consumption                          integer,
  current_reading_at                   timestamptz,
  previous_reading_at                  timestamptz,
  special_note_rental_box              text,
  special_note_total_box               text,
  special_note_current_reading_box     text,
  special_note_previous_reading_box    text,
  special_note_consumed_this_month_box text,
  created_by                           uuid,
  created_at                           timestamptz not null default now(),
  updated_at                           timestamptz not null default now(),
  version                              bigint      not null default 0,
  unique (org_id, bill_code)
);
create unique index ux_bill_one_open on billing.bill (org_id, connection_id) where status = 'OPEN' and not is_old;
create index ix_bill_latest on billing.bill (org_id, connection_id, status, is_old, created_at desc);   -- v1 latest_bill_index
create index ix_bill_run_print on billing.bill (run_id, org_id, status, is_red_bill, premises_number);   -- v1 idx_bill_task_print
create index ix_bill_period on billing.bill (org_id, operation_year, operation_month);
create index ix_bill_zone_open on billing.bill (org_id, billing_zone_id) where status = 'OPEN';

-- ---------------------------------------------------------------- adjustments, discounts, notes
create table billing.bill_adjustment (
  id            uuid        primary key,
  org_id        uuid        not null,
  connection_id text        not null,
  reference_id  text        not null,
  debit_amount  numeric(20,2) not null,
  credit_amount numeric(20,2) not null,
  bill_id       uuid        references billing.bill (id),
  status        text        not null default 'SCHEDULE' check (status in ('SCHEDULE','POSTED','CANCELED')),
  created_at    timestamptz not null default now()
);
create index ix_adj_sched on billing.bill_adjustment (org_id, connection_id, status, created_at);

create table billing.bill_discount_setting (
  org_id     uuid    primary key,
  enabled    boolean not null,
  updated_by uuid    not null
);

create table billing.bill_discount (
  id            uuid          primary key,
  org_id        uuid          not null,
  connection_id text          not null,
  discount      numeric(20,2) not null,
  updated_by    uuid          not null,
  unique (org_id, connection_id)
);

create table billing.bill_special_note (
  id                                   uuid    primary key,
  org_id                               uuid    not null unique,
  enabled                              boolean not null,
  updated_by                           uuid    not null,
  special_note_rental_box              text    not null default '',
  special_note_total_box               text    not null default '',
  special_note_current_reading_box     text    not null default '',
  special_note_previous_reading_box    text    not null default '',
  special_note_consumed_this_month_box text    not null default ''
);

-- ---------------------------------------------------------------- receipts
-- No receipt_unrecognized table: the v1 table is unused (receipt-unrecognized.service.ts:140-190 commented out, D-047).
-- A receipt with connection_id null is an unrecognized receipt; the settlement columns below record its settlement.
create table billing.connection_receipt (
  id                               uuid        primary key,
  org_id                           uuid        not null,
  receipt_code                     text        not null,
  connection_id                    text,                                  -- null => unrecognized receipt (until settled)
  amount                           numeric(20,2) not null check (amount > 0),
  status                           text        not null default 'SCHEDULE' check (status in ('SCHEDULE','POSTED','CANCELED')),
  transaction_status               text        not null default 'SUCCESS' check (transaction_status in ('SUCCESS','REVERSED')),
  agent_id                         uuid,                                  -- agent user id
  agent_commission                 numeric(20,2),
  service_charge                   numeric(20,2) not null default 0,
  cash_account_id                  uuid,                                  -- identity.cash_account id (no FK across schemas)
  cheque_reference                 text,
  payment_method                   text check (payment_method in ('CASH','CHEQUE','E_TRANSFER','CARD')),
  description                      text,
  unrecognized_payment_date        date,
  unrecognized_receipt_settle_code text,
  unrecognized_receipt_settle_date timestamptz,
  unrecognized_receipt_remark      text,
  unrecognized_receipt_settled_by  uuid,
  reverse_remark                   text,
  reversed_by                      uuid,
  reversed_at                      timestamptz,
  created_by                       uuid        not null,
  created_at                       timestamptz not null default now(),
  unique (org_id, receipt_code)
);
create index ix_receipt_bill on billing.connection_receipt (org_id, connection_id, status, created_at);   -- v1 bill_optimizing_index
create index ix_receipt_unsettled on billing.connection_receipt (org_id, created_at) where connection_id is null;
create index ix_receipt_agent on billing.connection_receipt (org_id, agent_id, created_at);
create index ix_receipt_created on billing.connection_receipt (org_id, created_at);

create table billing.agent_deposit_receipt (
  id                 uuid        primary key,
  org_id             uuid        not null,
  receipt_code       text        not null,
  agent_id           uuid        not null,
  amount             numeric(20,2) not null check (amount > 0),
  cash_account_id    uuid        not null,
  cheque_reference   text,
  description        text,
  transaction_status text        not null default 'SUCCESS' check (transaction_status in ('SUCCESS','REVERSED')),
  reverse_remark     text,
  reversed_by        uuid,
  reversed_at        timestamptz,
  created_by         uuid        not null,
  created_at         timestamptz not null default now(),
  unique (org_id, receipt_code)
);
create index ix_adr_created on billing.agent_deposit_receipt (org_id, created_at);

create table billing.agent_deposit_refund (
  id               uuid        primary key,
  org_id           uuid        not null,
  receipt_code     text        not null,
  agent_id         uuid        not null,
  amount           numeric(20,2) not null check (amount > 0),
  cash_account_id  uuid        not null,
  cheque_reference text,
  description      text,
  created_by       uuid        not null,
  created_at       timestamptz not null default now(),
  unique (org_id, receipt_code)
);
create index ix_adrf_created on billing.agent_deposit_refund (org_id, created_at);

create table billing.subscription_receipt (
  id           uuid        primary key,
  org_id       uuid        not null,
  receipt_code text        not null,
  agent_id     uuid        not null,
  amount       numeric(20,2) not null check (amount > 0),
  reference    text        not null,
  remark       text,
  created_by   uuid        not null,
  created_at   timestamptz not null default now(),
  unique (org_id, receipt_code)
);

create table billing.subscription_refund (
  id           uuid        primary key,
  org_id       uuid        not null,
  receipt_code text        not null,
  agent_id     uuid        not null,
  amount       numeric(20,2) not null check (amount > 0),
  reference    text,
  remark       text,
  created_by   uuid        not null,
  created_at   timestamptz not null default now(),
  unique (org_id, receipt_code)
);

-- ---------------------------------------------------------------- vouchers, supplier refunds, transfers, interest
create table billing.voucher (
  id                      uuid        primary key,
  org_id                  uuid        not null,
  voucher_code            text        not null,
  type                    text        not null default 'DEFAULT' check (type in ('DEFAULT','SUPPLIER')),
  total_amount            numeric(20,2) not null,
  total_paid_amount       numeric(20,2) not null,
  total_discount_received numeric(20,2) not null default 0,
  cheque_reference        text,
  cash_account_id         uuid,
  ref_id                  uuid,
  supplier_id             uuid,
  reverse_remark          text,
  reversed_by             uuid,
  reversed_at             timestamptz,
  created_by              uuid        not null,
  created_at              timestamptz not null default now(),
  unique (org_id, voucher_code)
);
create index ix_voucher_created on billing.voucher (org_id, created_at);

create table billing.expense (
  id                            uuid        primary key,
  org_id                        uuid        not null,
  voucher_id                    uuid        not null references billing.voucher (id),
  expense_category_id           uuid,
  expense_category_type         text,
  expense_category_account_code text,
  expense_category_name         text,
  supplier_id                   uuid,
  supplier_account_code         text,
  description                   text,
  discount_received             numeric(20,2) not null default 0,
  paid_amount                   numeric(20,2) not null,
  amount                        numeric(20,2) not null,
  operation_month               smallint    not null check (operation_month between 1 and 12),
  operation_year                smallint    not null,
  payment_method                text        not null check (payment_method in ('CASH','CHEQUE','E_TRANSFER','CARD')),
  cash_account_code             text        not null
);
create index ix_expense_voucher on billing.expense (voucher_id);

create table billing.supplier_refund (
  id                    uuid        primary key,
  org_id                uuid        not null,
  receipt_code          text        not null,
  total_discount_given  numeric(20,2) not null default 0,
  total_received_amount numeric(20,2) not null,
  total_amount          numeric(20,2) not null,
  cheque_reference      text,
  cash_account_id       uuid        not null,
  ref_id                uuid,
  reverse_remark        text,
  reversed_by           uuid,
  reversed_at           timestamptz,
  created_by            uuid        not null,
  created_at            timestamptz not null default now(),
  unique (org_id, receipt_code)
);

create table billing.supplier_refund_detail (
  id                    uuid        primary key,
  org_id                uuid        not null,
  refund_id             uuid        not null references billing.supplier_refund (id),
  supplier_id           uuid        not null,
  supplier_account_code text        not null,
  description           text,
  discount_given        numeric(20,2) not null default 0,
  received_amount       numeric(20,2) not null,
  amount                numeric(20,2) not null,
  payment_method        text        not null check (payment_method in ('CASH','CHEQUE','E_TRANSFER','CARD')),
  cash_account_code     text        not null
);
create index ix_srd_refund on billing.supplier_refund_detail (refund_id);

create table billing.cash_transfer (
  id               uuid        primary key,
  org_id           uuid        not null,
  code             text        not null,
  from_account     text        not null,                              -- account codes (v1)
  to_account       text        not null,
  payment_method   text        not null check (payment_method in ('CASH','CHEQUE','E_TRANSFER','CARD')),
  cheque_reference text,
  amount           numeric(20,2) not null check (amount > 0),
  remark           text,
  created_by       uuid        not null,
  created_at       timestamptz not null default now(),
  unique (org_id, code)
);

create table billing.cash_interest (
  id                       uuid        primary key,
  org_id                   uuid        not null,
  code                     text        not null,
  current_asset_account_id uuid        not null,
  date                     date        not null,
  amount                   numeric(20,2) not null check (amount > 0),
  remark                   text,
  created_by               uuid        not null,
  created_at               timestamptz not null default now(),
  unique (org_id, code)
);
create index ix_cash_interest_date on billing.cash_interest (org_id, date);

call platform.grant_app('billing');
