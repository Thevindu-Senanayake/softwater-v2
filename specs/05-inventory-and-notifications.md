# 05 — Inventory and Notifications modules (implementation spec)

> **Superseded in 3.0 (v2 design, kept for reference).** Cards INV-* and NOT-* are WITHDRAWN
> (`specs/sw3-task-disposition.csv`); 3.0 invoices and instalments are spec 15, inventory spec 20, notifications
> spec 24. Statements here about billing's `InstallmentSelector` (D-003) are superseded by spec 15 §4.6
> (`InstalmentBilling`). Do not build 3.0 work from this file.

Audience: a Claude Code agent implementing `com.softwater.inventory` and `com.softwater.notifications`
end to end. This file is self-contained for those two modules and conforms to `00-ARCHITECTURE.md`,
`06-contracts.md` and the compilable sources in `contracts/src/main/java/com/softwater/**`. Cross-module types are
referred to by simple name plus module (for example `ledger.api.PostingApi`) and are NEVER redefined here
(contracts rule C-1). If a needed symbol is missing from `contracts/`, stop that part and record it under
`## Requests to architect`; never invent it.

v1 source root referenced throughout: `softwater-backend/src` (read-only). Paths are relative to it.
DDL is NOT embedded in this file: it lives in `schema/inventory/` and `schema/notifications/` (section A3, B2).

---------------------------------------------------------------------------------------------------
## 0. Ground rules

### 0.1 Reading order and build order
1. Read `specs/00-ARCHITECTURE.md` and `specs/06-contracts.md`. 2. Read this file top to bottom. 3. Implement `inventory` steps
I1..I14, then `notifications` steps N1..N8. `notifications` consumes events only and compiles against the event records of
`contracts/` (no inventory, customers or billing type except `billing.api.event.*` / `inventory.api.event.*` records), so N1..N3
may start after NOT-1 (prerequisites PI-02, PI-07, TF-1) in parallel with I1..I5. Rule P of `06-contracts.md` s10 applies: a task never
blocks on another module's internals; it uses the owning module's `Fake<Interface>` from `testFixtures`.

### 0.2 Compat flags (behaviour-equal first)
Defined in `application.yml`, bound to `@ConfigurationProperties("softwater.compat.v1")`:

| Property | Default | Meaning |
|---|---|---|
| `invoice-installments` | `true` | Keep v1 installment maths exactly when CREATING installments (n equal rounded parts; down payment added on top of net amount; R-INV-17). Pending business decision D-INV-02/09 (A-INV-02). |
| `grn-return-amount` | `false` | `true` reproduces v1's overstated return amount (R-INV-26). Golden-master replay runs set it to `true`; production default is the corrected formula. |
| `http` | `false` | `true` enables the optional `/compat/v1/...` controllers (I14). |

Other properties: `softwater.notifications.sms.complaint.enabled` (default `false`), `softwater.notifications.sms.dialog.base-url`,
`softwater.notifications.dispatch-interval` (default `PT2S`), `softwater.notifications.max-attempts` (default `6`).

### 0.3 Contracts consumed (exact symbols; all exist in `contracts/`)

Inventory (edges of `00-ARCHITECTURE.md` s4: `platform::api, identity::api, ledger::api, customers::api`):

| Needed for | Symbol (package `com.softwater.<module>.api...`) | Use |
|---|---|---|
| tenancy | `platform.api.tenant.TenantContext` | `requireOrg()` in services; `runAs(orgId, ...)` in `InvoiceRunExecutor`/jobs; `runAsPlatform` only in `StockReconciliationJob`, to enumerate organisations (`select distinct org_id`); every write re-enters `runAs(orgId)` (D-066, `06-contracts.md` s8a) |
| money, ids, time | `platform.api.money.Money`, `platform.api.id.Ids.newId()`, `platform.api.id.TaskIds.next()`, `platform.api.time.BusinessClock`, `platform.api.time.FinancialPeriods.fromOperationMonth(int operationMonth0, LocalDate today)` -> `OperationPeriod(year, month)` | R-INV-33; never `Instant.now()` in domain code |
| errors | `platform.api.error.BusinessException(ErrorCode)`, `ErrorCode` members only (s7 of `06-contracts.md`) | no module exception classes |
| paging | `platform.api.paging.PageRequest/PageResponse/KeysetPage` | A7 |
| events | `platform.api.event.DomainEvent`, `EventPublisher.publish` (outbox) / `publishLocal`, `platform.api.event.BackgroundTaskStatusChanged` | A4 |
| task retry | `platform.api.task.TaskRetryHandler` (inventory implements it for `TaskType.INVOICE`) | B6 |
| annotations | `platform.api.idempotency.Idempotent`, `platform.api.security.RequiresPermission/RequiresRole/Authenticated`, `Permission` | A7 |
| installment DTOs | `platform.api.installment.InstallmentSource/InstallmentLine/PostedInstallment/PostedStatus/InstallmentType/InstallmentKind` | A4 |
| ledger | `ledger.api.PostingApi` (`post`, `postBatch`, `reverse`), `PostingCommand`, `PostingPair` (+`PostingPair.Leg`, `PostingPair.transfer`), `PostingLine.withPeriod`, `PostedEntry`, `ReverseCommand`, `ReverseResult`, `AccountRef.fixed/connection/named/typed`, `FixedAccount`, `AccountType`, `Book` | A6 |
| customers | `customers.api.ConnectionSelectionApi.resolve(orgId, ConnectionSearchOptions)` -> `List<ConnectionRef>` (ordered by connectionId asc, capped 20,000, DEV-A07) | invoice runs |
| customers | `customers.api.ComplaintMeterApi.addMeterForComplaint(orgId, connectionId, int initReading, serialNumber, complaintId, actor)`, `recordReadingForComplaint(orgId, connectionId, int reading, actor, complaintId)` | complaint RESOLVED |
| customers | `customers.api.PartyQuery.supplier(orgId, supplierUserId)` / `suppliers(orgId, Collection)` -> `SupplierView(userId, accountCode, name)` (supplier id == supplier user id) | PO, GRN |
| customers | `customers.api.ConnectionQuery.find(orgId, connectionId)` -> `ConnectionView`, `displayNames(orgId, ids)`, `contactDetails(orgId, ids)` -> `Map<String, ConnectionContact(connectionId, customerName, contactNumber, mobileNumber1, mobileNumber2, fixedLineNumber)>` (one call, D-065) | connection ledger-account name, complaint contact details and `Complaint*` event payloads |
| identity | `identity.api.ExpenseCategoryQuery.byId/byIds` -> `ExpenseCategoryView(id, accountCode, name, type, active)` | GIN |
| identity | `identity.api.UserApi.displayNames(Collection<UUID>)` | createdBy / employee names in responses |
| identity | `identity.api.ComplaintMetadataQuery.supportiveData(UUID orgId, Collection<Integer> categoryIds, Collection<UUID> solutionIds, Collection<UUID> workOrderActionIds)` (category ids are `Integer`, `SupportiveData.categoryNames` is `Map<Integer,String>`, D-069) | complaint detail view |
| identity | `identity.api.OrgQuery.getById(orgId).smsName()` | `orgSmsName` in Complaint* event payloads |
| test doubles (D-079; package `com.softwater.<m>.testfixtures`, source set `app/src/testFixtures/java/com/softwater/<m>/testfixtures/`) | `FakePostingApi` (owner TF-2); `FakeConnectionSelectionApi`, `FakeComplaintMeterApi`, `FakePartyQuery`, `FakeConnectionQuery` (owner CUST-2); `FakeUserApi`, `FakeExpenseCategoryQuery`, `FakeComplaintMetadataQuery`, `FakeOrgQuery` (owner TF-1); `FakeSecretCipher`, `FakeTaskRetryHandler`, `FakeEventPublisher` (owner TF-1) | unit/integration tests; Mockito on contracts is forbidden (C-8). A task lists the owner in its `Prerequisites` (rule P2) |

Inventory PROVIDES: `inventory.api.InvoiceBillingApi`, `inventory.api.GrnSummaryApi` (consumed by billing, A4) and the events of A4. Their fakes `FakeInvoiceBillingApi` and `FakeGrnSummaryApi` are owned by task TF-4 (06 s10, D-079; package `com.softwater.inventory.testfixtures`); INV-4 and INV-7 keep them in sync with the real implementation in the same pull request (`FakeConformanceTest`).

Notifications (edges: `platform::api, identity::events, billing::events, inventory::events`) calls NO other module's API:

| Needed for | Symbol | Use |
|---|---|---|
| events consumed | `platform.api.event.BackgroundTaskStatusChanged`; `billing.api.event.MeterReadingBilled`, `ReceiptPosted` (+`ReceiptChannel`), `AgentDepositPosted`, `BillRunCompleted`; `identity.api.event.PasswordResetRequested`; `inventory.api.event.ComplaintCreated/ComplaintWorkOrderCreated/ComplaintResolved/ComplaintClosed` (+`ComplaintType`) | B3 |
| retry SPI | `platform.api.task.TaskRetryHandler` (all beans injected as a list by `TaskType`) | B6 |
| secrets | `platform.api.crypto.SecretCipher` | SMS API key |
| tenancy | `TenantContext.runAs(orgId, ...)`; `runAsPlatform` only in `DeliveryDispatcher` and `DeliveryRetentionJob`, to claim/enumerate rows (`for update skip locked`, `select distinct org_id`); every write re-enters `runAs(orgId)` (D-066, s8a) | B4 |
| annotations | `Idempotent`, `RequiresPermission`, `RequiresRole`, `Authenticated`, `Permission`, `Role` | B6 |

Notifications does NOT depend on customers or identity APIs: contact data and `orgSmsName` / `orgName` travel inside the events
(D-006, `06-contracts.md` s4.8). `OrgQuery`, `ConnectionContactQuery`, `TaskIds`-in-notifications, `notifications.api.*` do not exist.

### 0.4 Ledger usage (contract summary; the type definitions are in `contracts/.../ledger/api`)
- One `PostingCommand(orgId, Book.GENERAL, idempotencyKey, txnGroupKey=null, createdBy=actor, sourceType, sourceRef, pairs)` per business document; pairs are built with `PostingPair.transfer(Leg debit, Leg credit, Money amount, referenceId, remark)`.
- A pair is balanced by construction (same amount both sides). Zero-amount pairs are skipped by the ledger; when every pair is zero the result is `PostedEntry.empty()` and inventory proceeds (no error).
- There is NO entry date and NO memo field: v1 stamped every row with the save time; the document memo of the former spec is the `remark` of each line. Financial period: none = "now" in the business zone; GIN passes the operation period with `PostingLine.withPeriod(year, month)` on BOTH lines of each pair.
- Customer (water account) legs are `AccountRef.connection(connectionId, displayName)`; v1 `isLending` is the boolean of `Leg.lending(...)` / `Leg.normal(...)`; the lending side uses `AccountRef.connectionLending(connectionId, displayName)` (v1 posts it with `isConnection=false`, stored per line, D-056).
- Reversal: `PostingApi.reverse(new ReverseCommand(orgId, Book.GENERAL, referenceId=<document code>, sourceType, remark, actor, idempotencyKey))` returns `ReverseResult`; `nothingToReverse=true` is accepted (zero-value document). A second reversal of the same reference raises `LEDGER_ALREADY_REVERSED` (inventory checks its own `transaction_status` first and raises `REVERSED_ALREADY`).
- Every call joins the caller's transaction (C-5); a ledger failure rolls the inventory document back (`BusinessException` with a `LEDGER_*` code propagates unchanged).

---------------------------------------------------------------------------------------------------
# PART A — INVENTORY

## A1. Scope and v1 mapping

