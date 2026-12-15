---
id: BILL-27B
summary: Remaining billing integration, permission-matrix and E2E suites with spec-id coverage
epic: SW-7
module: billing
tier: 2
sprint: S15
due: 2027-02-25
estimate_days: 3.5
depends_on: [BILL-13, BILL-14, BILL-15, BILL-16, BILL-17, BILL-18, BILL-19, BILL-20, BILL-21, BILL-22, BILL-23, BILL-24, BILL-25, BILL-26, BILL-27A, BILL-31, CUST-13, INV-6, LG-6, LG-8, PI-16]
blocks: [BILL-29, TM-11B]
labels: [v2-rewrite, billing, testing]
spec: specs/04-billing.md
spec_sections: ["10", "10.2", "10.3", "BILL-27B"]
contracts: [com.softwater.platform.api.security.Permission, com.softwater.platform.api.security.Role]
schema_files: [schema/billing/V1__billing_schema.sql, schema/billing/V2__billing_plan_postings.sql]
subtasks:
  - { id: BILL-27B.1, summary: "BillingMigrationsIT (I09) and tag check of the s10.2 integration classes", estimate_days: 1.5 }
  - { id: BILL-27B.2, summary: "EndpointPermissionMatrixIT (IT-SEC-BILL) and OpenAPI permission coverage", estimate_days: 1 }
  - { id: BILL-27B.3, summary: "E2E classes for the twelve remaining E2E-BILL ids and SpecCoverageTest binding", estimate_days: 1 }
---

## Goal

Every integration and E2E test id of spec 04 s10.2 and s10.3 that BILL-27A and the feature tasks did not finish exists, runs against the real modules, and is bound to its id; the permission matrix covers every billing endpoint row. No production code.

## Read first

- `specs/00-ARCHITECTURE.md` s5 (auth, tenancy semantics, idempotency), s8 (definition of done item 4), s8a
- `specs/00-DECISIONS.md` D-018 (cross-tenant semantics), D-030 (test ids), D-040 (permission mapping), D-083 (`SpecCoverageTest`), D-091
- `specs/04-billing.md` s5.1, s6, s7, s7B, s8, s8.1, s8A (endpoint rows with permissions), s10 (all), Assumptions A-IDN-02, card BILL-27B
- `schema/billing/V1__billing_schema.sql`, `schema/billing/V2__billing_plan_postings.sql`
- `contracts/src/main/java/com/softwater/platform/api/security/Permission.java`, `contracts/src/main/java/com/softwater/platform/api/security/Role.java`

## Preconditions

- BILL-27A DONE: `./gradlew integrationTest e2eTest --tests '*Smoke*'` exits 0.
- Feature tasks BILL-13..BILL-26 and BILL-31 DONE; real modules CUST-13 (brings CUST-10A/10B/11 for `E2E-BILL-11`), LG-8 (operator-entry approval for `E2E-BILL-14`), LG-6, INV-6.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-16` provides `SpecCoverageTest` (app/src/test/java/com/softwater/architecture/SpecCoverageTest.java).

## Files to create or modify

Paths: `BI/` = `app/src/integrationTest/java/com/softwater/billing/`, `BE/` = `app/src/e2eTest/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `BI/BillingMigrationsIT.java` | create | I09: Flyway migrate on an empty DB and on a migrated copy (`billing` history versions 1-3), `schema-check` clean. I09 is the only s10.2 integration id that no earlier task creates (audit 2026-11-17, D-098) |
| s10.2 integration classes of earlier tasks: `BillingRlsIT` (I07, BILL-01), `BillRunJobIT`, `IdempotentRerunIT`, `NPlusOneGuardIT`, `BillRunOutboxIT` (I01, I03, I08, I12, BILL-08), `CancelMidRunIT` (I06, BILL-10), `ReadingUseCasesIT` (I10, BILL-11), `ConcurrentReceiptsIT`, `AgentRulesIT`, `ReceiptIdempotencyIT`, `ReceiptReversalIT` (I04, I14, `IT-IDEM-BILL-1..3`, `IT-P4-double`, BILL-12), `PostingTableIT` (I11, BILL-12..BILL-21), `UnrecognizedSettlementIT` (`IT-P14`, `IT-P14-double`, BILL-13), `CashTransferIT` (`IT-P12-nobalance`, BILL-16), `PlanPostingHandlersIT` (`IT-PLAN-1..3`, BILL-17), `ReconnectIT` (`IT-R-1`, BILL-18), `FundVoucherIT` (`IT-P21-1`, `IT-P21-2`, BILL-19), `CreditInvoiceIT`, `IncomeIT` (`IT-P22-1`, BILL-20), `BalanceMigratorIT` (`IT-P24-1`, BILL-21), `AccountListenersIT`, `LedgerDirectoryAdapterIT`, `OperatorEntryAdjustmentIT` (`IT-ACC-1..4`, `IT-LDIR-1`, `IT-OEA-1..3`, BILL-22), `BillDiscountIT`, `SpecialNoteIT` (I15, I16, BILL-24), the report ITs of BILL-31 (`IT-REP-1..7`) | modify only to add a missing id tag | each id of s10.2 is the `@Tag`/`@DisplayName` of an asserting method; a failing behaviour is reported to its feature task (Out of scope). Fakes pinned by those classes stay (D-098); the real-module paths are covered by `BillingSmokeIT` (BILL-27A) and the E2E classes below. I13 (`PrintParityIT`) is BILL-28's, not a prerequisite |
| `BI/security/EndpointPermissionMatrixIT.java` | create | `IT-SEC-BILL-nn` generator |
| `BE/*E2E` classes | create | E2E-BILL-02 (`EscalationE2E`), -04 (`AgentFlowE2E`), -05 (`BillingSecurityE2E`), -07 (`ProblemJsonE2E`), -09 (`ConcurrentRunCreateE2E`), -10 (`ObserverRoleE2E`), -11 (`PlanPostingE2E`), -12 (`ReconnectE2E`), -13 (`UnrecognizedReceiptE2E`), -14 (`OperatorEntryE2E`), -15 (`BalanceMigratorE2E`), -16 (`FundVoucherIncomeE2E`); each extends `AbstractE2ETest` (TF-1) |
| `SpecCoverageTest` binding of billing ids | modify | ids of s10.2 (except I13, BILL-28) and s10.3 |
| `app/src/test/java/com/softwater/billing/OpenApiPermissionCoverageTest.java` | create | every operation of `/v3/api-docs` under billing paths has a permission annotation |

