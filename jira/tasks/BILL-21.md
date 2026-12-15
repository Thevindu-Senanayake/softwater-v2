---
id: BILL-21
summary: Meter-reading-and-balance migrator (P24) with lazy code allocation and failure list
epic: SW-7
module: billing
tier: 2
sprint: S14
due: 2027-02-18
estimate_days: 1
depends_on: [BILL-01, BILL-02, CUST-2, PI-07, TF-1, TF-2]
blocks: [BILL-27B]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["7B P24", "9 Q15", "BILL-21"]
contracts: [com.softwater.customers.api.ConnectionQuery, com.softwater.customers.api.MeterReadingApi, com.softwater.ledger.api.BalanceQuery, com.softwater.ledger.api.PostingApi, com.softwater.ledger.api.ReferenceSequenceApi, com.softwater.ledger.api.ReferenceType, com.softwater.ledger.api.FixedAccount]
schema_files: [schema/billing/V2__billing_plan_postings.sql]
---

## Goal

`POST /meter-reading-and-balance-migrator` loads opening balances and baseline readings for up to 200 connections in one transaction exactly as v1: per-record validation with v1 error strings, one ledger command for all balance pairs, a `MI_BAL-` reference allocated only when a record succeeds, and log rows with absolute balances (Q15).

## Read first

- `specs/00-ARCHITECTURE.md` s5 (idempotency, bounded lists), s9 (DEV-A10)
- `specs/00-DECISIONS.md` D-049 (`METER_READING_AND_BALANCE_MIGRATOR`), D-053 (cap 200), D-082
- `specs/04-billing.md` s2.7 (migrator key), s7B row P24, s9 (Q15), s10.1b `PC-P24`, s10.2 `IT-P24-1`, card BILL-21
- `schema/billing/V2__billing_plan_postings.sql` (`meter_reading_balance_migration_log`)
- `contracts/src/main/java/com/softwater/customers/api/MeterReadingApi.java` (`recordMigrated`), `contracts/src/main/java/com/softwater/customers/api/ConnectionQuery.java` (`exists`), `contracts/src/main/java/com/softwater/ledger/api/BalanceQuery.java`, `contracts/src/main/java/com/softwater/ledger/api/FixedAccount.java`
- `$V1_REPO/src/connection-service/src/meter-reading-and-balance-migrator/meter-reading-and-balance-migrator.service.ts` (lines 38-215)

## Preconditions

- BILL-01, BILL-02 DONE; fakes `FakeMeterReadingApi`, `FakeConnectionQuery` (CUST-2), `FakeBalanceQuery`, `FakePostingApi`, `FakeReferenceSequenceApi` (TF-2).
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-07` provides `@Idempotent` and `IdempotencyCoverageTest`.

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/plan/MeterReadingBalanceMigratorController.java` | create | endpoint |
| `B/plan/MeterReadingBalanceMigratorService.java` | create | P24 |
| `app/src/test/java/com/softwater/billing/PostingRecipesTest.java` | create or modify (BILL-12 and the other posting tasks BILL-13..BILL-21 are not all ordered: create the class if absent, otherwise add rows; on merge keep all rows, D-098) | row `PC-P24` |
| `app/src/integrationTest/java/com/softwater/billing/plan/BalanceMigratorIT.java` | create | `IT-P24-1` |

## Behaviour

1. `POST /meter-reading-and-balance-migrator` (`BILL_FULL`, idempotent) body `[{connectionId, initialMeterReading?:int, accountBalance?}]`, at most 200 items; one transaction; response = array of failed records `[{connectionId, initialMeterReading, accountBalance, error}]`.
2. `referenceId = "MI_BAL-nnn"` (3 digits) allocated lazily at the FIRST successful record; a fully failed request consumes no number.
3. Per record: (a) `ConnectionQuery.exists` false: error `Connection ID not found!`; (b) `accountBalance` non-zero: `balance = BalanceQuery.balance(GENERAL, connectionId, NORMAL)`; `abs(balance) > 0`: error `Account Balance is <balance>!` and the record is skipped (no meter step); otherwise a pair with `abs(accountBalance)`: positive: Dr connection NORMAL (`accountName = connectionId`) / Cr `FixedAccount.EQUITY_INITIAL_BALANCE` (`301000`); negative: Dr `301000` / Cr connection NORMAL; remark `Initial Balance`; reference = `referenceId`; (c) `initialMeterReading` not null (0 counts): `MeterReadingApi.recordMigrated(orgId, connectionId, initialMeterReading, referenceId, actor)`; (d) log row in `meter_reading_balance_migration_log` with `account_balance = abs(...)` when non-zero (Q15).
4. All pairs of the request go in ONE `PostingCommand` (`sourceType BALANCE_MIGRATION`); no command when there are no pairs.

## Interfaces

- Endpoint `POST /v1/orgs/{orgId}/meter-reading-and-balance-migrator`.
- Table `billing.meter_reading_balance_migration_log`; `MeterReadingApi.recordMigrated`; `PostingApi.post`.

## Acceptance criteria

- [ ] `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*BalanceMigratorIT'` exits 0 (`PC-P24`, `IT-P24-1`).
- [ ] `E2E-BILL-15` is acceptance of BILL-27B (R3-001), not of this task.

## Tests to write

- `PostingRecipesTest` row `PC-P24` (unit): positive and negative balance sides, `abs`.
- `BalanceMigratorIT` (`IT-P24-1`): error strings, lazy code allocation (failed request consumes no number), negative balance side, log rows with `abs`.
- The integration tests of this task declare `FakeConnectionQuery` (CUST-2), `FakeMeterReadingApi` (CUST-2), `FakeBalanceQuery` (TF-2), `FakePostingApi` (TF-2), `FakeReferenceSequenceApi` (TF-2) as `@Primary` beans in a nested `@TestConfiguration` and script or assert them there; the real implementations (CUST-6, CUST-7, LG-3, LG-5, LG-7) are not prerequisites of this task, so the tests behave the same before and after those tasks merge (D-098).

## Out of scope

- The bulk cutover migration (`tools/migrate`, spec 07).

## Assumptions and open questions

- Resolved (D-098): the key is `MIBAL:{referenceId}` (spec 04 s2.7 corrected; v1 posts once per request). STOP-AND-ASK: no.
- A-BIL-18: `recordMigrated` also creates the water and connected meter when missing (customers). A-BIL-20: cap 200. Not STOP-AND-ASK.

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

None: the estimate (1 d) is below 2 days (09 s2 item 12); the task is one pull request.
