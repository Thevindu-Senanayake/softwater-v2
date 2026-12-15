# 15 — Softwater 3.0: Invoices (service and goods invoices, instalments, recurring invoices, charge items)

Status: DRAFT rev 9 (2026-12-15; rev 9 D-003 superseded, §6; rev 8 the PO round 4 account statuses, slice 2 D-S3-153; rev 7 output providers, spec 25); rev 4 adds the combined SR contribution of §4.1 (slice 10 S10-R2-1); rev 5 the
recurring skip of §4.5 (slice 11); rev 6 `lockBatches`, `InvoiceQuery.bySr` and `ReconnectionFee` (slice 13).
Slice 5 of the 3.0 spec rewrite. Depends on slice 1 (`11-sw3-platform-and-identity.md`), slice 2
(`12-sw3-customer-master.md`) and slice 3 (`13-sw3-ledger-foundation.md`).
Release target: 3.0 go-live **2027-01-31**.

## 0. Relation to existing specs

**Requirements:**
- Client: FR-11 (all), with ANN-03 AE-001, AE-004, AE-009..023, FR-09 (due and overdue), FR-24 (posting), FR-26
  (reversals) and ANN-05 (numbering).
- PO1: RC-05 (goods issue accounting), RC-12 and **Q09** (two receivable accounts: Instalments Receivable, then
  Customer Receivable), RC-14 (customer goods returns), Q10 (numbering), Q25 (existing instalment plans).
- PO2: B2 (opening Instalments Receivable, Cumulative Fund counterpart), B3 (existing loans: execute the migrated
  schedule), B4 (no new non-water invoicing before 3.1 Phase 2; existing schedules stay collectible), D2 (general
  invoice reversal deferred).
- PO3: R2 (new recurring arrangements in 3.0 are for water supply accounts only), R3 (Service Request links), R5 (the
  Instalment Balance & Schedule Report and the Customer Outstanding & Arrears Report are essential), R6 (imported
  receivables and schedules), R7 (item master approval by 12 Jan).
- Precedence: PO3 > PO2 > PO1 > FR. **PO1 Q09 supersedes FR-11-217/218** (one receivable account): issue posts to
  Instalments Receivable, and each instalment moves to Customer Receivable when it becomes payable.

**Task disposition:** no held card is owned by this slice (`sw3-held-baseline.csv` names none), so there are no
re-adopt rows. The v2 billing cards (BILL-*) belong to the meter and billing slice.

**What this slice owns** (FR-11-003): invoice entry batches, service and goods invoices, invoice numbering,
concessions, surcharges and free issues, instalment plans and schedules (Add to Bill, Restore, Stop, Start),
recurring invoice arrangements and participation, the issuing of system-generated invoices for other slices,
**charge items** (the payable units that settlement allocates against) with their settlement seniority, and the
invoice, instalment and recurring reports.

**What it does not own:**

