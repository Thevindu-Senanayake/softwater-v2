---
id: BILL-23
summary: Bill list, open-bill, by-zone, print and month-wise read APIs shape-compatible with v1
epic: SW-7
module: billing
tier: 1
sprint: S7
due: 2026-12-31
estimate_days: 3
depends_on: [BILL-01, BILL-06, CUST-2, PI-07, TF-1, TF-2]
blocks: [BILL-26, BILL-27A, BILL-27B, BILL-28, TM-09]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["8", "BILL-23"]
contracts: [com.softwater.customers.api.ConnectionQuery, com.softwater.customers.api.ReadingQuery, com.softwater.customers.api.ReadingView, com.softwater.identity.api.BillPrintQuery, com.softwater.identity.api.UserApi, com.softwater.platform.api.paging.PageRequest, com.softwater.platform.api.paging.PageResponse, com.softwater.platform.api.paging.KeysetPage]
schema_files: [schema/billing/V1__billing_schema.sql]
subtasks:
  - { id: BILL-23.1, summary: "BillController and BillQueryService: list, open bill, by-billing-zones", estimate_days: 1 }
  - { id: BILL-23.2, summary: "BillPrintService and BillPrintDataModel with population rules", estimate_days: 1 }
  - { id: BILL-23.3, summary: "BillMonthWiseService (month-wise endpoints)", estimate_days: 1 }
---

## Goal

The bill read APIs of v1 exist in v2 with the same response shapes: paged bill list with derived amounts, latest open bill, keyset OPEN bills by zone, bulk and single print data (`BillPrintDataModel` exactly as v1) and month-wise insight, all with bulk fetches instead of per-row calls.

## Read first

- `specs/00-ARCHITECTURE.md` s5 (paging, read-only POSTs and `readonly-posts.txt`), s9 (DEV-A01)
- `specs/00-DECISIONS.md` D-017 (pagination), D-027 (bounded deviations), D-063 (`billTaskId` = `bill_run.id`), D-081, D-082
- `specs/04-billing.md` s8 (table and population rules), s4.3 R10 (`balanceAmountAt`), s10.2 I13, s12 (print target), card BILL-23
- `schema/billing/V1__billing_schema.sql` (`bill`, `bill_run`)
- `contracts/src/main/java/com/softwater/customers/api/ConnectionQuery.java` (`getDetails`), `contracts/src/main/java/com/softwater/customers/api/ReadingQuery.java` (`latestByConnection`, `byReferenceIds`), `contracts/src/main/java/com/softwater/identity/api/BillPrintQuery.java`, `contracts/src/main/java/com/softwater/identity/api/UserApi.java`
- `$V1_REPO/src/ledger-service/src/bill/bill-get.service.ts` (lines 372-560), `$V1_REPO/src/ledger-service/src/bill/bill.service.ts` (lines 1235-1247), `$V1_REPO/src/ledger-service/src/bill/bill.repo.ts`, `$V1_REPO/src/ledger-service/src/bill/bill-month-wise.service.ts`, `$V1_REPO/src/ledger-service/src/common/model/bill-print.model.ts`

## Preconditions

- BILL-01 and BILL-06 DONE (`Bill` with R10 methods); fakes `FakeConnectionQuery`, `FakeReadingQuery` (CUST-2), `FakeBillPrintQuery`, `FakeUserApi` (TF-1).
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-07` provides `@Idempotent` and `IdempotencyCoverageTest`.

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/bill/BillController.java` | create | endpoints below |
| `B/bill/BillQueryService.java` | create | list, open bill, by zone |
| `B/bill/BillPrintService.java`, `B/bill/BillPrintDataModel.java` | create | print |
| `B/bill/BillMonthWiseService.java` | create | month-wise insight |
| `app/src/test/resources/readonly-posts.txt` | modify | `POST /bills/by-billing-zones`, `POST /bills/print`, `POST /bills/print/{billId}` |
| `app/src/test/java/com/softwater/billing/bill/BillPrintServiceTest.java` | create | unit |

## Behaviour