## Behaviour

1. `EndpointPermissionMatrixIT` generates one case per endpoint row of s5.1, s6, s7, s7B, s8, s8.1, s8A (incl. the seven facade rows) from the annotation scan and `/v3/api-docs`: no token 401; token without the row's permission 403; token with it 2xx; path org mismatch 403 `FORBIDDEN_ORG`; foreign resource id 404 `NOT_FOUND`.
2. E2E-BILL-02 three-month escalation (penalty then red bill); -04 agent deposit, agent receipt, commission, reversal; -05 security (401, 403, `FORBIDDEN_ORG`, 404); -07 problem+json fields `code`, `known`, `params`, `timestamp`; -09 concurrent run create gives exactly one 202 and one 400 `BILL_IS_ALREADY_PROCESSING`; -10 role OBSERVER calls every `*_READ` endpoint and none of the state-changing ones; -11 plan creation via the customers API gives P15-P19 lines and a ledger failure rolls the plan back; -12 reconnect with positive balance 400, pay, reconnect, fee posted, next bill carries the fee; -13 unrecognized receipt settled, `200000` balance drops, next bill consumes it, second settle 409; -14 approved operator entry gives a bill adjustment and the next bill's `billAdjustment`; -15 migrator opening balance used as `migratedBalance` by the first bill; -16 fund voucher and income listed in the budget report.
3. The classes this task creates use real implementations (no fake beans); Testcontainers Postgres 16 only. Classes of earlier tasks keep their pinned fakes (D-098).

## Interfaces

- All billing endpoints under `/v1/orgs/{orgId}`; `/v3/api-docs`.

## Acceptance criteria

- [ ] `./gradlew integrationTest e2eTest` exits 0 and the `BE/*E2E` methods are tagged `E2E-BILL-02`, `-04`, `-05`, `-07`, `-09`, `-10`, `-11`, `-12`, `-13`, `-14`, `-15`, `-16`.
- [ ] `./gradlew test --tests '*OpenApiPermissionCoverageTest'` exits 0 (every operation of `/v3/api-docs` under billing paths has a permission).
- [ ] `./gradlew test --tests '*SpecCoverageTest'` exits 0 for the ids of s10.2 and s10.3 except I13 (each id present and the tagged method contains an assertion call). I13 comes with `PrintParityIT` of BILL-28 (not a prerequisite) and is checked by `BillingSpecCoverageTest` of BILL-29.

## Tests to write

- `BillingMigrationsIT` (integration, I09); a tag check of the earlier s10.2 classes listed under Files (no new test there unless a tag is missing).
- `EndpointPermissionMatrixIT` (integration, `IT-SEC-BILL-nn`).
- E2E classes listed under Files (layer: e2e), one tagged method per id.

## Out of scope

- Performance and golden master (BILL-28, BILL-29); production code changes (a failing behaviour is reported to its feature task).

## Assumptions and open questions

- A-IDN-02: OBSERVER holds all READ permissions (`E2E-BILL-10`). Not STOP-AND-ASK.
- A-BIL-04: endpoint permissions as listed in the spec rows. Not STOP-AND-ASK.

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
| BILL-27B.1 | BillingMigrationsIT (I09) and tag check of the s10.2 integration classes | 1.5 d | `./gradlew integrationTest` exits 0 |
| BILL-27B.2 | EndpointPermissionMatrixIT (IT-SEC-BILL) and OpenAPI permission coverage | 1 d | `./gradlew integrationTest --tests '*EndpointPermissionMatrixIT'` and `./gradlew test --tests '*OpenApiPermissionCoverageTest'` exit 0 |
| BILL-27B.3 | E2E classes for the twelve remaining E2E-BILL ids and SpecCoverageTest binding | 1 d | `./gradlew e2eTest` and `./gradlew test --tests '*SpecCoverageTest'` exit 0 |

Zero overlap: each subtask starts after the one above passes its acceptance check.
