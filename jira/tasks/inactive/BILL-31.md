---
id: BILL-31
summary: Ledger-reading connection facades (connection report, utility bill, balances, agent, doc count)
epic: SW-7
module: billing
tier: 2
sprint: S13
due: 2027-02-12
estimate_days: 3
depends_on: [BILL-01, CUST-2, PI-07, T0-SPIKE-E, TF-1, TF-2, TF-4]
blocks: [BILL-27B]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["2", "8A rows 8-14", "10.2 IT-REP-1..7", "BILL-31"]
contracts: [com.softwater.customers.api.ConnectionQuery, com.softwater.customers.api.ConnectionReportFilter, com.softwater.customers.api.ConnectionReportRow, com.softwater.customers.api.ConnectionDocCounts, com.softwater.customers.api.ReadingQuery, com.softwater.identity.api.GeographyQuery, com.softwater.ledger.api.BalanceQuery, com.softwater.inventory.api.InvoiceBillingApi, com.softwater.platform.api.paging.KeysetPage]
schema_files: [schema/billing/V1__billing_schema.sql]
subtasks:
  - { id: BILL-31.1, summary: "ConnectionReportService: directory with red-bill ids and balance filters", estimate_days: 1 }
  - { id: BILL-31.2, summary: "Connection-balance, lending-balance and utility-bill report", estimate_days: 1 }
  - { id: BILL-31.3, summary: "Balances, agent connection and doc-count GETs; read-only POST registry; ITs", estimate_days: 1 }
---

## Goal

Billing serves the seven v1 ledger-reading connection routes that had no owner (D-078): three connection-report POSTs, the utility-bill report, connection balances, the agent-app connection view and the transaction document count, all read-only, bounded at 20,000 rows and using only the contracts of 06 s4.10.

## Read first

- `specs/00-ARCHITECTURE.md` s5 (read-only POSTs, `readonly-posts.txt`, bounded lists), s9 (DEV-A12, DEV-B16, DEV-B18)
- `specs/00-DECISIONS.md` D-040, D-063, D-078 (ledger-reading routes owned by billing), D-081 (JdbcClient), D-082
- `specs/04-billing.md` s2 (contracts incl. `pageReport`, `documentCounts`, `latestValuesAsOf`, `balancesIncludingLegacy`, `invoiceCount`), s8A rows 8-14 and the path-ownership paragraph, s10.2 `IT-REP-1..7`, Deviations D-BIL-12, card BILL-31
- `specs/06-contracts.md` s4.10 (ledger-reading facades)
- `schema/billing/V1__billing_schema.sql` (`bill`, `bill_run`, `connection_receipt`)
- `contracts/src/main/java/com/softwater/customers/api/ConnectionQuery.java`, `contracts/src/main/java/com/softwater/customers/api/ConnectionReportFilter.java`, `contracts/src/main/java/com/softwater/customers/api/ReadingQuery.java`, `contracts/src/main/java/com/softwater/identity/api/GeographyQuery.java`, `contracts/src/main/java/com/softwater/ledger/api/BalanceQuery.java`, `contracts/src/main/java/com/softwater/inventory/api/InvoiceBillingApi.java`
- `$V1_REPO/src/connection-service/src/connection/connection-report/connection-report.controller.ts` (lines 73-105), `$V1_REPO/src/connection-service/src/connection/connection-report/connection-report.service.ts` (lines 44-139, 195-331), `$V1_REPO/src/ledger-service/src/bill/bill-get.service.ts` (lines 78-120), `$V1_REPO/src/ledger-service/src/bill/bill-report/bill-report.controller.ts` (lines 28-44), `$V1_REPO/src/ledger-service/src/bill/bill-report/bill-report.service.ts` (lines 73-140), `$V1_REPO/src/connection-service/src/connection/connection.controller.ts` (lines 125-149, 219-225), `$V1_REPO/src/connection-service/src/connection/connection.service.ts` (lines 141-167, 896-910)

## Preconditions

