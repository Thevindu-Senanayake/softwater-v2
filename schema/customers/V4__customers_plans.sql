-- customers V4: charge plans (new-connection payment, loan, fund, concession, recovery) and the single installment table
-- that replaces the five v1 installment tables (DEV-1). Spec: specs/03-customers.md s2.4.
-- Header tables keep the v1 columns so migration is 1:1; the kind of a plan = the header table it is in.
-- v1 current_posted_installment columns are dropped (assumption A-CUS-03: unused by bill posting, never maintained).
-- Selection of due installments is NOT in this module (billing.calc.InstallmentSelector, D-003).

create table customers.fund_category (
  id           uuid         primary key,
  org_id       uuid         not null,
  name         varchar(100) not null,
  fund_code    text         not null,
  description  text         not null,
  created_at   timestamptz  not null default now(),
  updated_at   timestamptz  not null default now(),
  deleted_at   timestamptz,
  created_by   uuid,
  updated_by   uuid
);

create table customers.loan (
  id                        uuid          primary key,
  org_id                    uuid          not null,
  connection_id             text          not null references customers.connection (id),
  loan_code                 text          not null,
  current_asset_account_id  uuid          not null,   -- identity cash/bank account master id; opaque here, billing resolves it
  payment_method            text          not null check (payment_method in ('CASH', 'CHEQUE', 'E_TRANSFER', 'CARD')),
  cheque_reference_number   text,
  loan_amount               numeric(20,2) not null,
  recovered_amount          numeric(20,2) not null,
  discount_amount           numeric(20,2) not null default 0,
  no_of_installments        integer       not null,
  interest_percentage       numeric(9,4)  not null,
  interest_amount           numeric(20,2) not null default 0,
  document_charge           numeric(20,2) not null default 0,
  service_charge            numeric(20,2) not null default 0,
  net_amount                numeric(20,2) not null,
  down_payment_amount       numeric(20,2) not null,
  gross_amount              numeric(20,2) not null,
  posted_amount             numeric(20,2) not null default 0,
  remark                    text,
  created_at                timestamptz   not null default now(),
  updated_at                timestamptz   not null default now(),
  deleted_at                timestamptz,
  created_by                uuid          not null,
  updated_by                uuid
);

create table customers.fund (
  id                   uuid          primary key,
  org_id               uuid          not null,
  fund_code            text          not null,
  fund_category_id     uuid          not null references customers.fund_category (id),
  connection_id        text          not null references customers.connection (id),
  description          text,
  no_of_installments   integer       not null,
  posted_amount        numeric(20,2) not null default 0,
  fund_amount          numeric(20,2) not null,
  down_payment_amount  numeric(20,2) not null,
  service_charge       numeric(20,2) not null,
  document_charge      numeric(20,2) not null,
  net_amount           numeric(20,2) not null,
  created_at           timestamptz   not null default now(),
  updated_at           timestamptz   not null default now(),
  deleted_at           timestamptz,
  created_by           uuid          not null,
  updated_by           uuid
);

create table customers.concession (
  id                   uuid          primary key,
  org_id               uuid          not null,
  code                 text          not null,
  connection_id        text          not null references customers.connection (id),
  posted_status        text          not null default 'SCHEDULE' check (posted_status in ('SCHEDULE', 'POSTED', 'CANCELED')),
  description          text,
  status               text          not null default 'PENDING' check (status in ('PENDING', 'APPROVED', 'REJECTED')),
  no_of_installments   integer       not null,
  posted_amount        numeric(20,2) not null default 0,
  concession_amount    numeric(20,2) not null,
  down_payment_amount  numeric(20,2) not null,
  service_charge       numeric(20,2) not null,
  document_charge      numeric(20,2) not null,
  net_amount           numeric(20,2) not null,
  approved_by          uuid,
  approved_at          timestamptz,
  transaction_status   text          not null default 'SUCCESS' check (transaction_status in ('SUCCESS', 'REVERSED')),
  reversed_by          uuid,
  reversed_at          timestamptz,
  reverse_remark       text,
  created_at           timestamptz   not null default now(),
  updated_at           timestamptz   not null default now(),
  deleted_at           timestamptz,
  created_by           uuid          not null,
  updated_by           uuid
);

