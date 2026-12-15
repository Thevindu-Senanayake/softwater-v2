---
id: TM-06B
summary: Migration anomalies report, dry-run, reload mode with the six D-074 guards and unpivot tests
epic: SW-8
module: migration
tier: 2
sprint: S14
due: 2027-02-17
estimate_days: 4
depends_on: [TM-06A, TM-07]
blocks: [TM-12, TM-15]
labels: [v2-rewrite, migration]
spec: specs/07-testing-and-migration.md
spec_sections: ["3.2", "3.3", "3.8", "Deviations D-TM-6", "9.2 TM-06B"]
contracts: []
schema_files: [schema/platform/V4__platform_tooling_schemas.sql, schema/platform/V1__platform_baseline.sql, schema/ledger/V3__ledger_integrity.sql, schema/mapping/v1-to-v2.csv]
subtasks:
  - { id: TM-06B.1, summary: "Anomaly codes and report in migration.anomaly, CLI argument validation and CliArgumentsTest", estimate_days: 1 }
  - { id: TM-06B.2, summary: "--dry-run rollback per org, plan-installment union and unpivot transforms with their tests", estimate_days: 1 }
  - { id: TM-06B.3, summary: "--mode reload with the six D-074 guards, MigrationSafetyIT and ReloadModeGuardIT", estimate_days: 2 }
---

## Goal

The migration tool reports every anomaly with a fixed code and severity, rehearses a full load as a dry-run that leaves no data, and can re-create one not-yet-cut-over organisation (`--mode reload`) under the six mandatory guards of D-074 (approved deviation DEV-B14 / D-TM-6). The unpivot and union transforms that produce many rows from one v1 row are proved by unit tests.

## Read first

- `specs/00-ARCHITECTURE.md` s6 (Flyway rule), s9 DEV-B01, DEV-B14 (reload mode)
- `specs/00-DECISIONS.md` D-026, D-074 (reload mode guards 1-6), D-086
- `specs/07-testing-and-migration.md` s3.1 (CLI and `migration.*` tables), s3.2 (anomaly codes `CODE_DUPLICATE`, `ID_NOT_UUID`, `ORG_UNKNOWN`, `SEQ_RAISED`), s3.3 (anomaly codes `SCALE_GT_2`, `BALANCE_DRIFT`, `ENUM_UNKNOWN`, `DUPLICATE_UNDER_CI`, `SOFT_DELETED_EXCLUDED`), s3.4 (`UNPIVOT_PERMISSION` 65 columns, `UNPIVOT_EMBEDDED` bill print, five installment tables -> `customers.plan_installment`), s3.8 (dry-run, re-runs, reload, rollback), Deviations D-TM-6, s9.2 card TM-06B, `## Assumptions and unknowns` rows A-MIG-09, A-MIG-20, A-MIG-21
- `specs/04-billing.md` Deviations D-BIL-13 (v1 `POST /expense` not ported)
- `schema/platform/V4__platform_tooling_schemas.sql` (`migration.run.status` `DRY_RUN`, `migration.anomaly`, `migration.org_state`), `schema/platform/V1__platform_baseline.sql` (`platform.audit_log`), `schema/ledger/V3__ledger_integrity.sql` (`trg_line_immutable`, `trg_entry_immutable`, `trg_txn_immutable`)
- `schema/mapping/v1-to-v2.csv` (rows with transforms `UNPIVOT_PERMISSION`, `UNPIVOT_EMBEDDED`, `ROW_NUMBER`)
- `$V1_REPO/src/auth-user-service/src/common/schema/customer.entity.ts` (`cusId` nullable)

## Preconditions

- TM-06A DONE: `./gradlew :tools:migrate:integrationTest --tests '*MasterLoadIdempotencyIT'` and `./gradlew integrationTest --tests '*MappingCoversSchemaIT'` exit 0.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `TM-07`.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `tools/migrate/src/main/**` (anomaly package) | create | anomaly codes, severities `INFO`, `WARN`, `ERROR`, writer to `migration.anomaly`, report |
| `tools/migrate/src/main/**` (CLI) | modify | `--dry-run`, `--mode reload --org X`, `--source-zone` validation |
| `migration-lib/**` | modify | `UNPIVOT_PERMISSION`, `UNPIVOT_EMBEDDED`, plan-installment union with `ROW_NUMBER` seq |
| `tools/migrate/src/integrationTest/**/MigrationSafetyIT.java`, `ReloadModeGuardIT.java` | create | guard proofs |
| `tools/migrate/src/test/**/CliArgumentsTest.java`, `PlanInstallmentUnionTest.java`, `BillPrintUnpivotTest.java`, `RolePermissionUnpivotTest.java` | create | unit tests |

## Behaviour

