# 20 — Softwater 3.0: Item master, inventory and MCN

Status: DRAFT rev 9 (2026-12-15; rev 9 v2 `GrnSummaryApi` removed, §6, TF-4 withdrawn; rev 8 INV-8 and INV-9 replaced by card ids; rev 7 the PO round 4 answers, Q2; rev 6 output providers, spec 25), after review rounds 1–2; rev 4 adds combined stock locking for slice 13; rev 5 the
notification hooks (spec 24). Slice 10 of the 3.0 spec rewrite. Depends on slices 1–9
(`11-sw3-platform-and-identity.md` to `19-sw3-payment-vouchers.md`).
Release target: 3.0 go-live **2027-01-31**.

## 0. Relation to existing specs

**Requirements:**
- Client: FR-17 (item master and units), FR-18 (inventory and warehouses), FR-19 (MCN), ANN-03 AE-061..074.
- PO1: RC-05 (goods issue cost entry), RC-09 (no stock-count workflow), RC-13 (unused MCN returns), RC-14 (customer
  goods returns are purchases), RC-18 (inventory dates), #10 (MCN numbering), Q14/#14 (purchase return deferred),
  #24 (start afresh at 1 Jan 2027).
- PO2: B1 (Opening Stock entered manually: Dr Inventory / Cr Cumulative Fund), the A-table row "Global Item Master:
  developer drafts from legacy product lists, PO approves", D2 (unused MCN materials by Internal Stock Return; no
  universal reversal), F3 (`ITM` national), F4 (transition backdating switch), Priority 03 (wider reports in 3.1 P1).
- PO3: R4 (**Supplier Return** inside Inventory Adjustment), R5 (Stock Balance & Movement Report), R6 (Opening Stock
  manual), R7 (item master draft 5 Jan, approval by 12 Jan), R11 (backdating switch and period status independent).
- Precedence: PO3 > PO2 > PO1 > FR. PO3 R4 supersedes FR-18-101 and FR-18 §36 for 3.0; PO2 D2 limits FR-18 §59–§60
  (no Inventory Reversal Request in 3.0).

**Task disposition:** this slice owns the held INV-1..INV-9 (`sw3-held-baseline.csv`). They were v1-parity cards; each
is withdrawn into the 3.0 card that replaces it (§7, `sw3-task-disposition.csv`). INV-8 (complaints) moves to the
service request slice, which owns complaint reference data (`sw3-slices.csv`).

**What this slice owns:** the national item master (item types, specifications, units, conversions, items, new item
requests), warehouses and the `MAIN_WAREHOUSE` initializer (slice 1 §4.2), stock batches and balances, batch costing,
the implementations of `GoodsReceiptHandler` (slice 8) and `GoodsIssueHandler` (slice 5), Opening Stock, donation
stock, MCN, Internal Stock Return, warehouse transfers, non-usable stock, adjustment and write-off requests and their
approval, the PO3 R4 Supplier Return, stock warnings, the inventory month-end blocker and the inventory reports.

**What it does not own:** GRN documents (slice 8), goods invoices (slice 5), supplier liabilities (slice 7), service
requests and the combined GI + SI + MCN processing of FR-19-115..118 (service request slice, through the SPI of §6),
layouts (outputs slice), dashboards (FR-30, outputs slice; this slice supplies the data).

**Schema files:** new `schema/inventory/V1__inventory_baseline.sql`, `V2__inventory_rls.sql`. The precondition of
spec 11 §0 applies; IV10-02 is accepted only after the review environment reset and the PO login works.

## 1. Decisions taken in this file

| Id | Decision | Reason |
|---|---|---|
| D-S3-96 | **The item master is national data** in the global reference family of slice 1 §4.3: every authenticated session reads it; only platform scope writes it, through SYSTEM_ADMINISTRATOR endpoints. Organizations never copy it. Warning levels and all stock are org data. | FR-17-011..024, -180..183 |
| D-S3-97 | **Stock is kept in base units by batch and warehouse.** `stock_batch` (org) carries identity, cost and `remaining_value`; `stock_balance` (batch × warehouse) carries usable and non-usable quantities. Every writer locks the **batch row** `for update` (ascending id) before touching its balances. | FR-17-104..108, FR-18-019..020, -043..048, -171..173 |
| D-S3-98 | **Batch-wise actual cost; rounding closes on the last unit.** `unit_cost` numeric(18,4); each outward cost is `round_half_up(qty × unit_cost, 2)`, except an outward movement that leaves the batch with zero total quantity (all warehouses, usable and non-usable), which takes exactly `remaining_value`. FIFO and FEFO only suggest batches. | FR-18-049..062, -109..117; slice 5 §4.2 |
| D-S3-99 | **One `post` per inventory transaction.** Inventory is the poster for its own documents (Opening Stock, donation, MCN, Internal Stock Return, approved adjustments and write-offs, Supplier Return); it is a contributor inside the GRN (slice 8) and goods invoice (slice 5) posts. Transfers and non-usable classification post nothing. | FR-18-349..357, AE-071 |
| D-S3-100 | **Approval requests** (adjustment, write-off) are made by OPERATOR or SUPERVISOR and decided by SYSTEM_ADMINISTRATOR; approval and processing are one transaction dated the approval date. Adjustments need a Support Ticket link (FR-18-248); write-offs take one optionally (O6). Pending requests block month-end. | FR-18 §46–§56, -364; RC-18; slice 3 §4.3 |
| D-S3-101 | **Dates:** ordinary movements use the confirmation date (`ENTRY_DATE`). Under the transition switch (PO2 F4, PO3 R11) an inventory-owned movement may take an earlier date if the org switch is on, the period is OPEN, the date is on or after 2027-01-01 and not earlier than the latest movement of any batch and warehouse it touches (chronological order, RC-18). | FR-18-297..304; slice 3 §4.3 |
| D-S3-102 | **Inventory accounts:** each item type names a Global Default inventory leaf (`inventory_global_node_id`; null = the node bound to role `INVENTORY`). Inventory lines are explicit lines on the org copy of that node. All other accounts come from roles (§6). | FR-18-351/352; slice 3 D-S3-31/32 |