| Item | Owner |
|---|---|
| Bill generation, tariff calculation of fixed, consumption, late fee and service fee amounts, bill cycles, the due/overdue evaluation (`OverdueQuery`, `DueStatusReassessor`, slice 2 §0), statements and statement posting | meter and billing slice |
| Receipts, allocation, Customer Advance utilisation, early-settlement payments, receipt reversal restoration | receipts slice (calls this slice's charge item SPIs) |
| Stock batches, stock availability, stock movements and their cost | inventory slice (implements this slice's `GoodsIssueHandler`) |
| Service request and work order records | service request slice (implements `ServiceRequestLink`) |
| Invoice document layout and print | outputs slice; this slice supplies the data |
| Waivers, general invoice reversal, credit and debit notes, customer goods return workflow, loans | not in 3.0 (FR-11 §88.3, PO2 D2, PO1 RC-14, PO2 B3) |

**Schema files:** new `schema/invoice/V1__invoice_baseline.sql`, `V2__invoice_rls.sql`. The precondition of spec 11
§0 applies. IN5-02 runs `validate-schema.sh` green and is accepted only after the review environment has been reset
and reseeded and the PO login works.

## 1. Decisions taken in this file

| Id | Decision | Reason |
|---|---|---|
| D-S3-60 | **One invoice table for every invoice kind.** Manual (service, goods), system-generated (connection fee, reconnection fee, fixed and consumption charges, late fees, service fees, recurring) and migrated plan headers are all `invoice` rows, numbered INV by slice 1. Other slices compute amounts; this slice issues the invoice. | FR-11-003, -030..037, -365..368, -520 |
| D-S3-61 | **Charge items carry settlement.** A charge item is one payable unit: a one-time invoice's payable amount, or one instalment once it is payable. It holds the amount, the settled amount and a **settlement sequence number** from a per-org counter, allocated when the item becomes payable. Settlement allocates oldest-first by that number. It is not the JE posting sequence and creates no JE of its own. | FR-11-372..380, -442, ANN-03 §2.6 |
| D-S3-62 | **Two receivable accounts for instalments** (PO1 Q09). Issue: Dr INSTALMENTS_RECEIVABLE / Cr revenue for the full payable amount; each instalment, when billed or settled early: Dr CUSTOMER_RECEIVABLE / Cr INSTALMENTS_RECEIVABLE. Revenue is never recognised again. | PO1 Q09, AE-018..023 |
| D-S3-63 | **A manual invoice batch is one transaction with one `post`.** All invoices, stock issues, plans and arrangements of an accepted batch are created together or not at all. The batch passes `IB:<batchId>` as the ledger `sourceEventKey` of its one `post`, so a retry cannot duplicate; this is distinct from the per-invoice `invoice.source_key` used for system invoices. | FR-11-355..359 |
| D-S3-64 | **Contributors to other slices' transactions prepare, never post.** For bill generation, early settlement, connection and reconnection fees issued inside another transaction, this slice returns drafts from `prepare…` and updates its rows in `apply…(prepared, batch)`. The calling slice makes the transaction's one `post` (slice 3 D-S3-35). | spec 13 §4.2 step 0 |
| D-S3-65 | **Financial status has two owners.** This slice owns the payment side (unpaid, partially paid, paid; settlement status) from the charge item amounts. The billing slice owns the due side: it sets `overdue` on charge items through `ChargeItems.markOverdue`, in its bill and reassessment transactions. The displayed status combines both. | FR-11-407..416, FR-09-097..109, slice 2 §0 |
| D-S3-66 | **New non-water invoicing is refused in 3.0** (`NON_WATER_INVOICING_DEFERRED`), and new recurring arrangements are for water supply accounts only. Migrated non-water receivables and schedules stay collectible and their schedules run. | PO2 B4, PO3 R2 |
| D-S3-67 | **Goods invoices are dated on the processing date.** Stock leaves and its cost is recognised on the actual confirmation date (FR-11-403..405); the goods invoice date is that date (O5). Service invoices may be backdated under the slice 1 limits. | FR-11-090..094, -401..406 |
| D-S3-68 | **Inventory is never reserved before processing.** Availability is checked for the whole batch at review, and again under stock locks inside the processing transaction. | FR-11-118..128 |

## 2. Scope

**In scope (3.0):**
- Invoice entry batches: customer selection (include, exclude, count), service and goods configuration, line-wise
  concession, surcharge and free issue with confirmation and automatic reset, billing method, review, acceptance,
  acceptance invalidation, Proceed Now and Make Recurring, complete batch processing and the result summary.
- One-time and instalment invoices for water supply accounts (Standard, Bulk; RO when enabled), service and goods.
- Instalment plans: validation, review, schedule statuses, Add to Bill, Restore, Stop, Start, early settlement
  preparation, statement inclusion data, history.
- Recurring arrangements (water supply only): creation, group status, participation, zone tasks, execution during
  bill generation, history.
- System invoices for other slices: connection fee (slice 2), reconnection fee, fixed and consumption charges, late
  fees and service fees (billing slice), Service Request invoices (SR slice).
- Charge items and their SPIs for receipts, billing and statements; the opening item handler for customer receivable
  and instalments receivable; the import of existing schedules.
- Invoice list, profile, batch profile, the two essential reports and the operational registers in §4.10.

**Out of scope:** §0 "does not own", and new non-water invoicing (D-S3-66).

**FR-11 §88 disposition** (S5-R1-1):

| §88 item | Disposition |
|---|---|
| 88.1 (FR-11-521): service and goods invoices, batch processing, customer selection | §4.1–§4.4; checks 1–6 |
| 88.1: concession, surcharge, free issue | §4.2; checks 5, 6 |
| 88.1: instalment billing, recurring billing | §4.5, §4.6; checks 7–9, 11 |
| 88.1: accounting integration, status management | §4.4, §4.7; checks 4, 5, 7, 10 |
| 88.1: reporting | §4.10: the two PO3 R5 reports and three registers; the rest 3.1 Phase 1 (O10, PO3 R5 minimum set) |
| 88.1 for non-water customers | refused in 3.0 except migrated schedules (PO2 B4, PO3 R2; D-S3-66, O8) |
| 88.2 excluded items (multiple configurations, mixed batches, selling price, fixed-amount adjustments, concession and surcharge accounts, receivable transfer JEs, down payment, recurring goods/connection/instalment invoices, separate SA approval) | not built; enforced by §4.1–§4.6. **Except** "separate Instalments Receivable" and "receivable transfer JEs when instalments become payable": superseded by PO1 Q09 (D-S3-62) |
| 88.3 deferred (waivers, general invoice reversal, credit and debit notes, goods returns, approval limits, loans) | not in 3.0 (§0; PO2 D2, PO1 RC-14, PO2 B3) |
| 88.4 account names and codes | client COA Master, bound by L3-12 |
| 88.4 posting sequence standard and its scope | D-S3-61: per-org settlement sequence |
| 88.4 stock cost allocation across group customers | O3 |
| 88.4 group instalment rounding | O7 |
| 88.4 concession and surcharge rounding | O4 |
| 88.4 non-water billing in zones without bill generation | O8 (migrated schedules only) |
| 88.4 correction and reversal detail | §4.8, O9 |
| 88.4 zero-value service invoices | O6 |
| 88.4 invoice number formats | INV by slice 1 §4.6 (PO1 Q10) |
| 88.4 output fields and layouts, report formats | outputs slice; Priority 03 documents (15 Jan) |

## 3. Data model (`schema/invoice/`)

All tables carry `org_id`; child rows copy it through a composite FK. Standard split RLS (slice 1 §4.3). Money is
`numeric(14,2)`; unit costs `numeric(18,4)`.

| Table | Key columns and rules |
|---|---|
| `invoice_batch` | `id`, `org_id`, `batch_no` (`IB-0000001`, per org; O1), `invoice_type` (`SERVICE`, `GOODS`), `billing_method` (`ONE_TIME`, `INSTALMENT`, `RECURRING`), `supply_type`, `invoice_date`, `description`, `revenue_head_node_id` (service), `amount` (service, per customer), `warehouse_id` (goods), `selection jsonb` (include method, groups, exclusions), `instalment_first`, `instalment_remaining_count`, `sr_id`, `status` (`DRAFT`, `ACCEPTED`, `COMPLETED`), `config_hash`, `accepted_hash`, `accepted_by`, `accepted_at`, `last_error`, `processed_by`, `processed_at`, `version`. Unique (`org_id`, `batch_no`). |
| `invoice_batch_customer` | `org_id`, `batch_id`, `account_id`, `list_no`. PK (`batch_id`, `account_id`) (FR-11-040). |
| `invoice_batch_line` | Goods configuration: `org_id`, `batch_id`, `line_no`, `item_id`, `qty_per_customer`, `adjustment_type` (`NONE`, `CONCESSION`, `SURCHARGE`), `adjustment_pct numeric(7,4)`, `confirmed_hash` (null = not confirmed). Unique (`batch_id`, `item_id`) (FR-11-048). |
| `invoice_batch_stock` | The user's stock batch choice: `org_id`, `batch_id`, `item_id`, `stock_batch_id`, `seq`. |
| `invoice` | `id`, `org_id`, `invoice_no`, `invoice_monthly` (slice 1, type INV), `batch_id`, `account_id`, `invoice_type`, `generation` (`MANUAL`, `METER_READING`, `SYSTEM`, `MIGRATED`), `system_kind` (`NEW_CONNECTION_FEE`, `RECONNECTION_FEE`, `FIXED_CHARGE`, `CONSUMPTION_CHARGE`, `BULK_FIXED_CHARGE`, `BULK_WATER_CHARGE`, `LATE_FEE_NORMAL`, `LATE_FEE_RED`, `SERVICE_FEE_NORMAL`, `SERVICE_FEE_RED`, `RECURRING`, `SR_SERVICE`, null), `classification` (`WATER_SUPPLY`, `NON_WATER_SUPPLY`; derived from the supply type, FR-11-015), `supply_type`, `zone_id` (snapshots), `billing_method`, `invoice_date`, `effective_date`, `description`, `revenue_head_node_id`, `total_cost`, `concession_total`, `surcharge_total`, `payable_amount`, `free_issue bool`, `sr_id`, `recurring_arrangement_id`, `bill_ref`, `source_key`, `posting_batch_id`, `legacy_ref`, `created_by`, `created_at`. `invoice_no` is null only for `MIGRATED` headers. Unique (`org_id`, `invoice_no`); unique (`org_id`, `source_key`) where not null (duplicate prevention, FR-11-036, -467). **Append-only** except `posting_batch_id` at insert. |
| `invoice_goods_line` | `org_id`, `invoice_id`, `line_no`, `item_id`, `item_code`, `item_name`, `uom`, `quantity`, `cost`, `adjustment_type`, `adjustment_pct`, `adjustment_amount`, `payable`. Append-only. |
| `invoice_goods_alloc` | `org_id`, `invoice_id`, `line_no`, `stock_batch_id`, `quantity`, `unit_cost`, `cost`, `stock_movement_id` (from the inventory slice). Append-only. |
| `instalment_plan` | `id`, `org_id`, `invoice_id` (unique), `account_id`, `origin` (`ISSUED`, `MIGRATED`), `legacy_schedule_id` (unique per org where not null), `total`, `first_amount`, `regular_amount`, `count`, `status` (`RUNNING`, `STOPPED`, `COMPLETED`), `version`. |
| `instalment` | `org_id`, `plan_id`, `line_no`, `amount`, `schedule_status` (`UPCOMING`, `NEXT_BILL`, `BILLED`, `EARLY_SETTLED`), `added_to_bill bool`, `charge_item_id`, `bill_ref`, `legacy_line_id`, `opening_recognised bool`. PK (`plan_id`, `line_no`). |
| `charge_item` | `id`, `org_id`, `account_id`, `invoice_id`, `plan_id`, `line_no` (null for a one-time invoice), `kind` (`INVOICE`, `INSTALMENT`, `OPENING`, `ADJUSTMENT`), `settlement_seq bigint`, `amount`, `settled_amount`, `payable_date`, `bill_ref`, `revenue_head_node_id`, `overdue bool` (written only by the billing slice, D-S3-65), `overdue_set_at`, `statement_status` (`NOT_POSTED`, `POSTED`), `statement_ref`, `opening_item_key`, `reversed_by_batch_id`, `version`. Unique (`org_id`, `settlement_seq`); unique (`plan_id`, `line_no`) where not null; unique (`invoice_id`) where `kind = 'INVOICE'`; check `0 ≤ settled_amount ≤ amount`. Index (`org_id`, `account_id`, `settlement_seq`) where `settled_amount < amount`. |
| `charge_settlement` | Append-only: `id`, `org_id`, `charge_item_id`, `amount` (positive settles, negative restores), `source` (`DIRECT_PAYMENT`, `AGENCY_PAYMENT`, `ADVANCE_UTILISATION`, `JOURNAL_ADJUSTMENT`, `RESTORATION`, `CORRECTION_REVERSAL`), `source_doc_type`, `source_doc_id`, `source_doc_no`, `posting_batch_id`, `restores_id`, `at`. |
| `settlement_seq_counter` | Per org: `next`. Locked `for update` (level 0). |
| `recurring_arrangement` | `id`, `org_id`, `ref` (`RA-0000001`; O1), `supply_type`, `revenue_head_node_id`, `description`, `amount`, `status` (`ACTIVE`, `INACTIVE`), `created_by`, `created_at`, `version`. |
| `recurring_participant` | `org_id`, `arrangement_id`, `account_id`, `status` (`ACTIVE`, `STOPPED`, `CANCELLED`), `last_invoice_date`. PK (`arrangement_id`, `account_id`). |
| `recurring_execution` | `org_id`, `arrangement_id`, `account_id`, `billing_period`, `zone_id`, `invoice_id`. PK (`arrangement_id`, `account_id`, `billing_period`) (FR-11-311, -319). |
| `invoice_activity` | Append-only history for batches, plans and arrangements: `org_id`, `subject_kind`, `subject_id`, `activity`, `before jsonb`, `after jsonb`, `reason`, `by`, `at`. |
| Counters | `invoice_batch_counter`, `recurring_counter` per org, locked `for update`. |

Zone-wise recurring tasks are not stored: they are the active participants grouped by the account's **current** zone
at execution (FR-11-289, -306..309).

## 4. Behaviour

### 4.1 Invoice entry batches (FR-11 §6–§11, §51–§56)

**Roles:** OPERATOR, SUPERVISOR and SYSTEM_ADMINISTRATOR create and process; OBSERVER and MONITOR read
(FR-11-004..009). Admin web only (FR-11-010). No separate approval and no password (FR-11-008): the final action
confirmation is the Confirm step.

**Stages** (FR-11-054..057): a DRAFT batch is edited through `PUT …/invoice-batches/{id}` stage by stage. Every
change recomputes `config_hash`; a change to any field in FR-11-340 after acceptance clears `accepted_hash`
(acceptance invalidated, FR-11-340/341), and a goods line change clears every line's `confirmed_hash` (automatic
reset, §4.2).

**Customer selection** (FR-11 §8–§11):
- Supply type: Standard by default; Bulk or RO (when enabled) by deliberate choice. Non-water is refused in 3.0
  (D-S3-66); inactive supply types are refused (FR-11-013).
- One include method: specific accounts, by status (Pending, Connected, Disconnected), or by groups of **one** group
  category (tariff, zone, GN division, valve, society, cluster), filtered to the supply type (FR-11-064..074).
- Exclusions: specific accounts, all Disconnected, all Pending; combined, each account excluded once
  (FR-11-075..080).
- The resolved list is stored in `invoice_batch_customer` (unique account). The count is returned with every change
  (FR-11-084..087). A batch holds at most **2,000** accounts (`INVOICE_BATCH_TOO_LARGE`; O2).
- Disconnected accounts (either DISCONNECTED status of slice 2 D-S3-153) may be selected for one-time invoices;
  instalment and recurring billing of a disconnected account is suspended by the billing rules, not by selection
  (FR-11-069). DECLINED accounts are never selected.

**Review and acceptance** (FR-11-331..341): `GET …/{id}/review` returns the final list (sortable by account or
premises, paged, printable) and the configuration summary; for goods, the availability result (§4.2).
`POST …/{id}/accept {configHash}` stores `accepted_hash = config_hash` only if the hash matches and every goods line
is confirmed.

**Processing** (`POST …/{id}/process {acceptedHash}`; FR-11-342..359): Proceed Now for one-time and instalment,
Make Recurring for recurring; the UI shows Confirm and Back first. In **one transaction**:
1. Lock the batch row `for update`; it must be ACCEPTED with `accepted_hash = config_hash = acceptedHash`
   (`INVOICE_BATCH_NOT_ACCEPTED`). A COMPLETED batch returns its result (idempotent retry).
2. Re-read the selected accounts inside the transaction (slice 2 `CustomerAccountQuery.byIds`; slice 2 offers no
   account lock to other slices, and none is needed: a status change racing the batch leaves an invoice that would
   also have been valid a moment earlier) and re-validate every rule of FR-11-353. An account is valid when it still
   belongs to the org, its supply type equals the batch's, and its status (slice 2 D-S3-153; DECLINED
   never) still passes the batch's include and exclude rules (§4.1); the revenue head
   is active and `revenue_invoicing`; the instalment plan is valid; the invoice date is allowed (open period, slice 1
   backdating limits).
