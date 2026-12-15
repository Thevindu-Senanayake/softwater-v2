---
id: INV-7
summary: InvoiceBillingApi implementation, invoice count and add-to-bill endpoint
epic: SW-6
module: inventory
tier: 2
sprint: S10
due: 2027-01-21
estimate_days: 3
depends_on: [INV-6, TF-1, TF-4]
blocks: [BILL-27A, INV-9]
labels: [v2-rewrite, inventory]
spec: specs/05-inventory-and-notifications.md
spec_sections: ["A2 R-INV-19, R-INV-21, R-INV-23, R-INV-24", "A4.1", "A7 add-to-bill row", "A8 I11", "INV-7"]
contracts: [com.softwater.inventory.api.InvoiceBillingApi, com.softwater.platform.api.installment.InstallmentSource, com.softwater.platform.api.installment.InstallmentLine, com.softwater.platform.api.installment.PostedInstallment, com.softwater.platform.api.installment.InstallmentKind, com.softwater.platform.api.installment.PostedStatus, com.softwater.platform.api.installment.InstallmentType, com.softwater.platform.api.money.Money, com.softwater.platform.api.error.ErrorCode]
schema_files: [schema/inventory/V1__inventory_schema.sql]
subtasks:
  - { id: INV-7.1, summary: "InstallmentRepository and loadScheduled mapping (<= 3 statements), InvoiceBillingMapperTest", estimate_days: 1 }
  - { id: INV-7.2, summary: "markPosted and unpostByBills with MANDATORY propagation, batched updates", estimate_days: 1 }
  - { id: INV-7.3, summary: "totalPendingAmount, addInstallmentToBill, invoiceCount, endpoint, ArchUnit rule", estimate_days: 1 }
---

## Goal

Billing reads and updates invoice installments only through `inventory.api.InvoiceBillingApi`: inventory exposes data and state changes (load, mark posted, unpost on run cancel, pending amount, manual add-to-bill, invoice count) and contains no selection logic and no ledger code (D-003).

## Read first

- `specs/00-ARCHITECTURE.md` s4 (module rules), s5 (errors, idempotency)
- `specs/00-DECISIONS.md` D-003 (installment posting owner), D-063 (`bill_run_id`), D-078 (`invoiceCount`), D-079
- `specs/05-inventory-and-notifications.md` A2 "Installment data at bill time" R-INV-19..24; A4.1 (whole table); A7 row `POST /invoice-installments/{id}/add-to-bill` (IT-API-INV-30); A8 I11; C1 UT-INV-LOAD-01..06; C2 IT-INV-BILL-01..05, IT-INV-BILL-UNPOST-1..2, IT-INV-INSTB-9; C6 PERF-INV-03; Deviations D-INV-13, D-INV-16; card INV-7
- `specs/06-contracts.md` s4 (flows crossing modules), s10 (fakes)
- `schema/inventory/V1__inventory_schema.sql` (`invoice`, `invoice_installment`: `bill_id`, `bill_run_id`, `add_to_bill`, `seq`)
- `contracts/src/main/java/com/softwater/inventory/api/InvoiceBillingApi.java`, `contracts/src/main/java/com/softwater/platform/api/installment/InstallmentSource.java`, `InstallmentLine.java`, `PostedInstallment.java`
- `$V1_REPO/src/inventory-service/src/invoice/invoice-bill.service.ts`, `$V1_REPO/src/libs/common/src/services/super-installment.service.ts`, `$V1_REPO/src/inventory-service/src/invoice/invoice.service.ts` (line 67), `$V1_REPO/src/inventory-service/src/common/schema/invoice.entity.ts` (line 21)

## Preconditions

- INV-6 DONE: `./gradlew integrationTest --tests '*InvoiceRunIT'` exits 0.
- TF-4 DONE: `FakeInvoiceBillingApi` exists; `./gradlew test --tests '*FakeConformanceTest'` exits 0.

## Files to create or modify