## 2. Scope

**In scope (3.0):** FR-17-254, FR-18-391 and FR-19-210, with:
- "Alternative Supplier Return processing" delivered as the PO3 R4 Supplier Return;
- "Inventory Reports" and "Material Consumption Reports" limited to §4.12. The other FR-17 §47, FR-18 §75 and FR-19 §38
  reports follow in 3.1 Phase 1 under PO2 Priority 03 ("wider reporting … may follow in 3.1 Phase 1") and PO3 R5,
  which sets the 3.0 minimum (O9).

**Out of scope** (FR-17 §51–§52, FR-18 §84–§85, FR-19 §46–§47): serial numbers, barcodes, QR codes, stock reservation,
negative stock, average costs, stock in transit, a stock-count workflow (RC-09), purchase returns and reversals
(Q14/#14), customer goods returns against invoices (RC-14), Inventory Reversal Requests (PO2 D2), tool custody, fixed
asset capitalization, separate inventory month-end.

## 3. Data model (`schema/inventory/`)

**National tables** (no `org_id`): the "global reference tables" family of slice 1 §4.3, read by every authenticated
session and written in platform scope only; IV10-02 adds them to that family's policy and to `rls-exceptions.txt`
(06 §6.5), as slice 1 does for tariffs:

| Table | Key columns and rules |
|---|---|
| `item_type` | `id`, `code`, `name`, `inventory_global_node_id`, `status`. Seeded with the 14 FR-17-027 types. |
| `spec_definition` | `id`, `name`, `input_type` (`SELECT`, `NUMERIC`, `TEXT`, `DATE`), `measure_unit_id`, `status`. |
| `spec_value` | `spec_id`, `value`, `status`. Unique (`spec_id`, lower(`value`)). |
| `item_type_spec` | `item_type_id`, `spec_id`, `classification` (`REGISTRATION`, `PURCHASE`), `not_specified_allowed` (PURCHASE only), `seq`. |
| `uom` | `id`, `code`, `name`, `measure_type` (`COUNT`, `LENGTH`, `VOLUME`, `MASS`, `AREA`, `OTHER`), `status`. |
| `uom_standard_conversion` | `from_uom_id`, `to_uom_id`, `factor numeric(18,6)`; same measure type only. |
| `item` | `id`, `item_code` (`ITM-0000125`, `DocumentNumbers` national), `name`, `item_type_id`, `registration_specs jsonb`, `description` (generated), `additional_description`, `base_uom_id`, `default_purchase_uom_id`, `default_issue_uom_id`, `fractional_allowed`, `expiry_managed`, `reusable`, `serial_managed` (stored, inactive in 3.0), `status` (`ACTIVE`, `INACTIVE`), `has_transactions`, `version`. Unique (`item_type_id`, `name`, `registration_specs`) for duplicate prevention. |
| `item_uom` | `item_id`, `uom_id`, `role` (`PURCHASE`, `ISSUE`, `REPORTING`), `conversion_kind` (`STANDARD`, `ITEM`, `BATCH`), `factor_to_base numeric(18,6)` (ITEM only). |
| `item_history` | Append-only before/after of every item change (FR-17 §48). |
| `item_import` | Approved item master loads: file hash, rows, result, `loaded_by`, `loaded_at` (§4.1). |

**Org tables** (`org_id`, standard split RLS; children copy `org_id` through composite FKs):

| Table | Key columns and rules |
|---|---|
| `warehouse` | `id`, `org_id`, `code`, `name`, `description`, `location`, `is_main`, `status` (`ACTIVE`, `INACTIVE`). Unique (`org_id`, `code`). |
| `stock_batch` | `id`, `org_id`, `batch_no` (§4.2), `item_id`, `source` (`GRN`, `OPENING`, `DONATION`, `SURPLUS`), `source_doc_id`, `received_date`, `purchase_specs jsonb`, `batch_factor_to_base` (BATCH conversions), `expiry_date`, `received_qty`, `original_value numeric(18,2)`, `unit_cost numeric(18,4)`, `remaining_qty`, `remaining_value numeric(18,2)`, `version`. Checks: `remaining_qty ≥ 0`, `remaining_value ≥ 0`, `remaining_qty = 0 ⇒ remaining_value = 0`. |
| `stock_balance` | `org_id`, `stock_batch_id`, `warehouse_id` (PK with org and batch), `usable_qty ≥ 0`, `non_usable_qty ≥ 0`. Quantities numeric(18,4) in base units (O3). |
| `stock_movement` | Append-only: `id`, `org_id`, `movement_date`, `processed_at`, `kind` (`GRN_IN`, `OPENING_IN`, `DONATION_IN`, `SURPLUS_IN`, `GOODS_ISSUE`, `MCN_OUT`, `ISR_IN`, `TRANSFER_OUT`, `TRANSFER_IN`, `SHORTAGE_OUT`, `WRITE_OFF_OUT`, `SUPPLIER_RETURN_OUT`, `TO_NON_USABLE`, `TO_USABLE`), `stock_batch_id`, `warehouse_id`, `qty` (signed, base units), `cost` (signed, 2 dp; 0 for transfers and classification), `entry_uom_id`, `entry_qty`, `source_doc_type`, `source_doc_id`, `posting_batch_id`, `by`. |
| `stock_warning_level` | `org_id`, `item_id`, `minimum_level`, `reorder_level`, `updated_by`, `updated_at`. |
| `item_request` | `id`, `org_id`, `requested_item jsonb`, `reason`, `status` (`PENDING`, `LINKED`, `CREATED`, `DECLINED`), `resolved_item_id`, `decision_reason`, `by`, `decided_by`, timestamps. |
| `inventory_document` | One header per inventory-owned document: `id`, `org_id`, `kind` (`OPENING_STOCK`, `DONATION`, `MCN`, `ISR`, `TRANSFER`, `CLASSIFICATION`, `ADJUSTMENT`, `WRITE_OFF`, `SUPPLIER_RETURN`), `reference` (§4.2), `doc_no`/`doc_monthly` (MCN only), `movement_date`, `status` (`DRAFT`, `PENDING_APPROVAL`, `COMPLETED`, `DECLINED`), `warehouse_id`, `to_warehouse_id`, `purpose`, `sr_id`, `mcn_id` (ISR), `grn_id` (Supplier Return), `ticket_id`, `reason`, `decision_reason`, `adjustment_type` (`SURPLUS`, `SHORTAGE`), `write_off_class` (`DAMAGED`, `EXPIRED`, `OTHER`), `idempotency_key` (unique per org), `posting_batch_id`, `requested_by`, `decided_by`, timestamps, `version`. |
| `inventory_document_line` | `document_id`, `line_no`, `item_id`, `stock_batch_id`, `entry_uom_id`, `entry_qty`, `base_qty`, `unit_cost`, `cost`, `proposed_unit_cost` (surplus, opening, donation), `expiry_date`, `purchase_specs jsonb`, `returned_qty` (MCN lines; ISR updates it). |
| `inventory_reference_counter` | `org_id`, `kind`, `next_value`. Used for the §4.2 references and batch numbers. |

## 4. Behaviour

### 4.1 Item master (FR-17)

**Roles:** SYSTEM_ADMINISTRATOR manages types, specifications, units, conversions and items; OPERATOR and SUPERVISOR
search, view and submit new item requests; OBSERVER and MONITOR read; Meter Reader and Agent have no access.

- **Registration** (`POST /v1/admin/items`, platform scope): every REGISTRATION spec of the type has an actual value
  (no Not Specified, FR-17-047..050); units and conversions are valid (FR-17-099..145); the description is generated
  from the name and the registration specs (FR-17-081..085); duplicates are refused with the existing item shown
  (`ITEM_DUPLICATE`, FR-17-086..089); `ITM` is allocated last (slice 1, national table).
- **Purchase specs** are validated by `GoodsReceiptHandler.validateLines` and `prepare` (slice 8): every PURCHASE spec
  has a value, or the explicit `NOT_SPECIFIED` token where allowed; blank is never Not Specified (FR-17-053..069).
  Not Specified is refused where the spec sets the base quantity (FR-17-146/147).
- **Changes:** with `has_transactions`, registration specs and the base unit are frozen (`ITEM_FROZEN`; FR-17-208..
  210); new units and conversions apply to new transactions only, and every stock movement stores its entry unit,
  quantity and factor (FR-17-211..212).
- **Deactivation** (FR-17-189..194): locks the item `for update` (GRN, MCN and adjustment paths take it `for share`),
  then sums `stock_balance` for the item across all orgs in platform scope; any stock refuses with the org list
  (`ITEM_HAS_STOCK`). Reactivation keeps the code.
- **New item requests** (FR-17-198..205): OPERATOR or SUPERVISOR submits; SA resolves as LINKED (existing item), CREATED
  (new item, national) or DECLINED with a reason.
- **Approved item master load** (PO3 R7): `POST /v1/admin/item-imports` (SA) loads the PO-approved list (CSV of types,
  specs, units, conversions and items) all or nothing, with the same validations, idempotent on the file hash. The
  draft list for the PO is prepared from the v1 product lists (PO2 A-table) and delivered on 5 Jan (IV10-04).

### 4.2 Warehouses, batches and references

- **Warehouses** (FR-18 §4–§5): the `MAIN_WAREHOUSE` initializer (slice 1 §4.2) creates `WH-01` "Main Warehouse"
  (`is_main`). OPERATOR or SUPERVISOR creates, edits, deactivates and reactivates others; deactivation locks the
  warehouse `for update` and is refused while any usable or non-usable quantity remains (`WAREHOUSE_HAS_STOCK`). Every
  stock path takes the warehouse `for share` and requires ACTIVE (`WAREHOUSE_INACTIVE`).
- **References** (FR-18-380..382; formats O1): `MCN` uses slice 1 `DocumentNumbers` with the movement date. The other
  documents take a per-org reference from `inventory_reference_counter`: `OS-` Opening Stock, `DS-` donation, `ISR-`,
  `WT-` transfer, `NU-` classification, `SA-` adjustment, `SWO-` write-off, `SRT-` Supplier Return, each 7 digits. Stock
  batch numbers are `SB-0000125` from the same table (kind `BATCH`).
- **Counter order:** a slice 1 number (GRN, MCN) first, then the inventory reference, then the batch counter (slice 8
  §4.5).

### 4.3 The stock engine

- **Selection** (FR-18 §20–§24): one warehouse per transaction; suggestions are FIFO by `received_date`, then id, or
  FEFO by `expiry_date` for expiry-managed items; batches past their expiry date are not suggested and are refused in
  ordinary issues (`BATCH_EXPIRED`, O4). The user may change the choice and use several batches.
- **Units** (FR-17 §23–§31): the entry quantity is converted to base units with the standard, item or batch factor of
  the line's unit; fractional base quantities are refused for items without `fractional_allowed`
  (`FRACTION_NOT_ALLOWED`).
- **Outward:** lock the batch rows `for update` (ascending id), re-check `usable_qty` in the warehouse (several lines
  on one batch are summed, FR-19-063; `STOCK_INSUFFICIENT`), compute each cost by D-S3-98, update the balance and the
  batch, write the movement. Nothing reserves stock before that (FR-18-126..128).
- **Inward to an existing batch** (Internal Stock Return): the batch row is locked the same way and `remaining_value`
  grows by the returned cost.
- **New batch** (GRN, Opening Stock, donation, surplus): `unit_cost = round_half_up(value / base_qty, 4)`,
  `original_value = remaining_value = value`.

### 4.4 Contributions to purchasing and invoicing

- **`GoodsReceiptHandler`** (slice 8 §4.4): `validateLines` (item ACTIVE, units, purchase specs); `prepare` (warehouse
  and items `for share`, re-validation, the inventory debit line per item type at the confirmed line total; no
  counter); `reserveBatchNumbers` (batch counter); `apply` (one batch per line with `source = GRN`, balances in the
  chosen warehouse, `GRN_IN` movements; `has_transactions` set); `correctSpecs(stockBatchId, specs)` changes only the
  batch's purchase specs and writes history.
- **`GoodsIssueHandler`** (slice 5 §4.2): `check` returns per item the required, available usable quantity and eligible
  batches in the warehouse; `prepareIssue` locks the chosen batch rows (ascending id), re-checks, allocates in the
  caller's customer order and returns allocations, unit costs, costs and the cost lines (Dr GOODS_ISSUE_EXPENSE / Cr
  each item type's inventory node); `applyIssue` writes the balances and `GOODS_ISSUE` movements and returns the
  movement ids the invoice stores.

### 4.5 Opening Stock and donation stock (FR-18 §17–§18; AE-061, AE-062)

- **Opening Stock** (OPERATOR, password `OPENING_BALANCE_POST`; PO2 B1, PO3 R6): allowed only while the org setting
  `opening_stock_entry_enabled` is true, read fresh inside the transaction (slice 1, FR-18-081..083). Input per line:
  warehouse, item, quantity and unit, actual unit cost or total value, purchase specs, expiry date, `as_of` (default
  2026-12-31) and a supporting reference. Effective date 2027-01-01, or a later open-period date with a mandatory reason
  for stock identified later (FR-18-089..091). One new batch per line (`source = OPENING`). Post type `OPENING_STOCK`
  (`OS:<documentId>`): Dr inventory node / Cr `CUMULATIVE_FUND` (slice 3 §4.3 reservation).
  **Duplicate protection** (FR-18-088): unique (`org_id`, `warehouse_id`, `item_id`, supporting reference); a second
  Opening Stock line for the same item and warehouse needs `additional = true` and a reason, and is shown as such.
- **Donation stock** (OPERATOR or SUPERVISOR): a positive assigned value is mandatory (`DONATION_VALUE_REQUIRED`); one
  new batch per line (`source = DONATION`) with the donor reference. Post type `DONATION_STOCK_RECEIVED`: Dr inventory
  / Cr the node bound to `DONATION_STOCK_INCOME` (O7). No cash or bank receipt (FR-18-099).

### 4.6 Material Consumption Notes (FR-19; AE-064)

**Roles:** OPERATOR and SUPERVISOR create and process; SYSTEM_ADMINISTRATOR also; OBSERVER and MONITOR read.

- **Entry:** direct (purpose mandatory, no SR or account needed) or from an unclosed service request (`srId`), one
  warehouse, many items and batches (FR-19-018..060). Drafts are saved without a number and reserve nothing.
- **SR link** through the SPI `inventory.api.spi.ServiceRequestMaterials` (defined here, implemented by the service
  request slice; S10-R1-2). Both operations are SYNC and `@Transactional(MANDATORY)`, take `orgId`, and refuse an SR
  of another org (`SR_NOT_FOUND`):
  - `SrLock lockUnclosed(orgId, srId)` locks the SR row `for update` and holds it until the caller's transaction
    ends. It returns `{srId, srNo, accountId?, status}` and refuses a closed SR (`SR_CLOSED`, FR-19-101). A second
    call in the same transaction returns at once. It is the MCN command's first lock (§4.11).
  - `List<SrMaterialLine> materialsOnRequest(orgId, srId)`, called only after `lockUnclosed` in the same transaction,
    returns per item `{itemId, goodsInvoiceQty, mcnQty}`: the quantities of **issued** goods invoices (slice 5) and
    **processed** MCNs already linked to the SR, net of Internal Stock Returns. Drafts and unprocessed batches are not
    counted. An overlap between these and the new MCN needs `acknowledgeDuplicates = true` (FR-19-110..114).
  - **Fake** (`inventory.testfixtures`): an in-memory SR table with a status and material lines, the same errors.
  - **Combined processing** (FR-19-115..118; S10-R2-1): the service request slice runs GI, SI and MCN in one
    transaction with **one** `post` (D-S3-99) and keeps slice 5's order (invoice batch row → SR row):
    1. slice 5 `InvoiceBatchContribution.prepare` (slice 5 §4.1, rev 4) for each batch: batch row, then the SR through
       `ServiceRequestLink.lockUnclosed`, then stock, then invoice counters; it returns drafts and does not post;
    2. `McnCommands.prepareForSr(orgId, mcnDraftId)` (exported here, `@Transactional(MANDATORY)`): its `lockUnclosed`
       returns at once, then §4.11 from the warehouses onwards; it returns the MCN draft. Without an invoice batch it
       takes the SR lock first itself;
    3. the SR slice makes the one `post` with every draft, under its own `sourceEventKey`;
    4. `InvoiceBatchContribution.apply` and `McnCommands.applyForSr(prepared, postedBatch)`.
    **Combined stock** (rev 4, spec 23 D-S3-127; FR-19-115/116, FR-10-326..328): before step 1's prepares,
    the SR slice calls `StockLocks.lockForCombined(orgId, pairs)` (exported here, `@Transactional(MANDATORY)`), which
    locks the warehouses `for share`, the items `for share` and every usable batch row of those (warehouse, item)
    pairs `for update` in ascending id. Later `GoodsIssueHandler.prepareIssue` and `McnCommands.prepareForSr` calls in
    the same transaction find their rows held, and their availability checks are **cumulative** per batch row: each
    checks `on hand − Σ quantities already prepared on that row in this transaction ≥ its quantity`
    (`STOCK_INSUFFICIENT`). The same cumulative rule applies to any transaction that prepares a batch row twice.
    The MCN keeps its document id from its own `idempotencyKey`; a retry of the SR's processing returns the stored
    result through the SR key (slice 3 D-S3-33).
- **Processing** (`POST …/mcns/{id}/process {idempotencyKey, draftVersion}`), one transaction: SR (if any) → warehouse
  `for share` → items `for share` → batch rows (ascending id) → `DocumentNumbers.allocate(MCN, movementDate)`; outward
  costs by D-S3-98; post type `MATERIAL_CONSUMPTION` (`MCN:<documentId>`): Dr the node bound to
  `STOCK_CONSUMPTION_EXPENSE` / Cr each item type's inventory node. No receivable, revenue, concession or surcharge
  (FR-19-077..093). No approval stage (FR-19-085).
- **Internal Stock Return** (PO1 RC-13, PO2 D2; FR-18 §40–§41, FR-19 §25–§28): OPERATOR or SUPERVISOR names the MCN and
  lines. The MCN header and the named lines are locked `for update` (ascending line id) **first**, as the caller's own
  rows (§4.11, S10-R1-1); then `qty ≤ issued − returned` is checked (`RETURN_EXCEEDS_ISSUED`). The quantity goes back to
  the original batch in the MCN's warehouse (O5) at the MCN line's unit cost; returning the whole remaining quantity of
  an MCN line takes exactly its remaining cost. Post type `INTERNAL_STOCK_RETURN` (`ISR:<documentId>`): Dr inventory /
  Cr `STOCK_CONSUMPTION_EXPENSE`. The MCN never changes; the ISR links to it. No approval (RC-13).

### 4.7 Transfers and non-usable stock

- **Warehouse transfer** (FR-18 §32–§35; AE-071): OPERATOR or SUPERVISOR; two different ACTIVE warehouses (both
  `for share`, ascending id), batch rows locked; usable quantity moves with the same batch and cost; `TRANSFER_OUT` and
  `TRANSFER_IN` movements; no JE; completed at once.
- **Non-usable classification** (FR-18 §44): OPERATOR or SUPERVISOR moves usable to non-usable with a reason
  (`TO_NON_USABLE`); restoring to usable is SYSTEM_ADMINISTRATOR only, with a reason (`TO_USABLE`; O4). No JE; the
  value stays in inventory until written off.

### 4.8 Adjustments and write-offs (FR-18 §46–§56; AE-066..070; D-S3-100)

- **Request** (OPERATOR or SUPERVISOR): `POST …/inventory-requests` with kind `ADJUSTMENT` (`SURPLUS`: item, warehouse,
  quantity, proposed unit cost; `SHORTAGE`: warehouse, batches and quantities) or `WRITE_OFF` (class, warehouse,
  batches, usable or non-usable quantities), reason, and a ticket (mandatory for adjustments,
  `TICKET_REQUIRED`). The request is stored `PENDING_APPROVAL` and links the ticket through
  `SupportTicketApi.link(…, APPROVAL_REQUEST, …)`; then `PeriodGuard.lockOpen(today)` (slice 3 §4.3, level 2, after the
  level-0 rows) makes a concurrent close wait for it or refuses it. Nothing moves (FR-18-252/253).
- **Decision** (SYSTEM_ADMINISTRATOR, `POST …/inventory-requests/{id}/approve|decline {reason}`), one transaction:
  lock the request; warehouse, items and batch rows (§4.11); re-check availability (never negative, FR-18-257); create
  the surplus batch (`source = SURPLUS`) or take the outward costs by D-S3-98; reference and batch counters; post (the
  engine takes the period row for the approval date):

  | Kind | Type | Entry |
  |---|---|---|
  | Surplus | `STOCK_SURPLUS` | Dr inventory / Cr `STOCK_SURPLUS_REVENUE` |
  | Shortage | `STOCK_SHORTAGE` | Dr `STOCK_SHORTAGE_EXPENSE` / Cr inventory |
  | Damaged write-off | `STOCK_WRITE_OFF_DAMAGED` | Dr `DAMAGED_STOCK_EXPENSE` / Cr inventory |
  | Expired write-off | `STOCK_WRITE_OFF_EXPIRED` | Dr `EXPIRED_STOCK_EXPENSE` / Cr inventory |
  | Other write-off | `STOCK_WRITE_OFF_OTHER` | Dr `OTHER_WRITE_OFF_EXPENSE` / Cr inventory |

  The ticket link moves PENDING → APPROVED_NOT_PROCESSED → PROCESSED inside the same transaction
  (`updateLink`, slice 1); a decline sets DECLINED and moves nothing (FR-18-291). The movement date is the approval
  date (RC-18).
- **Month-end:** this slice's `MonthEndBlocker` counts PENDING_APPROVAL requests of the period's org (slice 3 §4.3;
  FR-18-364..366) and is a required provider.

### 4.9 Supplier Return (PO3 R4; slice 3 §4.8 AE-074 row; slice 7 §4.6)

Inventory Adjustment kind `SUPPLIER_RETURN` (OPERATOR or SUPERVISOR; no ticket, no approval). The user names the GRN,
the batch from that GRN, the warehouse and the quantity (usable or non-usable). One transaction:
1. `SupplierLiabilities.prepareReturn(grnId, cost)` (slice 7): locks the GRN liability, requires `cost ≤ outstanding`
   (`SUPPLIER_RETURN_UNSUPPORTED` otherwise), returns the Dr SUPPLIER_PAYABLE line.
2. Warehouse `for share`, item `for share`, batch row `for update`; quantity available; cost by D-S3-98 at the
   original batch cost.
3. `SRT-` reference; post type `SUPPLIER_RETURN` (`SRT:<documentId>`, `ENTRY_DATE`): Dr SUPPLIER_PAYABLE / Cr the
   inventory node.
4. `applyReturn`; movement `SUPPLIER_RETURN_OUT`. The GRN is unchanged; no receipt or payment is created.

### 4.10 Dates and the transition switch (D-S3-101)

Inventory-owned movements (Opening Stock aside, §4.5) default to `ENTRY_DATE`. A request may carry `movementDate`
earlier than today only when slice 1's `transition_backdating_enabled` is true for the org (read with `getFresh`),
`movementDate ≥ 2027-01-01`, and, under the batch locks, `movementDate` is not earlier than the latest
`stock_movement.movement_date` of each batch and warehouse touched (`CHRONOLOGY_VIOLATION`). Otherwise →
`BACKDATING_NOT_ALLOWED`. The period of `movementDate` must be OPEN: `post` checks it with the period row (slice 3
D-S3-35 level 2), and a transfer or classification, which does not post, calls `PeriodGuard.lockOpen(movementDate)`
after its level-0 locks. Approved requests always use the approval date. GRN and goods invoice dates stay with slices
8 and 5.

### 4.11 Locks and idempotency

**Lock order** (D-S3-35 level 0, before `post`): caller and party rows (the SR, the supplier liability, the invoice
batch of slice 5, the order of slice 8, and for an Internal Stock Return the MCN header and lines in ascending line id;
S10-R1-1) → warehouses `for share` (ascending id) → items `for share` (ascending id) → stock batch rows `for update`
(ascending id), then their balances → slice 1 number → inventory reference counter → batch counter. Item and warehouse
deactivation take their row `for update`. Period rows (level 2) are taken only after all of these, by `post` or by
`PeriodGuard` for the paths that do not post.

**Idempotency:** every command carries a client `idempotencyKey` (unique per org) that becomes the document id; the post
keys are `OS:`, `DS:`, `MCN:`, `ISR:`, `SA:`, `SWO:`, `SRT:` with that id. A retry with the same payload returns the
stored document; a changed payload gives `LEDGER_IDEMPOTENCY_CONFLICT` (slice 3). Transfers and classifications use the
same key with a unique index on `inventory_document`.

### 4.12 Reports, reconciliation, history (3.0)

| Report | Content |
|---|---|
| **Stock Balance & Movement Report** (PO3 R5) | per item, warehouse and batch: opening, in, out and closing quantity and value for a date range, with movement lines and references |
| Inventory Valuation and GL Reconciliation | batch, item, item type, warehouse and org values (FR-18-063); per inventory node the Σ `remaining_value` against the GL balance, the difference and the inventory journal lines (FR-18 §73) |
| Item Master List | items with type, specs, units, conversions, settings and status (FR-17 §47) |
| MCN Register | MCNs by date with number, purpose, SR, items, cost (FR-19 §35) |
| Pending Inventory Approvals | requests with ticket, age and proposed effect (FR-18-293) |
| Stock Warnings | low, reorder, out-of-stock and near-expiry items per warehouse (FR-18 §63–§67) |

CSV now; Excel and PDF from the outputs slice. History of documents, approvals and item changes is kept (FR-18 §79–§81).
`InventoryQuery` supplies the dashboard counts of FR-18-345.

## 5. Migration rules

Active inventory starts empty (PO1 #24, PO2 B1). v1 stock history is reporting-only and loaded by the migration slice.
Opening Stock is entered manually after the item master is approved (PO3 R6, R7); if that comes after the 10 Jan
reconciliation report, inventory is listed as a pending line with the v1 figure for comparison and a supplementary
stock reconciliation follows before 17 Jan (slice 3 §5; approved by PO4 Q2). Opening inventory comes only from
authorised Opening Stock entries effective 1 Jan; v1 stock values are never recognised automatically.

## 6. Contracts (task IV10-01)

**Removed (IV10-01):** the v2 contract `inventory.api.GrnSummaryApi` and its fake `FakeGrnSummaryApi` (`fakes.csv`).
Their owner card TF-4 is WITHDRAWN (`specs/sw3-task-disposition.csv`); spec 15 §6 gives `InvoiceBillingApi` to IN5-01.

**`inventory.api`** (new module `inventory`):
- **Queries:** `ItemQuery` (search, item, units, eligibility), `InventoryQuery` (balances, batches, valuation, warnings,
  pending counts).
- **SPIs this slice implements:** `purchasing.api.spi.GoodsReceiptHandler`, `invoice.api.spi.GoodsIssueHandler`,
  `platform.api.org.OrgInitializer` (`MAIN_WAREHOUSE`), `ledger.api.spi.MonthEndBlocker`, `TicketLinkTarget`
  (slice 1).
- **SPI defined here:** `inventory.api.spi.ServiceRequestMaterials` (`lockUnclosed`, `materialsOnRequest`; service
  request slice; fake in `inventory.testfixtures`; §4.6).
- **Commands exported:** `McnCommands.prepareForSr` / `applyForSr` and `StockLocks.lockForCombined` (rev 4) for the SR
  slice's combined processing (§4.6); `InventoryQuery.mcnsBySr(orgId, srId)` (rev 4): the SR's MCNs and their ISRs.
- **Calls:** slice 7 `SupplierLiabilities` (`prepareReturn`, `applyReturn`); slice 3 `PostingApi`, `PeriodGuard`,
  `CoaQuery`; slice 1 `DocumentNumbers`, `SettingsQuery`, `SupportTicketApi`, password confirmation.
- **Output providers** (rev 6, spec 25 §0): this slice's existing document data, reports and dashboard data are
  delivered as `platform.api.output` `DocumentDataProvider`, `ReportProvider` and `IndicatorProvider` implementations;
  no new data or rule.
- **Events:** `StockMoved`, `McnProcessed`, `InventoryRequestDecided`, `ItemChanged`; `StockWarningRaised(itemId,
  warehouseId, kind LOW_STOCK, OUT_OF_STOCK or REORDER, usableQty)` (rev 5, spec 24; IV10-10): published by the
  movement transaction whose usable quantity crosses the §4.7 threshold downwards, once per crossing.
- **`AttentionSource`** (rev 5, spec 24 §4.8; IV10-10, IV10-11): current stock warnings of §4.7 for the org's users,
  PENDING_APPROVAL requests for the SA.
- **Ledger symbols used** (owned by L3-01): roles `INVENTORY`, `GOODS_ISSUE_EXPENSE`, `STOCK_CONSUMPTION_EXPENSE`,
  `STOCK_SURPLUS_REVENUE`, `STOCK_SHORTAGE_EXPENSE`, `DAMAGED_STOCK_EXPENSE`, `EXPIRED_STOCK_EXPENSE`,
  `OTHER_WRITE_OFF_EXPENSE`, `DONATION_STOCK_INCOME`, `CUMULATIVE_FUND`, `SUPPLIER_PAYABLE`; types `OPENING_STOCK`,
  `DONATION_STOCK_RECEIVED`, `MATERIAL_CONSUMPTION`, `INTERNAL_STOCK_RETURN`, `STOCK_SURPLUS`, `STOCK_SHORTAGE`,
  `STOCK_WRITE_OFF_DAMAGED`, `STOCK_WRITE_OFF_EXPIRED`, `STOCK_WRITE_OFF_OTHER`, `SUPPLIER_RETURN`. Inventory lines are
  explicit lines (`explicit_types` ASSETS) on the org copy of the item type's node, checked by this slice to be the
  `INVENTORY` node or a leaf under it (D-S3-102).

**Release gating:** in non-test profiles, SR-linked MCNs refuse with `INTEGRATION_MISSING` while
`ServiceRequestMaterials` is a fake. The `MAIN_WAREHOUSE` initializer and the month-end blocker are mandatory
(slices 1 and 3).

**`ErrorCode` additions:**
- 400: `FRACTION_NOT_ALLOWED`, `DONATION_VALUE_REQUIRED`, `TICKET_REQUIRED`.
- 409: `ITEM_DUPLICATE`, `ITEM_FROZEN`, `ITEM_HAS_STOCK`, `ITEM_INACTIVE`, `WAREHOUSE_HAS_STOCK`, `WAREHOUSE_INACTIVE`,
  `BATCH_EXPIRED`, `RETURN_EXCEEDS_ISSUED`, `SR_CLOSED`, `CHRONOLOGY_VIOLATION`, `BACKDATING_NOT_ALLOWED`,
  `OPENING_STOCK_DUPLICATE`, `OPENING_STOCK_DISABLED`, `REQUEST_STATE_INVALID`.
- Reused: `STOCK_INSUFFICIENT` (slice 5), `SUPPLIER_RETURN_UNSUPPORTED` (slice 3), `LEDGER_PERIOD_CLOSED`,
  `LEDGER_IDEMPOTENCY_CONFLICT`, `INTEGRATION_MISSING`.

## 7. Task cards

| Id | Title | Est. (d) | Prerequisites |
|---|---|---|---|
| IV10-01 | Contracts, `ServiceRequestMaterials` and fake, `ErrorCode`, ledger symbol check with L3-01 (§6) | 1.0 | L3-01, PU8-01, IN5-01, SU7-01 |
| IV10-02 | Schema (national and org tables), RLS, `validate-schema.sh` green; review environment reset (§3) | 1.5 | IV10-01, L3-02 |
| IV10-03 | Item master: types, specs, units, conversions, items, `ITM`, descriptions, duplicates, status, requests (§4.1) | 3.5 | IV10-02, PI3-07 |
| IV10-04 | Item master draft from the v1 product lists for PO approval (deliverable **5 Jan**) | 1.5 | IV10-03 |
| IV10-05 | Approved item master load (§4.1) | 1.0 | IV10-03; client input Item master approval (12 Jan) |
| IV10-06 | Warehouses, `MAIN_WAREHOUSE`, references, stock engine, selection, units, costing and rounding (§4.2, §4.3) | 3.0 | IV10-02 |
| IV10-07 | `GoodsReceiptHandler` and `GoodsIssueHandler`, cumulative checks (§4.4, §4.6 rev 4) | 2.0 | IV10-06, PU8-04, IN5-06 |
| IV10-08 | Opening Stock and donation stock (§4.5) | 1.5 | IV10-06, L3-09, PI3-08; client input Item master approval (12 Jan) |
| IV10-09 | MCN and Internal Stock Return, SR link, `StockLocks.lockForCombined` (§4.6) | 3.0 | IV10-06, PI3-07 |
| IV10-10 | Transfers, non-usable stock, warning levels (§4.7) | 1.5 | IV10-06 |
| IV10-11 | Adjustment and write-off requests, approval, tickets, month-end blocker (§4.8) | 2.5 | IV10-06, PI3-10, L3-06 |
| IV10-12 | Supplier Return (§4.9) | 1.0 | IV10-06, SU7-08 |
| IV10-13 | Transition backdating (§4.10) | 1.0 | IV10-09, IV10-10 |
| IV10-14 | Reports, reconciliation, history, document data, `InventoryQuery.mcnsBySr` (§4.12) | 2.5 | IV10-07, IV10-09, IV10-11 |
| IV10-15 | E2E, concurrency (two issues on one batch, deactivation vs GRN, approval vs close) and hardening | 1.5 | IV10-12, IV10-13, IV10-14 |

**Total: 28.0 ideal days.** Critical path IV10-01 → 02 → 06 → 09 → 13 → 15 plus 14: about 15 days. IV10-04 is the event
card of the "Item master draft" milestone; IV10-05 and IV10-08 need the approval (`sw3-card-milestones.csv`).

**Held cards** (`sw3-task-disposition.csv`): INV-1 → IV10-01, IV10-02; INV-2 → IV10-03; INV-3 → IV10-06, IV10-14;
INV-4 → IV10-08 and PU8-03..04; INV-5 → IV10-07, IV10-12; INV-6 and INV-7 → the invoice slice (IN5-04..07); INV-8 →
SR13-01..SR13-12 (spec 23); INV-9 → IV10-14 and MG16-05 (load step 10, v1 stock history).

## 8. Acceptance checks

1. **Item master:** an Operator cannot register an item; an SA registration with a blank registration spec is refused;
   a duplicate is refused with the existing code; the base unit of an item with stock cannot change.
2. **Deactivation:** an item with stock in any org cannot be deactivated; a GRN and a deactivation racing on one item
   end with either the GRN refused or the deactivation refused.
3. **Costing:** a batch of 3 units for 10.00 (unit cost 3.3333) issued 1, 1, 1 costs 3.33, 3.33 and 3.34; the batch ends
   with zero quantity and zero value.
4. **No negative stock:** two concurrent issues of the last 5 units both from one batch leave one refused.
5. **GRN and goods invoice:** a GRN creates one batch per line with `SB-` numbers after the GRN number; a goods invoice
   allocates batches in the chosen order and stores the movement ids.
6. **Opening Stock:** refused while the setting is off; the same reference twice is refused; it posts Dr inventory /
   Cr Cumulative Fund.
7. **MCN:** a direct MCN posts Dr Stock Consumption Expense / Cr inventory at batch cost; an MCN on a closed SR is
   refused; returning 3 of 5 units restores the original batch at the MCN cost; returning 3 more is refused.
8. **Transfer:** moves quantity between warehouses with no JE and keeps the batch and cost.
9. **Approval:** a shortage request changes nothing until approved; approval dated the approval day posts at batch
   cost; a pending request blocks the month-end close; a ticket cannot close while the request is pending.
10. **Supplier Return:** returning 5,000 against an outstanding GRN payable posts Dr Supplier Payable / Cr Inventory and
    reduces the liability; against a fully paid GRN it is refused.
11. **Backdating:** with the switch on, an MCN dated 5 Jan after a 7 Jan movement on the same batch is refused; with the
    switch off any earlier date is refused; a closed period is always refused.
12. **Reconciliation:** the valuation report's inventory total equals the GL inventory balance when no manual journal
    touched inventory; a manual journal shows as a listed difference.

## 9. Open points (defaults apply until answered)

| # | Point (FR-17 §53, FR-18 §86, FR-19 §48) | Default |
|---|---|---|
| O1 | Formats of warehouse codes, stock batch numbers and inventory references | §4.2 |
| O2 | Initial item types, specifications and units | FR-17-027 types; the rest from the approved item master |
| O3 | Quantity precision; conversion rounding | numeric(18,4) base quantities; factors numeric(18,6) |
| O4 | Expired stock in issues; authority to classify and restore non-usable stock | expired refused; classify OPERATOR/SUPERVISOR; restore SA |
| O5 | ISR receiving warehouse; returns to exhausted batches | the MCN's warehouse; exhausted batches accept returns |
| O6 | Ticket for write-offs; decline reasons | ticket optional for write-offs; decline reason mandatory |
| O7 | Donation account; per-purpose MCN expense accounts | role `DONATION_STOCK_INCOME`; one `STOCK_CONSUMPTION_EXPENSE` role |
| O8 | Per-item-type inventory nodes | COA Master (2 Jan); null = the `INVENTORY` node |
| O9 | Inventory and MCN reports beyond §4.12 | 3.1 Phase 1 (PO2 Priority 03, PO3 R5 minimum set); the Priority 03 report register may move some into 3.0 |
| O10 | ~~Staged stock reconciliation if the item master approval is late~~ | **Closed** (PO4 Q2): approved |