create table customers.recovery (
  id                           uuid          primary key,
  org_id                       uuid          not null,
  recovery_code                text          not null,
  connection_id                text          not null references customers.connection (id),
  income_account_type          text,
  variable_income_account_id   text,
  variable_income_account_code text,
  description                  text,
  no_of_installments           integer       not null,
  posted_amount                numeric(20,2) not null default 0,
  charge                       numeric(20,2) not null,
  down_payment_amount          numeric(20,2) not null,
  service_charge               numeric(20,2) not null,
  document_charge              numeric(20,2) not null,
  net_amount                   numeric(20,2) not null,
  created_at                   timestamptz   not null default now(),
  updated_at                   timestamptz   not null default now(),
  deleted_at                   timestamptz,
  created_by                   uuid          not null,
  updated_by                   uuid
);

-- v1 OneToOne with connection.
create table customers.connection_payment (
  id                   uuid          primary key,
  org_id               uuid          not null,
  code                 text          not null,
  connection_id        text          not null unique references customers.connection (id),
  amount               numeric(20,2) not null,
  no_of_installments   integer       not null,
  document_charge      numeric(20,2) not null default 0,
  service_charge       numeric(20,2) not null default 0,
  net_amount           numeric(20,2) not null,
  down_payment_amount  numeric(20,2) not null,
  posted_amount        numeric(20,2) not null default 0,
  remark               text,
  created_at           timestamptz   not null default now(),
  updated_at           timestamptz   not null default now(),
  deleted_at           timestamptz,
  created_by           uuid          not null,
  updated_by           uuid
);

-- plan_id is polymorphic (header table chosen by plan_kind), so it carries no FK; set-based posting queries use connection_id.
-- seq = insertion order inside the plan (tie-break for equal installment_number, JS sort stability; billing InstallmentSelector input order).
-- Never soft-deleted. bill_run_id replaces v1 bill_task_id (assumption A-CUS-08).
create table customers.plan_installment (
  id                  uuid          primary key,
  org_id              uuid          not null,
  plan_kind           text          not null check (plan_kind in ('NEW_CONNECTION', 'LOAN', 'FUND', 'CONCESSION', 'RECOVERY')),
  plan_id             uuid          not null,
  connection_id       text          not null,
  installment_number  integer       not null,
  type                text          not null check (type in ('SERVICE_CHARGE', 'DOCUMENT_CHARGE', 'DOWN_PAYMENT', 'INSTALLMENT')),
  amount              numeric(20,2) not null,
  status              text          not null default 'SCHEDULE' check (status in ('SCHEDULE', 'POSTED', 'CANCELED')),
  add_to_bill         boolean,
  add_to_bill_by      uuid,
  add_to_bill_at      timestamptz,
  posted_at           timestamptz,
  rescheduled_at      timestamptz,
  reposted_at         timestamptz,
  bill_run_id         uuid,
  bill_id             uuid,
  seq                 integer       not null,
  created_at          timestamptz   not null default now(),
  updated_at          timestamptz   not null default now(),
  created_by          uuid,
  updated_by          uuid
);
create index ix_pi_plan on customers.plan_installment (plan_kind, plan_id, installment_number, seq);
create index ix_pi_open on customers.plan_installment (org_id, connection_id, plan_kind) where status = 'SCHEDULE';
create index ix_pi_bill on customers.plan_installment (org_id, bill_id) where bill_id is not null;

-- unsettled-plan lookups (ChargePlanQuery.loadScheduled): one partial index per header table
create index ix_loan_open       on customers.loan (org_id, connection_id) where posted_amount < net_amount;
create index ix_fund_open       on customers.fund (org_id, connection_id) where posted_amount < net_amount;
create index ix_concession_open on customers.concession (org_id, connection_id) where posted_amount < net_amount and status = 'APPROVED';
create index ix_recovery_open   on customers.recovery (org_id, connection_id) where posted_amount < net_amount;
create index ix_connpay_open    on customers.connection_payment (org_id, connection_id) where posted_amount < net_amount;

call platform.grant_app('customers');
