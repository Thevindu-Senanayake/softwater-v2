---
id: TM-11B
summary: System scenarios E22..E42, authz-matrix rows for E32 and the failing API coverage gate
epic: SW-9
module: testing
tier: 2
sprint: S17
due: 2027-03-11
estimate_days: 4
depends_on: [BILL-27B, CUST-17, INV-9, LG-14, NOT-6, PI-16, PI-17, TM-05, TM-07, TM-08, TM-11A]
blocks: []
labels: [v2-rewrite, e2e]
spec: specs/07-testing-and-migration.md
spec_sections: ["8", "1.1 rule 2", "1.4 row 4", "1.8 item 3", "9.2 TM-11B"]
contracts: [com.softwater.platform.api.error.ErrorCode, com.softwater.platform.api.security.Permission, com.softwater.platform.api.security.Role]
schema_files: [schema/inventory/V1__inventory_schema.sql, schema/notifications/V1__notifications_schema.sql, schema/billing/V1__billing_schema.sql, schema/ledger/V1__ledger_core.sql, schema/customers/V2__customers_tariff_connection.sql]
subtasks:
  - { id: TM-11B.1, summary: "SystemScenarios_E22..E28 (penalty, reconnect, adjustment, cancel, purchase, invoice, complaint)", estimate_days: 1.5 }
  - { id: TM-11B.2, summary: "SystemScenarios_E29..E35 with authz-matrix rows for E32", estimate_days: 1 }
  - { id: TM-11B.3, summary: "SystemScenarios_E36..E42 (concurrency, idempotency, observer, print config, notice, income, premises)", estimate_days: 1 }
  - { id: TM-11B.4, summary: "Switch ApiCoverageGateTest to failing and extend SpecCoverageTest to all rows", estimate_days: 0.5 }
---

## Goal

All 42 system scenarios of 07 s8 pass against the packaged app, and the API coverage gate fails the build when any OpenAPI operation is not hit by recorded test traffic (100 %). This closes the system-level verification of v2.0 (end of the critical path, 08 delivery plan).

## Read first

- `specs/00-ARCHITECTURE.md` s5 (conventions), s8a (acceptance rule), s9 DEV-A01, DEV-A10
- `specs/00-DECISIONS.md` D-017, D-018, D-020, D-028, D-030, D-040, D-044, D-046, D-069, D-082, D-089 (D-BIL-11)
- `specs/07-testing-and-migration.md` s8 (format, id rules, rows E22..E42), s1.1 rule 2 (`ApiCoverageGateTest`, `build/api-hits.json`), s1.4 row 4 (`e2e` job gates), s1.8 item 3 (E31 statuses), s7.4 authz matrix paragraph (E32), s9.2 card TM-11B, `## Assumptions and unknowns` rows A-GLB-02, A-TM-01
- `specs/06-contracts.md` s5 (events), s7 (error codes)
- `contracts/src/main/java/com/softwater/platform/api/error/ErrorCode.java`, `contracts/src/main/java/com/softwater/platform/api/security/Permission.java`, `contracts/src/main/java/com/softwater/platform/api/security/Role.java`
- `schema/inventory/V1__inventory_schema.sql`, `schema/notifications/V1__notifications_schema.sql`, `schema/billing/V1__billing_schema.sql`, `schema/customers/V2__customers_tariff_connection.sql`
- `$V1_REPO/src/ledger-service/src/ledger/operator-ledger-entry/operator-ledger-entry.service.ts` (lines 79-100, E24)

## Preconditions

- BILL-27B, CUST-17, INV-9, LG-14, NOT-6, PI-16, TM-11A DONE: `./gradlew e2eTest --tests 'SystemScenarios_E0*' --tests 'SystemScenarios_E1*'` exits 0; module ids composed by rows E22..E42 exist.
- `ApiCoverageGateTest` runs in report-only mode (TM-01).
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-17`; `TM-05`; `TM-07`; `TM-08`.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/e2eTest/java/com/softwater/e2e/SystemScenarios_E22.java` .. `SystemScenarios_E42.java` | create | one class per scenario |
| `security/authz-matrix.csv` | create or modify | rows used by E32 (meter reader role) |
| `ApiCoverageGateTest` and CI job `e2e` | modify | from report-only (TM-01) to failing at < 100 % (R2B-016) |
| `SpecCoverageTest` | modify | all rows of 07 s8 |

## Behaviour