1. `migrate run` without `--source-zone` exits 2 (no implicit value).
2. `--dry-run`: the full pipeline runs inside one transaction per org that is rolled back; `migration.run.status = DRY_RUN`; the anomaly report and timing are produced; no v2 row remains.
3. Anomalies: every code of s3.2/s3.3 is written to `migration.anomaly(severity, source_table, source_id, code, detail)`; a customer without `cusId` is skipped with `ERROR CUSID_MISSING` (A-MIG-20); an `expense` row whose `voucherId` is empty or names no `voucher` row is skipped with `ERROR EXPENSE_VOUCHER_MISSING` (A-MIG-21). Any `ERROR` makes the run not `OK`.
4. `--mode reload --org X` (D-074): (1) only when `migration.org_state.state = 'NOT_CUTOVER'`; (2) only on a migration-tool connection, never from `app`; (3) in one transaction: `ALTER TABLE ... DISABLE TRIGGER` on `trg_line_immutable`, `trg_entry_immutable`, `trg_txn_immutable`, delete the org's ledger rows, reload, re-enable the triggers, run `migrate verify`, commit only when verify passes, otherwise roll back; (4) on success one `platform.audit_log` row and one `migration.anomaly` row `LEDGER_RELOAD`; (5) the ArchUnit rule is TM-02; (6) refused when the org has any `SHADOW`, `CUTOVER` or `ROLLED_BACK` state.
5. After commit and after rollback the three triggers have `pg_trigger.tgenabled = 'O'`.
6. `UNPIVOT_PERMISSION`: one `role_permission` row per true permission column of `user_role` (65 columns). `UNPIVOT_EMBEDDED`: one `bill_print_param` row per non-default embedded field; all-default rows skipped. The five v1 installment tables union into `customers.plan_installment` by `plan_kind` (`LOAN`, `FUND`, `CONCESSION`, `RECOVERY`, `NEW_CONNECTION`) with `seq = ROW_NUMBER`.

## Interfaces

- Tables `migration.run`, `migration.anomaly`, `migration.org_state`, `platform.audit_log`; triggers of `schema/ledger/V3__ledger_integrity.sql`; `pg_trigger.tgenabled`.
- CLI flags `--dry-run`, `--mode reload`, `--org`, `--source-zone`.

## Acceptance criteria

- [ ] `./gradlew :tools:migrate:test --tests '*CliArgumentsTest'` exits 0 (`migrate run` without `--source-zone` exits 2).
- [ ] `./gradlew :tools:migrate:integrationTest --tests '*MigrationSafetyIT' --tests '*ReloadModeGuardIT'` exits 0 (refusal for `SHADOW`/`CUTOVER`/`ROLLED_BACK`; rollback when verify fails; `platform.audit_log` and `LEDGER_RELOAD` rows on success; triggers enabled after commit and rollback).
- [ ] `./gradlew :tools:migrate:test --tests '*UnpivotTest' --tests '*PlanInstallmentUnionTest'` exits 0.

## Tests to write

- `CliArgumentsTest` (unit): missing `--source-zone` exit 2.
- `MigrationSafetyIT` (integration): dry-run leaves zero rows; reload only on tool connection.
- `ReloadModeGuardIT` (integration): the four assertions of acceptance item 2.
- `PlanInstallmentUnionTest`, `BillPrintUnpivotTest`, `RolePermissionUnpivotTest` (unit): row counts and values.

## Out of scope

- Ledger and stock rebuild and the verify checks themselves (TM-07); ArchUnit rule `noDisableTriggerOutsideMigrate` (TM-02); reconciliation (TM-08).

## Assumptions and open questions

- D-TM-6 / D-074 marker DEFAULT-NEEDS-HUMAN (tech lead + finance): reload as specified. Not STOP-AND-ASK.
- A-MIG-20: if the `CUSID_MISSING` count is not 0 on real data - STOP-AND-ASK finance.
- A-MIG-21: if the `EXPENSE_VOUCHER_MISSING` count is not 0 on real data - STOP-AND-ASK finance.
- A-MIG-09: non-empty `complaint_installment` / `complaint_invoice_detail` - STOP-AND-ASK product (asserted by verify, TM-07).
- Resolved (D-098): guard (3) runs `migrate verify`, whose checks come from TM-07, an ancestor of this task (`artefactEdges`); `ReloadModeGuardIT` also injects a failing verify step to prove rollback. STOP-AND-ASK: no.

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
| TM-06B.1 | Anomaly codes and report in migration.anomaly, CLI argument validation and CliArgumentsTest | 1 d | `./gradlew :tools:migrate:test --tests '*CliArgumentsTest'` exits 0 |
| TM-06B.2 | --dry-run rollback per org, plan-installment union and unpivot transforms with their tests | 1 d | `./gradlew :tools:migrate:test --tests '*UnpivotTest' --tests '*PlanInstallmentUnionTest'` exits 0 |
| TM-06B.3 | --mode reload with the six D-074 guards, MigrationSafetyIT and ReloadModeGuardIT | 2 d | `./gradlew :tools:migrate:integrationTest --tests '*MigrationSafetyIT' --tests '*ReloadModeGuardIT'` exits 0 |