- BILL-01 DONE; PI-07 DONE (`readonly-posts.txt`, `ReadOnlyPostNoWriteIT`, `IdempotencyCoverageTest`).
- Fakes `FakeConnectionQuery`, `FakeReadingQuery` (CUST-2), `FakeBalanceQuery` (TF-2), `FakeInvoiceBillingApi` (TF-4), `FakeGeographyQuery` (TF-1).
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `T0-SPIKE-E` provides `QueryCountAssert` (app/src/testFixtures/java/com/softwater/testsupport/QueryCountAssert.java).

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/report/ConnectionReportController.java`, `B/report/ConnectionReportService.java` | create | three `POST /connection-report/*` |
| `B/report/BillReportService.java` + controller method | create | `POST /bill-report/utility-bill` |
| `B/report/ConnectionBalanceController.java` | create | `GET /connections/{id}/balances` |
| `B/report/AgentConnectionController.java` | create | `GET /connections/agent/{id}` |
| `B/report/DocCountController.java` | create | `GET /connections/{id}/transaction-doc-count` |
| `app/src/test/resources/readonly-posts.txt` | modify | append the four POST paths |
| `app/src/test/java/com/softwater/billing/report/ConnectionReportServiceTest.java` | create | unit |
| `app/src/integrationTest/java/com/softwater/billing/report/{ConnectionReportIT,BillReportIT,DocCountIT,ConnectionBalanceIT,AgentConnectionIT,BillingZoneOpenCountApiIT}.java` | create | `IT-REP-1..7`, `IT-API-BILL-ZONES-1` |

## Behaviour

1. `POST /connection-report/connection-directory` (`CONNECTION_READ`, read-only): `redBillIssued` 1..3 computes connection ids from own `bill` rows (runs by operation year/month desc, last `redBillIssued` distinct months, red bills `is_old = false`, count >= `redBillIssued`); empty id list answers `[]`; rows from `ConnectionQuery.pageReport` (`onlyConnectionIds`, keyset pages of 2,000, at most 20,000 rows else 400 `VALIDATION_ERROR`); address via `GeographyQuery.postOffices/areas/states/streets`; `contactNumber` = `mobileNumber1`, else 2, else 3; with `sortBy=accountBalance`, truthy `greaterThanAccountBalance` or `fields` containing `accountBalance`: keep only codes present in `BalanceQuery.balances(orgId, GENERAL, codes, Stream.NORMAL, today)`, sort ascending, keep balance >= `greaterThanAccountBalance`, re-sort by premises/account number when asked.
2. `POST /connection-report/connection-balance` (`CONNECTION_READ`, read-only): `pageReport` (cap 20,000) + `ReadingQuery.latestValuesAsOf(orgId, ids, body.date)` only when `fields` has `latestMeterReading` (default 0) + `BalanceQuery.balancesIncludingLegacy(orgId, codes, body.date)` only when `sortBy=accountBalance` or `fields` has `accountBalance` (missing 0; `isOld` = `legacy`); `accountBalance` sorts descending; response `ConnectionBalanceModel{id, accountNumber, premisesNumber, latestMeterReading, accountBalance, isOld, customerName}`.
3. `POST /connection-report/connection-lending-balance` (`CONNECTION_READ`, read-only): as item 2 with `BalanceQuery.balances(orgId, GENERAL, codes, Stream.LENDING, body.date)`; zero balances removed.
4. `POST /bill-report/utility-bill?page&pageSize` (`BILL_READ`, read-only): own `bill` filtered by `operation_year`, `operation_month`, `status in billStatus`, `is_old = false`, `run_id in billTaskId`, `is_red_bill` only when exactly one of `red`/`normal`, `connection_id in` the `pageReport` ids of the geography/tariff filters (at most 20,000); sort `consumption`/`premises_number`/`connection_id` ascending; `{count, data[]}` with only `customerName, billCode, status, readDate, connectionId, type, consumption, consumptionCharge, fixedRental, totalMonthlyBill, totalPenalty, totalLending, total` (D-BIL-12).
5. `GET /connections/{id}/balances` (`CONNECTION_READ`): `{normalBalance, lendingBalance}` from `BalanceQuery.connectionBalance`; unknown (`ConnectionQuery.exists` false): 404 `NOT_FOUND`.
6. `GET /connections/agent/{id}` (`CONNECTION_READ`): details via `getDetails`, addresses via `GeographyQuery`, `runningBalance` = `outstandingLegacyCompat` balance, omitted when no ledger line; unknown: 404.
7. `GET /connections/{id}/transaction-doc-count` (`CONNECTION_READ`): seven counts from `ConnectionQuery.documentCounts`, `InvoiceBillingApi.invoiceCount` and own `connection_receipt` count; unknown: 404.
8. SQL via `JdbcClient`; no handler writes a row.
- Facade (spec 04 s8A): `GET /billing-zones/with-open-bill-count` (`META_READ`) returns `[{id, name, description, openBillCount}]` for every zone of `GeographyQuery.allBillingZones(orgId)`, with `openBillCount` from ONE grouped query over `billing.bill` where `status = 'OPEN'` and `not is_old` (index `ix_bill_zone_open`); zones without open bills report 0 (v1 `$V1_REPO/src/org-meta-service/src/billing-zone/billing-zone.service.ts` lines 33-47 called the ledger proxy once per zone).

## Interfaces

- Endpoints of items 1-7 under `/v1/orgs/{orgId}`; tables `bill`, `bill_run`, `connection_receipt` (read only).

## Acceptance criteria

- [ ] `./gradlew test integrationTest --tests '*ConnectionReport*' --tests '*BillReport*' --tests '*DocCount*' --tests '*ConnectionBalance*' --tests '*AgentConnection*'` exits 0 with tests tagged `IT-REP-1`..`IT-REP-7` and the facade rows of `IT-SEC-BILL-nn`.
- [ ] `./gradlew integrationTest --tests '*ReadOnlyPostNoWriteIT'` exits 0 for the four POST paths.
- [ ] `./gradlew test --tests '*IdempotencyCoverageTest'` exits 0.
- [ ] `./gradlew integrationTest --tests '*BillingZoneOpenCountApiIT'` exits 0 (`IT-API-BILL-ZONES-1`).

## Tests to write

- `ConnectionReportServiceTest` (unit, fakes): red-bill id computation, balance filter, contact fallback.
- `ConnectionReportIT`: `IT-REP-1`, `IT-REP-2`, `IT-REP-3`, `IT-REP-4`, `IT-REP-6` (21,000 rows 400).
- `BillReportIT`: `IT-REP-5` (filters, paging, documented fields only).
- `DocCountIT`, `ConnectionBalanceIT`, `AgentConnectionIT`: `IT-REP-7` (incl. 404, `runningBalance` omitted).
- `IT-API-BILL-ZONES-1` (`BillingZoneOpenCountApiIT`): three zones with 0, 2 and 5 open bills plus one closed and one `is_old` bill; exactly one SQL statement against `billing.bill` (`QueryCountAssert`).
- The integration tests of this task declare `FakeConnectionQuery` (CUST-2), `FakeReadingQuery` (CUST-2), `FakeGeographyQuery` (TF-1), `FakeBalanceQuery` (TF-2), `FakeInvoiceBillingApi` (TF-4) as `@Primary` beans in a nested `@TestConfiguration` and script or assert them there; the real implementations (CUST-6, CUST-7, INV-7, LG-5, PI-15) are not prerequisites of this task, so the tests behave the same before and after those tasks merge (D-098).

## Out of scope

- `GET /connections/{id}` (customers); connection CRUD.

## Assumptions and open questions

- A-BIL-32 (DEFAULT-NEEDS-HUMAN; product, ops, front-end): 20,000 cap, `CONNECTION_READ`/`BILL_READ`, contact fallback, `/connections/{id}/balances` replacing `withLendingAndNormalBalance`, utility-bill fields only. Implement the defaults; not STOP-AND-ASK.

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
| BILL-31.1 | ConnectionReportService: directory with red-bill ids and balance filters | 1 d | `./gradlew test --tests '*ConnectionReportServiceTest'` exits 0 |
| BILL-31.2 | Connection-balance, lending-balance and utility-bill report | 1 d | `./gradlew integrationTest --tests '*ConnectionReportIT' --tests '*BillReportIT'` exits 0 |
| BILL-31.3 | Balances, agent connection and doc-count GETs; read-only POST registry; ITs | 1 d | `./gradlew integrationTest --tests '*ReadOnlyPostNoWriteIT' --tests '*DocCountIT' --tests '*ConnectionBalanceIT' --tests '*AgentConnectionIT'` exits 0 |

Zero overlap: each subtask starts after the one above passes its acceptance check.
