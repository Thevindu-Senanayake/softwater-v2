# 18 — Softwater 3.0: Purchasing (orders, GRN, SRN)

Status: DRAFT rev 3 (2026-12-14; rev 3 output providers, spec 25). Slice 8 of the 3.0 spec rewrite. Depends on slices 1–7
(`11-sw3-platform-and-identity.md` to `17-sw3-suppliers.md`).
Release target: 3.0 go-live **2027-01-31**.

## 0. Relation to existing specs

**Requirements:**
- Client: FR-20 (all; SW-PUR-REV-01 is the governing workflow), ANN-03 AE-047, AE-048, AE-052, FR-17 and FR-18 (item,
  unit and stock boundaries), FR-21 (suppliers), FR-22 (Save & Pay), FR-24, FR-27 (tickets).
- PO1: Q14 and #14 (purchase return and debit note deferred), RC-14 (customer goods acquired back), #17 (payment-time
  discount by JV, slice 7).
- PO3: R4 (interim Supplier Return in Inventory Adjustment, inventory slice), R7 (item master approval by 12 January).
- Precedence: PO3 > PO2 > PO1 > FR. **PO3 R4 supersedes FR-20 §58.2 for 3.0**: returns go through the inventory
  slice's Supplier Return, not the Goods Invoice procedure (non-water goods invoicing is refused in 3.0, slice 5
  D-S3-66).

**Task disposition:** no held card is owned by this slice.

**What this slice owns** (FR-20-401): Purchase Orders and Service Orders (draft, acceptance, revision, rejection,
cancellation, history), GRNs and SRNs (review, confirmation, posting), supplier invoice references and their duplicate
check, purchase specification corrections, purchasing documents data, registers and reports.

**What it does not own:**

| Item | Owner |
|---|---|
| Item master, units, conversions, specification templates, warehouses, stock batches and quantities | inventory slice, through `GoodsReceiptHandler` defined here (§4.4) |
| Supplier master, liabilities, settlement, advance utilisation, discount, liability transfer | supplier slice (`SupplierQuery`, `SupplierLiabilities`) |
| Payment vouchers, including Save & Pay stage 2 | payment voucher slice |
| Supplier Return (PO3 R4) | inventory slice |
| Document layouts | outputs slice (Priority 03 documents) |

**Schema files:** new `schema/purchasing/V1__purchasing_baseline.sql`, `V2__purchasing_rls.sql`. The precondition of
spec 11 §0 applies; PU8-02 is accepted only after the review environment reset and the PO login works.

## 1. Decisions taken in this file

| Id | Decision | Reason |
|---|---|---|
| D-S3-84 | **One order record** (`purchase_order`, kind GOODS or SERVICES) from first save to completion. Its PO or SO number is allocated at the first save, by the order date then, and never changes (O1). Revisions are versions of the same record; each acceptance freezes a version. | FR-20-023..025, -125/126, -355/356 |
| D-S3-85 | **One GRN per PO and one SRN per SO**, each confirmed in **one transaction and one `post`** with `sourceEventKey = GRN:<orderId>` or `SRN:<orderId>`. The confirmation is checked against the accepted version the user reviewed (`ORDER_VERSION_CHANGED`). There is no GRN or SRN draft. | FR-20-162..164, -181..187, -201..203, -259 |
| D-S3-86 | **Purchasing is the poster; inventory and supplier contribute.** The GRN transaction calls `GoodsReceiptHandler.prepare/apply` (inventory: batches, quantities, inventory debit lines by item) and `SupplierLiabilities.prepareRecognition/applyRecognition` (supplier: payable credit and the liability). | slice 3 D-S3-35; slice 7 D-S3-80 |
| D-S3-87 | **GRN and SRN dates.** The JE's effective date is the confirmation date (`ENTRY_DATE`); stock moves on that date and never earlier. The supplier invoice date and the goods or service received date are stored as references only. | FR-20-233..238; O2 |
| D-S3-88 | **Supplier invoice references** are kept in one table across GRNs and SRNs, unique per supplier on the normalised text including any A/B suffix, with the base number stored apart. | FR-20-220..232 |
| D-S3-89 | **Save & Pay is two transactions.** The GRN or SRN confirms first; its response carries the new liability ids, and the PV slice opens a PV pre-filled with them under all PV rules. | FR-20-262..265, AE-052 |