3. Make Recurring: create the arrangement and participants (§4.5) and stop; no invoice, no posting (FR-11-352).
4. Goods: `GoodsIssueHandler.prepareIssue(...)` (§4.2).
5. Allocate one INV number per invoice in list order (slice 1 `DocumentNumbers`, by the invoice date), and the
   settlement sequence numbers of the one-time charge items.
6. `post` one batch, `sourceEventKey = IB:<batchId>`, with one or two JEs per invoice (§4.4).
7. Insert invoices, lines, allocations, plans, instalments and charge items; `GoodsIssueHandler.applyIssue`; batch →
   COMPLETED with the result summary (FR-11-360); history and audit.

Any failure rolls the whole transaction back; the batch stays ACCEPTED and `last_error` is written in a separate
transaction so the user sees the processing status and errors (FR-11-357..359).

**Service Request link** (FR-11 §74, PO3 R3): a batch may carry `sr_id`; then it holds exactly one account, which must
be the SR's responsible account. `ServiceRequestLink.lockUnclosed(orgId, srId, accountId)` is called in step 2. The
same pricing, stock and accounting rules apply.

**Combined SR contribution** (FR-19-115..118; added in rev 4 for slice 10 S10-R2-1). When the service request slice
processes a goods or service batch together with an MCN in one transaction, it does not call the endpoint above. It
calls `InvoiceBatchContribution` (exported here, SYNC, `@Transactional(MANDATORY)`):
- `prepare(orgId, batchId, acceptedHash)` runs steps 1, 2, 4 and 5 unchanged (batch row, then the SR through
  `ServiceRequestLink.lockUnclosed`, then stock, then counters) and returns the JE drafts of step 6 without posting.
  A batch without `sr_id`, or a Make Recurring batch, is refused (`INVOICE_BATCH_NOT_SR_COMBINABLE`); a COMPLETED batch
  returns `ALREADY_COMPLETED` with its stored result.
