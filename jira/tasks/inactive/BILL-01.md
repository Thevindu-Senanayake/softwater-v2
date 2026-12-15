---
id: BILL-01
summary: Billing schema verification, RLS tests and module skeleton with BillingProperties
epic: SW-7
module: billing
tier: 1
sprint: S3
due: 2026-12-04
estimate_days: 2
depends_on: [PI-02, T0-SPIKE-B]
blocks: [BILL-07, BILL-11, BILL-12, BILL-14, BILL-15, BILL-16, BILL-19, BILL-20, BILL-21, BILL-22, BILL-23, BILL-24, BILL-30, BILL-31]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["3", "9", "BILL-01"]
contracts: []
schema_files: [schema/billing/V1__billing_schema.sql, schema/billing/V2__billing_plan_postings.sql, schema/billing/V3__billing_rls.sql, schema/modules.txt]
subtasks:
  - { id: BILL-01.1, summary: "Module package-info contents, BillingProperties, ModuleCatalog order check", estimate_days: 1 }
  - { id: BILL-01.2, summary: "BillingFlywayIT, BillingRlsIT (I07), SchemaCheckTest", estimate_days: 1 }
---

## Goal

The `billing` module exists as an empty Spring Modulith module with its allowed dependency edges, named interfaces and configuration properties, and its three Flyway migrations (already written) are proven to migrate an empty database, re-run as a no-op and isolate tenants through RLS on all 23 tables. Every later billing task builds on this skeleton.

## Read first

- `specs/00-ARCHITECTURE.md` s3 (modules and schemas), s4 (module rules, allowed edges row `billing`), s6 (Flyway rule), s8 (definition of done)
- `specs/00-DECISIONS.md` D-006 (module graph), D-007 (one Flyway per module), D-023 (no billing sequence), D-047 (no `receipt_unrecognized` table), D-060 (`check-schema.sh` rules), D-077 (grant rule), D-081 (JdbcClient)
- `specs/04-billing.md` s3 (Database), s9 (implementation order and coding rules), card BILL-01
- `specs/06-contracts.md` s6 (database migration contract), s8 (`TenantContext.runAs`)
- `schema/billing/V1__billing_schema.sql`, `schema/billing/V2__billing_plan_postings.sql`, `schema/billing/V3__billing_rls.sql`
- `schema/modules.txt` (already lists `billing` after `inventory`)

## Preconditions