| v1 (path under `inventory-service/src/` unless stated) | v2 class / table |
|---|---|
| `product/product.service.ts`, `product-category/*`, `unit/*` | `internal.product.ProductService`, `ProductCategoryService`, `UnitService`; tables `product`, `product_category`, `unit` |
| `stock/*`, `stock-ledger/*`, `common/schema/stock*.entity.ts`, trigger `stock_ledger_trigger` | `internal.stock.StockEngine`, `StockQueryService`; tables `stock_batch`, `stock_movement`, `product_stock` |
| `stock-report/*` | `internal.stock.StockReportService`; REST `reports/stock` |
| `purchase-order/*`, `purchase-order-detail/*` | `internal.purchasing.PurchaseOrderService`; tables `purchase_order`, `purchase_order_detail` |
| `grn/*` | `internal.purchasing.GrnService`; table `grn` |
| `grn-return/*`, `grn-return-detail/*` | `internal.purchasing.GrnReturnService`; tables `grn_return`, `grn_return_detail` |
| `gin/*` | `internal.issue.GinService`; tables `gin`, `gin_detail` |
| `invoice/invoice.service.ts`, `invoice-detail/*`, `invoice-producer/*` | `internal.invoice.InvoiceService`, `InvoiceRunExecutor`; tables `invoice`, `invoice_detail` |
| `invoice/invoice-bill.service.ts`, `invoice-installment/*`, `libs/common/src/services/super-installment.service.ts` | `internal.invoice.InvoiceBillingService` (implements `inventory.api.InvoiceBillingApi`; data and state only, selection and posting are billing's, D-003); table `invoice_installment` |
| `complaint/*`, triggers `onCreateComplaint`, `onUpdateComplaint` | `internal.complaint.ComplaintService`; tables `complaint`, `complaint_log` |
| `inventory-service-id-store/*`, `common/constants/Inventory-service-id-type.ts` | `internal.sequence.DocumentSequence`; table `document_sequence` |
| `common/schema/complaint-installment.entity.ts`, `complaint-invoice-detail.entity.ts` | **dropped** (not referenced by any v1 service; `migrate verify` rule R-INV-EMPTY asserts both tables empty, C5) |
| `proxy/*` (user, org, ledger, connection proxies) | replaced by the contract interfaces of section 0.3 |
| `invoice/invoice-producer/invoice-consumer.service.ts` (Bull) | `InvoiceRunExecutor` on a `TaskExecutor`; status published as `platform.api.event.BackgroundTaskStatusChanged` (A4.3) |
| `ledger-service/src/proxy/inventory-service.proxy.ts` (`getGrnSummery`, `payGRNs`) | `inventory.api.GrnSummaryApi` (section A4.2); `payGRNs` was a no-op in v1 (body commented out in `grn.service.ts`) and is **not** carried over |

Out of scope: customer/connection master data (`customers`), bill generation (`billing`), the ledger tables
(`ledger`), organisation settings and complaint metadata (`identity`).

## A2. Domain rules extracted from v1 (authoritative)

IDs `R-INV-nn` are referenced by tests. "v1 quirk" = behaviour reproduced or consciously changed.

### Documents and numbering
- **R-INV-01** Document codes come from `document_sequence(org_id, type)` with prefixes
  `IIS-` (opening stock), `MRN-` (GRN), `MIN-` (invoice), `PO-` (purchase order), `DN-` (debit note / GRN return),
  `MCN-` (GIN). Numbers start at 1 per org per type.
- **R-INV-02** Format: `prefix + zeroPad3(n)` for `n <= 999`, else `prefix + n`. (v1 `getNextId` used
  `('0000'+n).slice(-3)` for `n < 9999`, which wraps at 1000 — `1000 → "000"`, `1001 → "001"`. Fixed, D-INV-05.)
- **R-INV-03** Opening-stock counter `IIS-` is incremented in v2 (v1 never incremented it, so every
  opening-stock ledger entry reused `IIS-001`; D-INV-06).
- **R-INV-04** Invoices for N connections reserve N consecutive numbers atomically (v1 `getNextIdWithGap` +
  `increaseNextIdByCount`). Connection i (in the order returned by `ConnectionSelectionApi`) gets `first + i`.

### Product, unit, category
- **R-INV-05** Product has `status` ∈ {`ACTIVE`,`INACTIVE`}, `reorderLevel` integer nullable, `code` and `name`
  required. Unit is global (no `orgId`), `{name, symbol}`. Category is per org `{name, description}`.
- **R-INV-06** Creating a product with `openingStock` creates one `stock_batch` (`is_initial_stock = true`,
  `initial_qty = quantity`, no GRN), one `stock_movement` (+quantity, `is_initial_stock = true`, `reference = null`)
  and, only if `cost × quantity > 0`, one ledger posting (A6 row OPENING_STOCK). All in one transaction.
- **R-INV-07** Product list returns `balance` = latest product-level stock balance (v1 `getLatestBalance`);
  v2 reads `product_stock.quantity_on_hand` (0 if absent).

### Stock
- **R-INV-08** A *stock batch* (v1 `Stock`) is one received lot with its own `unit_cost`. Sales/issues pick a
  specific batch (`stockId`). There is no FIFO/average costing; valuation = `quantity_on_hand × unit_cost` per batch.
- **R-INV-09** Every quantity change writes exactly one `stock_movement` row (signed `quantity`), carrying
  `batch_balance_after` and `product_balance_after` (replacing trigger `stock_ledger_trigger`, whose maths was
  `balance = previous balance + NEW.quantity` for the batch and for the product).
- **R-INV-10** On-hand never goes negative (v1 checked in services but raced; v2 enforces with a conditional UPDATE and a CHECK).
- **R-INV-11** Stock report lists batches with `quantity_on_hand > 0`: cost, totalCost, quantity, unit symbol,
  created date, isInitialStock, grnCode, product and category. In v2 `totalCost = quantity_on_hand × unit_cost`
  (v1 `total_cost` was frozen at receipt/return time and ignored sales — D-INV-03).

### Purchase order and GRN
- **R-INV-12** PO statuses: `PENDING`, `REJECTED`, `APPROVED`, `SWITCHED`, `CANCELED`. Allowed transitions:
  `PENDING → APPROVED|REJECTED|CANCELED`, `APPROVED → CANCELED`. `SWITCHED` is set only by GRN creation.
  v1 silently ignored illegal transitions; v2 returns `409 INVALID_PO_TRANSITION` (D-INV-12).
- **R-INV-13** PO `netAmount = Σ(detail.cost × detail.quantity)`; detail `totalCost = cost × quantity`.
  `supplierAccountCode` is copied from the supplier at creation time.
- **R-INV-13a (GRN)** `POST grn` takes a PO id. GRN id = PO id (kept for migration), code from `GRN_ID`,
  `netAmount = Σ(cost × quantity)` of the PO details, `supplierId`/`supplierAccountCode` copied from the PO,
  PO status set to `SWITCHED`. One stock batch per PO detail (`unit_cost = cost`, `initial_qty = quantity_on_hand = quantity`,
  `expiry_date`, `description`, `grn_id`). One `+quantity` movement per batch with `reference = grnCode`.
  Ledger posting GRN (A6). v1 did not validate PO status (a `TODO`); v2 rejects `SWITCHED`, `REJECTED`, `CANCELED`
  with `409 PO_NOT_CONVERTIBLE` and still allows `PENDING` and `APPROVED` (D-INV-10).
- **R-INV-13b** `GET grns/with-po?supplierId` returns, for that supplier, all GRNs `{code, id, type:'grn'}` followed by
  POs that have `advancedPayment` set (v1 `getByAdvanced`) `{code: purchaseOrderCode, id, type:'po'}`.

### Invoice (material issue to a connection, repaid by installments)
- **R-INV-14** Input: `connectionSearchOptions`, `invoiceDetails[]` `{stockId, quantity, description, type: 'margin'|'discount'|'non', discountOrMarginAmount, discountOrMarginPercentage}`,
  `downPayment`, `noOfInstallments`, `serviceCharge`, `documentCharge`, `remark`. Let `N` = number of resolved connections
  (exactly `[complaint.connectionId]` when created from a complaint). Per detail with batch cost `c` and quantity `q`:
  `sub = c × q`; `type='discount'`: `gross += sub − amt; discountTotal += amt`; `type='margin'`: `gross += sub + amt; marginTotal += amt`;
  otherwise `gross += sub`. `amountWithoutDiscountsOrMargins += sub`. Percentage stored = `amt / sub × 100` whenever `amt` is non-zero
  (overwrites the supplied percentage; `0` when `sub = 0`). `netAmount = documentCharge + serviceCharge + gross`.
  Detail `netAmount = sub − amt` (discount), `sub + amt` (margin), `sub` (non).
- **R-INV-15** Stock check: for each detail, `Σ(q) × N ≤ quantity_on_hand` of the batch, else `400 NOT_ENOUGH_STOCK {stockId}` (v1 code, status 400).
  v1 threw a bare `Error('Error: Not Enough Stock ')` and raced under `Promise.all`. Duplicate `stockId` across details is rejected with
  `400 DUPLICATE_STOCK` (code exists in v1; D-INV-07).
- **R-INV-16** One `invoice` per connection with identical `gross/discount/margin/net/service/document/downPayment/noOfInstallments`,
  `posted_amount = 0`, `current_installment_number = 0`, `complaint_id` when from a complaint. One `invoice_detail` set per invoice
  (cost = batch cost at issue time). One `−q` movement per invoice detail per invoice (`reference = invoiceCode`, `connection_id`).
- **R-INV-17** Installments per invoice (`status = SCHEDULE`):
  (a) `SERVICE_CHARGE`, number `0`, amount `serviceCharge` — only if `serviceCharge` is non-zero;
  (b) `DOCUMENT_CHARGE`, number `0`, amount `documentCharge` — only if non-zero;
  (c) `DOWN_PAYMENT`, number `0`, amount `downPayment` — only if non-zero;
  (d) `INSTALLMENT`, numbers `1..noOfInstallments`, each amount `round2(gross / noOfInstallments)` (HALF_UP).
  Creation order is a, b, c, d (this is the tie-break order inside installment number 0).
  With `compat.v1.invoice-installments=true` the sum of installments exceeds `netAmount` by `downPayment` (+ rounding cents), so the
  last installment(s) may never be billed (billing's selector stops once `posted_amount ≥ net_amount`, 04 R9). Open question OQ-1 / A-INV-02.
- **R-INV-18** Whole invoice run (all N invoices, stock, movements, ledger) is a single DB transaction; v1's compensating
  `deleteFailedRecord` is unnecessary. HTTP `POST invoices` is asynchronous: returns `202 {taskId}` (`platform.api.id.TaskIds.next()`, v1 `NotificationUtil.getTaskId`,
  range 0..1,000,000,000) and the run executes on `InvoiceRunExecutor`, publishing `BackgroundTaskStatusChanged` (A4.3).
  Creation from a complaint (R-INV-37) runs synchronously inside the complaint transaction.

### Installment data at bill time (v1 `InvoiceBillService.invoiceBillGenerate`; selection and posting moved to billing, D-003)
- **R-INV-19** `InvoiceBillingApi.loadScheduled` candidates: `posted_amount < net_amount` and `connection_id ∈ connectionIds` (empty list ⇒ none; v1 returned all invoices
  of the org, D-INV-13), ordered by `created_at, id`; every installment of every status is returned, ordered by `installment_number, seq`.
- **R-INV-20** (moved) The choice of which installments are billed per cycle (v1 `invoice-bill.service.ts` selection: number-0 group, first regular installment unless a down payment exists, plus manual `add_to_bill`)
  is implemented exactly once in `billing.calc.InstallmentSelector` (04 R9, tests C31-C39). Inventory contains no selection code; the v1 algorithm text is kept in 04 R9 as the cross-check.
- **R-INV-21** `InvoiceBillingApi.markPosted` effect for each billed installment: `status = POSTED`, `posted_at = postedAt`, `bill_id` = the bill of that connection (nullable), `bill_run_id = runId`;
  `invoice.posted_amount += Σ amount` of its billed installments.
- **R-INV-22** (deleted) Inventory posts no installment ledger entry; billing posts one entry per bill (04 D2). Inverse rule: `InvoiceBillingApi.unpostByBills` returns installments of the cancelled bills to `SCHEDULE`
  (`posted_at`, `bill_id`, `bill_run_id` null) and reduces `posted_amount` by their sum (04 s5.4).
- **R-INV-23** `addToBill(installmentId)` (v1 `SuperInstallmentService.addToBill`): `409 INSTALLMENT_NOT_SCHEDULED` if not `SCHEDULE`, `409 INSTALLMENT_ALREADY_ADDED` if `add_to_bill` already true;
  else sets `add_to_bill = true`, `add_to_bill_by`, `add_to_bill_at`.
- **R-INV-24** `totalPendingAmount(orgId, connectionId, maintenance)` = Σ amount of installments with `status != POSTED` of that connection's invoices; `maintenance=true` ⇒ only invoices with `complaint_id` not null,
  `false` ⇒ only null, `null` ⇒ both (v1 `getTotalLendingAmount`).

### GRN return (debit note)
- **R-INV-25** Input `{description, grnReturnDetails[{stockId, quantity}]}`. Every `stockId` must belong to the GRN (v1 silently ignored unknown ones and saved
  null-stock details; v2: `422 STOCK_NOT_IN_GRN`), no duplicates (`400 DUPLICATE_STOCK`), `quantity ≤ quantity_on_hand` else `400 INSUFFICIENT_QTY_TO_RETURN` (v1 code).
  Effects per detail: `quantity_on_hand −= q`, `returned_qty += q`, movement `−q` with `reference = debitNoteCode`. Debit note code from `DEBIT_NOTE_ID`.
- **R-INV-26** Return amount. v2 default: `Σ(q × unit_cost)`; `grn.returned_amount += amount`; `grn.net_amount` (original purchase value) is unchanged.
  v1: after applying quantities, `grn.netAmount = Σ(cost × current quantity of **all** stocks of the GRN)`, and `totalReturnAmount = oldNetAmount − newNetAmount`;
  this also counts stock already sold on invoices as "returned" (overstated ledger posting). Reproduced only when `compat.v1.grn-return-amount=true` (D-INV-04).
  API `netAmount` of a GRN = `net_amount − returned_amount` (default) so clients still see the net of returns.
- **R-INV-27** Ledger: A6 row GRN_RETURN. Reversal (`reverse`): `400 REVERSED_ALREADY` if `transaction_status = 'REVERSED'`; ledger reversal by `ReverseCommand.referenceId = debitNoteCode`, `sourceType = GRN_RETURN`; stock `+q`, `returned_qty −= q`,
  movement `+q` with `reference = 'REV/' + debitNoteCode`, `is_reversed = true`; `grn.returned_amount −= amount`; status `REVERSED`, `reversed_by`, `reversed_at`, `reverse_remark`.
  A reversal that would make a batch exceed `initial_qty` is impossible by construction and is asserted in tests.

### GIN (goods issue note to an expense)
- **R-INV-28** Input `{expenseCategoryId, operationMonth, description, details[{stockId, quantity, description}]}`; at least one detail; duplicates rejected (`DUPLICATE_STOCK`);
  `quantity ≤ on hand` else `400 NOT_ENOUGH_STOCK {stockId}`. Detail `cost = batch.unit_cost`, `netAmount = cost × q`; `gin.netAmount = Σ`. Movement `−q`, `reference = ginCode`.
  Operation period via `FinancialPeriods.fromOperationMonth` (R-INV-33). Ledger A6 row GIN with explicit period. v1 DTO also carried `type: ExpenseCategoryType` (validated, unused) — v2 accepts and ignores it for API compatibility.
- **R-INV-29** GIN reversal: same status fields as GRN return; ledger reversal by `ReverseCommand.referenceId = ginCode`, `sourceType = GIN`; stock `+q` per detail; movement `+q` `reference = 'REV/' + ginCode`, `is_reversed = true`. (v1 left its own ledger-failure compensation unimplemented.)

### Complaint
- **R-INV-30** `complaint` has `type` ∈ {`COMPLAINT`,`MAINTENANCE`}, `current_status` ∈ {`CREATED`,`CREATED_WORK_ORDER`,`RESOLVED`,`CLOSED`}, `id` bigint identity (v1 `increment`), fields as in A3.
- **R-INV-31** One endpoint advances state; status derived from the body (v1 `getCurrentStatus`, evaluated in this order):
  1. `id` present and (`invoiceDetails` non-empty or `continueWithoutInvoice`) ⇒ `CLOSED`
  2. `id` present and `solutionType` ⇒ `RESOLVED`
  3. `id` present and `workOrderId` and `employeeId` ⇒ `CREATED_WORK_ORDER`
  4. `categoryId` and `connectionId` ⇒ `CREATED`
  5. otherwise `422 COMPLAINT_STATE_UNDETERMINED`.
- **R-INV-32** Transitions: CREATED inserts a row (`requestedByEmployeeId`, `type`, `description`, `categoryId`, `connectionId`). CREATED_WORK_ORDER sets `workOrderId`, `employeeId`, `workOrderDescription`.
  RESOLVED sets `solutionType`, `solutionId`, `reading`, `serialNumber`; for `NEW_METER` calls `ComplaintMeterApi.addMeterForComplaint`; for `METER_REPAIRED` and
  `FIXED_USING_REPAIR_KIT` calls `recordReadingForComplaint`; `OTHER` does nothing external. CLOSED: if not `continueWithoutInvoice`, creates an invoice for the complaint's connection
  (R-INV-37) in the same transaction. Every state change appends a `complaint_log` row (status `created` on insert, `edited` otherwise) with the full snapshot — done explicitly in
  `ComplaintService` (replacing triggers `onCreateComplaint`/`onUpdateComplaint`), in the same transaction.
- **R-INV-37** Complaint invoice uses the same maths as R-INV-14 with `N = 1`; `invoice.complaint_id` set; synchronous; invoice installments are *maintenance* installments (R-INV-24 filter).
- **R-INV-38** `finalResponse` ∈ {`CONTACTED_AND_INFORMED`,`NOT_ANSWERED`,`UNABLE_TO_CONTACT`} set by `PATCH complaints/{id}/response`; response returns the connection contact details.
- **R-INV-39** v1 declared SMS switches `complainCreate`, `complainAttend`, `complainClosed`, `maintenanceRequestCreate|Attend|Closed` but never sent any complaint SMS. v2 publishes the events (A4.3) and ships
  the consumer disabled by default (B3, `softwater.notifications.sms.complaint.enabled=false`).

### Period helper
- **R-INV-33** `FinancialPeriods.fromOperationMonth(int m, LocalDate today)` (`platform.api.time`, D-021; `today` = `BusinessClock.today()`) — `m` is a JavaScript month index 0..11 chosen by the user, `todayMonth0` is the month of `today` 0..11:
  if `m == todayMonth0` ⇒ `(year = today.year, month = min(todayMonth0 + 1, 12))`; else if `todayMonth0 == 0` (January) ⇒ `(year = today.year − 1, month = min(m + 1, 12))`;
  else ⇒ `(year = today.year, month = min(m + 1, 12))`. a missing `operationMonth` in the request ⇒ `422 OPERATION_MONTH_REQUIRED` (checked by `GinService` before the call; v1 produced `NaN`).

## A3. Database (Postgres 16)

The SQL files are the single source of truth; this section only says what is in them. Rules: `00-ARCHITECTURE.md` s6 and `06-contracts.md` s6
(one Flyway instance per module, schema `inventory`, history table `inventory.flyway_schema_history`, plain integer versions, tables carry
`org_id uuid not null`, RLS only through `call platform.enable_tenant_rls(...)`, migration ends with `call platform.grant_app('inventory')`).

| File | Purpose | Tables / objects |
|---|---|---|
| [`schema/inventory/V1__inventory_schema.sql`](../schema/inventory/V1__inventory_schema.sql) | all inventory tables, indexes, `platform.grant_app('inventory')` | `unit` (global, no `org_id`), `product_category`, `product`, `document_sequence`, `purchase_order`, `purchase_order_detail`, `grn`, `stock_batch`, `product_stock`, `stock_movement`, `grn_return`, `grn_return_detail`, `gin`, `gin_detail`, `complaint`, `complaint_log`, `invoice`, `invoice_detail`, `invoice_installment` |
| [`schema/inventory/V2__inventory_rls.sql`](../schema/inventory/V2__inventory_rls.sql) | tenant isolation | `platform.enable_tenant_rls` on the 18 tenant tables (every table above except `unit`) |
| [`schema/inventory/V3__inventory_guards.sql`](../schema/inventory/V3__inventory_guards.sql) | append-only stock log | trigger `trg_stock_movement_immutable` (`platform.forbid_change`) and `call platform.restrict_app('inventory.stock_movement','APPEND_ONLY')` (D-059) |

Column notes that the code must honour (details are in the SQL):
- Money `numeric(20,2)`, stock quantities `numeric(20,4)`, `complaint.reading` and `complaint_log.reading` `integer` (D-015, P05-6). `grn.id` equals the purchase order id (v1).
- `invoice_installment.bill_id` = billing's bill id, `bill_run_id` = billing's bill RUN id (renamed from `bill_task_id`, D-063) (`runId` of `InvoiceBillingApi.markPosted`); `current_installment_number` is never updated (v1 never did).
- `complaint.category_id` and `complaint_log.category_id` are `integer` (identity `complaint_category.id integer`, D-069; v1 stores the integer as a string, the migration casts); `work_order_id/employee_id/solution_id` stay `text` like v1.
- `document_sequence` is inventory-owned (v1 `inventory-service-id-store`) and is separate from `ledger.reference_sequence` (D-023); there is no `platform.document_sequence`.
- `unit` is global reference data: it has no `org_id` and is listed in `schema/rls-exceptions.txt` (D-060).
- `stock_movement` is append-only. `product.code` is not unique in the DB until A-INV-01 is answered.

### Trigger and logic replacement table
| v1 trigger / hidden logic | v2 replacement | Test |
|---|---|---|
| `stock_ledger_trigger` (BEFORE INSERT on `stock_ledger`; computes `stockBalance`, `productBalance`) | `StockEngine` (A5) computes both balances inside the same transaction under a `product_stock` row lock; append-only trigger `trg_stock_movement_immutable` (`platform.forbid_change`, `schema/inventory/V3__inventory_guards.sql`) | IT-INV-STOCK-01..06 |
| `onCreateComplaint`, `onUpdateComplaint` (insert `complaint_log`) | `ComplaintService.appendLog(...)` called from every state change, same transaction | IT-INV-CMP-02 |
| `InventoryServiceIdStore` read-then-increment (race) | `DocumentSequence.reserve(type, n)` single `UPDATE ... RETURNING` | IT-INV-SEQ-01 |
| `Promise.all` quantity read-modify-write in invoice creation | conditional `UPDATE ... WHERE quantity_on_hand >= :q` | IT-INV-STOCK-03 |

## A4. Public API of the module (`com.softwater.inventory.api`) and events

Both interfaces are defined in `contracts/src/main/java/com/softwater/inventory/api/` and are implemented in `inventory.internal.invoice.InvoiceBillingService` and `inventory.internal.purchasing.GrnSummaryService`. They are not redefined here.

### A4.1 `InvoiceBillingApi` (consumer: billing; D-003)
Inventory exposes DATA and STATE changes only. Selection (R-INV-20 of the former spec, now billing `InstallmentSelector`, 04 R9) and the ledger posting
(one journal entry per bill, 04 D2) belong to billing. Inventory has no `InstallmentScheduler`, no `postDueInstallments`, no `nextInstallments`, no ledger row for installment posting.

| Method (contract) | Behaviour | Errors |
|---|---|---|
| `List<InstallmentSource> loadScheduled(UUID orgId, Collection<String> connectionIds)` | invoices of those connections with `posted_amount < net_amount` and `deleted_at is null`, ordered by `created_at, id` (R-INV-19); empty or null id list returns an empty list (D-INV-13); max 2,000 ids (C-6, `IllegalArgumentException("chunk too large")`). Each invoice becomes `InstallmentSource(kind=MATERIAL_ISSUE, parentId=invoice.id, parentCode=invoice_code, connectionId, netAmount=net_amount, postedAmount=posted_amount, parentStatus=null, parentAdjustmentAmount=Money.ZERO, installments)`; installments of ALL statuses (SCHEDULE, POSTED, CANCELED) as `InstallmentLine(id, number=installment_number, type, amount, status, addToBill=coalesce(add_to_bill,false))` ordered by `installment_number, seq`. Set-based: at most 3 SQL statements for any number of ids. | none |
| `void markPosted(UUID orgId, UUID runId, Instant postedAt, List<PostedInstallment> installments)` | R-INV-21: for each `PostedInstallment` (`installmentId`, `parentId`=invoice id, `billId`): `status=POSTED`, `posted_at=postedAt`, `bill_id=billId` (nullable), `bill_run_id=runId`, `updated_at`; then per invoice `posted_amount += Σ amount` of its installments. Runs in the caller's transaction (propagation MANDATORY). Batched updates (no per-row statements). | `INSTALLMENT_NOT_SCHEDULED` (409) when an installment does not exist for this org/invoice or is not `SCHEDULE` (nothing is changed: whole call rolls back with the caller) |
| `void unpostByBills(UUID orgId, Collection<UUID> billIds)` | run-cancel compensation (04 s5.4): every installment with `bill_id in billIds` and `status=POSTED` returns to `SCHEDULE`, `posted_at=null`, `bill_id=null`, `bill_run_id=null`, `reposted_at` unchanged; per invoice `posted_amount -= Σ amount` (never below 0). Empty collection is a no-op. MANDATORY transaction. Max 2,000 ids. | none |
| `Money totalPendingAmount(UUID orgId, String connectionId, Boolean maintenance)` | R-INV-24 | none |
| `void addInstallmentToBill(UUID orgId, UUID installmentId, UUID actor)` | R-INV-23 | `INSTALLMENT_NOT_SCHEDULED`, `INSTALLMENT_ALREADY_ADDED`, `NOT_FOUND` |
| `long invoiceCount(UUID orgId, String connectionId)` | v1 `inventory-service/src/invoice/invoice.service.ts:67` `count(orgId, connectionId)`: ALL invoices of the connection: no status filter (v1 passes only `orgId, connectionId` in `where`); soft-deleted rows are excluded because `Invoice` extends `WithCreatedUpdatedDeletedDateWrapper` (`inventory-service/src/common/schema/invoice.entity.ts:21`) and TypeORM `count` skips them, so `deleted_at is null` (D-078); consumer: billing `DocCountController` (04, BILL-31). One `select count(*)`. Test `IT-INV-INSTB-9`. | none |

### A4.2 `GrnSummaryApi` (consumer: billing supplier-voucher screens)
`List<GrnSummary> summaries(UUID orgId, Set<String> grnOrPoIds, boolean includeDetails)`: ids are GRN ids (== PO ids) as strings; at most 500 ids per call (contract Javadoc), more raises `IllegalArgumentException("chunk too large")`;
`lines` empty unless `includeDetails`; `GrnLine(stockBatchId, productId, productCode, productName, quantityOnHand, initialQty, unitCost, totalCost, expiryDate)` (`productCode` joined from `product.code`, `totalCost = quantityOnHand x unitCost`, D-052); `netAmount` = original GRN value, `returnedAmount` = `grn.returned_amount`. `payGRNs` of v1 was a no-op and is not carried over.

### A4.3 Events published by inventory (records in `contracts/.../inventory/api/event`, all `implements DomainEvent`)

| Event | Payload after `eventId, orgId, occurredAt` | Published when | Method | Delivery | Outbox |
|---|---|---|---|---|---|
| `GrnReceived` | `grnId, grnCode, supplierId, Money netAmount` | GRN created | `EventPublisher.publish` | ASYNC | yes |
| `GrnReturnPosted` | `grnReturnId, debitNoteCode, Money amount` | GRN return created | `publish` | ASYNC | yes |
| `GinPosted` | `ginId, ginCode, Money netAmount, expenseCategoryId` | GIN created | `publish` | ASYNC | yes |
| `InvoiceIssued` | `invoiceId, invoiceCode, connectionId, Money netAmount` | per invoice created | `publish` | ASYNC | yes |
| `ComplaintCreated`, `ComplaintWorkOrderCreated`, `ComplaintResolved`, `ComplaintClosed` | `long complaintId, connectionId, ComplaintType type, int categoryId, customerName, mobileNumber1, mobileNumber2, orgSmsName` | complaint transitions | `publishLocal` (phone numbers) | ASYNC | no |

Complaint payload sources: `customerName`, `mobileNumber1`, `mobileNumber2` come from ONE call `ConnectionQuery.contactDetails(orgId, [connectionId])` (`ConnectionContact`), `orgSmsName` = `OrgQuery.getById(orgId).smsName()`, `categoryId` is the integer metadata id (D-069). Events are published with `publishLocal` in the complaint transaction; the consumer is disabled by default (`softwater.notifications.sms.complaint.enabled=false`).

Task status: the invoice run publishes `platform.api.event.BackgroundTaskStatusChanged(taskType=INVOICE, status=PROCESSING|SUCCESS|ERROR, taskId, createdBy, payload, error)` with `publishLocal` (ASYNC, outbox no). Inventory implements `platform.api.task.TaskRetryHandler` for `TaskType.INVOICE`.

## A5. Stock engine (append-only log + cached balances)

`internal.stock.StockEngine` — the **only** class allowed to write `stock_batch.quantity_on_hand`, `stock_batch.returned_qty`, `product_stock`, `stock_movement`.

```java
public record MovementRequest(UUID batchId, UUID productId, MovementType type, BigDecimal signedQuantity,
                              String reference, String connectionId, String description,
                              boolean isInitialStock, boolean isReversal, UUID actor, BigDecimal returnedDelta /* GRN_RETURN: +q, reversal: -q, else 0 */) {}
public interface StockEngine {
    /** Must run inside an existing @Transactional context (MANDATORY propagation). Returns movements in input order. */
    List<StockMovement> apply(UUID orgId, List<MovementRequest> requests);
}
```
Algorithm `apply` (all steps in the caller's transaction, `TenantContext` already set):
1. Reject empty list, `signedQuantity == 0`, scale > 4 (`422 INVALID_QUANTITY`).
2. `ordered = requests` sorted stable by `(productId, batchId)` for locking only; keep original index for the result order.
3. `INSERT INTO product_stock(org_id, product_id) VALUES (...) ON CONFLICT DO NOTHING` for each distinct product; then
   `SELECT product_id FROM product_stock WHERE org_id = ? AND product_id = ANY(?) ORDER BY product_id FOR UPDATE` (serialises writers per product, deterministic lock order ⇒ no deadlocks).
4. For each request in `ordered`:
   ```sql
   UPDATE inventory.stock_batch
      SET quantity_on_hand = quantity_on_hand + :q, returned_qty = returned_qty + :returnedDelta, updated_at = now()
    WHERE id = :batch AND org_id = :org AND deleted_at IS NULL AND quantity_on_hand + :q >= 0 AND returned_qty + :returnedDelta >= 0
   RETURNING quantity_on_hand;
   ```
   0 rows ⇒ if the batch does not exist ⇒ `404 STOCK_NOT_FOUND`; else `400 NOT_ENOUGH_STOCK {stockId}` (v1 code, status 400; for GRN returns the service maps it to `400 INSUFFICIENT_QTY_TO_RETURN` before calling the engine by pre-checking).
   Then `UPDATE inventory.product_stock SET quantity_on_hand = quantity_on_hand + :q, version = version + 1 WHERE org_id = :org AND product_id = :product RETURNING quantity_on_hand;`
   Then insert the `stock_movement` row with both `*_balance_after` values from the two RETURNING clauses.
5. Return the saved movements. On any exception the caller's transaction rolls back everything (batches, balances, movements, ledger, documents).

On-hand derivation: `stock_batch.quantity_on_hand` and `product_stock.quantity_on_hand` are caches that must always equal `Σ stock_movement.quantity` per batch / product. `StockReconciliationJob` runs nightly: it enumerates organisations under `runAsPlatform` (`select distinct org_id from inventory.stock_batch`) and recomputes the sums per org inside `runAs(orgId)` (D-066); it is also callable per organisation via `POST /v1/admin/inventory/reconcile` (ADMIN, `@Idempotent`). It emits metric `inventory_stock_drift_total` and an audit event; it never auto-corrects.

Concurrency guarantee (tested in IT-INV-STOCK-03): `K` concurrent invoice runs issuing from the same batch cannot oversell; the sum of successful issues ≤ initial quantity; failures are `NOT_ENOUGH_STOCK`.

## A6. Ledger postings (inventory -> `ledger.api.PostingApi`)

Notation (all from `contracts/.../ledger/api`, no code numbers hard-coded): `INV` = `AccountRef.fixed(FixedAccount.ASSET_INVENTORY)` (103000);
`EQ` = `fixed(EQUITY_INITIAL_BALANCE)` (301000); `DISC` = `fixed(EXPENSE_DISCOUNT_GIVEN)` (599001); `MARG` = `fixed(INCOME_SALES_MARGIN)` (409000);
`DOC` = `fixed(INCOME_DOCUMENT_CHARGE)` (408000); `SVC` = `fixed(INCOME_SERVICE_CHARGE)` (406000);
`SUP` = `AccountRef.named(supplier.accountCode, AccountType.LIABILITY, supplier.name)` (from `PartyQuery.supplier`);
`EXP` = `AccountRef.typed(category.accountCode, AccountType.EXPENSE, category.name, category.type().name())` (from `ExpenseCategoryQuery.byId`);
`CONN` = `AccountRef.connection(connectionId, displayName)` and `CONN_L` = `AccountRef.connectionLending(connectionId, displayName)` (display name from `ConnectionQuery.displayNames`).
Legs: `Leg.normal(ref)` (v1 `isLending=false`), `Leg.lending(ref)` (v1 `isLending=true`, "CONN_L"). Pairs: `PostingPair.transfer(debitLeg, creditLeg, amount, referenceId, remark)`
with `referenceId` = the document code. `createdBy` = acting user. Book is always `Book.GENERAL`.

| Operation (`sourceType`) | `sourceRef` | Period | Pairs (debit -> credit) | idempotencyKey | v1 reference |
|---|---|---|---|---|---|
| OPENING_STOCK | `IIS-nnn` | none (now) | `Leg.normal(INV)` -> `Leg.normal(EQ)`, amount `cost x quantity`; remark `Initial Stock for product (code/name/cost*qty/unit/category)` (parts joined with `/`, empty parts dropped) | `inv-opening:{batchId}` | `product.service.ts` create |
| GRN (`GRN`) | `grnCode` | none | `INV` -> `SUP`, amount `grn.netAmount`; remark = request description | `grn:{grnId}` | `grn.service.ts` create |
| GRN_RETURN (`GRN_RETURN`) | `debitNoteCode` | none | `SUP` -> `INV`, amount `returnAmount` (R-INV-26); remark = return description | `grn-return:{returnId}` | `grn-return.service.ts` create |
| GRN_RETURN_REVERSAL | `debitNoteCode` | n/a | `PostingApi.reverse(ReverseCommand(orgId, GENERAL, referenceId=debitNoteCode, sourceType="GRN_RETURN", remark, actor, key))` | `grn-return-rev:{returnId}` | `reverseByRefId` |
| GIN (`GIN`) | `ginCode` | explicit: both lines of the pair `.withPeriod(operationYear, operationMonth)` (R-INV-33) | `EXP` -> `INV`, amount `gin.netAmount`; remark = description | `gin:{ginId}` | `gin.service.ts` create |
| GIN_REVERSAL | `ginCode` | n/a | `reverse(..., referenceId=ginCode, sourceType="GIN", ...)` | `gin-rev:{ginId}` | `reverseByRefId` |
| INVOICE (`INVOICE`) - one ENTRY per invoice, pairs in this order | `invoiceCode` | none | (1) `Leg.lending(CONN_L)` -> `Leg.normal(INV)` amount `X = amountWithoutDiscountsOrMargins`; (2) if `discountAmount != 0`: `Leg.normal(DISC)` -> `Leg.lending(CONN_L)` amount `D`; (3) if `marginAmount != 0`: `Leg.lending(CONN_L)` -> `Leg.normal(MARG)` amount `M`; (4) if `documentCharges != 0`: `Leg.lending(CONN_L)` -> `Leg.normal(DOC)`; (5) if `serviceCharges != 0`: `Leg.lending(CONN_L)` -> `Leg.normal(SVC)`. Net lending movement = `X - D + M + doc + svc` = `invoice.netAmount`. | `invoice:{invoiceId}` | `invoice.service.ts` createInvoice |

Installment postings at bill time are NOT inventory's: billing posts one entry per bill containing the MATERIAL_ISSUE pairs (04 R9, D2; `CONN` normal Dr / `CONN_L` lending Cr, remark `Material Issue Installment (<type>)`) and calls `InvoiceBillingApi.markPosted`. The former A6 row INVOICE_INSTALLMENT_POSTING and rule R-INV-22 are deleted (D-003).

Rules: amounts are `Money`; the invoice run sends the commands with `PostingApi.postBatch` in chunks of at most 2,000 commands inside the single run transaction (R-INV-18); everything else uses `post`. Command construction never produces a one-sided zero pair: zero amounts are simply not added.
`PostedEntry.empty()` (all pairs zero, for example zero-cost opening stock) is a normal result. Idempotency: the deterministic keys above make controller replays and retried jobs converge (D-020); a replayed `PostedEntry.replayed()` is accepted silently.

## A7. REST API (`/v1/orgs/{orgId}/...`)

Common rules (06-contracts s7a, D-014, D-017, D-018, D-020, D-022):
- JSON, `Authorization: Bearer <jwt>`. Path `{orgId}` that differs from the caller's tenant (non ADMIN/OBSERVER) => `403 FORBIDDEN_ORG`; blank/`undefined` => `400 INVALID_ORG`; an id of another tenant inside the caller's own org => `404 NOT_FOUND` (RLS hides it).
- Pagination: query `page` (1-based, default 1) and `pageSize` (default 20, max 200, else `400 VALIDATION_ERROR`); response `{ "count": <total>, "data": [...] }`. Keyset endpoints: `{ "data": [...], "nextCursor": string|null }`. No other unbounded list exists; the one declared exception is DEV-A02 (`GET /reports/stock` CSV).
- Money fields are JSON strings with exactly 2 decimals on output (input accepts string or number); quantities are strings with up to 4 decimals; meter readings and counts are JSON numbers.
- Column `Idem` (rule: `00-ARCHITECTURE.md` s5, D-082): every handler mapped with `POST`, `PUT`, `PATCH` or `DELETE` carries `@Idempotent(required = true)`; header `Idempotency-Key` missing => `400 VALIDATION_ERROR`; replay returns the stored response (IT-INV-IDEM-1..3). This module has no read-only POST, so `readonly-posts.txt` has no inventory or notifications entry; `GET` never carries the annotation.
- Column `Test id`: one MockMvc test method per row, id `IT-API-INV-nn`, class `InventoryApiIT` (notifications: `IT-API-NOT-nn`, `NotificationsApiIT`, B6); `ApiCoverageGateTest` (TM-01, report-only) maps routes to these ids.
- Errors are problem+json with the stable `code`; v1 codes keep their v1 status (400), `NOT_FOUND` 404, new codes use the status of `06-contracts.md` s7.
- "v1 path" is for the optional compat controllers (`/compat/v1/...`, I14).
- Permissions follow D-040: the endpoint requires the permission shown; the identity seed and the migration grant it to every v1 role that reaches the screen today (v1 declared empty `@RequirePermissions()`), see A-INV-04. `@RequiresPermission(any={...})` for the permission rows, `@Authenticated` where stated.

| Method + path | v1 path | Permission | Idem | Request | Response | Errors | Test id |
|---|---|---|---|---|---|---|---|
| `POST /products` | `POST :orgId/product` | `PRODUCT_FULL` | yes | `{categoryId, unitId, name, code, status, reorderLevel, openingStock?:{expiryDate, cost, quantity, description}}`; `cost >= 0`, `quantity > 0` | `201 {productId, stockBatchId|null}` | 400 `VALIDATION_ERROR`, 404 `CATEGORY_NOT_FOUND`/`UNIT_NOT_FOUND` | `IT-API-INV-01` |
| `GET /products` | `GET :orgId/product` | `PRODUCT_READ` | - | `?page&pageSize&categoryId` | `{count,data:[{id,name,code,status,reorderLevel,category:{id,name},unit:{id,name,symbol},balance,createdAt}]}` | - | `IT-API-INV-02` |
| `GET /products/lookup` | `GET product?all=true` | `PRODUCT_READ` | - | `?q&limit<=200&cursor` | `{data:[{id,name}], nextCursor}` ordered by name | 400 `VALIDATION_ERROR` when `limit>200` | `IT-API-INV-03` |
| `GET /products/{id}` | `GET product/:id` | `PRODUCT_READ` | - | - | product with category and unit | 404 `PRODUCT_NOT_FOUND` | `IT-API-INV-04` |
| `PATCH /products/{id}` | `PATCH product/:id` | `PRODUCT_FULL` | yes | any of `categoryId, unitId, name, code, status, reorderLevel` | 204 | 404 `PRODUCT_NOT_FOUND` | `IT-API-INV-05` |
| `DELETE /products/{id}` | `DELETE product/:id` | `PRODUCT_FULL` | yes | - | 204 (soft delete) | 409 `PRODUCT_IN_USE` if any batch exists (D-INV-14) | `IT-API-INV-06` |
| `GET /product-categories[/{id}]` | `:orgId/product-category` | `PRODUCT_READ` | - | paged | `{count,data}` / one | 404 `CATEGORY_NOT_FOUND` | `IT-API-INV-07` |
| `POST/PATCH/DELETE /product-categories[/{id}]` | same | `PRODUCT_FULL` | yes | `{name, description}` | 201 `{id}` / 204 | 404 `CATEGORY_NOT_FOUND`, 409 `CATEGORY_IN_USE` on delete with products | `IT-API-INV-08` |
| `GET /v1/units[/{id}]` (global path, no org) | `unit` | `PRODUCT_READ` | - | paged | `{count,data}` / one | 404 `UNIT_NOT_FOUND` | `IT-API-INV-09` |
| `POST/PATCH/DELETE /v1/units[/{id}]` (global) | `unit` | `META_FULL` | yes | `{name, symbol}` | 201 `{id}` / 204 | 404 `UNIT_NOT_FOUND`, 409 `UNIT_IN_USE` | `IT-API-INV-10` |
| `GET /stock-batches` | `GET :orgId/stock?productId` | `PRODUCT_READ` | - | `?productId&inStockOnly=true&page&pageSize` | `{count,data:[{id,expiryDate,totalCost,cost,quantity,grnId,isInitialStock,grnCode,grnCreatedAt}]}` (`isInitialStock` = no GRN or flag) | - | `IT-API-INV-11` |
| `GET /stock-movements` | `GET :orgId/stock-ledger` | `PRODUCT_READ` | - | `?stockId&productId&withProductDetails&page&pageSize` | `{count,data:[{id,createdAt,reference,connectionId,description,quantity,isInitialStock,isReversed,productBalance,stockBalance,createdBy:{id,displayName}}]}` (+ `productId,productName,productCode` when requested), newest first | - | `IT-API-INV-12` |
| `GET /reports/stock` | `POST :orgId/stock-report` | `PRODUCT_READ` | - | `?page&pageSize`, or `Accept: text/csv` streamed (DEV-A02, `@AllowUnbounded(max=200000, deviation="DEV-A02")`): the endpoint COUNTS first and answers `400 VALIDATION_ERROR` before streaming when more than 200,000 rows would be returned | rows per R-INV-11 | 400 `VALIDATION_ERROR` | `IT-API-INV-13` |
| `POST /purchase-orders` | `POST :orgId/purchase-order` | `PO_FULL` | yes | `{supplierId, advancedPayment?, cashAccountId?, purchaseOrderDetails:[{productId,cost,quantity,expiryDate?,description?}]}`, >= 1 detail, `cost >= 0`, `quantity > 0` | `201 {id, purchaseOrderCode, netAmount}` | 404 `SUPPLIER_NOT_FOUND`, `PRODUCT_NOT_FOUND` | `IT-API-INV-14` |
| `GET /purchase-orders`, `GET /purchase-orders/{id}` | same | `PO_READ` | - | paged | PO with supplier `{id,name,accountCode}`, `createdBy`, details | 404 `PO_NOT_FOUND` | `IT-API-INV-15` |
| `PATCH /purchase-orders/{id}/status` | `PATCH purchase-order/:poId/status` | `PO_FULL` | yes | `{status}` | 204 | 404 `PO_NOT_FOUND`, 409 `INVALID_PO_TRANSITION` | `IT-API-INV-16` |
| `POST /grns` | `POST :orgId/grn` | `PO_TO_GRN` | yes | `{purchaseOrderId, description?}` | `201 {id, grnCode, netAmount}` | 404 `PO_NOT_FOUND`, 409 `PO_NOT_CONVERTIBLE`, 409 `GRN_ALREADY_EXISTS` | `IT-API-INV-17` |
| `GET /grns` | `GET :orgId/grn` | `GRN_READ` | - | `?page&pageSize&ids=a,b&includeDetails` | `{count,data:[Grn]}`; `Grn{id,grnCode,netAmount,originalAmount,returnedAmount,supplier,createdBy,createdAt,stocks?}` | - | `IT-API-INV-18` |
| `GET /grns/{id}` | same | `GRN_READ` | - | - | `Grn` with stock batches | 404 `NOT_FOUND` | `IT-API-INV-19` |
| `GET /grns/with-po` | `GET grn/with-po/:supplierId` | `GRN_READ` | - | `?supplierId` | R-INV-13b (bounded: GRNs and advance POs of one supplier, paged) | - | `IT-API-INV-20` |
| `POST /grns/{grnId}/returns` | `POST :orgId/grn-returns/:grnId` | `GRN_RETURN_FULL` | yes | `{description, grnReturnDetails:[{stockId, quantity}]}` | `201 {id, debitNoteCode, totalReturnAmount}` | 400 `INSUFFICIENT_QTY_TO_RETURN`, 422 `STOCK_NOT_IN_GRN`, 400 `DUPLICATE_STOCK`, 422 `INVALID_QUANTITY`, 404 `NOT_FOUND` | `IT-API-INV-21` |
| `GET /grn-returns`, `GET /grn-returns/{id}` | same | `GRN_RETURN_READ` | - | `?grnId&page&pageSize` | return with GRN, supplier, details (stock, product) | 404 `NOT_FOUND` | `IT-API-INV-22` |
| `POST /grn-returns/{id}/reverse` | `DELETE grn-returns/:id?remark` | `GRN_RETURN_FULL` | yes | `{remark}` | 204 | 400 `REVERSED_ALREADY` | `IT-API-INV-23` |
| `POST /gins` | `POST :orgId/gin` | `GIN_FULL` | yes | `{type?, expenseCategoryId, operationMonth(0..11), description, details:[{stockId, quantity, description?}]}` | `201 {id, ginCode, netAmount}` | 400 `NOT_ENOUGH_STOCK`, 400 `DUPLICATE_STOCK`, 404 `EXPENSE_CATEGORY_NOT_FOUND`, 422 `OPERATION_MONTH_REQUIRED`, 404 `STOCK_NOT_FOUND` | `IT-API-INV-24` |
| `GET /gins`, `GET /gins/{id}` | same | `GIN_READ` | - | paged | gin with createdBy, expenseCategory, details | 404 `NOT_FOUND` | `IT-API-INV-25` |
| `POST /gins/{id}/reverse` | `DELETE gin/:id?remark` | `GIN_FULL` | yes | `{remark}` | 204 | 400 `REVERSED_ALREADY` | `IT-API-INV-26` |
| `POST /invoices` | `POST :orgId/invoice` | `INVOICE_FULL` | yes | R-INV-14 body (`connectionSearchOptions` required) | `202 {taskId}` (`TaskIds.next()`) | 400 `VALIDATION_ERROR`; async errors surface through the task (Part B) as `NOT_ENOUGH_STOCK`, `DUPLICATE_STOCK` | `IT-API-INV-27` |
| `GET /invoices` | `GET :orgId/invoice` | `INVOICE_READ` | - | `?connectionId&page&pageSize` | `{count,data:[Invoice]}` newest first | - | `IT-API-INV-28` |
| `GET /invoices/{idOrCode}` | `GET invoice/:id?isCode` | `INVOICE_READ` | - | `?isCode=false` | `Invoice` with `invoiceDetails`, `installments` ordered by number then seq | 404 `NOT_FOUND` | `IT-API-INV-29` |
| `POST /invoice-installments/{id}/add-to-bill` | via `SuperInstallmentService` | `INVOICE_FULL` | yes | - | 204 | 409 `INSTALLMENT_NOT_SCHEDULED`, 409 `INSTALLMENT_ALREADY_ADDED`, 404 `NOT_FOUND` | `IT-API-INV-30` |
| `GET /connections/{connectionId}/invoices/total-lending` (task INV-7) | `GET :orgId/invoice-installment/total-lending/:connectionId?isMaintenance` (`invoice-installment.controller.ts:60-72`, `invoice-installment.service.ts:20-34`) | `INVOICE_READ` | - | `?maintenance=true\|false` (required, v1 `isMaintenance`) | `{amount}` (money string) = `InvoiceBillingApi.totalPendingAmount(orgId, connectionId, maintenance)`: sum of installment `amount` with status not `POSTED` for invoices of that connection and maintenance flag | 400 `VALIDATION_ERROR` when `maintenance` is missing | `IT-API-INV-36` |
| `POST /complaints` | `POST :orgId/complaint` | `COMPLAINT_FULL` | yes | R-INV-31 body | `{id, currentStatus, contactNumber?, mobileNumber1?, mobileNumber2?, fixedLineNumber?}` | 422 `COMPLAINT_STATE_UNDETERMINED`, 404 `NOT_FOUND` | `IT-API-INV-31` |
| `GET /complaints`, `GET /complaints/{id}` | same | `COMPLAINT_READ` | - | paged | complaint with category, solution, workOrder, employee names (`UserApi.displayNames`), createdBy, invoice (detail view) | 404 `NOT_FOUND` | `IT-API-INV-32` |
| `GET /complaints/{id}/connection-contact-details` | same | `COMPLAINT_READ` | - | - | `{contactNumber, mobileNumber1, mobileNumber2, fixedLineNumber}` from ONE call `ConnectionQuery.contactDetails(orgId, [connectionId])` (`contactNumber` = the customer user's `mobileNumber1`, v1 `connection-service.impl.ts:26-41`) | 404 `NOT_FOUND` | `IT-API-INV-33` |
| `PATCH /complaints/{id}/response` | same | `COMPLAINT_FULL` | yes | `?response=CONTACTED_AND_INFORMED\|NOT_ANSWERED\|UNABLE_TO_CONTACT` | contact details (as above) | 400 `VALIDATION_ERROR`, 404 `NOT_FOUND` | `IT-API-INV-34` |
| `POST /v1/admin/inventory/reconcile` | new | role `ADMIN` (`@RequiresRole(Role.ADMIN)`) | yes | - | `202` (runs `StockReconciliationJob` for the caller's org) | - | `IT-API-INV-35` |

Permission enforcement (D-INV-11, D-040): v1 inventory controllers declared `@RequirePermissions()` with no arguments; the enum values above already exist in
`Permission` (`PRODUCT_*`, `PO_FULL`, `PO_READ`, `PO_TO_GRN`, `GRN_*`, `GRN_RETURN_*`, `GIN_*`, `INVOICE_*`, `COMPLAINT_*`, `META_FULL`). `schema/identity/V2__identity_seed_reference.sql` and the migration grant them to every role that today reaches these screens (A-INV-04).

## A8. Implementation steps (inventory)

Each step ends with `./gradlew :app:check` green (unit + modularity + architecture tests) and lists its own done criteria. The Jira tasks (Part D) bundle these steps.

- **I1 - Module skeleton and migrations.** Packages `com.softwater.inventory.{api,internal.{product,stock,purchasing,issue,invoice,complaint,sequence}}` (the `api` and `api.event` packages are contracts: only `package-info.java` with `@NamedInterface` lives in `app`, C-9). `app/src/main/java/com/softwater/inventory/package-info.java` carries `@ApplicationModule(allowedDependencies = {"platform::api","identity::api","ledger::api","customers::api"})` (generated from `allowed-edges.csv`; no `notifications::api`, no `billing`). The SQL files `schema/inventory/V1..V3` already exist. *Done:* Flyway migrates an empty Postgres 16 Testcontainer (history table `inventory.flyway_schema_history`, versions 1..3); `ModularityTests` and `AllowedEdgesTest` pass; IT-INV-RLS-01 proves a second tenant sees zero rows.
- **I2 - DocumentSequence.** `reserve(UUID orgId, DocType type, int n)` returns the first number via `INSERT ... ON CONFLICT DO NOTHING` then `UPDATE document_sequence SET next_no = next_no + :n WHERE org_id = :org AND type = :t RETURNING next_no - :n`; `format(type, no)` per R-INV-02. *Done:* UT-INV-SEQ-01..04, IT-INV-SEQ-01 (200 threads, no duplicates, no gaps).
- **I3 - Reference data and products.** `UnitService`, `ProductCategoryService`, `ProductService` (without opening stock), repositories, controllers for the product/category/unit rows of A7, `lookup` keyset endpoint. *Done:* IT-INV-PRD-01..05, OpenAPI snapshot test.
- **I4 - StockEngine and queries.** A5 exactly, `StockQueryService`, nightly `StockReconciliationJob`. *Done:* IT-INV-STOCK-01..07 (including the 50-thread oversell test) and PT-INV-STOCK-01.
- **I5 - Opening stock.** R-INV-06 in `ProductService.create` using `StockEngine` and `PostingApi` (A6 OPENING_STOCK). *Done:* IT-INV-PRD-06 asserts batch, movement, ledger command and sequence increment (R-INV-03); rollback test when `PostingApi` throws.
- **I6 - Purchase orders.** `PurchaseOrderService` create/list/get/status (R-INV-12/13), supplier lookup via `PartyQuery.supplier`. *Done:* IT-INV-PO-01..04.
- **I7 - GRN.** `GrnService.create` (R-INV-13a), `GrnSummaryApi` implementation, `with-po`. *Done:* IT-INV-GRN-01..05; ledger command matches A6; double conversion of one PO is `409 GRN_ALREADY_EXISTS`; replay of `POST /grns` with the same `Idempotency-Key` returns the stored response without a second GRN (IT-INV-IDEM-1).
- **I8 - GRN return and reversal.** R-INV-25..27 including both amount formulas behind `compat.v1.grn-return-amount`. *Done:* IT-INV-GRNR-01..07; UT-INV-GRNR-AMT-01..03.
- **I9 - GIN and reversal.** R-INV-28/29 with `FinancialPeriods.fromOperationMonth(int, LocalDate)` and `PostingLine.withPeriod`. *Done:* IT-INV-GIN-01..05.
- **I10 - Invoice creation.** `InvoiceCalculator` (pure, no I/O), `InstallmentFactory`, `InvoiceService.createFor(connections, command, complaint?)`, `InvoiceRunExecutor` (async, `TenantContext.runAs`, publishes `BackgroundTaskStatusChanged` PROCESSING -> SUCCESS/ERROR with `error`), `InvoiceTaskRetryHandler implements TaskRetryHandler` (INVOICE), `POST /invoices` returning 202. Connections come from `ConnectionSelectionApi.resolve`. *Done:* UT-INV-CALC-01..12, IT-INV-INV-01..08, rollback leaves stock, movements, invoices, ledger and sequence untouched.
- **I11 - Billing-facing installment API.** `InvoiceBillingService implements InvoiceBillingApi` (`loadScheduled`, `markPosted`, `unpostByBills`, `totalPendingAmount`, `addInstallmentToBill`, `invoiceCount`) and the `add-to-bill` endpoint. No selection logic and no ledger code (D-003). *Done:* IT-INV-BILL-01..05, IT-INV-BILL-UNPOST-1..2, PERF-INV-03.
- **I12 - Complaints.** `ComplaintService` with R-INV-30..32 and 37..39, explicit `complaint_log` rows, `ComplaintMeterApi` calls, contact details (`ConnectionQuery.contactDetails`), `Complaint*` events (integer `categoryId`). *Done:* IT-INV-CMP-01..07, E2E-INV-03.
- **I13 - Reports and migration mapping.** Stock report with CSV streaming (DEV-A02); inventory rows in `schema/mapping/v1-to-v2.csv`, `not-migrated.csv`, `generated-columns.csv` (rule R-INV-EMPTY verifies `complaint_installment` and `complaint_invoice_detail` are empty). No other migration script exists in this spec (D-029). *Done:* `bash tools/validate-mapping.sh` prints `MAPPING VALIDATION: PASS` and `MappingCoversSchemaIT` is green (CI job `mapping-validate`, D-073); rehearsal on the anonymised snapshot reports zero reconciliation diffs (C5).
- **I14 - Compat controllers, golden master, hardening.** `/compat/v1/...` controllers mapping v1 paths in A7 (enabled by `softwater.compat.v1.http=true`), golden-master fixtures (C4), metrics/traces/audit entries, OpenAPI, module README. *Done:* all tests of Part C green in CI; coverage gate (C6).

---------------------------------------------------------------------------------------------------
# PART B — NOTIFICATIONS

## B1. Scope and v1 mapping

| v1 | v2 |
|---|---|
| `org-service/src/org-notification/*` + `common/schema/org-notification.entity.ts` (in-app **task** notifications: `PROCESSING`/`SUCCESS`/`ERROR`) used by every Bull consumer (`bill-consumer`, `invoice-consumer`, `fund-consumer`, `loan-consumer`, `recovery-consumer`) | `internal.task.TaskNotificationService`, table `task_notification`; REST list + retry |
| `org-service/src/sms-sender/sms-sender.service.ts` (`sendMeterReadingSms`, `sendReceiptPaymentSms`, `sendAgentDepositSms`, `send`) | `internal.sms.SmsTemplates`, `SmsDispatchHandler`, port `SmsSender`, adapter `DialogEsmsSender` |
| `sms-sender-setup.service.ts` + `common/schema/sms-api.entity.ts` | `internal.sms.SmsSettingsService`, table `sms_settings` (API key encrypted) |
| `auth-user-service/src/email/email.service.ts` (`sendPasswordResetLink`, SendGrid dynamic template, category `PASSWORD_RESET`) | `internal.email.EmailTemplates`, port `EmailSender`, adapter `SendGridEmailSender` |
| inline calls `orgServiceProxy.sendMeterReadingSms / sendReceiptPaymentSms / sendAgentDepositSms` (`meter-reading.service.ts:480,846`, `connection-receipt.service.ts:326`, `agent-deposit-receipt.service.ts:158`) | publishers emit events (B3); no module calls notifications directly |
| `ledger-service/src/bill/bill-producer/*` task id generation (`NotificationUtil.getTaskId`) | `platform.api.id.TaskIds.next()` |

v1 behaviours deliberately changed: SMS used to be sent synchronously inside the originating transaction (meter reading even in a `finally` after a rollback, receipts before commit) — v2 sends only after commit and only for committed events (D-NOT-02).

## B2. Database (Postgres 16)

The SQL files are the single source of truth (same Flyway rules as A3, schema `notifications`, history table `notifications.flyway_schema_history`).

| File | Purpose | Tables / objects |
|---|---|---|
| [`schema/notifications/V1__notifications_schema.sql`](../schema/notifications/V1__notifications_schema.sql) | all notifications tables, indexes, `platform.grant_app('notifications')` | `task_notification`, `sms_settings`, `processed_event` (no `org_id`), `delivery` |
| [`schema/notifications/V2__notifications_rls.sql`](../schema/notifications/V2__notifications_rls.sql) | tenant isolation | `platform.enable_tenant_rls` on `task_notification`, `sms_settings`, `delivery` |

Notes: `processed_event` is consumer-idempotency infrastructure without `org_id` and is listed in `schema/rls-exceptions.txt` (D-060).
`task_notification` is unique on `(org_id, task_id)` (D-NOT-05: v1 task ids are random integers per process, a global unique key could collide across tenants).
`delivery.payload` for SMS holds `{ "message": "...", "mask": "..." }`; the API key is read from `sms_settings`, decrypted with `SecretCipher` only inside `DialogEsmsSender`, and never stored in `delivery`.
Because RLS applies to the dispatcher's cross-tenant claim query, `DeliveryDispatcher` and `DeliveryRetentionJob` use `TenantContext.runAsPlatform` only to claim/enumerate rows; they are on the `runAsPlatform` allow-list (D-066, `06-contracts.md` s8a) and the ArchUnit test `runAsPlatformAllowList` expects exactly these call sites in notifications.

## B3. Events consumed and templates

All consumers are `@ApplicationModuleListener` methods (asynchronous, after commit, backed by the Spring Modulith JDBC event-publication registry `platform.event_publication`, at-least-once). Every handler first runs
`INSERT INTO notifications.processed_event(consumer, event_id) ... ON CONFLICT DO NOTHING` and returns if no row was inserted (idempotency by `eventId`), then runs inside `TenantContext.runAs(event.orgId(), ...)`.
Event types come from the PRODUCERS' `api.event` packages (D-006, D-010); notifications defines no event type and no `api` package.
When Debezium/Kafka is introduced (architecture phase 8) the same handler classes are called by a Kafka adapter.

| # | Event (class, package) | Producer | Payload used (after `eventId, orgId, occurredAt`) | Handler -> effect | Gate (checked at handling time from `sms_settings`) |
|---|---|---|---|---|---|
| EV-1 | `platform.api.event.BackgroundTaskStatusChanged` | billing (`WATER_BILL`), inventory (`INVOICE`), customers (`FUND`,`LOAN`,`RECOVERY`) | `taskId:long, taskType, status:PROCESSING\|SUCCESS\|ERROR, createdBy:UUID, payload:Map<String,Object>, error:String?` | upsert `task_notification` by `(org_id, task_id)` (v1 `create` updated the status if the task existed) | none |
| EV-2 | `billing.api.event.MeterReadingBilled` | billing (reading, bill close and ledger posting committed; replaces `sendMeterReadingSms`; 05 formerly said customers) | `connectionId, customerName, mobileNumber1, mobileNumber2, fixedLineNumber, orgSmsName, billMonth(1..12), bfBalance, payments, debit, cfBalance, previousReading, currentReading, consumption, consumptionCharge, fixedRental, totalDueBalance` | template `METER_READING_BILL`, one `delivery` (SMS) per event | `canSend && meterRead` |
| EV-3 | `billing.api.event.ReceiptPosted` | billing (receipt committed; replaces `sendReceiptPaymentSms`) | `receiptId, receiptCode, connectionId, customerName, mobileNumber1, mobileNumber2, orgSmsName, paidAmount, balanceAfter, channel: BANK\|AGENCY\|CASH` | template `RECEIPT_PAYMENT` | `canSend && (bankReceipt\|agencyReceipt\|cashReceipt by channel)` |
| EV-4 | `billing.api.event.AgentDepositPosted` | billing (agent deposit committed; replaces `sendAgentDepositSms`) | `depositCode, agentCode, agentName, contactNumber, orgSmsName, paidAmount, balanceAfter` | template `AGENT_DEPOSIT` | `canSend` (v1 checked nothing and failed without an API key; D-NOT-01) |
| EV-5 | `identity.api.event.PasswordResetRequested` | identity (`publishLocal`) | `userId, email, name, resetUrl, orgName` | template `PASSWORD_RESET` (email) | none; requires `EMAIL_SENDGRID_*` config |
| EV-6 | `inventory.api.event.ComplaintCreated`, `ComplaintWorkOrderCreated`, `ComplaintResolved`, `ComplaintClosed` (`ComplaintType` COMPLAINT or MAINTENANCE) | inventory | `complaintId, connectionId, type, categoryId, customerName, mobileNumber1, mobileNumber2, orgSmsName` | disabled by default (`softwater.notifications.sms.complaint.enabled=false`): handler only records `processed_event`. Message texts do not exist in v1 (no complaint SMS was ever sent): STOP-AND-ASK A-NOT-03 before enabling | when enabled: Created -> `complainCreate`/`maintenanceRequestCreate`, WorkOrderCreated -> `complainAttend`/`maintenanceRequestAttend`, Closed -> `complainClosed`/`maintenanceRequestClosed`; Resolved has no flag in v1 and sends nothing |
| EV-7 | `billing.api.event.BillRunCompleted` | billing | `runId, taskId, operationYear, operationMonth, totalItems, failedItems, createdBy` | no delivery in v2.0 (reserved for dashboards); handler records `processed_event` only | - |

`BillIssued`, `BillRun{Started,Failed,Cancelled}` are not consumed: v1 never sent an SMS at bill issue time; the SMS titled "<Month> Bill Completed" is the meter-reading message (EV-2). Task status for bill runs reaches notifications through EV-1.

### SMS templates (byte-for-byte equal to v1 after `trim()`; line breaks `\n`; v1 `org-service/src/sms-sender/sms-sender.service.ts`, verified lines 60-69, 114-127, 178-185)

`METER_READING_BILL` (`monthNames` = January..December, index `billMonth - 1`; numbers formatted with exactly 2 decimals unless stated; `orgName` = `orgSmsName` of the event, trimmed; customer name = `customerName.trim()` when `customerName` is non-empty, else `Sir/Madam`):
```
Dear {name},
(A/C {connectionId})
{MonthName} Bill Completed.
B/F Bal: {bfBalance:2}LKR
Payments: {payments:2}LKR
Debits: {debit:2}LKR
C/F Bal: {cfBalance:2}LKR
Consumption : {currentReading:0}-{previousReading:0}={consumption:0} Units
Consumption Charges : {consumptionCharge:2}LKR
Fixed Rental: {fixedRental:2}LKR
Total Due Bal : {totalDueBalance:2}LKR
Thank You- {orgName}
```
(`currentReading`, `previousReading`, `consumption` default to 0 when null; `:0` = integer, no decimals.)

`RECEIPT_PAYMENT`:
```
Dear {name},
(A/C {connectionId})
Thank you for the payment.
Paid Amount: {paidAmount:2}LKR
Current Bal: {balanceAfter:2}LKR
Thank You- {orgName}
```
v1 computed `Current Bal = lastBalance - paidAmount` (v1 line 182) because the ledger read happened before the receipt was visible; v2 takes `balanceAfter` from the event, which billing defines as that same number (`06-contracts.md` event catalogue). The equality with the ledger is asserted by billing's receipt test and by E2E-NOTIF-01; notifications never reads the ledger.

`AGENT_DEPOSIT` (unlike the others there is no `:2` formatting and no `trim()` of the org name: v1 interpolated raw JavaScript numbers; reproduce "raw" as the decimal without trailing zeros and without exponent, for example `5000`, `1500.5`, `-250.5`):
```
Dear {agentName},
(A/C {agentCode})
Thank you for the Deposit.
Deposit Amount: {paidAmount}LKR
Current Bal: {balanceAfter}LKR
To view your account balance, please refresh your browser.
Thank You – {orgSmsName}
```
(The dash before `{orgSmsName}` is an en dash U+2013 in v1; preserve it. v1 balance was computed in floating point `-(prior - amount)`, so it could print artifacts such as `-50.099999999999994`; v2 prints the exact decimal, D-NOT-06.)

Golden strings (exact; these are fixtures `src/test/resources/notifications/sms/GM-NOT-1..5.txt`; also GM-NOT cases of 07):

GM-NOT-1 `METER_READING_BILL` (customerName `" Nimal Perera "`, connectionId `C0012`, billMonth 3, bf 1500.50, payments 1000.00, debit 850.00, cf 1350.50, previous 1230, current 1250, consumption 20, charge 600.00, rental 250.00, total 1350.50, orgSmsName `Water Board`):
```
Dear Nimal Perera,
(A/C C0012)
March Bill Completed.
B/F Bal: 1500.50LKR
Payments: 1000.00LKR
Debits: 850.00LKR
C/F Bal: 1350.50LKR
Consumption : 1250-1230=20 Units
Consumption Charges : 600.00LKR
Fixed Rental: 250.00LKR
Total Due Bal : 1350.50LKR
Thank You- Water Board
```
GM-NOT-2 `METER_READING_BILL` with `customerName=null`, readings null, billMonth 12: first line `Dear Sir/Madam,`, header `December Bill Completed.`, consumption line `Consumption : 0-0=0 Units`, other numbers as given.
GM-NOT-3 `RECEIPT_PAYMENT` (`K. Silva`, `C0100`, paid 2500.00, balanceAfter 1250.75, `Water Board`):
```
Dear K. Silva,
(A/C C0100)
Thank you for the payment.
Paid Amount: 2500.00LKR
Current Bal: 1250.75LKR
Thank You- Water Board
```
GM-NOT-4 `AGENT_DEPOSIT` (`Agent One`, `AG001`, paid 5000.00, balanceAfter 12000.00, `Water Board`):
```
Dear Agent One,
(A/C AG001)
Thank you for the Deposit.
Deposit Amount: 5000LKR
Current Bal: 12000LKR
To view your account balance, please refresh your browser.
Thank You – Water Board
```
GM-NOT-5 `AGENT_DEPOSIT` with paid 1500.50 and balanceAfter -250.50: lines `Deposit Amount: 1500.5LKR` and `Current Bal: -250.5LKR`, rest as GM-NOT-4.

Recipient selection for EV-2/EV-3: `mobileNumber1` if it is non-empty (JavaScript truthiness, v1 `getMobileNumberFromConnection` line 216-220) else `mobileNumber2`; if neither, skip with log line `no mobile number for connection {id}` and create NO delivery. EV-4 uses `contactNumber` from the event (non-empty, else skip).

`PASSWORD_RESET` email: SendGrid dynamic template id from `EMAIL_SENDGRID_PASSWORD_RESET_TEMPLATE`, `from = EMAIL_SENDGRID_SENDER_MAIL`, `to = email`, `category = "PASSWORD_RESET"`, dynamic data `{ resetUrl, name, orgName }` with `orgName = event.orgName`, or `"Softwater"` when null/blank (v1 `email.service.ts:25`; v1 swallowed send errors with `Logger.error`, v2 records the failure in `delivery`).

## B4. Delivery engine

- Handlers (B3) only **create** `delivery` rows (`PENDING`, `attempts = 0`, `next_attempt_at = now()`); rendering happens at creation so a template change cannot alter an already queued message. The unique key `(source_event_id, channel, template, recipient)` makes handler re-runs harmless.
- `DeliveryDispatcher` (`@Scheduled(fixedDelayString = "${softwater.notifications.dispatch-interval:PT2S}")`, single-flight per node):
  ```sql
  SELECT * FROM notifications.delivery
   WHERE status IN ('PENDING','FAILED') AND next_attempt_at <= now()
   ORDER BY next_attempt_at
   LIMIT 100 FOR UPDATE SKIP LOCKED;
  ```
  The claim query spans tenants, so it runs under `TenantContext.runAsPlatform` (DEV-B01, allow-list s8a, D-066); each row is then processed with `TenantContext.runAs(row.orgId, ...)`, calls the port, and in a separate short transaction records the outcome. `max-attempts` = `softwater.notifications.max-attempts` (default 6).
- Outcomes: success ⇒ `status = SENT`, `sent_at`, `provider_message_id`. Failure ⇒ `attempts += 1`, `last_error` (truncated to 2,000 chars, never containing API keys or full phone numbers: mask all but the last 3 digits), and
  `attempts >= max-attempts` (default 6) ⇒ `status = DEAD`; else `status = FAILED`, `next_attempt_at = now() + min(30 min, 30 s × 2^(attempts−1)) ± 20 % jitter`.
- Non-retryable provider answers (HTTP 400/401/403 from the provider, malformed number) ⇒ `DEAD` immediately.
- **Dead-letter**: `DEAD` rows are the dead-letter queue. `GET /v1/orgs/{orgId}/deliveries?status=DEAD` lists them; `POST /v1/orgs/{orgId}/deliveries/{id}/retry` (permission `META_FULL`) sets `status = PENDING, attempts = 0, next_attempt_at = now()`.
- Metrics: `notifications_delivery_total{channel,status}`, `notifications_delivery_lag_seconds` (max `now() − next_attempt_at` of due rows), `notifications_dead_total`. Alert thresholds in the platform runbook: lag > 120 s for 5 min; dead > 0.
- Back-pressure: dispatcher stops a batch early if the provider returns 429 and honours `Retry-After` by setting `next_attempt_at`.
- Retention: `SENT` rows older than 90 days are deleted by `DeliveryRetentionJob` (daily, `runAsPlatform`); `DEAD` rows are kept until retried or manually deleted.

## B5. Ports and adapters

```java
package com.softwater.notifications.internal.port;

public interface SmsSender {
    SendResult send(SmsMessage m);                // blocking; adapter sets timeouts (connect 3 s, read 10 s)
}
public record SmsMessage(String apiKey, String senderMask, String toNumber, String text) {}
public interface EmailSender {
    SendResult send(EmailMessage m);
}
public record EmailMessage(String to, String from, String templateId, String category, Map<String,Object> data) {}
public record SendResult(boolean ok, String providerMessageId, boolean retryable, String error) {}
```
- `DialogEsmsSender` (profile default): HTTP GET `https://e-sms.dialog.lk/api/v1/message-via-url/create/url-campaign` with query params `list` (number), `message`, `esmsqk` (API key), `source_address` (mask) — the same contract v1 used. Base URL from `softwater.notifications.sms.dialog.base-url` so WireMock can replace it. The query string contains the API key: never log full URLs, configure the HTTP client logger to redact `esmsqk`. 2xx ⇒ ok (`providerMessageId` = response body trimmed, may be a numeric campaign id); 429/5xx/IO ⇒ retryable; other 4xx ⇒ not retryable.
- `SendGridEmailSender`: official `com.sendgrid:sendgrid-java`, API key from `EMAIL_SENDGRID_API_KEY`; 2xx ok (`X-Message-Id` header as id), 429/5xx retryable, other 4xx not.
- Fakes (D-079 / 06 G.2.1): `FakeSmsSender`, `FakeEmailSender` are module-internal fakes of ports that are not contracts; owner NOT-3; they live in `app/src/testFixtures/java/com/softwater/notifications/testfixtures/` (package `com.softwater.notifications.testfixtures`, `java-test-fixtures`; visible to `test`, `integrationTest` and `e2eTest`; no source set depends on `test.output`; rule of `06-contracts.md` s10, R3-003). They are not contract fakes: `specs/fakes.csv` does not list them and `FakeConformanceTest` accepts them through `MODULE_INTERNAL_FAKES`; no other module consumes them (A-NOT-06). They record messages in memory, support `failNext(n, retryable)` and `delay(Duration)`; exposed via `@TestConfiguration`, selected by Spring profile `test`.
- `SmsSettingsService.encryptAndSave(...)`: API key stored with `SecretCipher.encrypt`; `GET` never returns the key (returns `apiKeyConfigured: true|false`) — v1 returned it in clear to ADMIN (D-NOT-03).

## B6. REST API (`/v1/orgs/{orgId}/...`)

Common rules as in A7 (tenant semantics, pagination `page`/`pageSize` -> `{count,data}`, `@Idempotent(required = true)` on every `POST`/`PUT`/`PATCH`/`DELETE` handler per `00-ARCHITECTURE.md` s5 / D-082, never-blank permission). Column `Test id`: `IT-API-NOT-nn`, class `NotificationsApiIT`, one test method per row.

| Method + path | v1 path | Permission | Idem | Request | Response | Errors | Test id |
|---|---|---|---|---|---|---|---|
| `GET /notifications` | `GET :orgId/notification` | `@Authenticated` (any user of the org) | - | `?page&pageSize&taskId` | `{count,data:[{id,taskId,taskType,status,error,createdBy,createdAt,updatedAt,payload}]}` newest first | - | `IT-API-NOT-01` |
| `POST /notifications/{id}/retry` | `PATCH :orgId/notification/:id/retry` | `@RequiresPermission(any={BILL_FULL, INVOICE_FULL, FUND_FULL, LOAN_FULL, RECOVERY_FULL})` plus a service check that the caller holds the permission of the task's type (`WATER_BILL`->`BILL_FULL`, `INVOICE`->`INVOICE_FULL`, `FUND`->`FUND_FULL`, `LOAN`->`LOAN_FULL`, `RECOVERY`->`RECOVERY_FULL`), else `403 FORBIDDEN` | yes | - | `200 {status:"PROCESSING"}` (already `PROCESSING`: returned unchanged) | 404 `NOT_FOUND`, 400 `TASK_IS_ALREADY_FINISHED` when `SUCCESS` (v1 code and status) | `IT-API-NOT-02` |
| `GET /sms-settings` | `GET :orgId/sms-sender` | `@RequiresRole(Role.ADMIN)` | - | - | `{apiKeyConfigured, smsMask, agencyReceipt, bankReceipt, cashReceipt, complainCreate, complainAttend, complainClosed, maintenanceRequestCreate, maintenanceRequestAttend, maintenanceRequestClosed, meterRead}` (creates an empty row on first read like v1) | - | `IT-API-NOT-03` |
| `PUT /sms-settings` | `POST :orgId/sms-sender` | `@RequiresRole(Role.ADMIN)` | yes | same fields plus optional `apiKey` (empty string clears it; absent keeps) | same as GET | 400 `VALIDATION_ERROR` | `IT-API-NOT-04` |
| `GET /deliveries` | new | `META_READ` | - | `?status&channel&page&pageSize` | `{count,data:[{id,channel,template,recipientMasked,status,attempts,lastError,sentAt,createdAt}]}` | - | `IT-API-NOT-05` |
| `POST /deliveries/{id}/retry` | new | `META_FULL` | yes | - | 204 | 404 `NOT_FOUND`, 409 `DELIVERY_NOT_DEAD` | `IT-API-NOT-06` |

Task retry re-submits the original job: notifications holds the list of `platform.api.task.TaskRetryHandler` beans indexed by `taskType()` (billing registers `WATER_BILL`, inventory `INVOICE`, customers `FUND`/`LOAN`/`RECOVERY`);
it calls `handler.retry(orgId, taskId, storedPayload, actor)` with the stored payload and the SAME `taskId`; the handler publishes `BackgroundTaskStatusChanged(PROCESSING)` which EV-1 turns into the status update.
A task type with no registered handler answers `501 NOT_IMPLEMENTED`. Notifications therefore depends only on the platform SPI.

## B7. Implementation steps (notifications)

- **N1 - Skeleton, migrations, SPI wiring.** Packages `com.softwater.notifications.internal.{task,sms,email,delivery,port}` (there is no `notifications.api` package; contracts list none). `app/.../notifications/package-info.java`: `@ApplicationModule(allowedDependencies={"platform::api","identity::events","billing::events","inventory::events"})` (from `allowed-edges.csv`). `schema/notifications/V1, V2` exist. *Done:* migrations apply (history table `notifications.flyway_schema_history`); IT-NOT-RLS-01; `ModularityTests`, `AllowedEdgesTest`.
- **N2 - Task notifications.** `TaskNotificationService`, EV-1 handler, list and retry endpoints, `TaskRetryRegistry` over the injected `TaskRetryHandler` list. *Done:* IT-NOT-TASK-01..06 (status upsert, unique `(org_id, task_id)`, retry error cases, tenant isolation).
- **N3 - SMS settings.** `SmsSettingsService` + encrypted key, `GET/PUT /sms-settings`. *Done:* IT-NOT-SET-01..04; the API key never appears in any response or log (log capture test).
- **N4 - Delivery engine.** `Delivery` repository, `DeliveryDispatcher`, `BackoffPolicy` (pure), dead-letter endpoints, metrics, retention job. *Done:* UT-NOT-BACKOFF-01..05, IT-NOT-DLV-01..08 (SKIP LOCKED with two dispatchers, no double send).
- **N5 - SMS templates and handlers.** `SmsTemplates` (B3 strings), handlers EV-2, EV-3, EV-4, EV-6 (disabled), EV-7 (record only), recipient selection, `processed_event` idempotency. *Done:* UT-NOT-TPL-01..06 (golden strings GM-NOT-1..5), IT-NOT-SMS-01..06.
- **N6 - Dialog adapter.** `DialogEsmsSender` with WireMock-verified contract and redaction. *Done:* IT-NOT-DIALOG-01..05.
- **N7 - Email.** `PasswordResetRequested` handler, `SendGridEmailSender` (WireMock on the SendGrid base URL). *Done:* IT-NOT-MAIL-01..03.
- **N8 - Hardening and end-to-end.** E2E-NOTIF-01..03, PERF-NOT-01..02, dashboards/alerts documentation in `notifications/README.md`. *Done:* Part C gates.

---------------------------------------------------------------------------------------------------
# PART C — Test specification (both modules)

Conventions: JUnit Jupiter 6 (D-099) + AssertJ; integration tests extend `AbstractPostgresIT` (Testcontainers `postgres:16`, per-module Flyway applied, `TenantContext` helper `asOrg(orgId, ...)`);
the ledger, customers, identity doubles are the owners' `Fake<Interface>` from `testFixtures` (`FakePostingApi` TF-2 records `PostingCommand`s and returns synthetic `PostedEntry`s; `FakeConnectionSelectionApi`, `FakeComplaintMeterApi`, `FakePartyQuery`, `FakeConnectionQuery` CUST-2; `FakeUserApi`, `FakeExpenseCategoryQuery`, `FakeComplaintMetadataQuery`, `FakeOrgQuery`, `FakeSecretCipher`, `FakeTaskRetryHandler` TF-1), never Mockito on a contract (C-8). `FakeSmsSender` and `FakeEmailSender` are module-internal and live in NOT-3's test source set (B5).
Naming: `UT-` unit, `IT-` integration, `PT-` property (jqwik), `E2E-` full-app black box (`src/e2eTest`, `@SpringBootTest(webEnvironment = RANDOM_PORT)`, real ledger and billing modules, fake SMS/email senders), `PERF-` load.
Module end-to-end IDs follow D-030: `E2E-INV-nn` and `E2E-NOTIF-nn` (the module code of notifications is `NOTIF`; see Reconciliation log note on the requested `E2E-NOT-nn`).

## C1. Unit tests (no Spring context)

| ID | Subject | Cases |
|---|---|---|
| UT-INV-SEQ-01..04 | `DocumentSequence.format` | n=1 -> `MRN-001`; 999 -> `MRN-999`; 1000 -> `MRN-1000`; 123456 -> `MRN-123456`; each prefix of R-INV-01. |
| UT-INV-CALC-01..12 | `InvoiceCalculator` (R-INV-14, R-INV-17) | (1) single detail type `non`; (2) discount; (3) margin; (4) mixed details; (5) `sub=0` percentage 0; (6) service+document charges only; (7) `noOfInstallments=1`; (8) `100/3` => three installments of `33.33`; (9) `noOfInstallments=0` => no INSTALLMENT rows; (10) down payment adds a number-0 installment and `Σ installments = net + downPayment` under `invoice-installments=true`; (11) scale/rounding HALF_UP at `x.xx5`; (12) quantities with 4 decimals. Expected numbers are fixtures in `src/test/resources/inventory/invoice-calc.json`, generated once from v1 (C4) and then frozen. |
| UT-INV-LOAD-01..06 | `InvoiceBillingService.loadScheduled/markPosted/unpostByBills` mapping (pure mapper part) | `InstallmentSource` fields (kind MATERIAL_ISSUE, `parentAdjustmentAmount` ZERO, `parentStatus` null); installments ordered by number then seq; `addToBill` null maps to false; `markPosted` sums per invoice; `unpostByBills` never drives `posted_amount` below 0; >2,000 ids => `IllegalArgumentException`. (Selection tests UT-INV-SCHED-* moved to billing C31-C39, D-003.) |
| UT-INV-GRNR-AMT-01..03 | return amount | corrected formula; v1 formula (flag) after partial sale shows overstatement of exactly `soldQty x cost`; equality of both when nothing was sold. |
| UT-INV-PERIOD-01..06 | `FinancialPeriods.fromOperationMonth(int, LocalDate)` as called by GIN | same-month; January with December selected => previous year; other month; `m=11` in November (0-based 10); `null` operationMonth in the GIN request => `422 OPERATION_MONTH_REQUIRED`; clamp to 12. |
| UT-NOT-TPL-01..06 | `SmsTemplates` | exact strings GM-NOT-1..5 (with and without customer name, RECEIPT_PAYMENT, AGENT_DEPOSIT en dash and raw numbers `5000`, `1500.5`, `-250.5`), null readings default to 0, month names January..December. Fixtures under `src/test/resources/notifications/sms/*.txt`. |
| UT-NOT-BACKOFF-01..05 | `BackoffPolicy` | attempt 1 => 30 s +/- 20 %; doubling; cap 30 min; `attempts >= 6` => DEAD; non-retryable => DEAD immediately. |
| UT-NOT-RECIP-01..03 | recipient selection | mobile1 wins; mobile2 fallback (mobile1 empty string); none => skipped. |

## C2. Integration tests (Testcontainers)

Inventory:
- **IT-INV-RLS-01** two orgs; every tenant table of A3 returns zero rows for the other org; writing with a foreign `org_id` fails; empty tenant context returns zero rows and no error.
- **IT-INV-SEQ-01** 200 parallel `reserve(INVOICE_ID, 1)` => 200 distinct consecutive numbers; `reserve(..., 50)` returns a contiguous block.
- **IT-INV-PRD-01..06** create/list/get/patch/soft-delete; `lookup` keyset paging; product list `balance`; opening stock creates batch + movement + `PostingCommand` A6-OPENING_STOCK (assert on `FakePostingApi`); zero-cost opening stock posts nothing; failure in `PostingApi` rolls everything back.
- **IT-INV-STOCK-01** movement appends balances correctly across batches of one product (`product_balance_after` is the running total).
- **IT-INV-STOCK-02** update/delete on `stock_movement` is rejected by the trigger and by the `APPEND_ONLY` restriction.
- **IT-INV-STOCK-03** 50 threads each issue 3 units from a batch of 100 => exactly 33 succeed, 17 fail `NOT_ENOUGH_STOCK`, final on-hand 1, `Σ movements = batch on-hand`.
- **IT-INV-STOCK-04** opposite lock orders (two requests touching products A,B vs B,A) never deadlock (500 iterations).
- **IT-INV-STOCK-05** `StockReconciliationJob` detects an injected drift (direct SQL edit) and reports it without changing data.
- **IT-INV-STOCK-06** quantity precision: 4 decimals accepted, 5 rejected (`422 INVALID_QUANTITY`).
- **IT-INV-STOCK-07** `GET /reports/stock` with `Accept: text/csv` that would return more than 200,000 rows answers `400 VALIDATION_ERROR` before any byte is streamed (count first, DEV-A02).
- **IT-INV-PO-01..04** create computes net amount; status machine (R-INV-12); `advancedPayment` listing; unknown product => 404.
- **IT-INV-GRN-01..05** GRN from PO creates batches, movements `+q`, ledger command A6-GRN, sets PO `SWITCHED`; second conversion `409 GRN_ALREADY_EXISTS`; `CANCELED` PO `409 PO_NOT_CONVERTIBLE`; `with-po` list; GRN code sequence.
- **IT-INV-GRNR-01..07** return effects (R-INV-25..27), `INSUFFICIENT_QTY_TO_RETURN`, `STOCK_NOT_IN_GRN`, duplicate stock, return after partial sale (both flag values), reversal restores stock and `returned_amount`, double reversal `REVERSED_ALREADY` (400).
- **IT-INV-GRN-SUM-1..2** (1) `GrnSummaryApi.summaries` with `includeDetails=false` returns empty `lines`, original `netAmount` and `returnedAmount`; (2) with `includeDetails=true` every `GrnLine` carries `productCode` and `totalCost = quantityOnHand x unitCost`.
- **IT-INV-GIN-01..05** GIN effects and ledger command with both lines `.withPeriod(year, month)`, `NOT_ENOUGH_STOCK`, duplicates, reversal, period selection from `operationMonth`.
- **IT-INV-INV-01..08** single-connection invoice amounts; multi-connection (N=3) stock deduction `q x 3`, consecutive codes, one `PostingCommand` per invoice; discount/margin pairs; insufficient stock rolls back everything; duplicate stock; `POST /invoices` returns 202 and the task reaches SUCCESS via `BackgroundTaskStatusChanged`; failing run reaches ERROR with message; complaint-linked invoice is synchronous.
- **IT-INV-BILL-01..05** `InvoiceBillingApi`: (01) `loadScheduled` returns only invoices with `posted_amount < net_amount` of the given connections, all installments of all statuses ordered by number/seq, empty list => empty; (02) `markPosted` sets POSTED, `posted_at`, `bill_id`, `bill_run_id=runId` and adds to `posted_amount`; (03) invoice leaves the `loadScheduled` set when `posted_amount >= net_amount`; (04) `markPosted` of a non-SCHEDULE installment => `409 INSTALLMENT_NOT_SCHEDULED` and nothing changes; (05) `totalPendingAmount` for maintenance true/false/null.
- **IT-INV-BILL-UNPOST-1..2** (1) `unpostByBills` returns the installments to SCHEDULE (`posted_at`, `bill_id`, `bill_run_id` null) and reduces `posted_amount`; (2) unknown bill ids and empty collection are no-ops; calling it twice is harmless.
- **IT-INV-INSTB-9** `InvoiceBillingApi.invoiceCount`: a connection with invoices in every installment state (open, fully posted) and one soft-deleted invoice returns the number of non-deleted invoices; another connection and another org are not counted (v1 `invoice.service.ts:67`).
- **IT-INV-CMP-01..07** state derivation (R-INV-31), each transition, `complaint_log` rows (`created`, `edited`), `NEW_METER` / repaired paths call `FakeComplaintMeterApi` with int readings, `CLOSED` with and without invoice, final response endpoint.
- **IT-INV-IDEM-1..3** (1) `POST /grns` replay with the same `Idempotency-Key` returns the stored response and creates one GRN and one `PostingCommand`; (2) same key with a different body => `409 IDEMPOTENCY_KEY_REUSED`; (3) missing header on `POST /gins`, `/invoices`, `/grn-returns/{id}/reverse` => `400 VALIDATION_ERROR`.
- **IT-API-INV-01..35** (class `InventoryApiIT`; one test method per A7 row, id in the `Test id` column) MockMvc contract tests per endpoint in A7: status codes, error codes, permission matrix (`403 FORBIDDEN` without permission), path org mismatch `403 FORBIDDEN_ORG`, foreign id `404 NOT_FOUND`, pagination bounds (`pageSize=201` => `400 VALIDATION_ERROR`), money as strings with 2 decimals, quantities as strings.

Notifications:
- **IT-NOT-RLS-01**; **IT-NOT-TASK-01..06** EV-1 upsert and unique `(org_id, task_id)` (same `taskId` in two orgs coexists), retry matrix (`SUCCESS` => `400 TASK_IS_ALREADY_FINISHED`, `PROCESSING` => unchanged, `ERROR` => handler invoked with same `taskId`); **IT-NOT-SET-01..04**.
- **IT-NOT-DLV-01** one due delivery, two dispatcher instances => sent exactly once (`FakeSmsSender` count 1). **-02** transient failure then success => `attempts=2`, `SENT`. **-03** six failures => `DEAD`, listed by `?status=DEAD`. **-04** non-retryable => immediate `DEAD`. **-05** retry endpoint revives a dead row (`409 DELIVERY_NOT_DEAD` otherwise). **-06** crash between send and status write (simulated) => at-least-once, documented duplicate possibility, provider message id stored on success. **-07** retention job. **-08** 429 with `Retry-After`.
- **IT-NOT-SMS-01** EV-2 with `meterRead=false` => no delivery; **-02** EV-3 per channel flag matrix (3x2); **-03** `Current Bal` printed equals `ReceiptPosted.balanceAfter` formatted `:2`; **-04** duplicate event id => one delivery; **-05** no mobile => none; **-06** EV-4 without API key => none.
- **IT-NOT-DIALOG-01..05** WireMock: exact query parameter names and values (`list`, `message`, `esmsqk`, `source_address`), 200 ok, 429 retryable, 400 non-retryable, API key redacted in logs.
- **IT-NOT-MAIL-01..03** SendGrid payload: `template_id`, `from`, `to`, `categories=["PASSWORD_RESET"]`, `dynamic_template_data` `{resetUrl,name,orgName}`; org name fallback `Softwater`.
- **IT-API-NOT-01..06** (class `NotificationsApiIT`; one test method per B6 row) status codes, error codes, permission/role checks, `FORBIDDEN_ORG`, pagination bounds, `Idempotency-Key` on the non-GET rows.

## C3. End-to-end tests (full app, real ledger and billing wired)

- **E2E-INV-01 Procure-to-stock-to-issue.** Create category, unit, product -> PO -> approve -> GRN -> invoice to two connections via `POST /invoices` (with `Idempotency-Key`) and wait for the task -> check stock, ledger balances (`INV` account = purchase - issued cost; each lending connection balance = invoice net), movements chain; OBSERVER token (`Role.OBSERVER`, A-IDN-02): `GET /products` -> 200 and `POST /purchase-orders` -> 403 `FORBIDDEN` (R3-010).
- **E2E-INV-02 Billing cycle with installments.** Invoice (down payment 1,000; 3 installments) -> two bill runs (billing module posts the installments, 04 R9) -> assert installments POSTED per the selector, connection normal/lending balances, invoice `posted_amount`, the bill shows the installment amounts; then cancel the second run and assert `unpostByBills` restored SCHEDULE and `posted_amount`.
- **E2E-INV-03 Complaint to invoice.** Complaint created -> work order -> resolved with `NEW_METER` -> closed with invoice details -> invoice linked to complaint, maintenance pending amount per R-INV-24.
- **E2E-INV-04 Return and reverse.** GRN -> partial sale -> return remainder -> reverse -> balances back to the pre-return state; ledger nets to zero for the reversed document.
- **E2E-NOTIF-01 Receipt SMS.** Post a cash receipt (billing) with `cashReceipt=true` => exactly one SMS to `FakeSmsSender` with the golden text and the correct balance; with the flag off => none; transaction rollback => none.
- **E2E-NOTIF-02 Meter reading SMS** after a committed reading (GM-NOT-1 text); **E2E-NOTIF-03 task notification** appears in `GET /notifications` for a bill run and an invoice run, and `retry` works for an ERROR task.

## C4. Golden-master hooks (framework: `07-testing-and-migration.md`)

Fixtures under `golden-master/inventory/` are captured from v1 against the anonymised snapshot by the capture framework of 07 (read-only against MySQL, never production; the v1-side script is a task of 07, not of this spec):
1. `invoice-calc/*.json` — for >= 40 real invoices (no discount, discount, margin, mixed, multi-connection, with down payment, with charges, 1 and many installments): inputs `{details, stock costs, downPayment, n, serviceCharge, documentCharge}` and outputs `{gross, discount, margin, net, installments[], ledgerPairs[]}`.
2. `installment-selection/*.json` — for >= 25 invoices at each state of progress: installments (type, number, status, addToBill) and the ids selected by v1. Consumed by BILLING's `InstallmentSelector` golden test (04); inventory only checks that `loadScheduled` delivers the same inputs.
3. `stock/*.json` — per product the movement list with v1 `stockBalance`/`productBalance` for >= 20 products (checks the trigger replacement).
4. `grn/*.json`, `grn-return/*.json` (including returns after sales, flag `grn-return-amount=true`), `gin/*.json` — documents with ledger pairs.
5. `sms/*.json` — final message strings for >= 30 meter readings, >= 30 receipts, >= 10 deposits (v1 `sms-sender.service.ts` template code with recorded inputs, `send` stubbed); GM-NOT-1..5 of B3 are the hand-checked seeds.
`GoldenMasterInventoryIT` replays each fixture through the v2 services with the compat flags set to v1 values and diffs to the cent. Every difference needs a row in the decision log (`D-INV-xx`/`D-NOT-xx`) or the test fails.

## C5. Data migration (MySQL v1 -> Postgres v2): mapping rules only (D-029)

The only tool is `tools/migrate`; this module contributes `schema/mapping/v1-to-v2.csv (inventory rows)`. Table-name map (P05-13): v1 `stock` -> `stock_batch`, `stock_ledger` -> `stock_movement` (+ computed `product_stock`).

| v1 table | v2 table | Transform |
|---|---|---|
| `unit`, `product_category`, `product` | same names | `char(36)` ids to uuid; `status` text; `orgId` => `org_id` (uuid from `migration.id_map`); soft-deleted rows kept with `deleted_at` |
| `stock` | `stock_batch` | `quantity => quantity_on_hand`, `cost => unit_cost`, `returnedQuantity => returned_qty`, `grnId`, `isInitialStock`; `totalCost` dropped |
| `stock_ledger` | `stock_movement` | `quantity`, `stockBalance => batch_balance_after`, `productBalance => product_balance_after`, `productId` from `stock`, `movement_type` inferred from `reference` prefix (`MRN-` GRN_RECEIPT, `MIN-` INVOICE_ISSUE, `MCN-` GIN_ISSUE, `DN-` GRN_RETURN, `REV/DN-` REVERSAL_GRN_RETURN, `REV/MCN-` REVERSAL_GIN, null+`isInitialStock` OPENING); order by `(createdAt, id)` |
| derived | `product_stock` | `Σ quantity_on_hand` per product |
| `purchase_order`, `purchase_order_detail`, `grn` | same | `grn.id = purchase_order.id` already holds; `returned_amount` = Σ `grn_return.totalReturnAmount` of non-reversed returns |
| `grn_return`, `grn_return_detail`, `gin`, `gin_detail` | same | `transactionStatus`, `reversedBy`, `reversedAt`, `reverseRemark` copied unchanged |
| `invoice`, `invoice_detail`, `invoice_installment` | same | `grossAmount` int => numeric(20,2) (**flag rows where v1 integer truncation differs from `netAmount - charges`** in a report); `seq` = row number by `(invoiceId, installmentNumber, createdAt, id)`; v1 `billTaskId` string => `bill_run_id` uuid only when it parses as a uuid, else null and logged |
| `complaint`, `complaint_log` | same | `type`, enums as text; `reading` integer |
| `inventory_service_id_store` | `document_sequence` | `nextId => next_no`, same prefix; `INVENTORY_INITIAL_STOCK` continues from max existing |
| `complaint_installment`, `complaint_invoice_detail` | - | rule R-INV-EMPTY: `migrate verify` asserts both empty (otherwise stop and raise an open question) |

Reconciliation queries (must return 0 rows; they are `migrate verify` checks, not a separate script): per org `Σ stock_batch.quantity_on_hand = Σ stock_movement.quantity`; per batch last `batch_balance_after = quantity_on_hand`; `Σ invoice.posted_amount = Σ posted installments`; count of documents per table equals v1; `Σ grn.net_amount` equals v1; code uniqueness per org.

## C6. Performance targets and quality gates

| ID | Scenario | Target (p95 unless stated) |
|---|---|---|
| PERF-INV-01 | `StockEngine.apply` single movement | < 15 ms; 200 concurrent distinct products > 1,500 movements/s on CI hardware class "4 vCPU" |
| PERF-INV-02 | invoice run: 500 connections x 5 details (async) | completes < 20 s, memory < 512 MB heap delta, batched inserts (<= 40 SQL statements per 100 invoices) |
| PERF-INV-03 | `loadScheduled` for 2,000 connections (5,000 invoices) + `markPosted` of 5,000 installments | `loadScheduled` < 3 s with <= 3 SQL statements; `markPosted` < 3 s with <= 10 statements; no N+1 |
| PERF-INV-04 | stock report CSV 50,000 batches | first byte < 1 s, total < 8 s, constant memory |
| PERF-INV-05 | product list page of 50 with balances | < 60 ms with 100,000 products |
| PERF-NOT-01 | dispatcher with fake provider | >= 200 deliveries/s sustained, zero double sends over 100,000 deliveries and 4 dispatcher instances |
| PERF-NOT-02 | event to delivery created | < 500 ms at 100 events/s |

Gates (CI, D-039): line coverage >= 85 % and branch >= 75 % for `inventory.internal.*` and `notifications.internal.*` (pure classes `InvoiceCalculator`, `SmsTemplates`, `BackoffPolicy` >= 95 %); mutation score (PIT) >= 70 % on those three classes; zero ArchUnit/Modulith violations; `schema-check` and Flyway on an empty DB and on the migrated snapshot; OpenAPI diff check (no breaking change after merge of this spec's first version).

---------------------------------------------------------------------------------------------------
# PART D — Acceptance, deviations, open questions, assumptions, tasks

## D1. Acceptance checklist
Every item is a command or a named test (D-083); this spec has no human gate.
- [ ] `./gradlew test --tests '*SpecCoverageTest'` exits 0: every `R-INV-xx` id and every test id of Part C appears as `@Tag`/`@DisplayName` of a test method that contains an assertion call.
- [ ] `./gradlew integrationTest --tests '*InventoryApiIT' --tests '*NotificationsApiIT'` exits 0 (IT-API-INV-01..35, IT-API-NOT-01..06: permissions, `Idempotency-Key`, status and error codes, members of `ErrorCode` only); `./gradlew test --tests '*IdempotencyCoverageTest' --tests '*OpenApiSnapshotTest'` exits 0.
- [ ] `./gradlew test --tests '*ArchitectureTests' --tests '*ModularityTests' --tests '*AllowedEdgesTest'` exits 0 (rules `onlyStockEngineWritesStockTables`, `invoiceBillingHasNoLedger`, `runAsPlatformAllowList`; edges `inventory -> platform, identity, ledger, customers`, `notifications -> platform, identity events, billing events, inventory events`).
- [ ] `bash tools/ci/check-schema.sh` exits 0 and `bash tools/validate-schema.sh` prints `SCHEMA VALIDATION: PASS`; `grep -rn "ddl-auto" app/src/main/resources` prints only `validate` or `none`.
- [ ] `./gradlew integrationTest --tests '*InventoryRlsIT' --tests '*NotificationsRlsIT'` exits 0.
- [ ] Ledger postings: `./gradlew integrationTest --tests '*OpeningStockIT' --tests '*GrnIT' --tests '*GrnReturnIT' --tests '*GinIT' --tests '*InvoiceRunIT' --tests '*GoldenMasterInventoryIT'` exits 0 (commands asserted field by field against A6; C4.1, C4.4).
- [ ] `./gradlew test --tests '*SmsTemplatesTest'` and `./gradlew integrationTest --tests '*SmsHandlersIT' --tests '*SmsSettingsIT' --tests '*DialogEsmsSenderIT'` exit 0 (GM-NOT-1..5 byte-equal; idempotent by `eventId`, IT-NOT-SMS-04; no API key or full phone number in captured logs).
- [ ] `for k in invoice-installments grn-return-amount http; do grep -q "$k" app/src/main/resources/application.yml || exit 1; done` exits 0 (compat flags of 0.2 present with defaults).
- [ ] `bash tools/ci/check-perf-baseline.sh inventory` and `bash tools/ci/check-perf-baseline.sh notifications` exit 0 (C6, 120 % rule).
- [ ] `./gradlew jacocoTestCoverageVerification` exits 0 (C6 thresholds) and `./gradlew pitest` exits 0 with mutationThreshold 70 on `InvoiceCalculator`, `SmsTemplates`, `BackoffPolicy`.
- [ ] `grep -rnP 'TODO(?![^\n]*[A-Z]+-[0-9]+)' app/src/main/java/com/softwater/inventory app/src/main/java/com/softwater/notifications` prints nothing; `A_NOT_03_complaintHandlerDisabled` passes (the only STOP-AND-ASK item, A-NOT-03, ships disabled).

## Deviations
Behavioural deviations from v1 (each needs the owner's sign-off, tracked in the diff-decision log of `07-testing-and-migration.md`) and registered architecture deviations this spec relies on.

Registered architecture deviations relied on (`00-ARCHITECTURE.md` s9): DEV-A02 (stock report CSV, cap 200,000 rows), DEV-A04 (internal bulk arguments <= 2,000), DEV-A07 (`ConnectionSelectionApi.resolve` up to 20,000), DEV-B01 (`runAsPlatform` allow-list: `StockReconciliationJob`, `DeliveryDispatcher`, `DeliveryRetentionJob`, D-066), DEV-B05 (edges inventory -> customers/identity/ledger, notifications -> producers' events). Every id `D-INV-01..16` and `D-NOT-01..06` below is a seed of the `registry:` section of `golden-master/decisions/diff-decisions.yml` (D-084; checked by `node tools/check-diff-decisions.js`, owner TM-09). The former D-ARCH-01 (Modulith registry) is withdrawn: `00-ARCHITECTURE.md` s4 rule 6 already defines ASYNC delivery that way.

| ID | Deviation | Reason | Reversible via |
|---|---|---|---|
| D-INV-01 | `stock_ledger` replaced by append-only `stock_movement` with cached `stock_batch`/`product_stock` balances | architecture rule: no business logic in triggers; removes the createdAt-ordering race in `stock_ledger_trigger` | - |
| D-INV-02 | Installments keep v1 maths (down payment on top of net amount) by default | behaviour-equal; likely a v1 defect (OQ-1) | `compat.v1.invoice-installments=false` (rule to be defined after OQ-1) |
| D-INV-03 | Stock report `totalCost = quantity_on_hand x unit_cost` | v1 `totalCost` was stale after sales | - |
| D-INV-04 | GRN return amount `Σ(q x unit_cost)`; GRN keeps original `net_amount` and tracks `returned_amount` | v1 overstated ledger postings when returned stock was partly sold | `compat.v1.grn-return-amount=true` |
| D-INV-05 | Document code formatting fixed for numbers >= 1000 | v1 `slice(-3)` produced duplicate codes (`...-000`, `...-001`) | - |
| D-INV-06 | `IIS-` opening-stock counter increments | v1 reused `IIS-001` for all | - |
| D-INV-07 | Duplicate `stockId` in one invoice rejected | v1 raced and corrupted quantities | - |
| D-INV-08 | Numeric money/quantity columns `numeric(20,2)/(20,4)`; readings `integer` | v1 declared `grossAmount`, `downPaymentAmount`, PO `cost`, `quantity`, stock `initialQty` as TypeORM `number` => MySQL `int`; meter readings are int (D-015) | - |
| D-INV-09 | Equal-installment rounding unchanged (cents may be lost) behind the same compat flag | behaviour-equal; fix = remainder on last installment | `compat.v1.invoice-installments=false` |
| D-INV-10 | GRN requires PO not in `SWITCHED/REJECTED/CANCELED` | v1 had a `TODO Check the PO status` | - |
| D-INV-11 | Permissions enforced on inventory endpoints | v1 `@RequirePermissions()` had no arguments (D-040) | role migration (07 s3.4) |
| D-INV-12 | Illegal PO status transitions return 409 `INVALID_PO_TRANSITION` instead of being ignored | explicit errors | - |
| D-INV-13 | `InvoiceBillingApi.loadScheduled` with empty `connectionIds` returns nothing | v1 would load all open invoices of the org | - |
| D-INV-14 | Product delete is soft; blocked when stock exists | v1 hard-deleted | - |
| D-INV-15 | Invoice numbering order = order from `ConnectionSelectionApi` (ascending `connectionId`) | v1 order depended on proxy result order | - |
| D-INV-16 | Installments are selected and posted by billing (one entry per bill), not by inventory per invoice | D-003: one owner, unpost path for run cancel | - |
| D-NOT-01 | Agent deposit SMS requires API key | v1 attempted a call with `undefined` key | - |
| D-NOT-02 | SMS sent after commit via events; no SMS for rolled-back work | v1 sent in `finally` / before commit | - |
| D-NOT-03 | SMS API key encrypted at rest and never returned by GET | v1 stored and returned plain text | - |
| D-NOT-04 | Task notification retry is generic (`TaskRetryHandler`) instead of re-adding to a Bull queue by name | no Bull in v2 | - |
| D-NOT-05 | `task_notification` unique on `(org_id, task_id)` instead of `task_id` | task ids are random per process; global uniqueness could collide across tenants | - |
| D-NOT-06 | Agent-deposit SMS prints exact decimals | v1 floating-point artifacts (`-50.099999999999994`) are not reproduced | golden-master log entry |

## Open questions
1. **OQ-1 (business, blocks D-INV-02/09; A-INV-02):** with a down payment, v1 creates installments totalling `net + downPayment` and billing stops selecting an invoice once `posted_amount >= net_amount`, so the final installment(s) may never be billed. Is the down payment meant to be deducted from the installments (`(gross - downPayment)/n`)? Golden master will show real cases.
2. **OQ-2 (A-INV-03):** is `noOfInstallments = 0` a valid input (v1 allows it; gross is then never scheduled)?
3. ~~OQ-3~~ RESOLVED: ledger shapes are `contracts/.../ledger/api` (connection legs via `AccountRef.connection` and `Leg.lending`).
4. ~~OQ-4~~ RESOLVED: supplier id = supplier user id (`PartyQuery.supplier`, uuid); `connection_id` stays `text`.
5. **OQ-5 (A-INV-05):** may POs in `PENDING` be converted to GRN (v1 allowed it)? Default yes.
6. **OQ-6 (A-INV-01):** are `(org_id, product.code)` values unique in production data?
7. **OQ-7 (A-INV-06, A-NOT-03):** is the complaint SMS feature wanted (flags exist, never sent in v1)? Default off.
8. **OQ-8 (A-NOT-04):** should `ReceiptPosted` for agent-collected receipts also notify the agent? v1 sends only to the customer.
9. **OQ-9 (A-INV-04):** roles in production that call inventory endpoints but lack the permissions of D-INV-11 (grant list for the migration).

## Assumptions and unknowns

Template of `00-ARCHITECTURE.md` s10. `ASSUMED-DEFAULT`: implement the default behind a named property or isolated class and name a test after the id. `STOP-AND-ASK`: stop the task and raise it to the architect.

| Id | Unverified fact | Why unverified | Default | Marker | Owner | Affected tasks |
|---|---|---|---|---|---|---|
| A-GLB-01 | Front end accepts money as strings (D-014) | needs recorded v1 traffic | strings, 2 decimals | ASSUMED-DEFAULT | front-end | INV-2..INV-9 |
| A-GLB-02 | Front end sends `Idempotency-Key` on all state-changing calls (D-020) | v1 clients do not | required (`400 VALIDATION_ERROR` when missing) | ASSUMED-DEFAULT | front-end | INV-2..INV-8, NOT-1..NOT-3 |
| A-INV-01 | `(org_id, product.code)` is unique in production data (OQ-6) | no data access | non-unique index; unique constraint only after the dedupe check; test `A_INV_01_duplicateCodeAllowed` | ASSUMED-DEFAULT | product | INV-2 |
| A-INV-02 | Down-payment installment maths is intended (OQ-1, D-INV-02/09) | business rule unknown, golden master pending | v1 maths behind `compat.v1.invoice-installments=true`; test `A_INV_02_downPaymentOnTopOfNet` | ASSUMED-DEFAULT | finance | INV-6 |
| A-INV-03 | `noOfInstallments = 0` is valid (OQ-2) | business rule unknown | accepted like v1 (gross never scheduled); test `A_INV_03_zeroInstallments` | ASSUMED-DEFAULT | product | INV-6 |
| A-INV-04 | Role grants for the permissions of D-INV-11 (OQ-9, D-040, A-PRM-01) | role data not available | grant to every v1 role that uses the screen; lives in identity seed/migration | ASSUMED-DEFAULT | product | INV-2..INV-8 |
| A-INV-05 | A `PENDING` PO may be converted to GRN (OQ-5, D-INV-10) | v1 allowed it, intent unknown | allowed; test `A_INV_05_pendingPoConvertible` | ASSUMED-DEFAULT | product | INV-4 |
| A-INV-06 | Complaint SMS stays off (OQ-7) | product decision | `softwater.notifications.sms.complaint.enabled=false` | ASSUMED-DEFAULT | product | INV-8, NOT-4 |
| A-INV-07 | Finance accepts D-INV-03, D-INV-10, D-INV-12, D-INV-14 (visible behaviour changes) | needs sign-off | as implemented, logged in the diff-decision log | ASSUMED-DEFAULT | finance | INV-4, INV-5, INV-9 |
| A-INV-08 | Complaint category id type (CLOSED by D-069): `int`/`Integer` in `ComplaintMetadataQuery`, `Complaint*.categoryId`, `complaint.category_id integer` | resolved by the architect | integer ids | ASSUMED-DEFAULT (confirmed, D-069) | architect | INV-8, NOT-4 |
| A-INV-09 | Platform-scope jobs enumerate their own module's organisations (CLOSED by D-066): `StockReconciliationJob`, `DeliveryDispatcher`, `DeliveryRetentionJob` are on the `runAsPlatform` allow-list and need no org list | resolved by the architect | self-enumeration (`select distinct org_id`, `for update skip locked`) then `runAs(orgId)` per write | ASSUMED-DEFAULT (confirmed, D-066) | architect | INV-3, NOT-3 |
| A-INV-10 | Exact decimals are acceptable instead of JS float artifacts in agent-deposit SMS (D-NOT-06) | v1 prints floats | exact decimal, logged | ASSUMED-DEFAULT | finance | NOT-4 |
| A-NOT-01 | Dialog eSMS endpoint and query contract are unchanged since v1 | only v1 source read, no live call | v1 contract (`esmsqk`, `list`, `message`, `source_address`), base URL configurable | ASSUMED-DEFAULT | ops | NOT-4 |
| A-NOT-02 | SendGrid dynamic template and env names unchanged | only v1 source read | `EMAIL_SENDGRID_API_KEY`, `_SENDER_MAIL`, `_PASSWORD_RESET_TEMPLATE` | ASSUMED-DEFAULT | ops | NOT-5 |
| A-NOT-03 | Text of complaint SMS messages | none exists in v1 (never sent) | handler disabled and records `processed_event` only | STOP-AND-ASK before enabling | product | NOT-4 |
| A-NOT-04 | Agent-collected receipts notify only the customer (OQ-8) | product decision | customer only, like v1 | ASSUMED-DEFAULT | product | NOT-4 |
| A-NOT-05 | Storing the raw recipient number in `delivery.recipient` is acceptable | privacy review pending | stored raw (needed to send), masked in API responses and logs, retention 90 days for SENT | ASSUMED-DEFAULT | security | NOT-3 |
| A-OPS-01 | Signed-URL/storage settings (D-035) | not used by these modules | not applicable (no file storage here) | ASSUMED-DEFAULT | ops | - |
| A-OPS-03 | Gateway provides application rate limiting (D-028) | ops confirmation | none in these modules; only provider 429 backoff (B4) | ASSUMED-DEFAULT | ops | NOT-3 |
| A-NOT-06 | The module-internal `FakeSmsSender`/`FakeEmailSender` live in `testFixtures` package `com.softwater.notifications.testfixtures` and are visible to `test`, `integrationTest` and `e2eTest` without `test.output` | RESOLVED by `06-contracts.md` s10 module-internal row (R3-003, RA-05-2 closed) | not in `specs/fakes.csv`; accepted by `FakeConformanceTest.MODULE_INTERNAL_FAKES` | ASSUMED-DEFAULT | lead | NOT-3, NOT-4, NOT-5, NOT-6 |
| A-EXT-01 | Anonymised v1 MySQL snapshot for the golden-master capture (06 s11, D-092 EXT-1) | no provider yet | INV-9 golden-master part is tier 2 until `docs/inputs/EXT-1.md` exists; the rest of INV-9 proceeds | STOP-AND-ASK (golden-master part only) | ops | INV-9 |
| A-PERF-05 | Perf suites `inventory` and `notifications` of `tools/ci/check-perf-baseline.sh` and baseline files `specs/perf-baseline-{inventory,notifications}.json` | RESOLVED: defined in 07 TM-01 (R3-004, RA-05-1 closed) | first accepted run committed alone | CONFIRMED | lead | INV-9, NOT-6 |

## Jira-ready task list (16 tasks; estimates in ideal engineer-days; ids, estimates and prerequisites equal `specs/task-dag.csv`)

Common to every task: Java 21 / Boot 4.x provisional samples wait for the spike named in 06 s9 (A-GLB-03); a task never edits `contracts/` or another module's code (rule P, `06-contracts.md` s10); `./gradlew :app:check` green; no TODO without a Jira key. Paths: `I` = `app/src/main/java/com/softwater/inventory`, `N` = `app/src/main/java/com/softwater/notifications`, `IT` = `app/src/integrationTest/java/com/softwater/...`, `UT` = `app/src/test/java/com/softwater/...`. Prerequisites are exactly the `prerequisites` column of `specs/task-dag.csv`, repeated on each card (ids only, rule P2; there is no prose prerequisite): `PI-02` provides `ModuleFlywayRunner` and `platform.enable_tenant_rls/grant_app/forbid_change`, `PI-07` the `Idempotent` mechanism, `PI-10` `TenantAccessFilter` (`FORBIDDEN_ORG`), `TF-1`/`TF-2`/`CUST-2`/`TF-4` the fakes of 06 s10. Acceptance items are commands, named tests or human gates (D-083); this spec has no human gate.

### TF-4 Inventory contract fakes (06 s10, D-079) - 1 d
- Prerequisites: TF-1. Owner of `FakeInvoiceBillingApi` and `FakeGrnSummaryApi` (the only fakes of this spec in `specs/fakes.csv`). Contract symbols: `InvoiceBillingApi` (all six methods incl. `invoiceCount`), `GrnSummaryApi`, `InstallmentSource`, `InstallmentLine`, `PostedInstallment`, `GrnSummary`, `GrnLine`, `Money`.
- Create: `app/src/testFixtures/java/com/softwater/inventory/testfixtures/{FakeInvoiceBillingApi,FakeGrnSummaryApi}.java`, `app/src/test/java/com/softwater/inventory/testfixtures/InventoryFakesTest.java`.
- Behaviour: in-memory, scripted returns; `FakeInvoiceBillingApi` records `markPosted` and `unpostByBills` calls, serves scripted `loadScheduled` and `invoiceCount` values and keeps the `chunk too large` bound (2,000 ids; `FakeGrnSummaryApi` 500 ids); package `com.softwater.inventory.testfixtures` (D-079).
- Tables/endpoints/events: none.
- Acceptance: `./gradlew test --tests '*FakeConformanceTest'` exits 0 for the inventory package (both fakes implement every method of their interface and appear in `specs/fakes.csv`); `./gradlew test --tests '*InventoryFakesTest'` exits 0 (recorded `markPosted`/`unpostByBills` calls, scripted `invoiceCount`, `chunk too large` on 2,001 / 501 ids).
- Tests: `FakeConformanceTest`, `InventoryFakesTest`.
- Out of scope: the real implementations (INV-4, INV-7), which keep the fakes in sync.
- Spec links: 06 s10; A4.1, A4.2.

### INV-1 Inventory skeleton, schema wiring, RLS, document sequence (I1, I2) - 2.5 d
- Prerequisites: T0-SPIKE-B, PI-02; `schema/inventory/V1..V3` (exist). Contract symbols: `TenantContext`, `Ids`, `BusinessException`.
- Modify: `app/.../inventory/package-info.java` (stub from T0-SPIKE-A, `@ApplicationModule` from PI-01) to equal (`@ApplicationModule(allowedDependencies={"platform::api","identity::api","ledger::api","customers::api"})`), `I/internal/sequence/{DocumentSequence,DocType}.java`, `IT/inventory/{AbstractInventoryIT,InventoryRlsIT,DocumentSequenceIT}.java`, `UT/inventory/sequence/DocumentSequenceFormatTest.java`. Modify: `app/src/test/resources/allowed-edges.csv` only if the row for inventory differs (it must not).
- Behaviour: R-INV-01..04 (`reserve(orgId, type, n)` atomic `UPDATE ... RETURNING`, `format` zero-pad 3 up to 999 else plain number); Flyway runs `inventory` V1..V3 on an empty DB.
- Tables: all of A3 (`document_sequence` used). Endpoints/events: none.
- Acceptance: (1) `./gradlew integrationTest --tests '*InventoryRlsIT' --tests '*DocumentSequenceIT'` exits 0 (asserts `inventory.flyway_schema_history` has versions 1,2,3 with success; IT-INV-RLS-01; IT-INV-SEQ-01); (2) `./gradlew test --tests '*DocumentSequenceFormatTest' --tests '*ModularityTests' --tests '*AllowedEdgesTest'` exits 0 (UT-INV-SEQ-01..04; `format(GRN_ID, 1000)` equals `MRN-1000`).
- Tests: `UT-INV-SEQ-01..04`, `IT-INV-SEQ-01`, `IT-INV-RLS-01`.
- Out of scope: any REST controller, stock logic, ledger calls.
- Spec links: A2 R-INV-01..04, A3, A8 I1-I2.

### INV-2 Units, categories, products CRUD and lookup (I3) - 2 d
- Prerequisites: INV-1, PI-07, TF-1 (idempotency mechanism is PI-07, not PI-01..PI-06; fakes TF-1). Contract symbols: `PageRequest`, `PageResponse`, `KeysetPage`, `Idempotent`, `RequiresPermission`, `Permission.PRODUCT_READ/PRODUCT_FULL/META_FULL`, `ErrorCode.{PRODUCT_NOT_FOUND,CATEGORY_NOT_FOUND,UNIT_NOT_FOUND,PRODUCT_IN_USE,CATEGORY_IN_USE,UNIT_IN_USE}`.
- Create: `I/internal/product/{ProductService,ProductCategoryService,UnitService,ProductRepository,ProductController,ProductCategoryController,UnitController}.java`, DTO records, `IT/inventory/product/ProductApiIT.java`.
- Behaviour: A7 rows for products, categories, units (R-INV-05, R-INV-07); product delete soft and blocked when a batch exists; `GET /products/lookup` keyset by name, `limit<=200`; `balance` from `product_stock` (0 if absent); opening stock is NOT handled here.
- Tables: `unit`, `product_category`, `product`, `product_stock` (read). Endpoints: product, product-category, unit rows of A7.
- Acceptance: (1) `./gradlew integrationTest --tests '*ProductApiIT' --tests '*InventoryApiIT'` exits 0 (`pageSize=201` => 400 `VALIDATION_ERROR`; deleting a category with products => 409 `CATEGORY_IN_USE`; duplicate product code accepted, method `A_INV_01_duplicateCodeAllowed`; rows IT-API-INV-01..10); (2) `./gradlew test --tests '*ArchitectureTests' --tests '*IdempotencyCoverageTest'` exits 0 (every handler of this task has `@RequiresPermission`, every non-GET one `@Idempotent(required=true)`, 00 s5); (3) `./gradlew test --tests '*OpenApiSnapshotTest'` exits 0.
- Tests: `IT-INV-PRD-01..05`, `IT-INV-IDEM-3` (part), `IT-API-INV-01..10`, OpenAPI snapshot.
- Out of scope: opening stock (INV-4), stock queries (INV-3).
- Spec links: A2 R-INV-05/07, A7, A8 I3.

### INV-3 StockEngine, movement log, queries, reconciliation (I4) - 3 d
- Prerequisites: PI-04, PI-07, INV-1, TF-1. Contract symbols: `TenantContext.runAs` (manual endpoint), `BusinessException`, `ErrorCode.{NOT_ENOUGH_STOCK,STOCK_NOT_FOUND,INVALID_QUANTITY}`, `UserApi.displayNames` (double `FakeUserApi`, TF-1).
- Create: `I/internal/stock/{StockEngine,StockEngineImpl,MovementRequest,MovementType,StockMovement,StockQueryService,StockController,StockReconciliationJob,StockReportService}.java`; `IT/inventory/stock/{StockEngineIT,StockConcurrencyIT,StockReconciliationIT}.java`; `UT/inventory/stock/StockEnginePropertyTest.java`; ArchUnit rule `onlyStockEngineWritesStockTables` in `ArchitectureTests`.
- Behaviour: A5 algorithm exactly (lock order by product, conditional UPDATE, running balances, `INVALID_QUANTITY` for zero or scale > 4); `GET /stock-batches`, `GET /stock-movements`, `GET /reports/stock` (page + CSV stream with count-first 200,000 cap, DEV-A02); `POST /v1/admin/inventory/reconcile` (ADMIN, Idempotent) recomputes sums for the caller's org, emits `inventory_stock_drift_total`, audit entry, never corrects. The nightly all-org schedule enumerates organisations under `runAsPlatform` and writes inside `runAs(orgId)` (D-066); ArchUnit `runAsPlatformAllowList` covers it.
- Tables: `stock_batch`, `product_stock`, `stock_movement`. Events: none.
- Acceptance: (1) `./gradlew integrationTest --tests '*StockEngineIT' --tests '*StockConcurrencyIT' --tests '*StockReconciliationIT'` exits 0 (IT-INV-STOCK-01..07: exactly 33 successes and final on-hand 1; 500 opposite-order iterations without deadlock; UPDATE/DELETE on `stock_movement` fails; a CSV request over the cap answers 400 before any byte is streamed); (2) `./gradlew test --tests '*ArchitectureTests' --tests '*StockEnginePropertyTest'` exits 0 (rules `onlyStockEngineWritesStockTables` and `runAsPlatformAllowList`; PT-INV-STOCK-01).
- Tests: `IT-INV-STOCK-01..07`, `PT-INV-STOCK-01`, `PERF-INV-01`, `PERF-INV-04`, `IT-API-INV-11..13`, `IT-API-INV-35`.
- Out of scope: ledger postings, document services, nightly scheduling.
- Spec links: A2 R-INV-08..11, A5, A7, A8 I4.

### INV-4 Opening stock, purchase orders, GRN, GRN summary API (I5, I6, I7) - 4 d
- Prerequisites: PI-06, CUST-2, INV-2, INV-3, TF-1, TF-2, TF-4 (fakes `FakePostingApi` TF-2, `FakePartyQuery` CUST-2; acceptance (2) checks `FakeGrnSummaryApi` of TF-4 against the real `GrnSummaryApi`, R3-012). Contract symbols: `PostingApi.post`, `PostingCommand`, `PostingPair.transfer`, `AccountRef.fixed/named`, `FixedAccount.{ASSET_INVENTORY,EQUITY_INITIAL_BALANCE}`, `PartyQuery.supplier/suppliers`, `EventPublisher.publish`, `GrnReceived`, `GrnSummaryApi`.
- Create: `I/internal/purchasing/{PurchaseOrderService,GrnService,GrnSummaryService,PurchaseOrderController,GrnController}.java`; modify `ProductService` (opening stock); tests `IT/inventory/purchasing/{PurchaseOrderIT,GrnIT}.java`, `IT/inventory/product/OpeningStockIT.java`.
- Behaviour: R-INV-06, R-INV-12, R-INV-13, R-INV-13a/b; ledger rows OPENING_STOCK and GRN of A6 with keys `inv-opening:{batchId}`, `grn:{grnId}`; `GrnReceived` via `publish`; `GrnSummaryApi.summaries` (<= 500 ids); POST endpoints `@Idempotent`.
- Tables: `purchase_order(_detail)`, `grn`, `stock_batch`, `stock_movement`, `document_sequence`. Endpoints: PO, GRN rows of A7. Events: `GrnReceived`.
- Acceptance: (1) `./gradlew integrationTest --tests '*GrnIT' --tests '*PurchaseOrderIT' --tests '*OpeningStockIT'` exits 0 (GRN posts exactly one `PostingCommand` equal to the A6 row, fields asserted on `FakePostingApi`; replay of `POST /grns` with the same key creates one GRN, IT-INV-IDEM-1; second conversion => 409 `GRN_ALREADY_EXISTS`; `CANCELED` PO => 409 `PO_NOT_CONVERTIBLE`; throwing `PostingApi` rolls back batches, movements and PO status; zero-cost opening stock posts nothing and does not fail; `A_INV_05_pendingPoConvertible`; IT-INV-GRN-SUM-1..2); (2) `./gradlew test --tests '*FakeConformanceTest'` exits 0 (`FakeGrnSummaryApi` of TF-4 still implements `GrnSummaryApi`).
- Tests: `IT-INV-PRD-06`, `IT-INV-PO-01..04`, `IT-INV-GRN-01..05`, `IT-INV-GRN-SUM-1..2`, `IT-INV-IDEM-1`, `A_INV_05_pendingPoConvertible`, `IT-API-INV-14..20`.
- Out of scope: GRN returns, GIN, invoices.
- Spec links: A2 R-INV-03/06/12/13, A4.2, A6, A7, A8 I5-I7.

### INV-5 GRN return and reversal, GIN and reversal (I8, I9) - 3.5 d
- Prerequisites: INV-4, TF-1, TF-2. Contract symbols: `PostingApi.post/reverse`, `ReverseCommand`, `ReverseResult`, `PostingLine.withPeriod`, `FinancialPeriods.fromOperationMonth(int, LocalDate)`, `BusinessClock.today()`, `ExpenseCategoryQuery.byId` (double `FakeExpenseCategoryQuery`, TF-1), `GrnReturnPosted`, `GinPosted`, `ErrorCode.{INSUFFICIENT_QTY_TO_RETURN,STOCK_NOT_IN_GRN,DUPLICATE_STOCK,REVERSED_ALREADY,EXPENSE_CATEGORY_NOT_FOUND,OPERATION_MONTH_REQUIRED}`.
- Create: `I/internal/purchasing/{GrnReturnService,GrnReturnController}.java`, `I/internal/issue/{GinService,GinController}.java`; tests `IT/inventory/purchasing/GrnReturnIT.java`, `IT/inventory/issue/GinIT.java`, `UT/inventory/purchasing/GrnReturnAmountTest.java`.
- Behaviour: R-INV-25..29 and A6 rows GRN_RETURN, GRN_RETURN_REVERSAL, GIN, GIN_REVERSAL; `compat.v1.grn-return-amount`; GIN period via `fromOperationMonth(operationMonth0, clock.today())` applied to both lines; reversal checks `transaction_status` first (400 `REVERSED_ALREADY`); `GrnReturnPosted`/`GinPosted` via `publish`.
- Tables: `grn_return(_detail)`, `gin(_detail)`, `grn`, `stock_*`. Endpoints: GRN-return and GIN rows of A7.
- Acceptance: `./gradlew integrationTest --tests '*GrnReturnIT' --tests '*GinIT'` and `./gradlew test --tests '*GrnReturnAmountTest'` exit 0 (reversal restores batch quantities and `returned_amount`; GIN command lines both carry `periodYear/periodMonth`; flag true vs false differ by exactly `soldQty x cost`, UT-INV-GRNR-AMT-01..03; `POST /gins` without `Idempotency-Key` => 400 `VALIDATION_ERROR`, IT-INV-IDEM-3).
- Tests: `IT-INV-GRNR-01..07`, `IT-INV-GIN-01..05`, `UT-INV-GRNR-AMT-01..03`, `UT-INV-PERIOD-01..06`, `IT-INV-IDEM-3`, `IT-API-INV-21..26`, `E2E-INV-04` (written in INV-9).
- Out of scope: invoices, complaints.
- Spec links: A2 R-INV-25..29, R-INV-33, A6, A7, A8 I8-I9.

### INV-6 Invoice calculator, creation, async run executor (I10) - 4 d
- Prerequisites: PI-06, CUST-2, INV-3, INV-4, TF-1, TF-2 (batches from INV-4; `FakeConnectionSelectionApi` CUST-2, `FakePostingApi` TF-2). Contract symbols: `ConnectionSelectionApi.resolve`, `ConnectionQuery.displayNames`, `PostingApi.postBatch`, `AccountRef.connection/connectionLending`, `PostingPair.Leg.lending/normal`, `TaskIds.next()`, `BackgroundTaskStatusChanged`, `TaskRetryHandler`, `InvoiceIssued`, `EventPublisher.publish/publishLocal`. NOT blocked on billing or notifications.
- Create: `I/internal/invoice/{InvoiceCalculator,InstallmentFactory,InvoiceService,InvoiceRunExecutor,InvoiceTaskRetryHandler,InvoiceController}.java`; tests `UT/inventory/invoice/{InvoiceCalculatorTest,InstallmentFactoryTest}.java`, `IT/inventory/invoice/InvoiceRunIT.java`, fixture `src/test/resources/inventory/invoice-calc.json`.
- Behaviour: R-INV-04, R-INV-14..18, R-INV-37 (synchronous mode for complaints, exposed as `InvoiceService.createFor`); `POST /invoices` returns `202 {taskId}`; executor runs under `TenantContext.runAs`, publishes PROCESSING then SUCCESS/ERROR; A6 INVOICE entry per invoice sent with `postBatch` chunks <= 2,000 in the single transaction; `InvoiceIssued` per invoice; `InvoiceTaskRetryHandler.taskType()==INVOICE`.
- Tables: `invoice`, `invoice_detail`, `invoice_installment`, `stock_*`, `document_sequence`. Endpoints: `POST /invoices`, `GET /invoices`, `GET /invoices/{idOrCode}`. Events: `InvoiceIssued`, `BackgroundTaskStatusChanged(INVOICE)`.
- Acceptance: `./gradlew test --tests '*InvoiceCalculatorTest' --tests '*InstallmentFactoryTest'` and `./gradlew integrationTest --tests '*InvoiceRunIT'` exit 0 (UT-INV-CALC fixtures match to the cent; insufficient stock leaves stock, movements, invoices, ledger commands and sequence untouched; N=3 consumes `3 x q` with consecutive codes; `compat.v1.invoice-installments=true` yields `Σ installments = net + downPayment`, `A_INV_02_downPaymentOnTopOfNet`; a run-level failure ends the task in ERROR with message; `A_INV_03_zeroInstallments`).
- Tests: `UT-INV-CALC-01..12`, `IT-INV-INV-01..08`, `PERF-INV-02`, `A_INV_02_downPaymentOnTopOfNet`, `A_INV_03_zeroInstallments`, `IT-API-INV-27..29`.
- Out of scope: `InvoiceBillingApi` (INV-7), selection/posting of installments (billing), complaints (INV-8).
- Spec links: A2 R-INV-14..18, A4.3, A6, A7, A8 I10.

### INV-7 Billing-facing installment API, invoice count and add-to-bill (I11) - 3 d
- Prerequisites: INV-6, TF-1, TF-4 (this task modifies TF-4's `FakeInvoiceBillingApi`, R3-012). Contract symbols: `InvoiceBillingApi` (incl. `invoiceCount`), `InstallmentSource`, `InstallmentLine`, `PostedInstallment`, `InstallmentKind.MATERIAL_ISSUE`, `PostedStatus`, `InstallmentType`, `Money`, `ErrorCode.{INSTALLMENT_NOT_SCHEDULED,INSTALLMENT_ALREADY_ADDED}`. The fake `FakeInvoiceBillingApi` is owned by TF-4 (this task keeps it in sync in the same pull request). NOT blocked on billing.
- Create: `I/internal/invoice/{InvoiceBillingService,InstallmentRepository,InvoiceInstallmentController}.java`, `IT/inventory/invoice/InvoiceBillingApiIT.java`, `UT/inventory/invoice/InvoiceBillingMapperTest.java`. Modify only when the contract changes: `app/src/testFixtures/java/com/softwater/inventory/testfixtures/FakeInvoiceBillingApi.java` (owner TF-4).
- Behaviour: A4.1 exactly (`loadScheduled`, `markPosted`, `unpostByBills`, `totalPendingAmount`, `addInstallmentToBill`, `invoiceCount`); R-INV-19, R-INV-21, R-INV-23, R-INV-24; `invoiceCount` = `select count(*) from invoice where org_id=? and connection_id=? and deleted_at is null` (v1 `invoice.service.ts:67`, no status filter); `markPosted`/`unpostByBills` annotated `@Transactional(propagation = MANDATORY)`; no selection code, no `PostingApi` import in `inventory.internal.invoice.InvoiceBillingService` (ArchUnit rule `invoiceBillingHasNoLedger`).
- Tables: `invoice`, `invoice_installment`. Endpoints: `POST /invoice-installments/{id}/add-to-bill`, `GET /connections/{connectionId}/invoices/total-lending?maintenance=` (`IT-API-INV-36`).
- Acceptance: (1) `./gradlew integrationTest --tests '*InvoiceBillingApiIT'` exits 0 (`loadScheduled` for 2,000 connections issues <= 3 statements; `markPosted` sets `bill_run_id=runId` and increments `posted_amount`; `unpostByBills` restores SCHEDULE and decrements `posted_amount`; non-SCHEDULE installment => 409 `INSTALLMENT_NOT_SCHEDULED` and no change; `addInstallmentToBill` twice => 409 `INSTALLMENT_ALREADY_ADDED`; `invoiceCount` counts invoices of every status and ignores soft-deleted ones, IT-INV-INSTB-9); (2) `./gradlew test --tests '*InvoiceBillingMapperTest' --tests '*ArchitectureTests' --tests '*FakeConformanceTest'` exits 0.
- Tests: `UT-INV-LOAD-01..06`, `IT-INV-BILL-01..05`, `IT-INV-BILL-UNPOST-1..2`, `IT-INV-INSTB-9`, `PERF-INV-03`, `IT-API-INV-30`, `IT-API-INV-36`.
- Out of scope: `InstallmentSelector` and bill posting (billing 04 R9), invoice creation.
- Spec links: A2 R-INV-19/21/23/24, A4.1, A7, A8 I11.

### INV-8 Complaint workflow with logs, contact details and events (I12) - 2.5 d
- Prerequisites: PI-06, CUST-2, INV-6, TF-1 (`InvoiceService.createFor`; the fakes replace the CUST-9/CUST-19 implementations, which are not prerequisites). Contract symbols: `ComplaintMeterApi`, `ConnectionQuery.contactDetails`, `ConnectionContact`, `UserApi.displayNames`, `ComplaintMetadataQuery.supportiveData` (Integer category ids), `OrgQuery.getById`, `Complaint*` events, `ComplaintType`; doubles `FakeComplaintMeterApi`, `FakeConnectionQuery` (CUST-2; `contactDetails` scripted per connection id), `FakeUserApi`, `FakeComplaintMetadataQuery`, `FakeOrgQuery` (TF-1).
- Create: `I/internal/complaint/{ComplaintService,ComplaintStateResolver,ComplaintLogWriter,ComplaintController}.java`; tests `IT/inventory/complaint/ComplaintIT.java`, `UT/inventory/complaint/ComplaintStateResolverTest.java`.
- Behaviour: R-INV-30..32, R-INV-37..39; explicit `complaint_log` rows in the same transaction; state derived in the order of R-INV-31 (422 `COMPLAINT_STATE_UNDETERMINED`); `NEW_METER` -> `addMeterForComplaint(int ...)`, repaired/kit -> `recordReadingForComplaint`; CLOSED without `continueWithoutInvoice` creates the invoice synchronously. Category names in the detail view via `ComplaintMetadataQuery.supportiveData` (Integer ids); the four `Complaint*` events are published with `publishLocal` and `int categoryId`.
- Tables: `complaint`, `complaint_log`, `invoice`. Endpoints: complaint rows of A7. Events: `Complaint*`.
- Acceptance: `./gradlew integrationTest --tests '*ComplaintIT'` and `./gradlew test --tests '*ComplaintStateResolverTest'` exit 0 (each transition appends exactly one log row, `created` then `edited`; `reading` is an int in API, entity, DDL and `ComplaintMeterApi` calls; CLOSED with details creates an invoice with `complaint_id` set; `PATCH .../response` carries `@Idempotent`; contact details and event payloads come from exactly ONE `contactDetails` call, asserted on `FakeConnectionQuery`).
- Tests: `IT-INV-CMP-01..07`, `IT-API-INV-31..34`, `E2E-INV-03` (written in INV-9).
- Out of scope: complaint SMS message texts (A-NOT-03).
- Spec links: A2 R-INV-30..32/37..39, A4.3, A7, A8 I12.

### INV-9 Stock report CSV, migration mapping, compat controllers, golden master, e2e, hardening (I13, I14) - 4 d
- Prerequisites: TM-06A, BILL-08, BILL-12, CUST-17, INV-1, INV-2, INV-3, INV-4, INV-5, INV-6, INV-7, INV-8, PI-10, TF-1, TM-01 (E2E-INV-02 needs real bill runs and `TenantAccessFilter`; TM-01 delivers `tools/ci/check-perf-baseline.sh` with suite `inventory`). Contract symbols: all of A4. Preconditions: External input EXT-1 (D-092; owner role ops; 06 s11 A-EXT-01) must exist; until `docs/inputs/EXT-1.md` is committed the golden-master part of this task is tier 2.
- Create: `schema/mapping/v1-to-v2.csv (inventory rows)`, `I/internal/compat/*Controller.java` (property `softwater.compat.v1.http`), `golden-master/inventory/**` fixtures and `IT/inventory/GoldenMasterInventoryIT.java`, `app/src/e2eTest/java/com/softwater/inventory/{InventoryProcureToIssueE2E,InventoryInstallmentCycleE2E,InventoryComplaintInvoiceE2E,InventoryReturnReverseE2E}.java`, `inventory/README.md`. Modify: nothing outside the module.
- Behaviour: C4 replay with v1 flag values; C5 mapping and reconciliation checks; metrics/traces/audit entries on GRN, GIN, invoice run; README with flags and perf numbers.
- Acceptance: (1) `./gradlew integrationTest --tests '*MappingCoversSchemaIT'` exits 0 (inventory rows); (2) `./gradlew integrationTest --tests '*GoldenMasterInventoryIT'` exits 0 (replays C4 fixtures with the v1 flag values and fails on any diff without a `D-INV-xx`/`D-NOT-xx` registry entry); (3) `./gradlew e2eTest --tests '*InventoryProcureToIssueE2E' --tests '*InventoryInstallmentCycleE2E' --tests '*InventoryComplaintInvoiceE2E' --tests '*InventoryReturnReverseE2E'` exits 0 (E2E-INV-01..04); (4) `./gradlew jacocoTestCoverageVerification` exits 0 (85 % line, 75 % branch on `inventory.internal.*`, 95 % on `InvoiceCalculator`) and `./gradlew pitest -Pmutation.targetClasses='com.softwater.inventory.internal.invoice.InvoiceCalculator'` exits 0 with mutationThreshold 70; (5) `bash tools/ci/check-schema.sh` exits 0; (6) `bash tools/ci/check-perf-baseline.sh inventory` exits 0 (PERF-INV-02..05 p95 within target and within 120 % of `specs/perf-baseline-inventory.json`; the first accepted run is committed alone as "perf-baseline-inventory").
- Tests: `E2E-INV-01..04`, `GoldenMasterInventoryIT`, `PERF-INV-02..05`.
- Out of scope: v1-side capture scripts (07), billing bill-run logic.
- Spec links: C3-C6, A8 I13-I14.

### NOT-1 Notifications skeleton, schema wiring, SMS settings with encrypted key (N1, N3) - 2.5 d
- Prerequisites: T0-SPIKE-B, PI-02, PI-07, TF-1 (`FakeSecretCipher` is TF-1; idempotency PI-07); `schema/notifications/V1..V2` (exist). Contract symbols: `SecretCipher`, `Role.ADMIN`, `RequiresRole`, `Idempotent`, `TenantContext`.
- Modify: `app/.../notifications/package-info.java` (stub from T0-SPIKE-A, `@ApplicationModule` from PI-01) to equal (`allowedDependencies={"platform::api","identity::events","billing::events","inventory::events"}`), `N/internal/sms/{SmsSettingsService,SmsSettingsController,SmsSettings}.java`, `IT/notifications/{NotificationsRlsIT,SmsSettingsIT}.java`.
- Behaviour: B6 `GET/PUT /sms-settings` (ADMIN, `apiKeyConfigured` only, empty string clears key, absent keeps, row created on first read); key stored with `SecretCipher.encrypt`.
- Tables: `sms_settings`. Endpoints: sms-settings. Events: none.
- Acceptance: `./gradlew integrationTest --tests '*NotificationsRlsIT' --tests '*SmsSettingsIT'` exits 0 (IT-NOT-RLS-01; IT-NOT-SET-01..04; GET never contains the key in JSON or in captured logs; `notifications.flyway_schema_history` has versions 1,2 with success) and `./gradlew test --tests '*AllowedEdgesTest' --tests '*ModularityTests'` exits 0.
- Tests: `IT-NOT-RLS-01`, `IT-NOT-SET-01..04`, `IT-API-NOT-03..04`.
- Out of scope: sending, templates, delivery.
- Spec links: B2, B5 (SmsSettingsService), B6, B7 N1/N3.

### NOT-2 Task notifications: handler, list, retry registry (N2) - 2 d
- Prerequisites: NOT-1, TF-1. Contract symbols: `BackgroundTaskStatusChanged`, `TaskRetryHandler`, `ErrorCode.{TASK_IS_ALREADY_FINISHED,NOT_IMPLEMENTED}`, `Authenticated`, `RequiresPermission`; test double `FakeTaskRetryHandler` (owner TF-1, not defined here). Does NOT depend on any producer module.
- Create: `N/internal/task/{TaskNotificationService,TaskNotificationEventHandler,TaskRetryRegistry,TaskNotificationController}.java`, `IT/notifications/TaskNotificationIT.java`.
- Behaviour: EV-1 upsert by `(org_id, task_id)` inside `runAs(orgId)` after `processed_event` check; `GET /notifications`; `POST /notifications/{id}/retry` with the per-task-type permission check; SUCCESS => 400 `TASK_IS_ALREADY_FINISHED`; PROCESSING => unchanged; ERROR => handler called with the same `taskId` and stored payload.
- Tables: `task_notification`, `processed_event`. Endpoints: notifications rows of B6.
- Acceptance: `./gradlew integrationTest --tests '*TaskNotificationIT'` exits 0 (IT-NOT-TASK-01..06: same `taskId` in two orgs coexists; duplicate event id changes nothing; missing handler => 501 `NOT_IMPLEMENTED`; caller without the task type's permission => 403).
- Tests: `IT-NOT-TASK-01..06`, `IT-API-NOT-01..02`.
- Out of scope: producers of the events.
- Spec links: B3 EV-1, B6, B7 N2.

### NOT-3 Delivery engine: dispatcher, backoff, dead-letter, metrics (N4) - 3 d
- Prerequisites: NOT-1, TF-1. Contract symbols: `TenantContext.runAs/runAsPlatform` (D-066), `SecretCipher`, `META_READ`, `META_FULL`, `ErrorCode.DELIVERY_NOT_DEAD`; the `SmsSender`/`EmailSender` ports and their module-internal fakes `FakeSmsSender`, `FakeEmailSender` are created here (`testFixtures` package `com.softwater.notifications.testfixtures`, B5, 06 s10; not in `specs/fakes.csv`).
- Create: `N/internal/port/{SmsSender,EmailSender,SmsMessage,EmailMessage,SendResult}.java`, `N/internal/delivery/{DeliveryRepository,DeliveryDispatcher,BackoffPolicy,DeliveryService,DeliveryController,DeliveryRetentionJob}.java`, module-internal fakes `app/src/testFixtures/java/com/softwater/notifications/testfixtures/{FakeSmsSender,FakeEmailSender}.java`, `UT/notifications/BackoffPolicyTest.java`, `IT/notifications/DeliveryIT.java`.
- Behaviour: B4 exactly (claim query `FOR UPDATE SKIP LOCKED` limit 100, outcome in a separate short transaction, backoff `min(30 min, 30 s x 2^(attempts-1))` +/- 20 %, DEAD after `max-attempts`, non-retryable DEAD, 429 `Retry-After`, retention 90 days SENT); `GET /deliveries` (recipient masked to last 3 digits), `POST /deliveries/{id}/retry`; metrics `notifications_delivery_total`, `notifications_delivery_lag_seconds`, `notifications_dead_total`.
- Tables: `delivery`. Endpoints: deliveries rows of B6.
- Acceptance: `./gradlew test --tests '*BackoffPolicyTest'` and `./gradlew integrationTest --tests '*DeliveryIT'` exit 0 (IT-NOT-DLV-01..08: two dispatchers, one row => exactly one send; sixth failure => DEAD; `last_error` never contains the API key or more than the last 3 digits of a number; retry of a non-DEAD row => 409 `DELIVERY_NOT_DEAD`).
- Tests: `UT-NOT-BACKOFF-01..05`, `IT-NOT-DLV-01..08`, `PERF-NOT-01`, `IT-API-NOT-05..06`.
- Out of scope: creating deliveries from events (NOT-4), real providers.
- Spec links: B2, B4, B5 (ports, fakes), B6, B7 N4.

### NOT-4 SMS templates, event handlers, Dialog adapter (N5, N6) - 3.5 d
- Prerequisites: NOT-3, TF-1. Contract symbols: `billing.api.event.{MeterReadingBilled,ReceiptPosted,ReceiptChannel,AgentDepositPosted,BillRunCompleted}`, `inventory.api.event.Complaint*` (records only), `SecretCipher` (`FakeSecretCipher`, TF-1). NOT blocked on billing or inventory implementations (event records only, rule P).
- Create: `N/internal/sms/{SmsTemplates,SmsEventHandlers,RecipientSelector,DialogEsmsSender}.java`, fixtures `src/test/resources/notifications/sms/GM-NOT-{1..5}.txt`, `UT/notifications/{SmsTemplatesTest,RecipientSelectorTest}.java`, `IT/notifications/{SmsHandlersIT,DialogEsmsSenderIT}.java`.
- Behaviour: B3 EV-2, EV-3, EV-4 (handlers produce one `delivery` row each, rendered at creation, gate from `sms_settings`), EV-6 (disabled, `processed_event` only), EV-7 (record only); templates byte-equal to B3 and GM-NOT-1..5; recipient rule R-NOT-RECIP; `DialogEsmsSender` HTTP GET with `list`, `message`, `esmsqk`, `source_address`, base URL `softwater.notifications.sms.dialog.base-url`, timeouts 3 s/10 s, API key redacted in logs, 2xx ok / 429,5xx,IO retryable / other 4xx not.
- Tables: `delivery`, `processed_event`, `sms_settings` (read). Events consumed: EV-2, EV-3, EV-4, EV-6, EV-7.
- Acceptance: `./gradlew test --tests '*SmsTemplatesTest' --tests '*RecipientSelectorTest'` and `./gradlew integrationTest --tests '*SmsHandlersIT' --tests '*DialogEsmsSenderIT'` exit 0 (UT-NOT-TPL-01..06 compare against the 5 golden files; duplicate `eventId` => one delivery; gate matrix 3 channels x flag on/off; deposit without API key => no delivery; WireMock sees exactly the four query parameters; no captured log line contains the key; `A_NOT_03_complaintHandlerDisabled`).
- Tests: `UT-NOT-TPL-01..06`, `UT-NOT-RECIP-01..03`, `IT-NOT-SMS-01..06`, `IT-NOT-DIALOG-01..05`, `PERF-NOT-02`, `A_NOT_03_complaintHandlerDisabled`.
- Out of scope: complaint message texts (A-NOT-03), SMS at bill issue.
- Spec links: B3, B4, B5, B7 N5-N6.

### NOT-5 Password-reset email via SendGrid adapter (N7) - 1 d
- Prerequisites: NOT-3, TF-1. Contract symbols: `identity.api.event.PasswordResetRequested` (record only).
- Create: `N/internal/email/{EmailTemplates,PasswordResetHandler,SendGridEmailSender}.java`, `IT/notifications/MailIT.java`.
- Behaviour: B3 EV-5; template id, sender and API key from `EMAIL_SENDGRID_*` env; `orgName` from the event, fallback `Softwater`; send failures are recorded in `delivery` (v1 swallowed them).
- Tables: `delivery`, `processed_event`. Events consumed: EV-5.
- Acceptance: `./gradlew integrationTest --tests '*MailIT'` exits 0 (IT-NOT-MAIL-01..03: WireMock request contains `template_id`, `from`, `to`, `categories=["PASSWORD_RESET"]`, `dynamic_template_data` `{resetUrl,name,orgName}`; blank `orgName` => `Softwater`).
- Tests: `IT-NOT-MAIL-01..03`.
- Out of scope: other email templates.
- Spec links: B3 EV-5, B5, B7 N7.

### NOT-6 Notifications and inventory end-to-end and performance hardening (N8) - 3 d
- Prerequisites: BILL-08, BILL-11, BILL-12, INV-9, NOT-2, NOT-4, NOT-5, PI-10, TF-1, TM-01 (real bill runs, receipts and readings for the e2e; TM-01 delivers `tools/ci/check-perf-baseline.sh` with suite `notifications`).
- Create: `app/src/e2eTest/java/com/softwater/notifications/{ReceiptSmsE2E,MeterReadingSmsE2E,TaskNotificationE2E}.java`, `notifications/README.md` (metrics, alerts: lag > 120 s for 5 min, dead > 0).
- Behaviour: C3 E2E-NOTIF-01..03 against the real ledger/billing with `FakeSmsSender`.
- Acceptance: (1) `./gradlew e2eTest --tests '*ReceiptSmsE2E' --tests '*MeterReadingSmsE2E' --tests '*TaskNotificationE2E'` exits 0 (E2E-NOTIF-01: exactly one SMS with the golden text with the flag on, none with the flag off, none after rollback; E2E-NOTIF-03: bill-run and invoice-run tasks in `GET /notifications`, retry works for an ERROR task); (2) `bash tools/ci/check-perf-baseline.sh notifications` exits 0 (PERF-NOT-01/02 within target and within 120 % of `specs/perf-baseline-notifications.json`; first accepted run committed alone as "perf-baseline-notifications"); (3) `grep -q 'lag > 120' notifications/README.md` exits 0 (alert rules documented).
- Tests: `E2E-NOTIF-01..03`, `PERF-NOT-01..02`.
- Out of scope: new templates.
- Spec links: C3, C6, B7 N8.

Critical path inside this spec (earliest finish from `specs/task-dag.csv`): INV-1 (day 8) -> INV-3 (11) -> INV-4 (16.5) -> INV-6 (20.5) -> INV-7 (23.5) -> INV-9 (39) -> NOT-6 (42); INV-9 is held by the upstream chain BILL-08, BILL-12, CUST-17, not by this spec. NOT-1..NOT-5 (days 13..19.5) are independent of inventory and run in parallel after PI-02, PI-07 and TF-1.
Totals: inventory INV-1..INV-9 = 2.5 + 2 + 3 + 4 + 3.5 + 4 + 3 + 2.5 + 4 = 28.5 days; notifications NOT-1..NOT-6 = 2.5 + 2 + 3 + 3.5 + 1 + 3 = 15 days; TF-4 = 1 day; total 44.5 engineer-days (16 tasks; was 43 and 15: +0.5 INV-7, +1 TF-4). With two engineers in parallel about 4 elapsed weeks, excluding waiting on upstream modules.

## Reconciliation log

Finding -> status -> location. Patch items P05-n of `06-reconciliation-patches.md`.

| Finding | Patch items | Status | Where applied |
|---|---|---|---|
| V-001 | P05-1 | APPLIED | 0.3 (ledger rows), 0.4, A6 (all rows rebuilt with `PostingCommand`, `PostingPair.transfer`, `AccountRef.*`, `Leg`, `withPeriod`; `PostCommand/PostedLine/balanceAfter` deleted) |
| V-002 | P05-5, 06-resolutions 3.5 | APPLIED | 0.3 (`ConnectionSelectionApi`, `ComplaintMeterApi` int readings, `PartyQuery.supplier`, `ExpenseCategoryQuery`, `UserApi.displayNames`, `ComplaintMetadataQuery` with Integer category ids), `rollbackMeterChange` deleted, contact data via one `ConnectionQuery.contactDetails` call (A7, A4.3, INV-8) |
| V-003 | P05-2 | APPLIED | A4.1, A2 R-INV-19..24, A6 (row and R-INV-22 deleted), A8 I11, C1 (UT-INV-SCHED moved to billing), C2 (IT-INV-BILL, IT-INV-BILL-UNPOST-1..2), INV-7 |
| V-007 | P05-7 | APPLIED | A3, B2, `schema/inventory/V1..V3`, `schema/notifications/V1..V2`, `platform.enable_tenant_rls` / `grant_app` / `restrict_app`; `unit` and `processed_event` are in `rls-exceptions.txt` (D-060); `bill_task_id` renamed `bill_run_id` (D-063) |
| V-009 | P05-3 | APPLIED | 0.3, A8 I1, B3, B7 N1 (allowedDependencies from the s4 table), `notifications.api` and `ConnectionContactQuery` removed |
| V-010 | P05-7 | APPLIED | `schema/inventory/V2`, `schema/notifications/V2` (no hand-written policies) |
| V-011 | P05-11 | APPLIED | 0.3 (`platform.api.money.Money`, `FinancialPeriods.fromOperationMonth(int, LocalDate)`, `SecretCipher`, `BusinessException`, `TenantContext.requireOrg()`, `DomainEvent.eventType()`), header sentence about adapting names deleted |
| V-012 | P05-8 | APPLIED | A7 common rules (money strings, quantities strings) |
| V-013 | P05-8, P05-14 | APPLIED | A7/B6 common rules (`page` 1-based, `pageSize`, `{count,data}`, keyset), `GET /stock-movements`, `/stock-batches` paged |
| V-014 | P05-9 | APPLIED | A7/B6 error columns, A2 rules (R-INV-15, 25, 27, 28), A5 |
| V-015 | P05-9 | APPLIED | A7 common rules (`FORBIDDEN_ORG`, 404 for foreign ids); `ORG_MISMATCH` removed |
| V-016 | P05-10 | APPLIED | A7/B6 `Idem` column, IT-INV-IDEM-1..3, INV-2..INV-8, NOT-1..NOT-3 |
| V-019 | P05-4 | APPLIED | A4.3, B3 (`ReceiptPosted`, `AgentDepositPosted`, `BillRunCompleted(runId, taskId...)`, `MeterReadingBilled` from billing, `PasswordResetRequested(userId,email,name,resetUrl,orgName)`, platform `BackgroundTaskStatusChanged`, `Complaint*`, `orgSmsName` from events) |
| V-022 | P05-13 | APPLIED | A8 I13, C5 (`tools/migrate-inventory.*` and `reconcile-inventory.sql` deleted; `schema/mapping/v1-to-v2.csv (inventory rows)`; R-INV-EMPTY) |
| V-024 | P05-15 | APPLIED | `E2E-INV-nn`, `E2E-NOTIF-nn` (D-030/D-071 confirmed) |
| V-026 | P05-12 | APPLIED | A3 (`document_sequence` inventory-owned, separate from ledger sequences) |
| V-028 | P05-8, P05-14 | APPLIED | A7 (`GET /reports/stock` DEV-A02 count-first 400; `products/lookup` limit <= 200 keyset); "unbounded by size" deleted |
| V-031 | P05-17 | APPLIED | 0.1, INV-6 (`FakeConnectionSelectionApi`, no billing dependency), INV-7 (no billing dependency), NOT-2 (platform `TaskRetryHandler`), N1..N3 start after T0 |
| V-032 | P05-6 | APPLIED | A3 notes, `complaint.reading integer`, `ComplaintMeterApi` int readings, quantities stay `numeric(20,4)` |
| V-035 | P05-16 | APPLIED | B3 golden strings GM-NOT-1..5 (v1 `sms-sender.service.ts` lines verified), IT-INV-IDEM-1 (GRN create replay) |
| (policy) | P05-18 | APPLIED | Assumptions and unknowns (A-INV-01, A-OPS-01, A-OPS-03; D-INV-03/10/12/14 as A-INV-07) |
| V-006, V-023, V-025, V-029, V-030 and others | - | NOT-APPLICABLE | not named for 05 |

### Round 3 (06-resolutions.md Part G.7.5, verification reports 2a/2b)

| Finding / item | Status | Where applied |
|---|---|---|
| G.7.5-1 header `T0-SPIKE` -> spike of 06 s9; INV-1/NOT-1 prerequisites -> PI-02; INV-2 + PI-07; NOT-1 + PI-07, TF-1 | APPLIED | task-list header, INV-1, INV-2, NOT-1 |
| G.7.5-2 / R2A-010 B3 event ids `E1..E7` -> `EV-1..EV-7` (07 `E01..E42` unchanged) | APPLIED | B3, B4 recipient rule, B6 note, B7, C2, NOT-2, NOT-4, NOT-5, follow-up log |
| G.7.5-3 / R2B-001, R2B-010, R2B-015 (D-079) fake owners; `FakeInvoiceBillingApi`, `FakeGrnSummaryApi` -> TF-4; package `com.softwater.<m>.testfixtures`; new card TF-4 | APPLIED | 0.3 test-doubles row and PROVIDES sentence, Part C intro, INV-4, INV-7, TF-4 card |
| G.7.5-3 `InvoiceBillingApi.invoiceCount` (D-078; v1 `invoice.service.ts:67` verified, soft-deleted rows excluded by TypeORM), test `IT-INV-INSTB-9`, INV-7 3 d | APPLIED | A4.1, A8 I11, C2, INV-7, TF-4 |
| G.7.5-4 / R2B-003 prerequisites equal `specs/task-dag.csv` (INV-4, INV-5, INV-6, INV-8, INV-9, NOT-2..NOT-6; prose "merged or faked" removed); INV-9 golden-master part EXT-1 (D-092) | APPLIED | every card; INV-9 Preconditions; Assumptions A-EXT-01 |
| G.7.5-5 / R2B-016 `Test id` column on A7 (`IT-API-INV-01..35`, `InventoryApiIT`, incl. `GET /grns/with-po` = 20, `GET /stock-batches` = 11) and B6 (`IT-API-NOT-01..06`, `NotificationsApiIT`) | APPLIED | A7, B6, C2, card Tests lines |
| G.7.5-6 `FakeSmsSender` / `FakeEmailSender` stay in NOT-3's test source set | SUPERSEDED in round 4 (R3-003): both live in `testFixtures` package `com.softwater.notifications.testfixtures` | B5, NOT-3, A-NOT-06 |
| G.7.5-7 idempotency wording -> 00 s5 (D-082); `D-INV-01..16`, `D-NOT-01..06` are registry seeds (D-084); totals 43 -> 44.5 | APPLIED | A7/B6 common rules, Deviations, totals, task header |
| ConnectionQuery.contactDetails usage (one call, scripted on `FakeConnectionQuery`, CUST-2) | APPLIED | INV-8 prerequisites and acceptance |
| R2B-009 / D-083 non-mechanical acceptance rewritten as commands and named tests (all 16 cards, D1) | APPLIED | Part D cards, D1 |
| R2B-009 perf items use `check-perf-baseline.sh inventory|notifications` | PARTIAL | INV-9, NOT-6, D1: suites and baseline files are not in G.3 / TM-01; see Requests to architect |
| R2A-007 / D-084 registry of D-INV/D-NOT ids | APPLIED | Deviations (seed sentence); the registry file itself is TM-09's |
| SQL in `schema/inventory`, `schema/notifications` | NOT-APPLICABLE | no DDL change in round 3 |

## Requests to architect

Closed in round 4: RA-05-1 (suites defined in 07 TM-01; INV-9 and NOT-6 list TM-01, R3-004) and RA-05-2 (module-internal fakes live in `testFixtures`, 06 s10, R3-003). Round 3 text: RA-05-1 confirm suites `inventory` and `notifications` (and baseline files `specs/perf-baseline-inventory.json`, `-notifications.json`) for `tools/ci/check-perf-baseline.sh` (TM-01), used by INV-9/NOT-6 acceptance (A-PERF-05); RA-05-2 confirm that `integrationTest`/`e2eTest` read `sourceSets.test.output` so `FakeSmsSender`/`FakeEmailSender` can stay in NOT-3's test source set (A-NOT-06). Former requests, all resolved in `06-resolutions.md`: R-1 complaint category id is `int` (D-069); R-2 `runAsPlatform` allow-list and self-enumeration of organisations (D-066, `06-contracts.md` s8a); R-3 `rls-exceptions.txt` entries added by the lead (D-060); R-4 prefix `E2E-NOTIF-nn` confirmed (D-071); R-5 `ConnectionQuery.contactDetails` (D-065).

## Follow-up log (06-resolutions.md section 3.5)

| Item | Status | Where |
|---|---|---|
| 3.5-1 category ids `Integer`/`int`, `Complaint*` events published, `complaint.category_id integer` | APPLIED | 0.3, A3, A4.3, B3 EV-6, `schema/inventory/V1`, INV-8, NOT-4, A-INV-08 closed |
| 3.5-2 `bill_task_id` -> `bill_run_id`, V1 category column type | APPLIED | `schema/inventory/V1`, R-INV-21/22, A3, A4.1, C2, INV-7 |
| 3.5-3 `GrnLine` with `productCode`, `totalCost`; test IT-INV-GRN-SUM-1..2 | APPLIED | A4.2, C2, INV-4 |
| 3.5-4 `ConnectionQuery.contactDetails` replaces the three-call chain | APPLIED | 0.3, A4.3, A7, INV-8 |
| 3.5-5 jobs use `runAsPlatform` only to enumerate/claim, `runAs(orgId)` for writes; ArchUnit expectation; A-INV-09 closed | APPLIED | 0.3, A5, B2, B4, INV-3, NOT-3, A-INV-09 |
| 3.5-6 requests R-3/R-4 closed, section replaced | APPLIED | this section |
| 3.5-7 A-INV-08 closed, INV-8 and NOT-4/EV-6 unblocked | APPLIED | Assumptions, INV-8, NOT-4 |
| D-056 lending leg `AccountRef.connectionLending` | APPLIED | 0.4, A6 |
| D-059 `restrict_app` for append-only `stock_movement` | APPLIED | `schema/inventory/V3`, A3, C2 |

Task totals after round 3: inventory 28.5 days, notifications 15 days, TF-4 1 day, 44.5 engineer-days, 16 tasks (equal to `specs/task-dag.csv`).