Paths: `I/` = `app/src/main/java/com/softwater/inventory/`, `IT/` = `app/src/integrationTest/java/com/softwater/`, `UT/` = `app/src/test/java/com/softwater/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `I/internal/invoice/{InvoiceBillingService,InstallmentRepository,InvoiceInstallmentController}.java` | create | `InvoiceBillingApi` implementation, add-to-bill endpoint |
| `IT/inventory/invoice/InvoiceBillingApiIT.java` | create | integration tests |
| `UT/inventory/invoice/InvoiceBillingMapperTest.java` | create | UT-INV-LOAD-01..06 |
| `app/src/test/java/com/softwater/architecture/ArchitectureTests.java` | modify | rule `invoiceBillingHasNoLedger` |
| `IT/inventory/InventoryApiIT.java` | modify | row IT-API-INV-30 |
| `app/src/testFixtures/java/com/softwater/inventory/testfixtures/FakeInvoiceBillingApi.java` | modify only when the contract changes | owner TF-4, kept in sync in the same pull request |
| `IT/inventory/invoice/InvoiceTotalLendingApiIT.java` | create | `IT-API-INV-36` |

## Behaviour

1. `loadScheduled(orgId, connectionIds)`: invoices with `posted_amount < net_amount`, `deleted_at is null`, `connection_id` in the list, ordered `created_at, id`; empty or null list -> empty (D-INV-13); more than 2,000 ids -> `IllegalArgumentException("chunk too large")`; each invoice -> `InstallmentSource(kind=MATERIAL_ISSUE, parentId, parentCode=invoice_code, connectionId, netAmount, postedAmount, parentStatus=null, parentAdjustmentAmount=Money.ZERO, installments)`; installments of all statuses as `InstallmentLine(id, number, type, amount, status, addToBill=coalesce(add_to_bill,false))` ordered `installment_number, seq`; at most 3 SQL statements.
2. `markPosted(orgId, runId, postedAt, installments)` (`@Transactional(propagation = MANDATORY)`): `status=POSTED`, `posted_at`, `bill_id` (nullable), `bill_run_id=runId`, `updated_at`; per invoice `posted_amount += Σ amount`; batched updates. Missing or non-SCHEDULE installment -> 409 `INSTALLMENT_NOT_SCHEDULED`, nothing changed.
3. `unpostByBills(orgId, billIds)` (MANDATORY): POSTED installments with `bill_id` in the list return to `SCHEDULE`, `posted_at`, `bill_id`, `bill_run_id` null, `reposted_at` unchanged; `posted_amount -= Σ` never below 0; empty collection no-op; max 2,000 ids.
4. R-INV-24 `totalPendingAmount(orgId, connectionId, maintenance)`: Σ amount with `status != POSTED`; `true` only invoices with `complaint_id`, `false` only without, `null` both.
5. R-INV-23 `addInstallmentToBill` and `POST /invoice-installments/{id}/add-to-bill` (`INVOICE_FULL`, `@Idempotent`, 204): not SCHEDULE -> 409 `INSTALLMENT_NOT_SCHEDULED`; `add_to_bill` already true -> 409 `INSTALLMENT_ALREADY_ADDED`; unknown -> 404 `NOT_FOUND`; else `add_to_bill=true`, `add_to_bill_by`, `add_to_bill_at`.
6. `invoiceCount(orgId, connectionId)` = `select count(*) from invoice where org_id=? and connection_id=? and deleted_at is null` (no status filter).
7. `inventory.internal.invoice.InvoiceBillingService` imports no `PostingApi` and has no selection code (ArchUnit `invoiceBillingHasNoLedger`).
- Coverage endpoint (spec 05 A7): `GET /connections/{connectionId}/invoices/total-lending?maintenance=true|false` (`INVOICE_READ`) returns `{amount}` = `InvoiceBillingApi.totalPendingAmount(orgId, connectionId, maintenance)`; 400 `VALIDATION_ERROR` when `maintenance` is missing (v1 `GET invoice-installment/total-lending/:connectionId?isMaintenance`, `$V1_REPO/src/inventory-service/src/invoice-installment/invoice-installment.service.ts` lines 20-34).

## Interfaces

- Contract implemented: `com.softwater.inventory.api.InvoiceBillingApi` (six methods).
- Endpoint `POST /invoice-installments/{id}/add-to-bill`. Tables `invoice`, `invoice_installment`. No events.

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*InvoiceBillingApiIT'` exits 0 (`loadScheduled` for 2,000 connections issues <= 3 statements; `markPosted` sets `bill_run_id=runId` and increments `posted_amount`; `unpostByBills` restores SCHEDULE and decrements `posted_amount`; non-SCHEDULE installment -> 409 `INSTALLMENT_NOT_SCHEDULED` and no change; `addInstallmentToBill` twice -> 409 `INSTALLMENT_ALREADY_ADDED`; `invoiceCount` counts every status and ignores soft-deleted invoices, IT-INV-INSTB-9).
- [ ] `./gradlew test --tests '*InvoiceBillingMapperTest' --tests '*ArchitectureTests' --tests '*FakeConformanceTest'` exits 0.
- [ ] `./gradlew integrationTest --tests '*InvoiceTotalLendingApiIT'` exits 0 (`IT-API-INV-36`).

## Tests to write

- `InvoiceBillingMapperTest` (unit): UT-INV-LOAD-01..06.
- `InvoiceBillingApiIT`: IT-INV-BILL-01..05, IT-INV-BILL-UNPOST-1..2, IT-INV-INSTB-9, PERF-INV-03 statement-count part.
- `InventoryApiIT`: IT-API-INV-30.
- `IT-API-INV-36` (`InvoiceTotalLendingApiIT`): maintenance and non-maintenance invoices are summed separately; POSTED installments are excluded; missing `maintenance` gives 400.

## Out of scope

- `InstallmentSelector` and bill posting (billing 04 R9); invoice creation (INV-6).

## Assumptions and open questions

- OQ-1 (this brief): A4.1 lists `NOT_FOUND` for `addInstallmentToBill` while R-INV-23 names only the two 409 codes. Default: unknown id -> 404 `NOT_FOUND` (A7 row). STOP-AND-ASK: no.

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
| INV-7.1 | InstallmentRepository and loadScheduled mapping (<= 3 statements), InvoiceBillingMapperTest | 1 d | `./gradlew test --tests '*InvoiceBillingMapperTest'` exits 0 and IT-INV-BILL-01 passes |
| INV-7.2 | markPosted and unpostByBills with MANDATORY propagation, batched updates | 1 d | IT-INV-BILL-02..04 and IT-INV-BILL-UNPOST-1..2 pass |
| INV-7.3 | totalPendingAmount, addInstallmentToBill, invoiceCount, endpoint, ArchUnit rule | 1 d | `./gradlew integrationTest --tests '*InvoiceBillingApiIT'` and `./gradlew test --tests '*ArchitectureTests'` exit 0 |
