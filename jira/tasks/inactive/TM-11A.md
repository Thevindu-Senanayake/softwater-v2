---
id: TM-11A
summary: System scenario harness and system scenarios E01..E21 with the SpecCoverageTest extension
epic: SW-9
module: testing
tier: 2
sprint: S14
due: 2027-02-18
estimate_days: 5
depends_on: [BILL-27A, CUST-13, LG-6, PI-10, PI-16, TM-01]
blocks: [TM-11B, TM-12, TM-13, TM-14]
labels: [v2-rewrite, e2e]
spec: specs/07-testing-and-migration.md
spec_sections: ["8", "1.1", "1.5", "1.7", "9.2 TM-11A"]
contracts: [com.softwater.platform.api.error.ErrorCode, com.softwater.ledger.api.ReferenceType, com.softwater.ledger.api.Book]
schema_files: [schema/identity/V1__identity_baseline.sql, schema/customers/V2__customers_tariff_connection.sql, schema/customers/V4__customers_plans.sql, schema/billing/V1__billing_schema.sql, schema/ledger/V1__ledger_core.sql]
subtasks:
  - { id: TM-11A.1, summary: "E2E harness wiring, WireMock stubs, SpecCoverageTest extension for rows E01..E21", estimate_days: 1 }
  - { id: TM-11A.2, summary: "SystemScenarios_E01..E06 (onboarding, geography, finance setup, tariff, customer, migrator)", estimate_days: 1 }
  - { id: TM-11A.3, summary: "SystemScenarios_E07..E12 (readings, bill run, guard, crash and resume, print chunking)", estimate_days: 1.5 }
  - { id: TM-11A.4, summary: "SystemScenarios_E13..E21 (receipts, reversal, loan, concession, fund, recovery)", estimate_days: 1.5 }
---

## Goal

The packaged v2 application passes the first 21 system scenarios of 07 s8 black-box over HTTP with real JWTs, each in a fresh organisation, composing the module end-to-end tests named in the table. `SpecCoverageTest` fails when a composed module test id of rows E01..E21 does not exist or asserts nothing.

## Read first

- `specs/00-ARCHITECTURE.md` s5 (conventions), s8a (acceptance rule)
- `specs/00-DECISIONS.md` D-018, D-020 (Idempotency-Key on every state-changing call), D-030 (test id series), D-040 (`SeedRoles` tenant roles), D-042, D-046 (removed facilities), D-047, D-051, D-055, D-064, D-072, D-087, D-088, D-090
- `specs/07-testing-and-migration.md` s8 (format paragraph, id rules, rows E01..E21, removed facilities), s1.1 rules 1-7, s1.2 (`app/src/e2eTest/java/com/softwater/e2e/`), s1.5 (`E2eApplication`, WireMock for SendGrid, SMS, OIDC JWKS), s1.7 (`OrgFixture`, `Builders`), s7.3 CH1 (composed by E11), s9.1 X14, s9.2 card TM-11A, `## Assumptions and unknowns` row A-TM-01
- `specs/06-contracts.md` s5 (event catalogue), s7 (error codes)
- `specs/04-billing.md` s7 rows P1, P3, P3b, P4, P15, P17, P18, P19, P21 (postings asserted by E05, E13-E21)
- `contracts/src/main/java/com/softwater/platform/api/error/ErrorCode.java`, `contracts/src/main/java/com/softwater/ledger/api/ReferenceType.java`, `contracts/src/main/java/com/softwater/ledger/api/Book.java`
- `schema/billing/V1__billing_schema.sql`, `schema/ledger/V1__ledger_core.sql`, `schema/customers/V4__customers_plans.sql`, `schema/identity/V1__identity_baseline.sql`

## Preconditions

- BILL-27A, CUST-13, LG-6, PI-10, TM-01 DONE: `./gradlew e2eTest` runs; `OrgFixture`, `Builders`, `SharedContainers` exist; the module E2E ids named in rows E01..E21 exist (for example E2E-IDEN-01, E2E-LEDG-01, E2E-CUST-01, E2E-BILL-01).
- PI-11 (roles API) is DONE through the prerequisites; this task creates the `SeedRoles` fixture.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-16` provides `SpecCoverageTest` (app/src/test/java/com/softwater/architecture/SpecCoverageTest.java).

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/e2eTest/java/com/softwater/e2e/SystemScenarios_E01.java` .. `SystemScenarios_E21.java` | create | one class per scenario |
| `app/src/e2eTest/java/com/softwater/e2e/**` (harness) | create | `E2eApplication` wiring with shared containers, WireMock stubs (SendGrid, SMS, OIDC JWKS), token helper |
| `SpecCoverageTest` | modify | add the `Composes module tests` column of rows E01..E21 |
| `app/src/e2eTest/java/com/softwater/e2e/support/SeedRoles.java` | create | creates the tenant roles of `security/authz-matrix.csv` through `POST /v1/orgs/{orgId}/user-roles` before each scenario (07 s7.4, D-040, D-098) |

