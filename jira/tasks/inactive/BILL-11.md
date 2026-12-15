---
id: BILL-11
summary: Meter-reading use cases that close or reopen the bill and post consumption and rental
epic: SW-7
module: billing
tier: 1
sprint: S7
due: 2026-12-31
estimate_days: 2
depends_on: [BILL-01, BILL-02, CUST-2, PI-06, PI-07, TF-1, TF-2]
blocks: [BILL-27A, NOT-6]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["6", "BILL-11"]
contracts: [com.softwater.customers.api.MeterReadingApi, com.softwater.customers.api.ReadingStatus, com.softwater.customers.api.ConnectionDetail, com.softwater.ledger.api.PostingApi, com.softwater.ledger.api.PostingCommand, com.softwater.ledger.api.PostingLine, com.softwater.ledger.api.FixedAccount, com.softwater.identity.api.OrgQuery, com.softwater.billing.api.event.BillClosed, com.softwater.billing.api.event.MeterReadingBilled]
schema_files: [schema/billing/V1__billing_schema.sql]
subtasks:
  - { id: BILL-11.1, summary: "RecordReadingUseCase, batch use case, controller, mapper, unit tests", estimate_days: 1 }
  - { id: BILL-11.2, summary: "ReverseReadingUseCase and ReadingUseCasesIT (I10)", estimate_days: 1 }
---

## Goal

Billing serves the three meter-reading endpoints: recording a reading closes the connection's OPEN bill, stores reading charges on it and posts consumption and fixed rental; the mobile batch does the same per item and ignores items without an OPEN bill; reversal reopens the latest CLOSED bill and posts explicit reversing lines (D-002, D-055).

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 6 (`publish` vs `publishLocal`), s5 (readings are int, idempotency)
- `specs/00-DECISIONS.md` D-002 (reading flow), D-015 (int readings), D-053 (batch cap 200), D-055 (reversal lines), D-082
- `specs/04-billing.md` s6 (all), s10.1b `PC-READ-1`, `PC-READ-2`, s10.2 I10, card BILL-11
- `specs/06-contracts.md` s4.3 (meter reading flow), s5 (rows `BillClosed`, `MeterReadingBilled`)
- `schema/billing/V1__billing_schema.sql` (`bill` reading columns, `ux_bill_one_open`)
- `contracts/src/main/java/com/softwater/customers/api/MeterReadingApi.java` (`record`, `reverse`, `RecordReadingCommand`), `contracts/src/main/java/com/softwater/customers/api/ReadingStatus.java`
- `contracts/src/main/java/com/softwater/billing/api/event/BillClosed.java`, `contracts/src/main/java/com/softwater/billing/api/event/MeterReadingBilled.java`
- `contracts/src/main/java/com/softwater/identity/api/OrgQuery.java`
- `$V1_REPO/src/connection-service/src/meter-reading/meter-reading.service.ts` (lines 140-262 reverse, 303-313, 330-440 create), `$V1_REPO/src/connection-service/src/meter-reading/meter-reading.controller.ts` (lines 38-40)

## Preconditions

- BILL-01, BILL-02 DONE; fakes `FakeMeterReadingApi`, `FakeConnectionQuery` (CUST-2), `FakePostingApi` (TF-2), `FakeOrgQuery`, `FakeEventPublisher` (TF-1).
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-06` provides the real `EventPublisher` and outbox used by integration tests; `PI-07` provides `@Idempotent` and `IdempotencyCoverageTest`.

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/reading/MeterReadingController.java` | create | three endpoints of s6 |
| `B/reading/RecordReadingUseCase.java` | create | single reading |
| `B/reading/RecordReadingBatchUseCase.java` | create | mobile batch |
| `B/reading/ReverseReadingUseCase.java` | create | reversal |
| `B/reading/MeterReadingBilledMapper.java` | create | event fields |
| `app/src/test/java/com/softwater/billing/reading/RecordReadingUseCaseTest.java` | create | unit, `PC-READ-1/2` |
| `app/src/integrationTest/java/com/softwater/billing/reading/ReadingUseCasesIT.java` | create | I10 |

## Behaviour