- `apply(prepared, postedBatch)` runs step 7 and stores the caller's ledger batch id on the batch.
- `lockBatches(orgId, batchIds)` (rev 6, spec 23 D-S3-127) locks every batch row of the combined run `for update` in
  ascending id before any `prepare` of the transaction; each `prepare` then finds its row held. With several batches
  this keeps every batch row ahead of the SR row and the counters.
- The caller makes the transaction's one `post` with its own `sourceEventKey`, which makes the whole combined
  processing idempotent (the SR slice defines the key). The normal endpoint above keeps its own one-post path and
  `IB:<batchId>` key. Either path completes the batch once: the batch row lock and the COMPLETED check serialise
  them.

### 4.2 Goods invoices (FR-11 §14–§23)

**Lines:** one line per item (FR-11-048); item data comes from the inventory slice and is never typed
(FR-11-106/107). Each customer receives every line at `qty_per_customer`.

**Availability** (D-S3-68): `GoodsIssueHandler.check(orgId, warehouseId, requirements)` returns, per item, the total
required (quantity × customer count), the available quantity in the warehouse and the eligible stock batches. A
shortage lists item, required, available and shortage (FR-11-123) and blocks acceptance and processing
(`STOCK_INSUFFICIENT`). Fractional quantities follow the item's unit (FR-11-115). Nothing is reserved.

**Stock batch choice and costing** (FR-11-120..122, O3): the user orders the eligible stock batches per item
(`invoice_batch_stock`). At processing the handler allocates customer by customer in list order, taking each batch in
the chosen order. Each customer's line cost = Σ (quantity from the batch × batch unit cost), rounded half-up to 2
decimals per allocation; the inventory slice reconciles the rounding difference on the final issue from a batch
(FR-11-116/117). So customers of one batch may have different costs.

**Adjustment** per line (FR-11 §17–§19): `NONE`, `CONCESSION` 0–100 %, or `SURCHARGE` ≥ 0 % with no upper limit;
percentages only. Per invoice line: `adjustment_amount = round_half_up(cost × pct / 100, 2)`; payable = cost −
concession or cost + surcharge (O4). Inventory cost is never changed (FR-11-113/114).

**Confirmation and reset** (FR-11 §21–§22): `POST …/lines/{n}/confirm-adjustment {pct, hashOfLineAndCost}` stores
`confirmed_hash`. The API refuses acceptance while a line with an adjustment is unconfirmed
(`ADJUSTMENT_NOT_CONFIRMED`). Adding, removing or replacing an item, a quantity change, a stock batch choice change or
anything that changes cost sets every line's adjustment back to `NONE` with `confirmed_hash = null`, and the response
says so (`adjustmentsReset = true`). The input-focus lock is a UI rule on top of this API rule.

**Free issue:** a 100 % concession makes the line payable zero (FR-11-146..148). An invoice whose payable total is
zero is `free_issue = true`, "Free Issue – No Payment Required": no receivable, no revenue JE, no charge item, no
instalment plan (FR-11-149..151, -204). A mixed invoice is payable for its total (FR-11-152/153).