## Behaviour

1. Each class implements its row of 07 s8 exactly: the Given state, the listed endpoints (org paths relative to `/v1/orgs/{o}`), and the Then assertions on tables, events and errors.
2. Every state-changing call carries an `Idempotency-Key` header; each scenario uses a fresh organisation from `OrgFixture.newOrg()`.
3. Assertions named in the rows include: E01 `identity.org.code = ORG<n>`; E02 409 `HAS_CHILDREN`; E04 400 `VALIDATION_ERROR` and 400 `DUPLICATE_TARIFF_NAME`; E06 `MI_BAL-nnn` entry; E08 400 `REVERSED_ALREADY`, 409 `BILL_NOT_LATEST`; E09 20 OPEN bills, events `BillRunStarted`, `BillIssued` x20, `BillRunCompleted`; E10 400 `BILL_IS_ALREADY_PROCESSING`; E12 `pageSize=201` -> 400 `VALIDATION_ERROR`, chunks of 1,500 within 5 s; E13 receipt `SCHEDULE` then `POSTED`; E14 keys `RECAGT:{receiptId}` in `Book.AGENT`; E16 409 `CONFLICT`; E17 400 `REVERSED_ALREADY` and the flag `softwater.billing.receipt.allow-repeat-reversal=true` case once; E19 400 `ALREADY_APPROVED`, swallowed approve with metric `concession_approve_swallowed_total`; E20 code `FNVOU-nnn`.
4. "Posted" means ledger entries exist and balance. No `?preview=true`, no `/v1/internal/bill-runs`, no `POST /entries` (D-046).
5. `SpecCoverageTest` fails when a module id named in rows E01..E21 does not exist or its tagged method contains no assertion.

## Interfaces

- Endpoints, events and tables exactly as listed in rows E01..E21 of 07 s8; error codes from `ErrorCode`; reference types from `ReferenceType`.

## Acceptance criteria

- [ ] `./gradlew e2eTest --tests 'SystemScenarios_E0*' --tests 'SystemScenarios_E1*' --tests 'SystemScenarios_E20' --tests 'SystemScenarios_E21'` exits 0.
- [ ] `./gradlew test --tests '*SpecCoverageTest'` exits 0.

## Tests to write

- `SystemScenarios_E01` .. `SystemScenarios_E21` (e2e): one class per row, assertions as in the Then column.
- `SpecCoverageTest` extension (unit): composed ids exist and assert.

## Out of scope

- E22..E42 and the failing `ApiCoverageGateTest` gate (TM-11B); performance (TM-12); security (TM-13); resilience CH tests (TM-14).

## Assumptions and open questions

- Resolved (D-098): this task creates the `SeedRoles` fixture (07 s7.4, D-040); TM-13 depends on this task and reuses it.
- Prerequisite gap: E11 composes CH1, owned by TM-14, which depends on TM-11A (cycle). Default: E11 asserts its own Then column; the CH1 link in `SpecCoverageTest` is checked by TM-14. Not STOP-AND-ASK; report it.
- A-TM-01 (DEFAULT-NEEDS-HUMAN, finance): D-BIL-10 and D-CUST-13/14 asserted by E17 and E19 as decided. Not STOP-AND-ASK.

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
| TM-11A.1 | E2E harness wiring, WireMock stubs, SpecCoverageTest extension for rows E01..E21 | 1 d | `./gradlew test --tests '*SpecCoverageTest'` exits 0 |
| TM-11A.2 | SystemScenarios_E01..E06 (onboarding, geography, finance setup, tariff, customer, migrator) | 1 d | `./gradlew e2eTest --tests 'SystemScenarios_E01' --tests 'SystemScenarios_E02' --tests 'SystemScenarios_E03' --tests 'SystemScenarios_E04' --tests 'SystemScenarios_E05' --tests 'SystemScenarios_E06'` exits 0 |
| TM-11A.3 | SystemScenarios_E07..E12 (readings, bill run, guard, crash and resume, print chunking) | 1.5 d | `./gradlew e2eTest --tests 'SystemScenarios_E07' --tests 'SystemScenarios_E08' --tests 'SystemScenarios_E09' --tests 'SystemScenarios_E10' --tests 'SystemScenarios_E11' --tests 'SystemScenarios_E12'` exits 0 |
| TM-11A.4 | SystemScenarios_E13..E21 (receipts, reversal, loan, concession, fund, recovery) | 1.5 d | `./gradlew e2eTest --tests 'SystemScenarios_E13' --tests 'SystemScenarios_E14' --tests 'SystemScenarios_E15' --tests 'SystemScenarios_E16' --tests 'SystemScenarios_E17' --tests 'SystemScenarios_E18' --tests 'SystemScenarios_E19' --tests 'SystemScenarios_E20' --tests 'SystemScenarios_E21'` exits 0 |
