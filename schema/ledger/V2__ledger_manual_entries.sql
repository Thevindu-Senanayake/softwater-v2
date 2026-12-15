-- Operator (manual) ledger entries: request + staged pairs (spec 02 s5.6).
create table ledger.operator_entry_request (
  id          uuid primary key,
  org_id      uuid not null,
  code        text not null,
  request_id  integer not null,
  remark      text,
  status      text not null default 'PENDING' check (status in ('PENDING','APPROVED','REJECTED')),
  created_by  uuid not null,
  approved_by uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, code)
);
create index ix_oe_request_org on ledger.operator_entry_request (org_id, created_at desc);

create table ledger.operator_entry_line (
  id                    uuid primary key,
  request_id            uuid not null references ledger.operator_entry_request(id),
  org_id                uuid not null,
  pair_no               smallint not null,
  line_no               smallint not null,
  account_code          text not null,
  account_name          text,
  account_type          smallint not null check (account_type between 1 and 5),
  side                  char(1) not null check (side in ('D','C')),
  amount                numeric(20,2) not null check (amount > 0),
  is_lending            boolean not null default false,
  is_connection         boolean not null default false,
  reference_id          text not null,
  remark                varchar(500),
  source_transaction_no text,
  source_reference_id   text,
  period_year           smallint,
  period_month          smallint,
  created_at            timestamptz not null default now(),
  unique (request_id, pair_no, line_no)
);

call platform.grant_app('ledger');
