-- Ledger module core tables (spec 02 s6). Schema owner: softwater_owner (Flyway). Depends only on schema platform.
-- RLS is enabled in V4, privileges for the app role are finalised in V3 (append-only revokes).
create schema if not exists ledger;

create table ledger.account (
  id                    bigint generated always as identity primary key,
  org_id                uuid        not null,
  book                  text        not null default 'GENERAL' check (book in ('GENERAL','AGENT')),
  code                  text        not null,
  name                  text,
  type                  smallint    not null check (type between 1 and 5),
  subtype               text,
  parent_code           text,
  is_fixed              boolean     not null default false,
  is_connection         boolean     not null default false,
  is_leaf               boolean     not null default true,
  active                boolean     not null default true,
  track_running_balance boolean     not null default true,
  created_at            timestamptz not null default now(),
  unique (org_id, book, code)
);
create index ix_account_parent on ledger.account (org_id, book, parent_code);

create table ledger.fiscal_period (
  org_id          uuid     not null,
  year            smallint not null check (year between 2000 and 2100),
  month           smallint not null check (month between 1 and 12),
  status          text     not null default 'OPEN' check (status in ('OPEN','CLOSED')),
  closed_at       timestamptz,
  closed_by       uuid,
  reopened_at     timestamptz,
  reopened_by     uuid,
  reopened_reason text,
  primary key (org_id, year, month)
);

create table ledger.org_sequence (
  org_id      uuid   not null,
  book        text   not null check (book in ('GENERAL','AGENT')),
  last_txn_no bigint not null default 0,
  primary key (org_id, book)
);

create table ledger.ledger_transaction (
  id         bigint generated always as identity primary key,
  org_id     uuid   not null,
  book       text   not null check (book in ('GENERAL','AGENT')),
  txn_no     bigint not null,
  group_key  text,
  created_at timestamptz not null default now(),
  unique (org_id, book, txn_no)
);
create unique index ux_ledger_txn_group on ledger.ledger_transaction (org_id, book, group_key) where group_key is not null;

create table ledger.journal_entry (
  id                    bigint generated always as identity primary key,
  org_id                uuid        not null,
  book                  text        not null check (book in ('GENERAL','AGENT')),
  transaction_id        bigint references ledger.ledger_transaction(id),   -- null only for migrated rows without a numeric v1 transactionId
  idempotency_key       text        not null,
  payload_hash          text        not null,
  source_type           text,                                              -- business document type, e.g. BILL, RECEIPT (PostingCommand.sourceType)
  source_ref            text,                                              -- business document reference, e.g. INV-0001 (PostingCommand.sourceRef)
  posted_at             timestamptz not null,
  created_by            uuid        not null,
  created_at            timestamptz not null default now(),
  is_migrated           boolean     not null default false,
  compat_unbalanced     boolean     not null default false,                -- set only when softwater.ledger.compat.unbalanced-pairs=ACCEPT_AND_LOG (D-026)
  legacy_transaction_id text,                                              -- v1 ledger.transactionId when not numeric
  unique (org_id, book, idempotency_key)
);
create index ix_entry_transaction on ledger.journal_entry (transaction_id);
create index ix_entry_source on ledger.journal_entry (org_id, book, source_type, source_ref);

create table ledger.journal_line (
  id                    bigint generated always as identity primary key,
  entry_id              bigint      not null references ledger.journal_entry(id),
  org_id                uuid        not null,
  book                  text        not null check (book in ('GENERAL','AGENT')),
  pair_no               smallint    not null,
  line_no               smallint    not null,
  account_id            bigint      not null references ledger.account(id),
  account_code          text        not null,
  account_name          text,
  side                  char(1)     not null check (side in ('D','C')),
  amount                numeric(20,2) not null check (amount >= 0 and (amount > 0 or book = 'AGENT')),   -- D-024: zero amounts only in the AGENT book
  signed_amount         numeric(20,2) generated always as (case when side = 'D' then amount else -amount end) stored,
  is_lending            boolean     not null default false,
  is_legacy             boolean     not null default false,
  is_reverse            boolean     not null default false,
  is_operator_entry     boolean     not null default false,
  is_fixed              boolean     not null default false,
  is_connection         boolean     not null default false,                -- per-line flag = AccountRef.connection() (D-056); account.is_connection is the first-registration flag only
  reference_id          text        not null,
  remark                varchar(500),
  customer_name         text,
  source_transaction_no text,
  source_reference_id   text,
  period_year           smallint    not null,
  period_month          smallint    not null,
  posted_at             timestamptz not null,
  balance_after         numeric(20,2) not null,
  legacy_ledger_id      bigint unique,                                     -- v1 ledger.id / agent_ledger.id (migrated rows)
  created_at            timestamptz not null default now(),                -- migrated rows carry the v1 createdAt (outstandingLegacyCompat orders by it)
  unique (entry_id, line_no),
  foreign key (org_id, period_year, period_month) references ledger.fiscal_period(org_id, year, month)
);
create index ix_line_account_stream on ledger.journal_line (org_id, account_id, is_lending, is_legacy, id desc);
create index ix_line_account_posted on ledger.journal_line (org_id, account_id, posted_at);
create index ix_line_reference      on ledger.journal_line (org_id, book, reference_id);
create index ix_line_period_net     on ledger.journal_line (org_id, account_id, period_year, period_month) include (signed_amount);
create index ix_line_entry          on ledger.journal_line (entry_id, pair_no);
-- v1 getTheOutStandingAmountOfAccount: (org, accountCode, isLending=false) order createdAt desc, id desc; legacy rows included
create index ix_line_outstanding    on ledger.journal_line (org_id, account_code, is_lending, created_at desc, id desc);
-- v1 getPreviousMigratedBalance: referenceID like 'MI_BAL-%' or 'CMIG-%', newest id first
create index ix_line_migrated_ref   on ledger.journal_line (org_id, account_code, id desc)
  where reference_id like 'MI_BAL-%' or reference_id like 'CMIG-%';

create table ledger.account_balance (
  org_id         uuid    not null,
  account_id     bigint  not null references ledger.account(id),
  is_lending     boolean not null default false,
  is_legacy      boolean not null default false,
  balance        numeric(20,2) not null default 0,
  latest_line_id bigint,
  version        bigint  not null default 0,
  updated_at     timestamptz not null default now(),
  primary key (org_id, account_id, is_lending, is_legacy)
);

create table ledger.reversal_marker (
  org_id             uuid   not null,
  book               text   not null check (book in ('GENERAL','AGENT')),
  reference_id       text   not null,
  reversing_entry_id bigint not null references ledger.journal_entry(id),
  created_at         timestamptz not null default now(),
  primary key (org_id, book, reference_id)
);

create table ledger.reference_sequence (
  org_id  uuid   not null,
  type    text   not null,
  prefix  text   not null,
  next_id bigint not null default 1,
  primary key (org_id, type)
);

call platform.grant_app('ledger');
