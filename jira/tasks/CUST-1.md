---
id: CUST-1
summary: Customers module skeleton, Flyway wiring and RLS test harness
epic: SW-5
module: customers
tier: 1
sprint: S3
due: 2026-12-04
estimate_days: 2
depends_on: [PI-02, PI-04, T0-SPIKE-B]
blocks: [CUST-3, CUST-5]
labels: [v2-rewrite, customers, schema]
spec: specs/03-customers.md
spec_sections: ["2", "2.1", "2.2", "9.2", "CUST-1"]
contracts: [com.softwater.platform.api.tenant.TenantContext]
schema_files: [schema/customers/V1__customers_ids_people.sql, schema/customers/V2__customers_tariff_connection.sql, schema/customers/V3__customers_metering.sql, schema/customers/V4__customers_plans.sql, schema/customers/V5__customers_rls.sql]
subtasks:
  - { id: CUST-1.1, summary: "Module package-info files, named interfaces and empty internal packages", estimate_days: 1 }
  - { id: CUST-1.2, summary: "PostgresIT base, SchemaIT and RlsCoverageIT over all 29 tables", estimate_days: 1 }
---

## Goal

The `customers` module exists as an empty Spring Modulith module with its allowed dependencies declared, its two named interfaces (`api`, `events`) and its internal package layout, and its five Flyway files V1..V5 are applied by the platform `ModuleFlywayRunner`. Integration tests prove the schema migrates on an empty database and that every one of the 29 tables is tenant-isolated by RLS. Every later CUST task builds on this skeleton.

## Read first

- `specs/00-ARCHITECTURE.md` s3 (module table), s4 rules 1, 4, 5, 8 (allowed edges, RLS), s6 (Flyway rule D-007), s7 (repository layout)
- `specs/00-DECISIONS.md` D-006 (module graph), D-007 (one Flyway instance per module), D-077 (`grant_app` rule)
- `specs/03-customers.md` header paragraph (schema `customers`, `db/migration/customers`), s2 conventions, s2.1 (migration files and column decisions), s2.2, s9.2 bullets `PostgresIT`, `RlsCoverageIT`, `SchemaIT`, s11 first item, card CUST-1 in "Jira-ready task list"
- `specs/06-contracts.md` s6 (database migration contract, s6.2 rules, s6.4 file names, s6.5 schema-check rules)
- `contracts/src/main/java/com/softwater/platform/api/tenant/TenantContext.java`
- `schema/customers/V1__customers_ids_people.sql`, `schema/customers/V2__customers_tariff_connection.sql`, `schema/customers/V3__customers_metering.sql`, `schema/customers/V4__customers_plans.sql`, `schema/customers/V5__customers_rls.sql`

## Preconditions

- PI-02 DONE (`ModuleFlywayRunner`, Testcontainers baseline): `./gradlew integrationTest --tests '*DatabaseBaselineIT'` exits 0.
- PI-04 DONE (`TenantContext`, tenant filter setting `app.org_id`).
- `bash tools/validate-schema.sh` prints `SCHEMA VALIDATION: PASS` (the customers SQL files already exist).
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `T0-SPIKE-B` provides `ModularityTests` and `AllowedEdgesTest` (app/src/test/java/com/softwater/architecture/).

## Files to create or modify

Paths: `C/` = `app/src/main/java/com/softwater/customers/`; `IT/` = `app/src/integrationTest/java/com/softwater/customers/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `C/package-info.java` | modify (stub created by T0-SPIKE-A, `@ApplicationModule` set by PI-01; content must equal this cell) | `@ApplicationModule(allowedDependencies={"platform::api","identity::api","identity::events"})` |
| `C/api/package-info.java` | modify (created by T0-SPIKE-B; content must equal this cell) | `@NamedInterface("api")` |
| `C/api/event/package-info.java` | modify (created by T0-SPIKE-B; content must equal this cell) | `@NamedInterface("events")` |
| `C/internal/{ids,people,connection,metering,tariff,plans}/package-info.java` | create | empty internal packages |
| `IT/PostgresIT.java` | create | base class: Flyway runner as `softwater_owner`, connection as `softwater_app` |
| `IT/RlsCoverageIT.java` | create | RLS coverage over every `customers` table |
| `IT/SchemaIT.java` | create | migration and constraint checks |

## Behaviour

1. On application start the per-module Flyway runner migrates schema `customers` from `db/migration/customers` with V1..V5 (plain integer versions, history table `customers.flyway_schema_history`); Spring's Flyway autoconfiguration stays disabled.
2. No business code exists beyond wiring; the module imports only `platform::api`, `identity::api`, `identity::events`.
3. Every table in schema `customers` (29, discovered from `information_schema`) has `force row level security` and policy `tenant_isolation` created through `platform.enable_tenant_rls`.
4. A row inserted as org A is invisible as org B (0 rows); an insert with a wrong `org_id` fails; an empty tenant context returns 0 rows without error.
5. `ux_connected_meter_one_active` rejects a second active `connected_meter` for one connection; `unique_name_org_id` rejects a duplicate tariff name in one org; table `tariff` has no column `version` or `effective_from` (D-032).

## Interfaces

- Module annotations: `@ApplicationModule`, `@NamedInterface` (Spring Modulith; PROVISIONAL until T0-SPIKE-B).
- Tables: all 29 of `schema/customers/V1..V5` (read-only for this task).
- `TenantContext` (`contracts/src/main/java/com/softwater/platform/api/tenant/TenantContext.java`) to switch org in tests.

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*SchemaIT' --tests '*RlsCoverageIT'` exits 0.
- [ ] `./gradlew test --tests '*ModularityTests' --tests '*AllowedEdgesTest'` exits 0.
- [ ] `bash tools/ci/check-schema.sh` exits 0 and `bash tools/validate-schema.sh` prints `SCHEMA VALIDATION: PASS`.

## Tests to write

- `RlsCoverageIT.everyTableForcedRlsAndIsolated` (integration): Behaviour 3 and 4 for every discovered table.
- `SchemaIT.migratesEmptyDb` (integration): V1..V5 apply on an empty Postgres 16.
- `SchemaIT.oneActiveMeterConstraint` (integration): second active meter rejected by `ux_connected_meter_one_active`.
- `SchemaIT.noTariffVersionColumns` (integration): no `version` / `effective_from` on `customers.tariff`; duplicate tariff name rejected by `unique_name_org_id`.

## Out of scope

- Any business logic (CUST-3 onward); contract fakes (CUST-2); changing the SQL files under `schema/customers/`.

## Assumptions and open questions

- A-GLB-03: Modulith 2 annotation details are PROVISIONAL until T0-SPIKE-A..E pass; STOP-AND-ASK if the spike result contradicts the annotations above.
- `tools/ci/check-schema.sh` is created by PI-02 (subtask PI-02.2); it does not exist before PI-02 is DONE. Not STOP-AND-ASK.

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
| CUST-1.1 | Module package-info files, named interfaces and empty internal packages | 1 d | `./gradlew test --tests '*ModularityTests' --tests '*AllowedEdgesTest'` exits 0 |
| CUST-1.2 | PostgresIT base, SchemaIT and RlsCoverageIT over all 29 tables | 1 d | `./gradlew integrationTest --tests '*SchemaIT' --tests '*RlsCoverageIT'` exits 0 |