1. Each class implements its row of 07 s8 exactly (Given, endpoints, Then); every state-changing call carries an `Idempotency-Key`; fresh organisation per scenario unless stated.
2. Assertions named in the rows include: E22 penalty at the limit 0, type `NONE` 0.00; E23 400 `CONNECTION_ALREADY_DISCONNECTED`, 400 `CANNOT_RECONNECT_SINCE_BALANCE_IS_POSITIVE`; E24 `bill_adjustment` `SCHEDULE` -> `POSTED`; E25 `CANCELLED`, 409 `RUN_HAS_CLOSED_BILLS`; E26 key `GRN:{grnId}`, events `GrnReceived`, `GrnReturnPosted`; E27 key `invoice:{invoiceId}`; E28 422 `COMPLAINT_STATE_UNDETERMINED`; E30 400 `NOT_ENOUGH_CASH_TO_TRANSFER` (both cases); E31 404 `NOT_FOUND`, 403 `FORBIDDEN_ORG`, 400 `INVALID_ORG`; E32 403 `FORBIDDEN` per `security/authz-matrix.csv`; E33 409 `DELIVERY_NOT_DEAD`, SMS strings GM-NOT-1..5; E34 409 `LEDGER_PERIOD_CLOSED`; E35 reconcile `PASS` (R1..R14, V01..V03); E36 50 receipts, `txn_no` unique and gapless; E37 `Idempotent-Replay: true`, 409 `IDEMPOTENCY_KEY_REUSED`, 400 `VALIDATION_ERROR`; E38 observer reads 200, writes 403; E39 141 bill-print params round trip; E40 `OrgNoticeChanged`; E41 codes `CRINV-nnn`, `INC-nnnn`; E42 409 `SAME_CUSTOMER`, 404 `CUSTOMER_NOT_FOUND`, 409 `CONNECTION_NOT_ACTIVE`.
3. `ApiCoverageGateTest` fails when any operation of the generated OpenAPI is missing from `build/api-hits.json`.
4. `SpecCoverageTest` fails when any module id named in any row of 07 s8 does not exist or its tagged method has no assertion.

## Interfaces

- Endpoints, events and tables exactly as listed in rows E22..E42 of 07 s8; `ErrorCode`, `Permission`, `Role`; `security/authz-matrix.csv`.

## Acceptance criteria

- [ ] `./gradlew e2eTest --tests 'SystemScenarios_*'` exits 0 (all 42 classes).
- [ ] `./gradlew e2eTest --tests '*ApiCoverageGateTest'` exits 0 with 100 % of OpenAPI operations hit.
- [ ] `./gradlew test --tests '*SpecCoverageTest'` exits 0 for all rows of 07 s8.

## Tests to write

- `SystemScenarios_E22` .. `SystemScenarios_E42` (e2e): one class per row.
- `ApiCoverageGateTest` (e2e, failing gate); `SpecCoverageTest` (all rows).

## Out of scope

- Performance (TM-12); cutover tooling (TM-15); the full authz matrix and `AuthzMatrixSecurityTest` (TM-13); module e2e tests (module specs).

## Assumptions and open questions

- Resolved (D-098): E35 runs `tools/migrate` and `tools/reconcile` of TM-06A, TM-07 and TM-08, all ancestors of this task; never stub the migration. STOP-AND-ASK: no.
- Resolved (D-098): E33 compares SMS text with `golden-master/notifications/GM-NOT-1..5.txt` of TM-05, an ancestor of this task. STOP-AND-ASK: no.
- Resolved (D-098): E39 ("migrated v1 `bill_print` unpivot gives the same GET") uses PI-17, an ancestor of this task. STOP-AND-ASK: no.
- `security/authz-matrix.csv` is also created by TM-13 (which depends on TM-11A, not on TM-11B). Default: create the file with the E32 rows; TM-13 completes it. Not STOP-AND-ASK.
- A-GLB-02: front end sends `Idempotency-Key` (E37). Not STOP-AND-ASK.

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
| TM-11B.1 | SystemScenarios_E22..E28 (penalty, reconnect, adjustment, cancel, purchase, invoice, complaint) | 1.5 d | `./gradlew e2eTest --tests 'SystemScenarios_E22' --tests 'SystemScenarios_E23' --tests 'SystemScenarios_E24' --tests 'SystemScenarios_E25' --tests 'SystemScenarios_E26' --tests 'SystemScenarios_E27' --tests 'SystemScenarios_E28'` exits 0 |
| TM-11B.2 | SystemScenarios_E29..E35 with authz-matrix rows for E32 | 1 d | `./gradlew e2eTest --tests 'SystemScenarios_E29' --tests 'SystemScenarios_E3*'` exits 0 for E29..E35 |
| TM-11B.3 | SystemScenarios_E36..E42 (concurrency, idempotency, observer, print config, notice, income, premises) | 1 d | `./gradlew e2eTest --tests 'SystemScenarios_E3*' --tests 'SystemScenarios_E4*'` exits 0 |
| TM-11B.4 | Switch ApiCoverageGateTest to failing and extend SpecCoverageTest to all rows | 0.5 d | `./gradlew e2eTest --tests '*ApiCoverageGateTest'` and `./gradlew test --tests '*SpecCoverageTest'` exit 0 |