1. `GET /bills?runId&connectionId&status&operationMonth&operationYear&page&pageSize` (`BILL_READ`): `{count,data}`; each item = all bill columns (money strings, readings integers) plus `balanceAmountAt`, `dueAmount`, `totalLendingAmount`, `isLatestClosed` (one `row_number()` query) and `connection` details when `connectionId` is omitted (bulk `ConnectionQuery.getDetails`); order `premises_number desc, created_at desc`; `pageSize > 200`: 400 `VALIDATION_ERROR`.
2. `GET /connections/{connectionId}/bills/open` (`BILL_READ`): newest OPEN, `is_old=false`; none: `204 No Content`.
3. `POST /bills/by-billing-zones` (`BILL_READ`, read-only, not `@Idempotent`) `{billingZoneIds, limit<=1500, cursor?}` answers keyset `{data,nextCursor}` of OPEN bills.
4. `POST /bills/print` (`BILL_READ`, read-only) `BillPrintDto {option PRINT_ALL|PRINT_BY_BILLING_ZONE, billingZones?, lastPrintedBillAccountNumber?, printUntilThisAccountNumber?, runId, operationYear?, operationMonth?, billStatus?, isRedBill?, limit<=1500, cursor?}` answers `{setup, data[], nextCursor}`; `POST /bills/print/{billId}` answers `{setup, data}`; `setup = BillPrintQuery.get(orgId)`.
5. Print ordering `premises_number asc`; range on premises number between the bills of the two account numbers (`from < p <= to`, open ends allowed); `BillPrintDataModel` fields exactly as v1 incl. `CHARGE_FOR_CONSUMPTION_01..09`, `NUMBER_OF_UNIT_CONSUMED_01..09`, `TARIFF_BLOCK_01..09`, `UNIT_RATE_01..09`, `*_1` duplicates, `BANK_SLIP_*`.
6. Population: `SURCHARGES_AND_INTEREST = penalty + redBillPenalty + penaltyOther + redBillOther + reconnect`; `INSTALLMENTS = totalLoan + totalFund`; `TOTAL_RECEIPTS_AMOUNT = totalLendingAmount`; `TOTAL_AMOUNT_DUE_GRAND_TOTAL = dueAmount` 2 dp, `CHARGES_FOR_WATER_CONSUMED`, `MONTHLY_FIXED_RENTAL`, `FIXED_RENTAL_PLUS_CONSUMPTION_TOTAL` only when status != OPEN; OPEN bills take charges from the previous reading's rates; `RENTAL_PREVIOUS_MONTH`, `TOTAL_PREVIOUS_MONTH` from the previous CLOSED bill (`created_at <` run start, other run).
7. Fetch: batches of 1,500 bills, connections in chunks of 2,000 via `getDetails`, readings via `ReadingQuery.latestByConnection(orgId, ids, 3)` and `byReferenceIds(orgId, closedBillCodes)`, previous bills in one `row_number()` query.
8. `GET /bill-month-wise`, `GET /bill-month-wise/{year}/{month}/{runId}` (`BILL_READ`): counts/amounts grouped by operation month with created-by names from `UserApi.displayNames`.

## Interfaces

- Endpoints of s8 except `GET /connections/{id}/next-installments` (BILL-24).
- Tables `bill`, `bill_run` (read only).

## Acceptance criteria

- [ ] `./gradlew test --tests '*BillPrintServiceTest'` exits 0 (I13 parity on golden bills moved to BILL-28, which produces the golden fixtures, D-098).
- [ ] `./gradlew test --tests '*IdempotencyCoverageTest'` exits 0.
- [ ] `E2E-BILL-01` print step and `E2E-BILL-08` are acceptance of BILL-27A (R3-001), not of this task.

## Tests to write

- `BillPrintServiceTest` (unit, fakes): each population rule of item 6, range filter, ordering, and month-wise grouping of item 8 (`BillMonthWiseService`).

## Out of scope

- Print layout storage (identity); next-installments (BILL-24); dashboard (BILL-26).

## Assumptions and open questions

- A-BIL-29: `GET /connections/{id}/bills/open` answers 204 when none. Not STOP-AND-ASK.
- Resolved (D-098): I13 `PrintParityIT` (50 golden bills) is created and run by BILL-28, which produces the golden fixtures; `PrintPerformanceIT` (p95) is BILL-29's. Neither is acceptance of this task. STOP-AND-ASK: no.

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
| BILL-23.1 | BillController and BillQueryService: list, open bill, by-billing-zones | 1 d | `./gradlew test --tests '*IdempotencyCoverageTest'` exits 0 and list cases of `BillPrintServiceTest` pass |
| BILL-23.2 | BillPrintService and BillPrintDataModel with population rules | 1 d | `./gradlew test --tests '*BillPrintServiceTest'` exits 0 |
| BILL-23.3 | BillMonthWiseService (month-wise endpoints) | 1 d | `./gradlew test --tests '*BillPrintServiceTest'` exits 0 including its month-wise grouping cases |

Zero overlap: each subtask starts after the one above passes its acceptance check.
