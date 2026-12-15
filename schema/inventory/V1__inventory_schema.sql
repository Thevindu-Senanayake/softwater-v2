-- Inventory module tables (spec 05 part A, A3). Owner: softwater_owner (Flyway). References only schema inventory and platform.
-- RLS is enabled in V2, immutability and append-only privileges in V3. Meter readings / complaint.reading are integer (D-015);
-- stock quantities are numeric(20,4); money is numeric(20,2).
create schema if not exists inventory;

-- global reference data: no org_id, listed in schema/rls-exceptions.txt
create table inventory.unit (
  id uuid primary key,
  name text not null,
  symbol text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table inventory.product_category (
  id uuid primary key,
  org_id uuid not null,
  name text not null,
  description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index ix_product_category_org on inventory.product_category (org_id) where deleted_at is null;

create table inventory.product (
  id uuid primary key,
  org_id uuid not null,
  category_id uuid not null references inventory.product_category(id),
  unit_id uuid not null references inventory.unit(id),
  name text not null,
  code text not null,
  status text not null check (status in ('ACTIVE','INACTIVE')),
  reorder_level integer,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index ix_product_org_category on inventory.product (org_id, category_id) where deleted_at is null;
-- not unique until A-INV-01 (code uniqueness in production data) is answered
create index ix_product_org_code on inventory.product (org_id, code) where deleted_at is null;

-- inventory-owned document numbering (v1 inventory-service-id-store); separate from ledger.reference_sequence (D-023)
create table inventory.document_sequence (
  org_id uuid not null,
  type text not null check (type in ('GRN_ID','INVENTORY_INITIAL_STOCK','INVOICE_ID','PURCHASE_ORDER_ID','DEBIT_NOTE_ID','GIN_ID')),
  prefix text not null,
  next_no bigint not null default 1 check (next_no >= 1),
  primary key (org_id, type)
);

create table inventory.purchase_order (
  id uuid primary key,
  org_id uuid not null,
  purchase_order_code text not null,
  status text not null default 'PENDING' check (status in ('PENDING','REJECTED','APPROVED','SWITCHED','CANCELED')),
  net_amount numeric(20,2) not null,
  advanced_payment numeric(20,2),
  supplier_id uuid not null,
  supplier_account_code text not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (org_id, purchase_order_code)
);
create index ix_po_org_created on inventory.purchase_order (org_id, created_at desc, id);
create index ix_po_supplier_adv on inventory.purchase_order (org_id, supplier_id) where advanced_payment is not null;

create table inventory.purchase_order_detail (
  id uuid primary key,
  org_id uuid not null,
  purchase_order_id uuid not null references inventory.purchase_order(id),
  product_id uuid not null references inventory.product(id),
  expiry_date date,
  cost numeric(20,2) not null check (cost >= 0),
  quantity numeric(20,4) not null check (quantity > 0),
  total_cost numeric(20,2) not null,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index ix_pod_po on inventory.purchase_order_detail (purchase_order_id);

create table inventory.grn (
  id uuid primary key references inventory.purchase_order(id),     -- v1: GRN id == PO id
  org_id uuid not null,
  grn_code text not null,
  net_amount numeric(20,2) not null,
  returned_amount numeric(20,2) not null default 0 check (returned_amount >= 0),
  supplier_id uuid not null,
  supplier_account_code text not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (org_id, grn_code)
);
create index ix_grn_org_created on inventory.grn (org_id, created_at desc, id);
create index ix_grn_supplier on inventory.grn (org_id, supplier_id);

create table inventory.stock_batch (
  id uuid primary key,
  org_id uuid not null,
  product_id uuid not null references inventory.product(id),
  grn_id uuid references inventory.grn(id),
  expiry_date date,
  initial_qty numeric(20,4) not null check (initial_qty >= 0),
  quantity_on_hand numeric(20,4) not null check (quantity_on_hand >= 0),
  returned_qty numeric(20,4) not null default 0 check (returned_qty >= 0),
  unit_cost numeric(20,2) not null check (unit_cost >= 0),
  description text,
  is_initial_stock boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index ix_stock_batch_org_product on inventory.stock_batch (org_id, product_id, created_at desc);
create index ix_stock_batch_grn on inventory.stock_batch (grn_id);
create index ix_stock_batch_instock on inventory.stock_batch (org_id) where quantity_on_hand > 0;

create table inventory.product_stock (
  org_id uuid not null,
  product_id uuid not null references inventory.product(id),
  quantity_on_hand numeric(20,4) not null default 0 check (quantity_on_hand >= 0),
  version bigint not null default 0,
  primary key (org_id, product_id)
);

create table inventory.stock_movement (
  id bigint generated always as identity primary key,
  org_id uuid not null,
  batch_id uuid not null references inventory.stock_batch(id),
  product_id uuid not null references inventory.product(id),
  movement_type text not null check (movement_type in
    ('OPENING','GRN_RECEIPT','INVOICE_ISSUE','GIN_ISSUE','GRN_RETURN','REVERSAL_GRN_RETURN','REVERSAL_GIN')),
  quantity numeric(20,4) not null check (quantity <> 0),
  reference text,
  connection_id text,
  description text,
  is_initial_stock boolean not null default false,
  is_reversed boolean not null default false,
  batch_balance_after numeric(20,4) not null,
  product_balance_after numeric(20,4) not null,
  created_by uuid not null,
  created_at timestamptz not null default now()
);
create index ix_stock_movement_batch on inventory.stock_movement (org_id, batch_id, id desc);
create index ix_stock_movement_product on inventory.stock_movement (org_id, product_id, id desc);
create index ix_stock_movement_ref on inventory.stock_movement (org_id, reference);

create table inventory.grn_return (
  id uuid primary key,
  org_id uuid not null,
  debit_note_code text not null,
  grn_id uuid not null references inventory.grn(id),
  description text,
  total_return_amount numeric(20,2) not null,
  transaction_status text not null default 'SUCCESS' check (transaction_status in ('SUCCESS','REVERSED')),
  reversed_by uuid,
  reversed_at timestamptz,
  reverse_remark text,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (org_id, debit_note_code)
);
create index ix_grn_return_grn on inventory.grn_return (org_id, grn_id);

create table inventory.grn_return_detail (
  id uuid primary key,
  org_id uuid not null,
  grn_return_id uuid not null references inventory.grn_return(id),
  stock_batch_id uuid not null references inventory.stock_batch(id),
  quantity numeric(20,4) not null check (quantity > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index ix_grd_return on inventory.grn_return_detail (grn_return_id);

create table inventory.gin (
  id uuid primary key,
  org_id uuid not null,
  gin_code text not null,
  expense_category_id uuid not null,
  operation_year integer not null,
  operation_month integer not null check (operation_month between 1 and 12),
  net_amount numeric(20,2) not null,
  description text,
  transaction_status text not null default 'SUCCESS' check (transaction_status in ('SUCCESS','REVERSED')),
  reversed_by uuid,
  reversed_at timestamptz,
  reverse_remark text,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (org_id, gin_code)
);
create index ix_gin_org_created on inventory.gin (org_id, created_at desc, id);

create table inventory.gin_detail (
  id uuid primary key,
  org_id uuid not null,
  gin_id uuid not null references inventory.gin(id),
  stock_batch_id uuid not null references inventory.stock_batch(id),
  quantity numeric(20,4) not null check (quantity > 0),
  cost numeric(20,2) not null,
  net_amount numeric(20,2) not null,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index ix_gd_gin on inventory.gin_detail (gin_id);

-- category_id is the integer metadata id (identity.complaint_category.id integer, D-069); v1 stores it as a string
-- (complaint.entity.ts:29-30), the migration casts. work_order_id / employee_id / solution_id stay text like v1.
create table inventory.complaint (
  id bigint generated always as identity primary key,
  org_id uuid not null,
  category_id integer not null,
  connection_id text not null,
  description varchar(1000) not null,
  type text not null default 'COMPLAINT' check (type in ('COMPLAINT','MAINTENANCE')),
  requested_by_employee_id uuid,
  current_status text not null check (current_status in ('CREATED','CREATED_WORK_ORDER','RESOLVED','CLOSED')),
  work_order_id text,
  employee_id text,
  work_order_description varchar(1000),
  solution_type text check (solution_type in ('NEW_METER','METER_REPAIRED','FIXED_USING_REPAIR_KIT','OTHER')),
  solution_id text,
  serial_number text,
  reading integer,                                   -- D-015: meter readings are int
  final_response text check (final_response in ('CONTACTED_AND_INFORMED','NOT_ANSWERED','UNABLE_TO_CONTACT')),
  remark varchar(1000),
  created_by uuid not null,
  updated_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index ix_complaint_org_created on inventory.complaint (org_id, created_at desc, id);
create index ix_complaint_connection on inventory.complaint (org_id, connection_id);

create table inventory.complaint_log (
  id uuid primary key,
  org_id uuid not null,
  complaint_id bigint not null references inventory.complaint(id),
  category_id integer not null,
  connection_id text not null,
  description varchar(1000) not null,
  current_status text not null,
  work_order_id text,
  employee_id text,
  work_order_description varchar(1000),
  solution_type text,
  solution_id text,
  serial_number text,
  reading integer,
  status text not null check (status in ('created','edited')),
  created_by uuid not null,
  created_at timestamptz not null default now()
);
create index ix_complaint_log_complaint on inventory.complaint_log (complaint_id, created_at);

create table inventory.invoice (
  id uuid primary key,
  org_id uuid not null,
  invoice_code text not null,
  connection_id text not null,
  complaint_id bigint references inventory.complaint(id),
  current_installment_number integer not null default 0,   -- never updated by v1 either; kept for migration parity
  down_payment_amount numeric(20,2) not null default 0,
  no_of_installments integer not null check (no_of_installments >= 0),
  service_charges numeric(20,2) not null default 0,
  document_charges numeric(20,2) not null default 0,
  gross_amount numeric(20,2) not null,
  discount_amount numeric(20,2) not null default 0,
  margin_amount numeric(20,2) not null default 0,
  net_amount numeric(20,2) not null,
  posted_amount numeric(20,2) not null default 0,
  remark text,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (org_id, invoice_code),
  check (posted_amount >= 0)
);
create index ix_invoice_connection on inventory.invoice (org_id, connection_id);
create index ix_invoice_open on inventory.invoice (org_id, connection_id) where posted_amount < net_amount;
create unique index ux_invoice_complaint on inventory.invoice (complaint_id) where complaint_id is not null;

create table inventory.invoice_detail (
  id bigint generated always as identity primary key,
  org_id uuid not null,
  invoice_id uuid not null references inventory.invoice(id),
  stock_batch_id uuid not null references inventory.stock_batch(id),
  quantity numeric(20,4) not null check (quantity > 0),
  description text,
  cost numeric(20,2) not null,
  discount_percentage numeric(20,2) not null default 0,
  discount_amount numeric(20,2) not null default 0,
  margin_percentage numeric(20,2) not null default 0,
  margin_amount numeric(20,2) not null default 0,
  net_amount numeric(20,2) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index ix_invoice_detail_invoice on inventory.invoice_detail (invoice_id);

-- bill_id = billing's bill; bill_run_id holds the billing bill RUN id (InvoiceBillingApi.markPosted runId, D-063)
create table inventory.invoice_installment (
  id uuid primary key,
  org_id uuid not null,
  invoice_id uuid not null references inventory.invoice(id),
  installment_number integer not null check (installment_number >= 0),
  seq integer not null,                                           -- creation order, tie-break inside a number
  type text not null check (type in ('SERVICE_CHARGE','DOCUMENT_CHARGE','DOWN_PAYMENT','INSTALLMENT')),
  status text not null default 'SCHEDULE' check (status in ('SCHEDULE','POSTED','CANCELED')),
  amount numeric(20,2) not null,
  add_to_bill boolean,
  add_to_bill_by uuid,
  add_to_bill_at timestamptz,
  posted_at timestamptz,
  rescheduled_at timestamptz,
  reposted_at timestamptz,
  bill_run_id uuid,
  bill_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index ix_installment_invoice on inventory.invoice_installment (invoice_id, installment_number, seq);
create index ix_installment_scheduled on inventory.invoice_installment (org_id, invoice_id) where status = 'SCHEDULE';
create index ix_installment_bill on inventory.invoice_installment (org_id, bill_id) where bill_id is not null;

call platform.grant_app('inventory');
