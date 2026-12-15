---
id: INV-6
summary: Invoice calculator, installment factory, invoice creation and async invoice run executor
epic: SW-6
module: inventory
tier: 2
sprint: S9
due: 2027-01-11
estimate_days: 4
depends_on: [CUST-2, INV-3, INV-4, PI-06, TF-1, TF-2]
blocks: [BILL-27B, INV-7, INV-8, INV-9]
labels: [v2-rewrite, inventory]
spec: specs/05-inventory-and-notifications.md
spec_sections: ["A2 R-INV-04, R-INV-14..18, R-INV-37", "A4.3", "A6 INVOICE", "A7 invoice rows", "A8 I10", "INV-6"]
contracts: [com.softwater.customers.api.ConnectionSelectionApi, com.softwater.customers.api.ConnectionQuery, com.softwater.ledger.api.PostingApi, com.softwater.ledger.api.PostingCommand, com.softwater.ledger.api.PostingPair, com.softwater.ledger.api.AccountRef, com.softwater.ledger.api.FixedAccount, com.softwater.platform.api.id.TaskIds, com.softwater.platform.api.event.BackgroundTaskStatusChanged, com.softwater.platform.api.task.TaskRetryHandler, com.softwater.inventory.api.event.InvoiceIssued, com.softwater.platform.api.event.EventPublisher, com.softwater.platform.api.tenant.TenantContext, com.softwater.platform.api.installment.InstallmentType]
schema_files: [schema/inventory/V1__inventory_schema.sql]
subtasks:
  - { id: INV-6.1, summary: "InvoiceCalculator (pure) with invoice-calc.json fixtures, InvoiceCalculatorTest", estimate_days: 1 }
  - { id: INV-6.2, summary: "InstallmentFactory with compat flag and InstallmentFactoryTest", estimate_days: 1 }
  - { id: INV-6.3, summary: "InvoiceService.createFor: stock check, numbering, movements, INVOICE postings, InvoiceIssued", estimate_days: 1 }
  - { id: INV-6.4, summary: "InvoiceRunExecutor, InvoiceTaskRetryHandler, InvoiceController 202, InvoiceRunIT", estimate_days: 1 }
---

## Goal

Inventory issues material to connections as invoices repaid by installments: the pure calculator reproduces v1 maths to the cent, one run creates N invoices with stock deduction, installments and one ledger entry per invoice in a single transaction, and `POST /invoices` runs asynchronously with task status published for notifications. Complaints reuse the same path synchronously (`InvoiceService.createFor`).

## Read first

- `specs/00-ARCHITECTURE.md` s4 (module rules, `publishLocal`), s5 (idempotency, errors)
- `specs/00-DECISIONS.md` D-003 (installment posting owner is billing), D-019 (`TenantContext.runAs`), D-056 (`connectionLending` leg), D-082
- `specs/05-inventory-and-notifications.md` s0.2 (`invoice-installments`), s0.4; A2 R-INV-04, "Invoice" R-INV-14..18, R-INV-37; A4.3 (`InvoiceIssued`, task status paragraph); A6 notation and row INVOICE, Rules paragraph (`postBatch` <= 2,000); A7 rows `POST /invoices`, `GET /invoices`, `GET /invoices/{idOrCode}` (IT-API-INV-27..29); A8 I10; C1 UT-INV-CALC-01..12; C2 IT-INV-INV-01..08; C6 PERF-INV-02; Deviations D-INV-02, D-INV-07, D-INV-09, D-INV-15; Assumptions A-INV-02, A-INV-03; Open questions OQ-1, OQ-2; card INV-6
- `specs/06-contracts.md` s5 (rows `InvoiceIssued`, `BackgroundTaskStatusChanged`), s8
- `schema/inventory/V1__inventory_schema.sql` (`invoice`, `invoice_detail`, `invoice_installment`, `stock_*`, `document_sequence`)
- `contracts/src/main/java/com/softwater/customers/api/ConnectionSelectionApi.java`, `contracts/src/main/java/com/softwater/customers/api/ConnectionQuery.java` (`displayNames`)
- `contracts/src/main/java/com/softwater/ledger/api/PostingApi.java` (`postBatch`), `PostingPair.java` (`Leg.lending/normal`), `AccountRef.java` (`connection`, `connectionLending`)
- `contracts/src/main/java/com/softwater/platform/api/event/BackgroundTaskStatusChanged.java`, `contracts/src/main/java/com/softwater/platform/api/task/TaskRetryHandler.java`, `contracts/src/main/java/com/softwater/platform/api/id/TaskIds.java`, `contracts/src/main/java/com/softwater/inventory/api/event/InvoiceIssued.java`
- `$V1_REPO/src/inventory-service/src/invoice/invoice.service.ts`, `$V1_REPO/src/inventory-service/src/invoice/invoice-producer/invoice-consumer.service.ts`

