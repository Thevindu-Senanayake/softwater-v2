---
id: BILL-27A
summary: Billing smoke integration and E2E suites against the real ledger, customers and inventory
epic: SW-7
module: billing
tier: 2
sprint: S12
due: 2027-02-02
estimate_days: 2.5
depends_on: [BILL-07, BILL-08, BILL-09, BILL-10, BILL-11, BILL-12, BILL-23, CUST-11, CUST-7, INV-7, LG-4, LG-5, LG-7, PI-10, PI-16, T0-SPIKE-E]
blocks: [BILL-27B, TM-11A]
labels: [v2-rewrite, billing, testing]
spec: specs/04-billing.md
spec_sections: ["3", "10.2 I01-I05", "10.3", "BILL-27A"]
contracts: [com.softwater.billing.api.event.BillIssued, com.softwater.billing.api.event.BillRunCompleted]
schema_files: [schema/billing/V1__billing_schema.sql]
subtasks:
  - { id: BILL-27A.1, summary: "BillingFixtures data builders in testFixtures", estimate_days: 0.5 }
  - { id: BILL-27A.2, summary: "BillingSmokeIT running I01-I05 against real modules", estimate_days: 1 }
  - { id: BILL-27A.3, summary: "BillingSmokeE2E with E2E-BILL-01, -03, -06, -08", estimate_days: 1 }
---

## Goal

Smoke suites prove the bill run, receipts, readings, print and cancel work against the real ledger, customers and inventory implementations (no contract test doubles in `integrationTest`/`e2eTest`): I01-I05 end to end and the four tier-1 E2E scenarios moved here from BILL-10 and BILL-23 (R3-001). No production code.

## Read first

- `specs/00-ARCHITECTURE.md` s7 (test source sets), s8 (definition of done item 4), s8a (acceptance rule)
- `specs/00-DECISIONS.md` D-028 (no Redis), D-030 (test id scheme), D-081 (data access), D-091 (real tasks rather than full suites)
- `specs/04-billing.md` s3 (data access), s10.2 I01-I05, s10.3 (E2E-BILL-01, -03, -06, -08), card BILL-27A
- `specs/07-testing-and-migration.md` (test infrastructure conventions of TM-01)
- `schema/billing/V1__billing_schema.sql`

## Preconditions

- BILL-07..BILL-12 and BILL-23 DONE; real modules: LG-4, LG-5, LG-7 (ledger posting, balances, sequences), CUST-7, CUST-11 (metering, charge plans), INV-7 (invoice billing), PI-10; T0-SPIKE-E (`QueryCountAssert`).
- `./gradlew integrationTest --tests '*BillRunJobIT' --tests '*CancelMidRunIT' --tests '*ReadingUseCasesIT'` exits 0.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-16` provides `SpecCoverageTest` (app/src/test/java/com/softwater/architecture/SpecCoverageTest.java).

## Files to create or modify

Paths: `BI/` = `app/src/integrationTest/java/com/softwater/billing/`, `BE/` = `app/src/e2eTest/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/testFixtures/java/com/softwater/billing/testfixtures/BillingFixtures.java` | create | org, zones, connections, tariffs, plans, receipts builders |
| `BI/smoke/BillingSmokeIT.java` | create | I01 FullRun, I02 RestartAfterFailure, I03 IdempotentRerun, I04 ConcurrentReceipts, I05 SingleActiveRun; reuses or completes classes started by BILL-07..BILL-12 |
| `BE/smoke/BillingSmokeE2E.java` | create | E2E-BILL-01, -03, -06, -08 |

## Behaviour

1. I01: 1,000 connections in 3 zones with mixed tariffs, loans, funds, concessions, recoveries, receipts, adjustments; run; bill count, unique contiguous codes by premises order, ledger D = C, per-connection balance = expected, sources POSTED, run `COMPLETED`.
2. I02: non-transient failure at chunk 3 isolates 1 poisoned item; a job stopped mid-chunk resumes; final state equals a clean run.
3. I03: same chunk twice gives entries by `idempotency_key` = bills, no extra rows.
4. I04: 50 threads post receipts to one connection during a run; no deadlock escapes, codes unique, balance = sum, each receipt consumed by one run or left SCHEDULE.
5. I05: second `POST /bill-runs` gives 400 `BILL_IS_ALREADY_PROCESSING`.
6. E2E-BILL-01: seed org, create run, poll, list bills, print, record readings via `POST /meter-readings`, bills CLOSED, receipt, next run reflects `postedReceiptAmount`.
7. E2E-BILL-03: receipt reversal gives the next bill's adjustment. E2E-BILL-06: cancel run; the net sum of ledger lines with the run's bill codes as reference is 0.00 per account (moved from BILL-10, D-098). E2E-BILL-08: `pageSize=201` gives 400 `VALIDATION_ERROR`.

## Interfaces

- Real HTTP endpoints of BILL-07, BILL-10, BILL-11, BILL-12, BILL-23 with JWT from the test issuer; Testcontainers Postgres 16.

## Acceptance criteria

- [ ] `./gradlew integrationTest e2eTest --tests '*Smoke*'` exits 0.
- [ ] `./gradlew integrationTest --tests '*BillingSmokeIT'` exits 0, asserts the I01 invariants (ledger debit = credit, contiguous codes, run COMPLETED) and its methods are tagged I01-I05.
- [ ] `BillingSmokeE2E` methods are tagged `E2E-BILL-01`, `E2E-BILL-03`, `E2E-BILL-06`, `E2E-BILL-08` (checked by `./gradlew test --tests '*SpecCoverageTest'`).

## Tests to write

- `BillingSmokeIT` (integration): methods tagged I01, I02, I03, I04, I05 as in Behaviour 1-5.
- `BillingSmokeE2E` (e2e): methods tagged E2E-BILL-01, E2E-BILL-03, E2E-BILL-06, E2E-BILL-08.

## Out of scope

- Remaining suites I06-I16, IT-*, other E2E ids (BILL-27B); performance and golden master (BILL-28, BILL-29).

## Assumptions and open questions

- A-GLB-03: Boot 4 test-container and Batch details per the spike results. STOP-AND-ASK if a spike result is missing.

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
| BILL-27A.1 | BillingFixtures data builders in testFixtures | 0.5 d | `./gradlew compileTestFixturesJava` exits 0 |
| BILL-27A.2 | BillingSmokeIT running I01-I05 against real modules | 1 d | `./gradlew integrationTest --tests '*BillingSmokeIT'` exits 0 |
| BILL-27A.3 | BillingSmokeE2E with E2E-BILL-01, -03, -06, -08 | 1 d | `./gradlew e2eTest --tests '*BillingSmokeE2E'` exits 0 |

Zero overlap: each subtask starts after the one above passes its acceptance check.