1. `POST /meter-readings` (`CONNECTION_FULL`, idempotent) `{connectionId, value:int, isEstimated, readingDate?}` answers `201 {readingId, billCode?, consumption, consumptionCharge, fixedRental}`.
2. One transaction: lock the OPEN non-old bill (`select ... for update`). No OPEN bill and the connection has any bill: 400 `NO_OPEN_BILL`. Never billed: continue with empty reference `""`.
3. `MeterReadingApi.record(new RecordReadingCommand(orgId, connectionId, Ids.newId() (batch: the client id), value, estimated, ReadingStatus.READ, billCode or "", false, actor))`; customers errors `NOT_FOUND`, `METER_NOT_ACTIVE`, `NO_PREVIOUS_METER_READING_FOUND`, `INVALID_READING_DIFFERENCE` propagate; `alreadyExisted=true` skips the item with no effects.
4. With a bill: `status=CLOSED`, `currentReading=value`, `previousReading`, `currentReadingAt=BusinessClock.now()`, `previousReadingAt`, `consumption`, `consumptionCharge=rates.consumptionCharge()`, `currentReadingFixedCharge=rates.fixedRental()`.
5. One `PostingCommand(orgId, GENERAL, "READING:"+readingId, null, actor, "METER_READING", billCode, pairs)`: Dr connection NORMAL / Cr `FixedAccount.INCOME_CONSUMPTION` remark `Consumption charges`; Dr connection NORMAL / Cr `FixedAccount.INCOME_FIXED_RENTAL` remark `Fixed Rental`; `referenceId = billCode` or `""`; `withPeriod(bill.operationYear, bill.operationMonth)` when a bill exists; `PostedEntry.empty()` accepted.
6. With a bill: `publish(BillClosed)` and `publishLocal(MeterReadingBilled)` with `bfBalance = previousBillDueAmount`, `payments = postedReceiptAmount`, `debit = totalLendingAmount + totalPenalty`, `cfBalance = totalDueBalance = dueAmount`, `billMonth = operationMonth`, contact fields from `ConnectionDetail`, `orgSmsName = OrgQuery.getById(orgId).smsName()`.
7. `POST /meter-readings/batch` (`CONNECTION_FULL`, idempotent): at most 200 items `[{id, connectionId, value, isEstimated, rates?}]`; answers `{count, data:[ids]}` = new + ignored + already-existing ids; an item without OPEN bill is ignored (no error); client `rates` are never stored.
8. `DELETE /meter-readings/{billCode}` (`CONNECTION_FULL`, idempotent) body `{remark?}` answers 204: `MeterReadingApi.reverse(orgId, billCode, remark, actor)`; the bill must be the latest CLOSED bill of its connection, else 409 `BILL_NOT_LATEST`; ONE `PostingApi.post` (key `REVREAD:{readingId}`, `sourceType METER_READING`, `sourceRef billCode`) with Dr `INCOME_CONSUMPTION` / Cr connection NORMAL (`consumptionCharge`) and Dr `INCOME_FIXED_RENTAL` / Cr connection NORMAL (`currentReadingFixedCharge`), `referenceId = "REV/" + billCode`, remarks `Meter Reading Reverse / Consumption charges` and `Meter Reading Reverse / Fixed Rental` (+ ` / <remark>`), lines `.withPeriod(...).asReversal()`; bill back to OPEN, reading fields null, both charges 0.

## Interfaces

- Endpoints `POST /meter-readings`, `POST /meter-readings/batch`, `DELETE /meter-readings/{billCode}` under `/v1/orgs/{orgId}`.
- Table `billing.bill`; events `BillClosed` (outbox), `MeterReadingBilled` (local, PII).

## Acceptance criteria

- [ ] `./gradlew test integrationTest --tests '*RecordReadingUseCaseTest' --tests '*ReadingUseCasesIT'` exits 0 (I10, `PC-READ-1/2`; client `rates` never persisted; batch replay by reading id writes nothing).

## Tests to write

- `RecordReadingUseCaseTest` (unit): `PC-READ-1` two pairs and empty reference without bill; `PC-READ-2` reversal command (accounts, remarks, `asReversal`, period); `NO_OPEN_BILL`; batch ignores items.
- `ReadingUseCasesIT` (integration, I10): bill CLOSED, two pairs, due includes charges, both events; 400 `NO_OPEN_BILL`; never billed posts with empty reference; reversal reopens; 409 `BILL_NOT_LATEST`; batch replay writes nothing.
- `ReadingUseCasesIT` declares `FakeMeterReadingApi`, `FakeConnectionQuery` (CUST-2), `FakePostingApi` (TF-2) and `FakeOrgQuery` (TF-1) as `@Primary` beans in a nested `@TestConfiguration` and asserts the two pairs on `FakePostingApi`; the real customers, ledger and identity implementations are not prerequisites of this task (D-098).

## Out of scope

- Tariff maths (customers); SMS delivery (notifications).

## Assumptions and open questions

- A-BIL-12: `MeterReadingApi.record` accepts `referenceId = ""`. Default `""`; not STOP-AND-ASK.
- A-BIL-20: batch cap 200 (DEV-A10). A-BIL-21: batch item carries `connectionId`. A-BIL-13: CONFIRMED (D-055). None STOP-AND-ASK.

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
| BILL-11.1 | RecordReadingUseCase, batch use case, controller, mapper, unit tests | 1 d | `./gradlew test --tests '*RecordReadingUseCaseTest'` exits 0 |
| BILL-11.2 | ReverseReadingUseCase and ReadingUseCasesIT (I10) | 1 d | `./gradlew integrationTest --tests '*ReadingUseCasesIT'` exits 0 |

Zero overlap: each subtask starts after the one above passes its acceptance check.