**Processing** (D-S3-67): goods batches carry `invoice_date` = the processing date (`GOODS_INVOICE_DATE`
otherwise). `prepareIssue` locks the chosen stock batch rows `for update` in ascending id (level 0), re-checks
availability (`STOCK_INSUFFICIENT`), and returns per invoice and line the allocations, unit costs and costs, plus the
cost lines (Dr GOODS_ISSUE_EXPENSE, Cr each item's inventory account). No negative stock (FR-11-125).

### 4.3 Service invoices (FR-11 §13)

One revenue head, one line, one amount, one description (FR-11-020..024). The revenue head is a posting node with
`revenue_invoicing` (slice 3), active, chosen as an explicit line; a node with children requires a posting child
(FR-11-098..100). Amount > 0 (O6). No concession or surcharge (FR-11-102).

### 4.4 Accounting (FR-11 §57–§63; AE-001, AE-012..019)

| Invoice | JE (effective date `DOCUMENT_DATE` = invoice date; goods cost `CONFIRMATION_DATE` = processing date) |
|---|---|
| Service, one-time | `SERVICE_INVOICE`: Dr CUSTOMER_RECEIVABLE (the account's subledger) / Cr the revenue head |
| Service, instalment | `SERVICE_INVOICE_INSTALMENT`: Dr INSTALMENTS_RECEIVABLE / Cr the revenue head (AE-018) |
| Goods, any | `GOODS_ISSUE_COST`: Dr GOODS_ISSUE_EXPENSE / Cr inventory, at total cost (AE-012), even when free |
| Goods, one-time, payable > 0 | `GOODS_ISSUE_REVENUE`: Dr CUSTOMER_RECEIVABLE / Cr GOODS_ISSUE_REVENUE, at the payable (AE-013) |
| Goods, instalment | `GOODS_ISSUE_REVENUE_INSTALMENT`: Dr INSTALMENTS_RECEIVABLE / Cr GOODS_ISSUE_REVENUE (AE-019) |

No concession expense or surcharge revenue account exists (FR-11-392..394). Each JE carries the invoice as source
document and the invoice description as narration (FR-11-096). Charge items: a one-time invoice gets one
`INVOICE` item with the next settlement sequence number; an instalment invoice gets none until an instalment becomes
payable (§4.6).

**System invoices** (FR-11 §72–§73, AE-002..009, AE-011): `SystemInvoices.prepare(orgId, accountId, kind,
revenueHead?, amount, invoiceDate, sourceKey, billRef?, method?)` returns the INV number, the draft and the pending
rows; `apply(prepared, batch)` inserts them. The type is the slice 3 type of that charge (the billing types of
AE-002..009, `RECURRING_SERVICE_INVOICE` for AE-011). `source_key` uniqueness prevents duplicates (FR-11-467):
`BILL:<billRef>:<kind>`, `RCF:<disconnectionRef>`, `NCF:<accountId>`, `REC:<arrangementId>:<accountId>:<period>`. One
revenue head per invoice; the billing slice issues separate invoices per head (FR-11-460/461).
- **Connection fee** (`ConnectionFeeInvoicer.issue`, slice 2 §4.5 step 5): inside the registration transaction,
  which has no other `post`, so it prepares and posts itself; one-time or instalment (FR-11-177, AE-004).
- **Reconnection fee** (rev 6, spec 23 S13-R1-1): `ReconnectionFee.prepare(orgId, accountId, disconnectionRef, date)`
  is called by the disconnection's own transaction (the SR resolution, after its meter event's system invoices) and
  returns the `SystemInvoices` draft for the `reconnection_fee` of the account's tariff version in force on the date
  (slice 2; the caller holds the zone `for share`, so no tariff revision can interleave), or nothing when it is 0;
  `apply(prepared, batch)` inserts it after the caller's single `post`. Dated on the disconnection date,
  `source_key = RCF:<disconnectionRef>` (AE-009). Never for a customer-request disconnection. No outbox consumer issues
  it; `CustomerAccountDisconnected` stays an information event.
- **Billing invoices** (fixed, consumption, bulk, late fees, service fees) and **recurring invoices** are prepared
  inside the billing slice's bill transaction (D-S3-64).

### 4.5 Recurring arrangements (FR-11 §39–§50; PO3 R2)

- **Creation** through Make Recurring: service batches only, water supply accounts only (D-S3-66); no goods, no new
  connection fee, no instalment (FR-11-178/179). Creates the arrangement (`RA-` number), one ACTIVE participant per
  account, history. No invoice, revenue or receivable (FR-11-283/284).
- **Group status** (`POST …/recurring-arrangements/{id}/activate|deactivate`): an INACTIVE arrangement generates
  nothing; reactivation does not reactivate STOPPED or CANCELLED participants (FR-11-291..295).
- **Participation** from the account profile (FR-11-296..305): Stop, Cancel (final), Reactivate (from STOPPED,
  only if the arrangement is ACTIVE and the account eligible). No issued invoice is touched.
- **Zone tasks:** at execution, participants are grouped by the account's current zone; a zone transfer keeps the
  participation and its status, and the period key stops a second charge (FR-11-306..311).
- **Bill generation** (billing slice): before a zone run, `RecurringBilling.pendingTasks(orgId, zoneId, period)`
  returns arrangement, revenue head, description, eligible count and value for the confirmation dialog
  (FR-11-312..314). In each account transaction, `RecurringBilling.prepare(accountId, period, billDate, billRef,
  skippedArrangementIds)` returns the recurring invoice drafts for ACTIVE arrangements with an ACTIVE participant, a
  CONNECTED account and no `recurring_execution` row for the period, except the arrangements the Bill Task skipped
  for this cycle (FR-12 §23; rev 5); `apply` inserts the invoices and execution rows. A disconnected or skipped account
  gets nothing and no catch-up later (FR-11-320..325, FR-12-177). The run cannot leave out an eligible task silently
  (FR-11-317): only the explicit, recorded Bill Task skip does.

### 4.6 Instalment plans (FR-11 §26–§38)

**Configuration and validation** (FR-11-189..207): First Instalment (input, > 0, ≤ payable), number of remaining
instalments (whole number ≥ 1), balance and regular amount computed: `regular = floor_to_cent(balance / n)`, the last
instalment takes the remainder, so the sum is exactly the payable (O7). For goods batches with different costs per
customer, the first instalment is the entered amount for every customer and must not exceed the smallest payable;
regular amounts are computed per invoice (O7). The full breakdown is shown and confirmed in review. A free issue or a
zero payable cannot have a plan.

**At issue:** the plan is RUNNING; line 1 is NEXT_BILL, the rest UPCOMING. No charge item yet. The first instalment
is not collected at issue (FR-11-193).

**Billing an instalment** (`InstalmentBilling`, called by the billing slice in each account's bill transaction;
FR-11-220..224, AE-020/021):
- `prepare(accountId, billDate, billRef)` locks the account's RUNNING plans and their NEXT_BILL instalments
  `for update`. It returns one JE `INSTALMENT_DUE` with one line pair per instalment, Dr CUSTOMER_RECEIVABLE /
  Cr INSTALMENTS_RECEIVABLE, in plan order and then line order. It allocates one settlement sequence number per
  instalment in that order, even in one bill (FR-11-376..378).
- `apply(prepared, batch)`: the instalments become BILLED with a charge item each (`payable_date` = bill date); then,
  per plan, the next UPCOMING line becomes NEXT_BILL, or the plan becomes COMPLETED when none is left.
- STOPPED plans are skipped. The billing slice does not run bills for a disconnected account, so its instalments wait
  (FR-11-243..249).
- **After early settlement** (FR-11-275): if the plan's regular NEXT_BILL line was settled early since the last bill,
  this bill bills nothing new for the plan; the next UPCOMING line becomes NEXT_BILL after it.

**Add to Bill / Restore** (`POST …/instalment-plans/{id}/add-to-bill {upToLine}`, `…/restore {line}`;
FR-11-226..235): Add to Bill marks the next UPCOMING lines in sequence as NEXT_BILL with `added_to_bill`. Restore
returns the **last** added line that is still NEXT_BILL to UPCOMING; the regular line cannot be restored. No posting.

**Stop / Start** (FR-11-236..242): plan status only; nothing billed or settled changes. Reconnection never restarts a
stopped plan.

**Early settlement** (FR-11 §36; AE-022/023), called by the receipts slice inside its receipt or advance-utilisation
transaction: `InstalmentEarlySettlement.prepare(accountId, [(planId, lineNo)…])` locks the plans and lines, checks per
plan that the selected lines are the earliest unpaid not-yet-billed lines with none skipped (`INSTALMENT_SEQUENCE`),
returns the transfer draft (Dr CUSTOMER_RECEIVABLE / Cr INSTALMENTS_RECEIVABLE, one line pair per instalment) and
allocates the charge items' settlement numbers. `apply(prepared, batch)` sets the lines EARLY_SETTLED with their
charge items. The receipts slice settles those items **in full** in the same batch (FR-11-258/259); a partial amount
is refused by `ChargeItems.settle` for an `INSTALMENT` item that is not yet billed (`INSTALMENT_FULL_ONLY`). Automatic
allocation never selects unbilled instalments (FR-11-257, -449).

**Statement inclusion** (FR-11 §37): early-settled items stay `NOT_POSTED` until the statement slice includes them;
they create no revenue, receivable or payable when shown (FR-11-273).

**Plans after issue:** no new plan for an issued invoice and no editing of amounts or count (FR-11-208..212).

### 4.7 Charge items and settlement (FR-11 §64–§71)

**SPI `invoice.api.ChargeItems`** (SYNC, `@Transactional(MANDATORY)`), for the receipts, billing and statement
slices:
- `lockOpen(accountId)`: locks the account's charge items with an unsettled amount `for update` in settlement
  sequence order and returns them with amount, settled, overdue, revenue head and invoice. Unbilled instalments are
  not charge items, so automatic allocation cannot reach them.
- `settle(itemId, amount, source, sourceDoc, batchId)`: after the caller's `post`; checks `amount > 0` and
  `settled + amount ≤ amount` (`CHARGE_OVERSETTLED`), writes `charge_settlement`, updates `settled_amount` and
  returns the settlement id.
- `restore(settlementIds, reason, batchId)`: for a receipt reversal or a settlement modification; writes one negative
  settlement (`RESTORATION`, `restores_id`) per named settlement not yet restored (`SETTLEMENT_ALREADY_RESTORED`
  otherwise) and returns them (PO2 D1/D3). The caller names the settlements, including those made from an advance.
- `addAdjustment(accountId, amount, revenueHead?, sourceDoc, batchId)`: for the customer journal handler (slice 6
  §4.8); creates an `ADJUSTMENT` charge item with the next settlement sequence number.
- `markOverdue(accountId, itemIds, overdue)`: billing slice only (D-S3-65).
- `markStatementPosted(itemIds, statementRef)`, `unposted(accountId)`: statement slice.

**Lock order** (all D-S3-35 level 0, before `post`; S5-R1-4):
- **Settlement commands** (receipts, billing, statements): the caller's own rows (slice 4: monetary account → cheque
  → FTV; slice 6: the receipt) → instalment plans → instalments → charge items (ascending settlement sequence) → the
  settlement sequence counter.