- PI-02 DONE: platform migrations with `platform.enable_tenant_rls` and `platform.grant_app` exist and `ModuleFlywayRunner` runs; `./gradlew :app:integrationTest --tests '*DatabaseBaselineIT'` exits 0.
- `bash tools/validate-schema.sh` prints `SCHEMA VALIDATION: PASS`.
- `tools/ci/check-schema.sh` exists (delivered by the platform tasks, D-060).
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `T0-SPIKE-B` provides `ModularityTests` and `AllowedEdgesTest` (app/src/test/java/com/softwater/architecture/).

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `schema/billing/V1__billing_schema.sql`, `V2__billing_plan_postings.sql`, `V3__billing_rls.sql` | verify only | no edit unless a check fails (then stop and report) |
| `B/package-info.java` | modify (stub created by T0-SPIKE-A, `@ApplicationModule` set by PI-01; content must equal this cell) | `@ApplicationModule(allowedDependencies = {"platform::api","identity::api","identity::events","ledger::api","ledger::events","customers::api","customers::events","inventory::api"})` |
| `B/api/package-info.java` | modify (created by T0-SPIKE-B; content must equal this cell) | `@NamedInterface("api")` |
| `B/api/event/package-info.java` | modify (created by T0-SPIKE-B; content must equal this cell) | `@NamedInterface("events")` |
| `B/internal/BillingProperties.java` | create | `@ConfigurationProperties("billing")`: `run.chunk-size=200`, `run.max-parallel=4`, `run.failure-mode`, `legacy-quirks.*` (builds BILL-02's pure `calc.Flags` from the Q1-Q11 values, G-95) |
| platform `ModuleCatalog.ORDER` | verify only | reads `schema/modules.txt` (PI-02); `billing` must come after `inventory`, before `notifications`; no edit of platform code |
| `schema/modules.txt` | verify | `billing` already last but one |
| `app/src/integrationTest/java/com/softwater/billing/BillingFlywayIT.java` | create | migrate, re-run, table count |
| `app/src/integrationTest/java/com/softwater/billing/BillingRlsIT.java` | create | I07 |
| `app/src/test/java/com/softwater/billing/SchemaCheckTest.java` | create | schema rules for `billing` |

## Behaviour

1. `ModuleFlywayRunner` migrates `billing` after `inventory`; history table `billing.flyway_schema_history`; versions 1..3; a second run applies nothing.
2. All 23 tables of s3 carry `org_id uuid not null` and RLS via `platform.enable_tenant_rls` (V3); `call platform.grant_app('billing')` ends V1 and V2; there is no `billing.id_sequence` and no `receipt_unrecognized` table.
3. With `app.org_id` = A, queries for rows of org B return 0 rows on every billing table; an empty tenant context returns 0 rows without an exception.
4. `BillingProperties` binds the defaults above; no business code exists in this task.

## Interfaces

- Module annotations in `B/package-info.java`, `B/api/package-info.java`, `B/api/event/package-info.java`.
- Configuration prefix `billing` (`billing.run.*`, `billing.legacy-quirks.*`).
- Tables: all 23 tables of `schema/billing/V1..V2` (read by tests only).

## Acceptance criteria

- [ ] `./gradlew :app:integrationTest --tests '*BillingFlywayIT'` exits 0 (migrates an empty DB; the re-run is a no-op).
- [ ] `./gradlew :app:integrationTest --tests '*BillingFlywayIT.tableCountIs24'` exits 0 (`select count(*) from pg_tables where schemaname='billing'` = 24: 23 tables + history).
- [ ] `bash tools/ci/check-schema.sh` exits 0.
- [ ] `./gradlew test --tests '*ModularityTests' --tests '*AllowedEdgesTest'` exits 0 with the edge list above.
- [ ] `./gradlew :app:integrationTest --tests '*BillingRlsIT'` exits 0 (I07).

## Tests to write

- `BillingFlywayIT` (integration): `migratesEmptyDatabase`, `rerunIsNoOp`, `tableCountIs24`.
- `BillingRlsIT` (integration, I07): tables taken from `pg_tables where schemaname='billing'`; org A context sees 0 rows of org B per table; empty context returns 0 rows and no exception.
- `SchemaCheckTest` (unit): no `billing.id_sequence`; every table has `org_id uuid not null` and an RLS call; `grant_app` present in V1 and V2.

## Out of scope

- Any Java business code (BILL-02 onward); seed data.
- Mapping rows of `schema/mapping/*.csv` (BILL-30).

## Assumptions and open questions

- A-GLB-03 (04 Assumptions): Boot 4 / Modulith 2 annotation details are PROVISIONAL until the T0 spikes pass. Default: follow the spike report. STOP-AND-ASK if the spike result contradicts the annotations above.
- Note (this brief): `schema/modules.txt` already contains `billing` in the required position; the card's "add" is a verification.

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
| BILL-01.1 | Module package-info contents, BillingProperties, ModuleCatalog order check | 1 d | `./gradlew test --tests '*ModularityTests' --tests '*AllowedEdgesTest'` exits 0 |
| BILL-01.2 | BillingFlywayIT, BillingRlsIT (I07), SchemaCheckTest | 1 d | `./gradlew :app:integrationTest --tests '*BillingFlywayIT' --tests '*BillingRlsIT'` exits 0 |

Zero overlap: each subtask starts after the one above passes its acceptance check.