## Preconditions

- INV-3 and INV-4 DONE: `./gradlew integrationTest --tests '*StockEngineIT' --tests '*GrnIT'` exits 0.
- Fakes `FakeConnectionSelectionApi`, `FakeConnectionQuery` (CUST-2), `FakePostingApi` (TF-2), `FakeEventPublisher` (TF-1) exist; `./gradlew test --tests '*FakeConformanceTest'` exits 0.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-06` provides the real `EventPublisher` and outbox used by integration tests.

## Files to create or modify

Paths: `I/` = `app/src/main/java/com/softwater/inventory/`, `IT/` = `app/src/integrationTest/java/com/softwater/`, `UT/` = `app/src/test/java/com/softwater/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `I/internal/invoice/{InvoiceCalculator,InstallmentFactory,InvoiceService,InvoiceRunExecutor,InvoiceTaskRetryHandler,InvoiceController}.java` | create | invoice creation |
| `UT/inventory/invoice/{InvoiceCalculatorTest,InstallmentFactoryTest}.java` | create | unit tests |
| `app/src/test/resources/inventory/invoice-calc.json` | create | UT-INV-CALC fixtures |
| `IT/inventory/invoice/InvoiceRunIT.java` | create | IT-INV-INV-01..08 |
| `IT/inventory/InventoryApiIT.java` | modify | rows IT-API-INV-27..29 |

## Behaviour

1. R-INV-14 calculator (pure, no I/O): per detail `sub = c x q`; `discount`: `gross += sub - amt`, `discountTotal += amt`; `margin`: `gross += sub + amt`, `marginTotal += amt`; `non`: `gross += sub`; `amountWithoutDiscountsOrMargins += sub`; stored percentage = `amt / sub x 100` when `amt` non-zero (0 when `sub = 0`); `netAmount = documentCharge + serviceCharge + gross`; detail `netAmount` = `sub - amt` / `sub + amt` / `sub`.
2. R-INV-15: per detail `Σ(q) x N <= quantity_on_hand`, else 400 `NOT_ENOUGH_STOCK {stockId}`; duplicate `stockId` -> 400 `DUPLICATE_STOCK` (D-INV-07).
3. R-INV-04 / R-INV-16: connections from `ConnectionSelectionApi.resolve` (ascending `connectionId`, D-INV-15); N consecutive `MIN-` numbers reserved at once, connection i gets `first + i`; one `invoice` per connection with identical amounts, `posted_amount = 0`, `current_installment_number = 0`; detail cost = batch cost at issue; one `-q` movement per detail per invoice (`reference = invoiceCode`, `connection_id`).
4. R-INV-17 installments (`status = SCHEDULE`) in order: `SERVICE_CHARGE` no. 0 if non-zero, `DOCUMENT_CHARGE` no. 0 if non-zero, `DOWN_PAYMENT` no. 0 if non-zero, `INSTALLMENT` 1..n each `round2(gross / n)` HALF_UP. With `compat.v1.invoice-installments=true` `Σ installments = net + downPayment`. `noOfInstallments = 0` accepted (no INSTALLMENT rows, A-INV-03).
5. A6 INVOICE, one entry per invoice, key `invoice:{invoiceId}`, pairs in order: `Leg.lending(CONN_L)` -> `Leg.normal(INV)` amount `amountWithoutDiscountsOrMargins`; if discount: `Leg.normal(DISC)` -> `Leg.lending(CONN_L)`; if margin: `Leg.lending(CONN_L)` -> `Leg.normal(MARG)`; if document charge: -> `DOC`; if service charge: -> `SVC`; `CONN_L` = `AccountRef.connectionLending(connectionId, displayName)` (`ConnectionQuery.displayNames`). Commands go through `PostingApi.postBatch` in chunks of at most 2,000 inside the run transaction; `InvoiceIssued` published per invoice.
6. R-INV-18: the whole run (all invoices, stock, movements, ledger, sequence) is one transaction; any failure leaves everything untouched.
7. `POST /invoices` (`INVOICE_FULL`, `@Idempotent`) returns `202 {taskId}` (`TaskIds.next()`); `InvoiceRunExecutor` runs under `TenantContext.runAs`, publishes `BackgroundTaskStatusChanged(INVOICE)` PROCESSING then SUCCESS or ERROR with `error` via `publishLocal`. `InvoiceTaskRetryHandler.taskType() == INVOICE`.
8. R-INV-37: `InvoiceService.createFor(connections, command, complaint?)` runs synchronously with N = 1 and sets `complaint_id`. `GET /invoices` (newest first, `INVOICE_READ`) and `GET /invoices/{idOrCode}?isCode` with details and installments ordered by number then seq.

## Interfaces