- **Batch processing:** the invoice batch row → the SR row (`ServiceRequestLink.lockUnclosed`) → stock batch rows
  (ascending id, `GoodsIssueHandler.prepareIssue`) → counters (settlement sequence, INV numbers). Availability and the
  SR state are re-checked under these locks.
- The inventory and SR slices take their own rows in this order when invoked from here.

**Statuses** (derived, FR-11-407..429):

| Status | Rule |
|---|---|
| Financial status of an item | Upcoming (unbilled instalment), Paid (settled = amount), Partially Paid & Due/Overdue, Due/Overdue (by `overdue`), Free Issue – No Payment Required (free invoice) |
| Invoice settlement status | Unsettled, Partially Settled, Fully Settled (Σ settled over the invoice's payable; unbilled instalments count as unsettled, FR-11-421/422), Free Issue |
| Statement status | `statement_status` per item |

Settlement creates no revenue (FR-11-445). Every settlement keeps its source (direct payment, agency payment, advance
utilisation, journal adjustment) and the revenue head of its item (FR-11-451..455).

**Opening items** (slice 3 §4.6): this slice implements `OpeningItemHandler` for CUSTOMER_RECEIVABLE and
INSTALMENTS_RECEIVABLE.
**Schedule import first** (`InstalmentImport.importSchedule(...)`, migration slice, non-posting; PO1 Q25, PO2 B2/B3;
S5-R1-2). It runs for every legacy schedule **before** any opening entry of that org:
- Creates a `MIGRATED` invoice header (no JE, no INV number: `invoice_no` null, `legacy_ref` kept), the plan
  (`origin = MIGRATED`, `legacy_schedule_id`) and **every** line of the schedule, in its legacy sequence, with
  `legacy_line_id` and a status from the legacy line: `BILLED` (billed before cut-off) or `UPCOMING`. Loan, fund,
  recovery, concession and connection plans alike; interest is never recalculated.
- Idempotent: unique (`org_id`, `legacy_schedule_id`). The same payload again returns the existing plan; a different
  payload is refused (`IMPORT_CONFLICT`) and goes to the migration review.
- Lines carry no balance: the GL and the charge items come only from the opening entries below.

**Opening items** (`OpeningItemHandler` for CUSTOMER_RECEIVABLE and INSTALMENTS_RECEIVABLE; slice 3 §4.6). The key
alone decides the target, in the same transaction as the opening entry:

| Key and node | Effect |
|---|---|
| `INSTALMENT:<schedule_id>:<line_no>` on INSTALMENTS_RECEIVABLE | the line must exist and be `UPCOMING` with an amount equal to the entry (`OB_AMOUNT_MISMATCH`); it is marked `opening_recognised` |
| `INSTALMENT:<schedule_id>:<line_no>` on CUSTOMER_RECEIVABLE | the line must exist and be `BILLED`, with entry ≤ line amount; it gets its `INSTALMENT` charge item for the outstanding amount (the `(plan_id, line_no)` unique key) |
| `BILL_LINE:…` or `NEW:…` on CUSTOMER_RECEIVABLE | an `OPENING` charge item for the amount |
| an `INSTALMENT:` key whose line is missing | `OB_SCHEDULE_REQUIRED` |

- A line or key already recognised is refused (`OB_DUPLICATE`). Slice 3 already makes one entry per key, so a replay
  of the same entry returns the existing item.
- Settlement sequence numbers follow the legacy date order that the migration supplies.
- A BILLED line paid in full before cut-off has no opening entry and no charge item. It still counts as billed for the
  plan's progress.
- The migration slice's reconciliation (slice 3 §5) compares, per plan, the unbilled lines with the Instalments
  Receivable entries and lists every unrecognised line.

Non-water schedules run as in O8.

### 4.8 Corrections (FR-11 §77)

Issued invoices are never edited or deleted (FR-11-483/484); the tables are append-only. General invoice reversal is
not in 3.0 (PO2 D2). The one exception, the fixed and consumption charge reversal for reopening the latest closed bill
(FR-11-487/488), is driven by the billing slice through `SystemInvoices.prepareCorrectionReversal(invoiceIds)`. It
returns a reversing draft: Dr the revenue head for the invoice amount, Cr CUSTOMER_RECEIVABLE for the unsettled part
and Cr CUSTOMER_ADVANCE for any settled part. `apply` closes each charge item with a `charge_settlement` of source
`CORRECTION_REVERSAL` for its unsettled part, sets `reversed_by_batch_id`, and leaves earlier settlements unchanged.
A second reversal of the same invoice is refused (`INVOICE_ALREADY_REVERSED`). The detailed reopening rules belong to
the billing slice (O9).

### 4.9 Search, profiles and audit (FR-11 §78–§80, §86)

- `GET …/invoices` filters by every FR-11-490 field; `GET …/invoices/{id}` returns the FR-11-495 profile with its
  journal entries, settlements and statements; `GET …/invoice-batches/{id}` the FR-11-497 batch profile.
- Every action of FR-11-514 is audited with the FR-11-515 fields; plan and arrangement history is in
  `invoice_activity`.
- Snapshots on the invoice (supply type, zone, item code and name, costs) keep issued invoices unchanged by later
  master changes (FR-11-516/517).

### 4.10 Reports in 3.0

| Report | Content |
|---|---|
| **Instalment Balance & Schedule Report** (PO3 R5) | per account and plan: invoice, original amount, plan, each line with schedule status, billed and settled amounts, statement status, unbilled balance (equals the INSTALMENTS_RECEIVABLE subledger), plan status (FR-11-506 subset) |
| **Customer Outstanding & Arrears Report** (PO3 R5) | per account: billed outstanding (equals the CUSTOMER_RECEIVABLE subledger), overdue part, unbilled instalments, advance (slice 2 profile figures), ageing by bill cycles from the billing slice; filters by zone, supply type, status |
| Invoice Register | invoices by date, type, generation, method, revenue head, status (FR-11-505 subset) |
| Goods Issue Report | cost, concession, surcharge, free issue and payable per invoice and line, warehouse and stock batch (FR-11-507..509) |
| Recurring Arrangement Register | arrangements, participant counts by status, last execution (FR-11-510 subset) |

CSV now; Excel and PDF from the outputs slice. The remaining FR-11 §82–§84 reports are 3.1 Phase 1 (O10).

## 5. Migration rules (handoff to the migration slice)

- Existing instalment schedules are imported with `InstalmentImport` before the opening entries, and their lines
  keyed `INSTALMENT:<schedule_id>:<line_no>` (slice 3 §4.6).
- Billed outstanding amounts become charge items through the opening item handler, in legacy date order, so
  settlement seniority continues.
- Legacy recurring invoicing is never executed (slice 2 §0); water recurring arrangements are re-created in 3.0 by the
  org when wanted.

## 6. Contracts (task IN5-01)

**`invoice.api`** (new module `invoice`):
- **Exported for the SR slice:** `InvoiceBatchContribution` (`lockBatches` (rev 6), `prepare`, `apply`; §4.1, rev 4);
  `InvoiceQuery.bySr(orgId, srId)` (rev 6): the SR's batches with status and their invoices; `ReconnectionFee`
  (`prepare`, `apply`; rev 6, §4.4).
- **SPIs this slice implements:** `ChargeItems`, `SystemInvoices` (`prepare`, `apply`, `prepareCorrectionReversal`),
  `InstalmentBilling`, `InstalmentEarlySettlement`, `RecurringBilling`, `InstalmentImport`,
  `customers.api.spi.ConnectionFeeInvoicer` (slice 2), and `ledger.api.spi.OpeningItemHandler` for the two customer
  receivable roles (slice 3).
- **SPIs this slice defines and calls:** `invoice.api.spi.GoodsIssueHandler` (`check`, `prepareIssue`, `applyIssue`;
  implemented by the inventory slice) and `invoice.api.spi.ServiceRequestLink` (`lockUnclosed`; SR slice). This
  module ships their fakes (06 §10).
- **Output providers** (rev 7, spec 25 §0): this slice's existing document data, reports and dashboard data are
  delivered as `platform.api.output` `DocumentDataProvider`, `ReportProvider` and `IndicatorProvider` implementations;
  no new data or rule.
- **Events:** `InvoiceIssued`, `InvoiceBatchCompleted`, `InstalmentPlanChanged`, `RecurringArrangementChanged`.
- **Ledger symbols used** (owned by L3-01): roles `CUSTOMER_RECEIVABLE`, `INSTALMENTS_RECEIVABLE`,
  `CUSTOMER_ADVANCE`, `GOODS_ISSUE_EXPENSE`, `GOODS_ISSUE_REVENUE`, the inventory roles; types `SERVICE_INVOICE`,
  `SERVICE_INVOICE_INSTALMENT`, `GOODS_ISSUE_COST`, `GOODS_ISSUE_REVENUE`, `GOODS_ISSUE_REVENUE_INSTALMENT`,
  `INSTALMENT_DUE`, `RECURRING_SERVICE_INVOICE`, `NEW_CONNECTION_FEE` (one-time and instalment), `RECONNECTION_FEE`,
  and the billing types of AE-002..008 used through `SystemInvoices`. IN5-01 checks them against
  `sw3-transaction-types.csv` and asks L3-01's owner to add any gap.

**`ErrorCode` additions:**
- 400: `INVOICE_BATCH_TOO_LARGE`, `ADJUSTMENT_NOT_CONFIRMED`, `GOODS_INVOICE_DATE`, `INSTALMENT_PLAN_INVALID`,
  `INSTALMENT_SEQUENCE`, `INSTALMENT_FULL_ONLY`.
- 409: `INVOICE_BATCH_NOT_ACCEPTED`, `NON_WATER_INVOICING_DEFERRED`, `STOCK_INSUFFICIENT`, `CHARGE_OVERSETTLED`,
  `INVOICE_ALREADY_REVERSED`, `OB_SCHEDULE_REQUIRED`, `OB_AMOUNT_MISMATCH`, `IMPORT_CONFLICT`,
  `SETTLEMENT_ALREADY_RESTORED`.
- Reused: `OB_DUPLICATE`.
- Reused: `LEDGER_PERIOD_CLOSED`, `FUTURE_DATED`, `INTEGRATION_MISSING`.

**Decisions superseded:** D-003 (instalment selection in `billing.calc.InstallmentSelector`): 3.0 bills instalments
through `InstalmentBilling` (§4.6, IN5-07). Marked in `00-DECISIONS.md` by the 3.0 baseline, which removed the v2
`billing.calc` code (MB11-03 rebuilds the package).

**Removed (IN5-01):** the v2 contracts `InvoiceBillingApi` and `platform.api.installment` (`InstallmentSource` and its
DTOs and its `package-info.java`), with the fake `FakeInvoiceBillingApi` (`fakes.csv`); C2-01, a prerequisite,
removes their other users `ChargePlanQuery` and `ChargePlanPosting`.

**Release gating:** in non-test profiles, goods processing refuses with `INTEGRATION_MISSING` while
`GoodsIssueHandler` is a fake, and an SR-linked batch while `ServiceRequestLink` is a fake.

## 7. Task cards

| Id | Title | Est. (d) | Prerequisites |
|---|---|---|---|
| IN5-01 | Contracts, SPIs and fakes, `ErrorCode`, ledger symbol check with L3-01 (§6) | 1.0 | L3-01, C2-01, PI3-01 |
| IN5-02 | Schema, RLS, counters; `validate-schema.sh` green; review environment reset (§3) | 1.5 | IN5-01, L3-02 |
| IN5-03 | Charge items, settlement sequence, `ChargeItems` SPI, statuses (§4.7) | 2.5 | IN5-02, L3-05 |
| IN5-04 | Batches: selection, count, review, acceptance and invalidation (§4.1) | 3.0 | IN5-02, C2-07 |
| IN5-05 | Service invoices: one-time processing, posting, numbering, result summary, `InvoiceBatchContribution` with `lockBatches` (§4.1, §4.3, §4.4) | 2.5 | IN5-03, IN5-04, PI3-05 |
| IN5-06 | Goods invoices: lines, availability, adjustments, confirmation and reset, free issue, processing with `GoodsIssueHandler` (§4.2, §4.4) | 3.5 | IN5-05; client input Item master approval (12 Jan) |
| IN5-07 | Instalment plans: configuration, issue, billing SPI, Add to Bill, Restore, Stop, Start, early settlement SPI (§4.6) | 3.5 | IN5-05 |
| IN5-08 | System invoices: `SystemInvoices`, connection fee, `ReconnectionFee` (rev 6), correction reversal (§4.4, §4.8) | 2.0 | IN5-03, IN5-05, IN5-07, C2-08 |
| IN5-09 | Recurring arrangements and `RecurringBilling` (§4.5) | 2.5 | IN5-05, IN5-08 |
| IN5-10 | Opening item handler and schedule import (§4.7, §5) | 1.5 | IN5-03, IN5-07, L3-09 |
| IN5-11 | Search, profiles, audit, `InvoiceQuery.bySr`; the two essential reports and the registers (§4.9, §4.10) | 2.5 | IN5-06, IN5-07, IN5-09 |
| IN5-12 | E2E, concurrency and hardening | 2.0 | IN5-06, IN5-10, IN5-11 |

**Total: 28.0 ideal days.** Critical path IN5-01 → 02 → 03 → 05 → 07 → 10 → 12: about 15 days after L3-01. IN5-06
needs the approved item master (bound in `sw3-card-milestones.csv`); it builds on the `GoodsIssueHandler` fake until
the inventory slice delivers.

## 8. Acceptance checks

1. **Selection:** include by groups of one category, exclusions combined, each account once; the count matches the
   list; Non-water and inactive supply types are refused; 2,001 accounts are refused.
2. **Acceptance:** processing without acceptance is refused; any FR-11-340 change after acceptance requires a new
   acceptance; Back keeps the configuration.
3. **All or nothing:** a batch of 500 that excludes Disconnected accounts, with one account disconnected (or its
   supply type changed) before processing, creates no invoice, no stock movement and no JE, and shows the error; a retry
   after the account is removed from the batch creates exactly 499 invoices; a repeated process call returns the same
   result.
4. **Service:** one revenue head per invoice; Dr Customer Receivable / Cr revenue head; a non-`revenue_invoicing` node
   is refused.
5. **Goods:** 100 customers × 2 units with 150 available is refused with the shortage; two batches allocated in the
   chosen order give per-customer costs that sum to the stock cost; the AE-014..017 and FR-11-61.5 examples post
   exactly (cost 7,500.00, revenue 6,900.00); a free issue invoice posts cost only and has no charge item.
6. **Reset:** changing a quantity after confirming a 20 % concession resets every line to no adjustment and blocks
   acceptance until reconfirmed.
7. **Instalments:** 20,000.00 with first 10,000.00 and 5 remaining gives 6 lines summing to 20,000.00 (and a 1,000.00
   / 3 plan sums exactly); issue posts Dr Instalments Receivable; billing posts Dr Customer Receivable / Cr Instalments
   Receivable once per line with distinct settlement numbers, also for two plans billed in one bill; no revenue on
   billing.
8. **Add to Bill / Restore / Stop / Start:** behave as §4.6; a stopped plan is skipped; reconnection does not restart
   it.
9. **Early settlement:** settling line 3 before line 2 is refused; settling lines 1–3 before the first bill bills no
   line in that bill and line 4 in the next; a partial early settlement is refused; automatic allocation never takes an
   unbilled line.
10. **Seniority:** `lockOpen` returns items in settlement order, independent of invoice dates or numbers.
11. **Recurring:** water only; an inactive arrangement and a stopped participant generate nothing; a zone transfer
    mid-period does not charge twice; a disconnected account gets no catch-up after reconnection.
12. **System invoices:** the same `source_key` twice creates one invoice; a customer-request disconnection creates no
    reconnection fee.
13. **Opening items:** an imported schedule with 3 billed lines (one paid in full) and 5 unbilled lines, then its
    opening entries, yields 2 charge items and 5 recognised UPCOMING lines, and the subledgers equal the entries;
    importing the schedule twice returns the same plan; an unbilled key without a line, or with a different amount,
    is refused; a second entry for a recognised line is refused.
14. **Reports:** the Instalment Balance & Schedule Report's unbilled total equals the Instalments Receivable subledgers,
    and the Outstanding report's billed total equals the Customer Receivable subledgers.
15. **Release gating:** in the `prod` profile, goods processing is refused while `GoodsIssueHandler` is a fake.

## 9. Open points (defaults apply until answered)

| # | Point | Default |
|---|---|---|
| O1 | Batch ID and recurring arrangement reference formats (FR-11 §88.4 "Final Invoice Number formats" covers INV only) | `IB-0000001`, `RA-0000001`, per org, no monthly reference |
| O2 | Maximum accounts per Invoice Entry Batch | 2,000, processed in one transaction |
| O3 | Stock batch cost allocation across group invoice customers (FR-11 §88.4) | customer by customer in list order, batches in the user's order |
| O4 | Rounding of concessions and surcharges (FR-11 §88.4) | per line, half-up to 2 decimals (as PO3 R8 for late fees) |
| O5 | Goods invoice date other than the processing date (FR-11-403..405) | not allowed in 3.0 |
| O6 | Zero-value service invoices (FR-11 §88.4) | refused; amount > 0 |
| O7 | Instalment rounding, and group goods invoices with different values (FR-11 §88.4) | regular amounts rounded down to the cent, remainder on the last line; the first instalment is the entered amount for every customer and must not exceed the smallest payable |
| O8 | Migrated non-water schedules in zones without bill generation (FR-11 §88.4, PO2 B4) | their lines are billed by an operator-run instalment billing run per zone and month, through `InstalmentBilling`, with the same rules |
| O9 | Detailed reopening of the latest closed bill (FR-11-487/488) | billing slice spec; this slice supplies the reversing draft |
| O10 | FR-11 reports beyond §4.10 | 3.1 Phase 1 (PO3 R5 minimum set) |