## 2. Scope

**In scope (3.0):** FR-20-403 except the alternative purchase return (superseded by PO3 R4) and the FR-20-371
reports outside §4.9. Those reports follow in 3.1 Phase 1 under PO2 Priority 03 ("Provide essential outputs and
reports in 3.0; wider reporting … may follow in 3.1 Phase 1") and PO3 R5, which sets the 3.0 minimum (S8-R1-1).

**Out of scope** (FR-20 §78–§79): quotations, purchase return notes and reversal, backorders, partial or multiple
GRN/SRN, multi-warehouse GRNs, moving average cost, capitalised purchase expenses, serial numbers, barcodes, asset
purchasing.

## 3. Data model (`schema/purchasing/`)

All tables carry `org_id`; child rows copy it through a composite FK. Standard split RLS (slice 1 §4.3).

| Table | Key columns and rules |
|---|---|
| `purchase_order` | `id`, `org_id`, `kind` (`GOODS`, `SERVICES`), `order_no` (`PO-…` or `SO-…`), `order_monthly`, `status` (`DRAFT`, `PENDING_ACCEPTANCE`, `ACCEPTED`, `REJECTED`, `COMPLETED`, `CANCELLED`), `current_version`, `accepted_version`, `order_date`, `required_date`, `purpose`, `supplier_id` (nullable until receipt), `remarks`, `total`, `reject_reason`, `created_by`, `created_at`, `updated_by`, `updated_at`, `version` (optimistic). Unique (`org_id`, `order_no`). |
| `purchase_order_version` | `order_id`, `version_no`, `snapshot jsonb` (header and lines), `total`, `accepted_by`, `accepted_at`. PK (`order_id`, `version_no`). Append-only; the revision history (FR-20-127/128). |
| `purchase_order_line` | Current lines: `order_id`, `line_no`, GOODS: `item_id`, `specs jsonb`, `quantity numeric(18,4)`, `purchase_unit_id`, `conversion jsonb` (standard, item or batch-specific), `base_quantity`, `unit_cost numeric(18,4)`, `base_unit_cost numeric(18,4)`, `line_total numeric(18,2)`, `expiry_date`; SERVICES: `expense_node_id`, `description`, `amount numeric(18,2)`. Check: SERVICES orders have at most 5 lines (FR-20-102/103). |
| `goods_received_note` | `id`, `org_id`, `grn_no`, `grn_monthly`, `order_id` (unique), `order_version`, `supplier_id`, `warehouse_id`, `supplier_invoice_ref_id`, `supplier_invoice_date`, `received_date`, `delivery_note_no`, `attachment_id`, `remarks`, `total`, `stock_movement_date`, `posting_batch_id`, `confirmed_by`, `confirmed_at`. |
| `grn_line` | `grn_id`, `line_no`, `item_id`, `specs jsonb`, `quantity`, `purchase_unit_id`, `conversion jsonb`, `base_quantity`, `unit_cost`, `base_unit_cost`, `line_total`, `expiry_date`, `stock_batch_id` (inventory). |
| `service_received_note` | `id`, `org_id`, `srn_no`, `srn_monthly`, `order_id` (unique), `order_version`, `supplier_id`, `supplier_invoice_ref_id`, `supplier_invoice_date`, `received_date`, `attachment_id`, `remarks`, `total`, `posting_batch_id`, `confirmed_by`, `confirmed_at`. |
| `srn_line` | `srn_id`, `line_no` (≤ 5), `expense_node_id`, `description`, `amount`, `supplier_liability_id`. |
| `supplier_invoice_ref` | `id`, `org_id`, `supplier_id`, `ref_text`, `ref_normalized`, `base_no`, `suffix` (`A`, `B`, null), `doc_type` (`GRN`, `SRN`), `doc_id`. Unique (`org_id`, `supplier_id`, `ref_normalized`). |
| `spec_correction` | Append-only: `id`, `org_id`, `grn_id`, `line_no`, `stock_batch_id`, `before jsonb`, `after jsonb`, `ticket_id`, `reason`, `by`, `at` (FR-20-341). |
| `purchasing_activity` | Append-only audit of FR-20-387 activities. |

## 4. Behaviour

### 4.1 Orders (FR-20 §5–§22)

**Roles:** OPERATOR and SUPERVISOR create, accept, revise, reject and confirm; SYSTEM_ADMINISTRATOR also, and alone
corrects specifications (§4.6); OBSERVER and MONITOR read; Meter Reader and Agent have no access.

**Save** (`POST …/orders {kind, …}`, `PUT …/orders/{id}`): an incomplete order saves as DRAFT; a complete one saves as
PENDING_ACCEPTANCE (FR-20-028..033). The first save allocates the number (`DocumentNumbers.allocate(PO|SO,
order_date)`). Validation by kind:
- **GOODS lines:** the item is active and purchasable (`GoodsReceiptHandler.validateLines`, inventory: item status,
  purchase unit valid for the item, conversion kind, required specs, "Not Specified" only where allowed, fractional
  quantity rules); quantity > 0; the same item may appear on several lines (FR-20-055..058). Unit cost and total are
  both editable; each recalculates the other with 4 decimals; the line total is rounded to 2 decimals and is the
  authoritative value (FR-20-078..085). Free goods are included in the quantity at the same total (FR-20-089..093).
- **SERVICES lines:** expense node active, postable and eligible for `service_purchasing` (slice 3 flag;
  FR-20-096..098);
  description and amount > 0; at most five lines (`SERVICE_LINES_LIMIT`).
- A supplier, if given, must pass `SupplierQuery.eligibleFor(supplierId, kind)` (slice 7; FR-20-146..156).

**Accept** (`POST …/orders/{id}/accept`): only PENDING_ACCEPTANCE with every mandatory field (FR-20-108..114). The
current lines are frozen as a new `purchase_order_version`; `accepted_version` is set. The supplier stays optional.

**Convert as Draft** (`POST …/orders/{id}/convert-to-draft`): only ACCEPTED; status DRAFT; the number is kept
(FR-20-115..126). Edits then follow Save; a new acceptance freezes a new version.

**Reject** (`POST …/orders/{id}/reject {reason}`) and **cancel** (`POST …/orders/{id}/cancel`): any status before
COMPLETED (reject) or DRAFT and PENDING_ACCEPTANCE (cancel); no posting (FR-20-130..137).

**Status actions:** each response lists only the actions valid for the status and the user's role (FR-20-145).

### 4.2 GRN confirmation (FR-20 §24–§34; AE-047)

`POST …/orders/{id}/grn/preview` returns the review of FR-20-184 and the warning of FR-20-185.
`POST …/orders/{id}/grn {orderVersion, supplierId, warehouseId, supplierInvoiceNo?, supplierInvoiceDate,
receivedDate, deliveryNoteNo?, remarks?, attachmentId?, lineDetails (expiry dates, batch-specific conversions)}` with
explicit confirmation. One transaction (lock order of §4.5):
1. Lock the order `for update`: status ACCEPTED, kind GOODS, no GRN yet (`ORDER_NOT_ACCEPTED`, `GRN_EXISTS`), and
   `orderVersion = accepted_version` (`ORDER_VERSION_CHANGED`). Quantities, items, specs and costs come from the
   accepted version only; anything different needs Convert as Draft (FR-20-160/161, -166..174).
2. `SupplierLiabilities.prepareRecognition(supplierId, GRN, total)` (supplier `for share`, eligibility re-check).
3. `GoodsReceiptHandler.prepare(warehouseId, lines)` (inventory): warehouse active (one per GRN, FR-20-175..177);
   mandatory specs, expiry dates (FR-20-195) and batch conversions present; returns, per line, the Dr line on the
   inventory node of the item's type for the line total. It takes no counter.
4. Supplier invoice reference (§4.7), then `DocumentNumbers.allocate(GRN, confirmation date)`, then
   `GoodsReceiptHandler.reserveBatchNumbers(prepared)` (inventory's stock batch counter), in that order (§4.5,
   S8-R1-2).
5. `post` type `GOODS_RECEIVED` (`sourceEventKey = GRN:<orderId>`, effective `ENTRY_DATE`): the inventory debits and
   Cr SUPPLIER_PAYABLE for the total; the debits equal the credit (FR-20-243..245, -256).
6. `GoodsReceiptHandler.apply` creates one stock batch per line with the FR-20-193 fields, quantity and value, and
   updates warehouse quantities (FR-20-190..194); `SupplierLiabilities.applyRecognition` creates the GRN liability;
   the GRN, its lines and batch ids are stored; the order becomes COMPLETED (FR-20-187/188).
A retry with the same key returns the stored GRN; any failure leaves nothing (FR-20-258/259).

### 4.3 SRN confirmation (FR-20 §35–§41, §47–§48; AE-048)

`POST …/orders/{id}/srn/preview` and `POST …/orders/{id}/srn {orderVersion, supplierId, supplierInvoiceNo?,
supplierInvoiceDate, receivedDate, remarks?, attachmentId?}`. One transaction: lock the order as in §4.2 (kind
SERVICES; `SRN_EXISTS`); re-check every expense node (active, postable, `service_purchasing`);
`SupplierLiabilities.prepareRecognition(supplierId, SRN, lines)`; supplier invoice reference; SRN number; `post` type
`SERVICE_RECEIVED` (`SRN:<orderId>`, `ENTRY_DATE`): Dr each line's expense node, Cr SUPPLIER_PAYABLE for the total
(FR-20-247..249); then `applyRecognition` creates one liability per line, and the order becomes COMPLETED. No stock
record is touched (FR-20-210). Capital-related services post to the chosen expense node and are reclassified by
journal later (FR-20-250..253).

### 4.4 The inventory contract (`purchasing.api.spi.GoodsReceiptHandler`)

Defined here, implemented by the inventory slice, faked in `purchasing.testfixtures`:
- `validateLines(lines)`: item and unit rules for draft and acceptance (read only).
- `prepare(warehouseId, lines)`: locks the warehouse `for share` and the items `for share`, re-validates, returns the
  inventory debit lines. It takes no counter. SYNC, `@Transactional(MANDATORY)`.
- `reserveBatchNumbers(prepared)`: takes the stock batch counter, after the caller's GRN number (§4.5). Inventory's
  own documents that also number batches take the batch counter last as well, so no path takes it before a document
  counter.
- `apply(prepared, batch, grn)`: creates batches and quantities after `post`.
- `correctSpecs(stockBatchId, specs)`: §4.6.

Release gating: in non-test profiles, GRN confirmation refuses with `INTEGRATION_MISSING` while the handler is a fake.

### 4.5 Locks and idempotency

**Lock order** (D-S3-35 level 0, before `post`): the order row → the supplier row `for share` → the warehouse and
item rows `for share` (inventory) → the supplier invoice reference insert (unique index) → counters: GRN or SRN
number (slice 1), then the stock batch number (inventory). The ledger's counters are inside `post`.

**Idempotency:** `GRN:<orderId>` and `SRN:<orderId>` (one receipt per order); a retry with the same payload returns
the stored document, a different payload is refused by slice 3's payload hash. Order saves use the order `version`.

### 4.6 Corrections (FR-20 §61–§64)

- Confirmed GRNs and SRNs are never edited or deleted (FR-20-324..327, -343..346). Financial corrections are journals
  (slice 3 §4.4) with the supplier slice's handler; a wrong supplier is a liability transfer (slice 7 §4.5).
- **Purchase specification correction** (`POST …/grns/{id}/lines/{n}/spec-correction {ticketId, specs, reason}`):
  SYSTEM_ADMINISTRATOR only, with a support ticket of the org (slice 1 §4.9); only the specification fields; allowed
  even when part of the batch is issued; calls `GoodsReceiptHandler.correctSpecs`; never changes quantities, costs,
  values or payables; history in `spec_correction` (FR-20-336..342).

### 4.7 Supplier invoice references (FR-20 §42–§43; D-S3-88)

Optional. When entered, the text is normalised (trim, upper case, inner spaces removed) and inserted in
`supplier_invoice_ref` in the confirmation transaction; a duplicate for the same supplier, across GRNs and SRNs, is
refused (`SUPPLIER_INVOICE_DUPLICATE`). When one external invoice covers goods and services, the user enters the A and
B suffixes (`INV-125-A`, `INV-125-B`); the base number is kept so both documents show the original (FR-20-231/232).

### 4.8 Customer-originated purchases (FR-20 §59–§60; PO1 RC-14)

The customer is registered as a supplier (slice 7) and the ordinary PO and GRN apply; the original goods invoice is
untouched. A non-cash settlement is a journal under slice 7 §4.5; an actual payment is a PV; a customer payment is a
receipt.

### 4.9 Registers, profiles and reports

- Transaction views per status and kind, and the GRN and SRN registers with value, settled, outstanding and
  settlement status from `SupplierLiabilities` (FR-20-363..367).
- Profiles of orders, GRNs and SRNs with version history, batches, JEs, settlements and corrections (FR-20-368..370).
- **3.0 reports** (CSV; Excel and PDF from the outputs slice): Purchase Order Register, Service Order Register, GRN
  Register, SRN Register, GRN Outstanding, SRN Outstanding, Order Revision History. The other FR-20-371 reports are
  3.1 Phase 1 under PO2 Priority 03 and PO3 R5 (O5).
- Document data for PO, SO, GRN and SRN with the status shown for drafts and unaccepted orders; output never numbers
  or posts (FR-20-358..362).

### 4.10 Month-end

No purchasing month-end step and no `MonthEndBlocker`: open orders and unpaid GRNs or SRNs never block a close
(FR-20-379..384).

## 5. Migration rules

v1 orders, GRNs and SRNs are history only. Unpaid v1 purchases become supplier opening payables (slice 7 §4.8).
Numbering of PO, SO, GRN and SRN continues per org from the agreed start (slice 1 §4.6).

## 6. Contracts (task PU8-01)

**`purchasing.api`** (new module `purchasing`):
- **Queries:** `PurchasingQuery` (orders, GRNs, SRNs, by supplier, by item).
- **SPI defined here:** `GoodsReceiptHandler` (§4.4; inventory slice implements; fake in `purchasing.testfixtures`).
- **Calls:** slice 7 `SupplierQuery`, `SupplierLiabilities`; slice 1 `DocumentNumbers`, tickets; slice 3 `PostingApi`,
  `CoaQuery` (eligibility flags).
- **Output providers** (rev 3, spec 25 §0): this slice's existing document data, reports and dashboard data are
  delivered as `platform.api.output` `DocumentDataProvider`, `ReportProvider` and `IndicatorProvider` implementations;
  no new data or rule.
- **Events:** `OrderAccepted`, `GoodsReceived`, `ServicesReceived`.
- **Ledger symbols used** (owned by L3-01): role `SUPPLIER_PAYABLE`; types `GOODS_RECEIVED`, `SERVICE_RECEIVED`; the
  inventory nodes per item type come from the inventory slice's lines.

**`ErrorCode` additions:**
- 400: `SERVICE_LINES_LIMIT`, `ORDER_INCOMPLETE`.
- 409: `ORDER_NOT_ACCEPTED`, `ORDER_VERSION_CHANGED`, `ORDER_STATE_INVALID`, `GRN_EXISTS`, `SRN_EXISTS`,
  `SUPPLIER_INVOICE_DUPLICATE`.
- Reused: `SUPPLIER_INACTIVE`, `SUPPLIER_TYPE_MISMATCH`, `COMMON_SUPPLIER_NOT_ALLOWED` (slice 7),
  `LEDGER_PERIOD_CLOSED`, `INTEGRATION_MISSING`.

## 7. Task cards

| Id | Title | Est. (d) | Prerequisites |
|---|---|---|---|
| PU8-01 | Contracts, `GoodsReceiptHandler` and fake, `ErrorCode`, ledger symbol check with L3-01 (§6) | 1.0 | L3-01, SU7-01 |
| PU8-02 | Schema, RLS, `validate-schema.sh` green; review environment reset (§3) | 1.0 | PU8-01, L3-02 |
| PU8-03 | Orders: save, numbering, validation, accept, convert, reject, cancel, versions, actions (§4.1) | 3.0 | PU8-02, PI3-07, SU7-03 |
| PU8-04 | GRN confirmation with handler, liability and posting; supplier invoice references (§4.2, §4.5, §4.7) | 3.0 | PU8-03, SU7-05, L3-05 |
| PU8-05 | SRN confirmation and posting (§4.3) | 1.5 | PU8-04 |
| PU8-06 | Specification correction with ticket (§4.6) | 1.0 | PU8-04, PI3-10 |
| PU8-07 | Registers, profiles, document data and the §4.9 reports | 2.0 | PU8-05 |
| PU8-08 | Bind the approved item master and specification templates; GRN tests against the real inventory handler | 1.0 | PU8-04, IV10-05, IV10-07; Item master approval from client |
| PU8-09 | E2E, concurrency (two confirmations of one order) and hardening | 1.5 | PU8-06, PU8-07, PU8-08 |

**Total: 15.0 ideal days.** Critical path PU8-01 → 02 → 03 → 04 → 05 → 07 → 09: about 13 days. The inventory slice's
`GoodsReceiptHandler` is a release prerequisite.

## 8. Acceptance checks

1. **Draft and number:** an incomplete PO saves as DRAFT with a PO number; completing it moves it to
   PENDING_ACCEPTANCE with the same number; accepting freezes version 1.
2. **Revision:** Convert as Draft, change the quantity from 100 to 80, re-accept: version 2, same number; a GRN with
   version 1 is refused (`ORDER_VERSION_CHANGED`); a GRN on a DRAFT order is refused.
3. **GRN:** a GRN of two lines for 10,000 posts Dr inventory 10,000 / Cr supplier payable 10,000, creates two batches
   and one liability, and completes the PO; a second GRN is refused; two concurrent confirmations produce one GRN.
4. **Free goods:** 110 units for 10,000 give one batch of 110 at 90.9091 and value 10,000.00.
5. **SRN:** two lines (3,000 transport, 5,000 repairs) post the two debits and one credit of 8,000 and create two
   liabilities; a sixth line is refused; an expense node not eligible for service purchasing is refused.
6. **Supplier checks:** a SERVICES supplier is refused on a GRN; an inactive supplier is refused at confirmation.
7. **Invoice references:** `INV-125` twice for one supplier is refused across a GRN and an SRN; `INV-125-A` and
   `INV-125-B` are accepted and both show base `INV-125`.
8. **Dates:** a GRN with a received date last month moves stock and posts on the confirmation date.
9. **Specification correction:** only the SA with a ticket; quantities, costs and payables unchanged; history kept.
10. **Save & Pay:** the GRN response lists the liability; the PV opened from it settles it in a separate transaction.

## 9. Open points (defaults apply until answered)

| # | Point (FR-20 §80) | Default |
|---|---|---|
| O1 | Monthly reference when the order date is revised | allocated once at the first save, never re-allocated |
| O2 | GRN and SRN accounting date; services received in a closed period | confirmation date; references keep the earlier dates |
| O3 | Duplicate rules for base numbers and A/B suffixes | full normalised text is unique per supplier; the base is informative |
| O4 | Free goods of a different item or specification | a separate PO line of its own, at its share of the cost |
| O5 | FR-20-371 reports beyond §4.9 | 3.1 Phase 1 (PO2 Priority 03, PO3 R5 minimum set); the Priority 03 report register may move some into 3.0 |