- Endpoints `POST /invoices`, `GET /invoices`, `GET /invoices/{idOrCode}`.
- Events `InvoiceIssued` (outbox), `BackgroundTaskStatusChanged` (local). SPI implemented: `TaskRetryHandler`.
- Tables `invoice`, `invoice_detail`, `invoice_installment`, `stock_*`, `document_sequence`.

## Acceptance criteria

- [ ] `./gradlew test --tests '*InvoiceCalculatorTest' --tests '*InstallmentFactoryTest'` exits 0 (UT-INV-CALC fixtures match to the cent; `A_INV_02_downPaymentOnTopOfNet`; `A_INV_03_zeroInstallments`).
- [ ] `./gradlew integrationTest --tests '*InvoiceRunIT'` exits 0 (insufficient stock leaves stock, movements, invoices, ledger commands and sequence untouched; N=3 consumes `3 x q` with consecutive codes; `compat.v1.invoice-installments=true` yields `Σ installments = net + downPayment`; a run-level failure ends the task in ERROR with message).

## Tests to write

- `InvoiceCalculatorTest` (unit): UT-INV-CALC-01..12 against `invoice-calc.json`.
- `InstallmentFactoryTest` (unit): order a-d, rounding `100/3` -> `33.33` x 3, `A_INV_02_downPaymentOnTopOfNet`, `A_INV_03_zeroInstallments`.
- `InvoiceRunIT`: IT-INV-INV-01..08 (one `PostingCommand` per invoice asserted on `FakePostingApi`, discount/margin pairs, 202 then SUCCESS, ERROR with message, complaint-linked synchronous).
- `InventoryApiIT`: IT-API-INV-27..29. PERF-INV-02 is measured by INV-9.
- `InvoiceRunIT` and `InventoryApiIT` declare `FakeConnectionSelectionApi`, `FakeConnectionQuery` (CUST-2) and `FakePostingApi` (TF-2) as `@Primary` beans in a nested `@TestConfiguration`; the real customers (CUST-6, CUST-8) and ledger implementations are not prerequisites of this task (D-098).

## Out of scope

- `InvoiceBillingApi` (INV-7); installment selection and posting (billing, 04 R9); complaints (INV-8).

## Assumptions and open questions

- A-INV-02 (ASSUMED-DEFAULT, OQ-1): v1 down-payment maths behind `compat.v1.invoice-installments=true`. STOP-AND-ASK: no.
- A-INV-03 (ASSUMED-DEFAULT, OQ-2): `noOfInstallments = 0` valid. STOP-AND-ASK: no.
- OQ-3 (this brief): UT-INV-CALC fixtures are "generated once from v1 (C4)", but the capture (07, EXT-1) is not a prerequisite. Default: hand-compute the 12 cases from R-INV-14/17 and replace them when golden-master data arrives. STOP-AND-ASK: no.

Rule: if an item marked STOP-AND-ASK affects the work, stop and ask the human; never choose silently.

## Rules for the implementer

```
- Do not invent class names, method signatures, table or column names, endpoints, error codes, permissions or events.
  Every symbol you use must exist in contracts/, in schema/*.sql, or in the spec sections listed above. If one is
  missing, stop and write the gap into the Jira comment instead of improvising.
- Do not change contracts/ or schema/ unless this brief lists them under "Files to create or modify".
- Follow specs/00-ARCHITECTURE.md module rules: only call another module through its api package.
- Money is BigDecimal scale 2, never double. Time comes from the injected Clock. IDs and tenant context per 06-contracts.md.
- Write the tests listed here before or together with the code; the task is not done while any acceptance item is red.
- If a source contradicts this brief, the order of authority is: contracts/ and schema/ (compiled and validated) >
  specs/00-DECISIONS.md > specs/06-contracts.md > the module spec > this brief. Report the contradiction, do not pick silently.
- Unverified facts about Spring Boot 4 / Jackson 3 / Modulith 2 are PROVISIONAL until task T0-SPIKE is DONE; do not copy
  version-specific code snippets from specs without checking them against the spike result.
```

## Subtasks

| Id | Summary | Estimate | Acceptance check |
|---|---|---|---|
| INV-6.1 | InvoiceCalculator (pure) with invoice-calc.json fixtures, InvoiceCalculatorTest | 1 d | `./gradlew test --tests '*InvoiceCalculatorTest'` exits 0 |
| INV-6.2 | InstallmentFactory with compat flag and InstallmentFactoryTest | 1 d | `./gradlew test --tests '*InstallmentFactoryTest'` exits 0 |
| INV-6.3 | InvoiceService.createFor: stock check, numbering, movements, INVOICE postings, InvoiceIssued | 1 d | IT-INV-INV-01..05 methods of `InvoiceRunIT` pass |
| INV-6.4 | InvoiceRunExecutor, InvoiceTaskRetryHandler, InvoiceController 202, InvoiceRunIT | 1 d | `./gradlew integrationTest --tests '*InvoiceRunIT'` exits 0 |
