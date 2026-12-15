---
id: TF-4
summary: Inventory contract fakes FakeInvoiceBillingApi and FakeGrnSummaryApi in testFixtures
epic: SW-6
module: testing
tier: 1
sprint: S3
due: 2026-12-04
estimate_days: 1
depends_on: [TF-1]
blocks: [BILL-08, BILL-10, BILL-24, BILL-25, BILL-31, INV-4, INV-7]
labels: [v2-rewrite, inventory, testing, fakes]
spec: specs/05-inventory-and-notifications.md
spec_sections: ["0.3", "A4.1", "A4.2", "TF-4"]
contracts: [com.softwater.inventory.api.InvoiceBillingApi, com.softwater.inventory.api.GrnSummaryApi, com.softwater.platform.api.installment.InstallmentSource, com.softwater.platform.api.installment.InstallmentLine, com.softwater.platform.api.installment.PostedInstallment, com.softwater.platform.api.money.Money]
schema_files: []
---

## Goal

The two inventory contract interfaces have one in-memory fake each in the shared `testFixtures` source set, so billing (BILL-08, BILL-10, BILL-24, BILL-25, BILL-31) and inventory (INV-4, INV-7) can test against `InvoiceBillingApi` and `GrnSummaryApi` before or beside the real implementation. TF-4 is the only owner of these two fakes (D-079, `specs/fakes.csv`).

## Read first

- `specs/00-ARCHITECTURE.md` s4 (module rules), s9 DEV-B02 (`testFixtures` source set)
- `specs/00-DECISIONS.md` D-079 (fakes: one package, one owner), D-078 (`invoiceCount`)
- `specs/05-inventory-and-notifications.md` s0.3 (PROVIDES sentence), A4.1 (`InvoiceBillingApi` table incl. the 2,000-id bound), A4.2 (`GrnSummaryApi`, 500-id bound), card "TF-4 Inventory contract fakes"
- `specs/06-contracts.md` s10 (fakes table, package rule, Rule P, `FakeConformanceTest`)
- `specs/fakes.csv` (rows with `owner_task` TF-4)
- `contracts/src/main/java/com/softwater/inventory/api/InvoiceBillingApi.java`, `contracts/src/main/java/com/softwater/inventory/api/GrnSummaryApi.java` (nested records `GrnSummary`, `GrnLine`)
- `contracts/src/main/java/com/softwater/platform/api/installment/InstallmentSource.java`, `InstallmentLine.java`, `PostedInstallment.java`; `contracts/src/main/java/com/softwater/platform/api/money/Money.java`

## Preconditions

- TF-1 DONE: `./gradlew test --tests '*FakeConformanceTest'` exits 0 (the conformance test exists).
- `bash contracts/compile.sh` exits 0.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/testFixtures/java/com/softwater/inventory/testfixtures/FakeInvoiceBillingApi.java` | create | fake of `InvoiceBillingApi` (all six methods) |
| `app/src/testFixtures/java/com/softwater/inventory/testfixtures/FakeGrnSummaryApi.java` | create | fake of `GrnSummaryApi` |
| `app/src/test/java/com/softwater/inventory/testfixtures/InventoryFakesTest.java` | create | unit test of both fakes |

## Behaviour

1. Both fakes are in-memory, live in package `com.softwater.inventory.testfixtures` (D-079), implement every method of their interface and never copy or re-declare a contract type.
2. `FakeInvoiceBillingApi` serves scripted `loadScheduled` results and scripted `invoiceCount` values; it records every `markPosted` call (orgId, runId, postedAt, installments) and every `unpostByBills` call (orgId, billIds) in call order and exposes them for assertions.
3. `FakeInvoiceBillingApi.loadScheduled` and `unpostByBills` with more than 2,000 ids throw `IllegalArgumentException("chunk too large")` (A4.1, C-6).
4. `FakeGrnSummaryApi.summaries` returns scripted `GrnSummary` values; more than 500 ids throws `IllegalArgumentException("chunk too large")` (A4.2).
5. `totalPendingAmount` and `addInstallmentToBill` are implemented with scripted returns and call recording (behaviour 1).

## Interfaces

- `com.softwater.inventory.api.InvoiceBillingApi`: `loadScheduled`, `markPosted`, `unpostByBills`, `totalPendingAmount`, `addInstallmentToBill`, `invoiceCount` (file `contracts/src/main/java/com/softwater/inventory/api/InvoiceBillingApi.java`).
- `com.softwater.inventory.api.GrnSummaryApi.summaries(UUID, Set<String>, boolean)` (file `contracts/src/main/java/com/softwater/inventory/api/GrnSummaryApi.java`).
- No table, endpoint or event.

## Acceptance criteria

- [ ] `./gradlew test --tests '*FakeConformanceTest'` exits 0 for the inventory package (both fakes implement every method of their interface and appear in `specs/fakes.csv`).
- [ ] `./gradlew test --tests '*InventoryFakesTest'` exits 0 (recorded `markPosted`/`unpostByBills` calls, scripted `invoiceCount`, `chunk too large` on 2,001 / 501 ids).

## Tests to write

- `InventoryFakesTest` (unit): `markPosted` and `unpostByBills` calls are recorded with their arguments in order; a scripted `invoiceCount` value is returned for its connection; `loadScheduled` with 2,001 ids throws `IllegalArgumentException` with message `chunk too large`; `summaries` with 501 ids throws the same.
- `FakeConformanceTest` (TF-1) covers completeness and package of both fakes.

## Out of scope

- The real implementations: `GrnSummaryService` (INV-4) and `InvoiceBillingService` (INV-7); those tasks keep the fakes in sync in the same pull request.
- Ledger fakes (TF-2), customers fakes (CUST-2), platform and identity fakes (TF-1).

## Assumptions and open questions

- OQ-1 (this brief): values for unscripted calls are not fixed by the card. Default: empty list for `loadScheduled`/`summaries`, `0` for `invoiceCount`, `Money.ZERO` for `totalPendingAmount`. STOP-AND-ASK: no.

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

None: the estimate is 1 d (below the 2-day threshold).
