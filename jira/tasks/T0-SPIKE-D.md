---
id: T0-SPIKE-D
summary: Spike D: Hibernate 7 converter, ddl validate, JdbcClient, per-module Flyway, tenant datasource
epic: SW-2
module: platform
tier: 1
sprint: S1
due: 2026-11-20
estimate_days: 1.5
depends_on: [T0-SPIKE-A]
blocks: [BILL-08, LG-3, LG-5, LG-7, PI-02, PI-03, PI-04, PI-09]
labels: [v2-rewrite, platform, spike]
spec: specs/01-platform-and-identity.md
spec_sections: ["3.0", "3.3", "4.3", "4.7", "6 T0-SPIKE-D"]
contracts: [com.softwater.platform.api.tenant.TenantContext, com.softwater.platform.api.money.Money]
schema_files: [schema/platform/V1__platform_baseline.sql, schema/platform/V2__platform_modulith_events.sql, schema/platform/V3__platform_batch.sql, schema/platform/V4__platform_tooling_schemas.sql]
---

## Goal

The data layer of Boot 4 is proven on Postgres 16: per-module Flyway instances in the fixed order, a prototype `TenantAwareDataSource` plus transaction wrapper that pass I-RLS-RUNAS-1..5, a Hibernate 7 `AttributeConverter<Money,BigDecimal>` with `ddl-auto=validate`, `JdbcClient` batch and locking queries under RLS, and the JPA property names Boot 4 binds. `docs/boot4-spike.md` records S0-3, S0-7, S0-16, S0-17 and S0-18; PI-02, PI-04 and PI-09 depend on it.

## Read first

- `specs/00-ARCHITECTURE.md` s2 (technology), s8a (acceptance rule)
- `specs/00-DECISIONS.md` D-008 (stack), D-080 (five spike tasks), D-083 (mechanical acceptance)
- `specs/06-contracts.md` s9 (spike criteria table and provisional samples)
- `specs/00-ARCHITECTURE.md` s6 (database and Flyway rule)
- `specs/00-DECISIONS.md` D-019 (runAs semantics), D-081 (JPA vs JdbcClient)
- `specs/01-platform-and-identity.md` s3.0 (Flyway conventions), s3.3 (entity rules), s4.3 items 1-2 (tenant stack, transaction-aware switching), s4.7 (`Money`), s6 card T0-SPIKE-D, s7.2 rows I-RLS-RUNAS-1..5, s10 row A-PLT-07
- `specs/06-contracts.md` s6 (migration contract), s8 (runAs)
- `specs/02-ledger.md` s5.1
- `schema/modules.txt`
- `schema/platform/V1__platform_baseline.sql` (`current_org()`, `is_platform_scope()`, `enable_tenant_rls`)
- `contracts/src/main/java/com/softwater/platform/api/tenant/TenantContext.java`
- `contracts/src/main/java/com/softwater/platform/api/money/Money.java`

## Preconditions

- T0-SPIKE-A DONE: `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=A` exits 0.
- `bash tools/validate-schema.sh` prints `SCHEMA VALIDATION: PASS`.
- `bash contracts/compile.sh` exits 0.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/integrationTest/java/com/softwater/spike/{FlywaySpikeIT,TenantRunAsSpikeIT,HibernateConverterSpikeIT,JdbcClientSpikeIT,JpaPropertiesSpikeIT}.java` | create | S0-3, S0-7, S0-16, S0-17, S0-18 |
| `app/src/integrationTest/java/com/softwater/spike/ (sample entities)` | create | one sample entity per column family of S0-16 |
| `app/src/main/java/com/softwater/platform/internal/tenant/TenantAwareDataSource.java` | create | prototype; PI-04 hardens it |
| `app/src/main/java/com/softwater/platform/internal/tenant/TenantTransactionSupport.java` | create | prototype transaction wrapper; PI-04 hardens it |
| `docs/boot4-spike.md` | modify | append rows S0-3, S0-7, S0-16, S0-17, S0-18 |

## Behaviour

1. For every criterion of this spike, one row is appended to `docs/boot4-spike.md`: versions pinned with date, result `PASS` or `WAIVED D-nnn`, evidence command, required spec changes. Rows of other spikes are not edited.
2. Every version used is pinned in `gradle/libs.versions.toml` with the pin date.
3. A criterion that fails is NOT fixed inside the spike: its row names the replacement and the spec sections to change; it becomes `WAIVED` only through a new decision id present in `specs/00-DECISIONS.md`.
4. S0-3: `FlywaySpikeIT` - the per-module runner migrates an empty Postgres 16 container in the order of `schema/modules.txt`; seven `<schema>.flyway_schema_history` tables exist; adding a `V2` file to platform after identity `V1` is applied does not fail validation; two migrations with the same version in one module fail `SchemaRulesSpikeTest`.
5. S0-7: `TenantRunAsSpikeIT` - `TenantAwareDataSource` (a `DelegatingDataSource`, session-level `set_config(..., false)` at checkout) plus the transaction wrapper (transaction-local `select set_config('app.org_id', ?, true), set_config('app.scope', ?, true)` on push/pop) pass I-RLS-RUNAS-1..5; with an empty context `enable_tenant_rls` tables return zero rows and no exception.
6. S0-16: `HibernateConverterSpikeIT` - the Hibernate 7 `AttributeConverter<Money,BigDecimal>` round-trips `12.50`; with `spring.jpa.hibernate.ddl-auto=validate` the context starts against the migrated database for one sample entity per column family (uuid, `numeric(20,2)` via the converter, `timestamptz` as `Instant`, `integer`, `bigint generated always as identity`, and `text[]` or `jsonb` where a table has them).
7. S0-17: `JdbcClientSpikeIT` - `JdbcClient` and `NamedParameterJdbcTemplate` run (a) a 1,000-row `batchUpdate` into `ledger.journal_line` inside `TenantContext.runAs` with the update-count array asserted, (b) `select ... for update` ordered by id, (c) a `distinct on` query, all under RLS in the platform transaction manager.
8. S0-18: `JpaPropertiesSpikeIT` - effective `spring.jpa.open-in-view=false`, `hibernate.jdbc.time_zone=UTC` and second-level cache disabled are read back from the `SessionFactory` and `Environment`; the doc records the property names Boot 4 binds.

## Interfaces

- Platform objects of `schema/platform/V1..V4` (files in front matter); `ledger.journal_line` for S0-17 test data only; `identity.package` (column `rental numeric(20,2)`) for the S0-16 Money sample only, mapped by a test-only entity under `app/src/integrationTest/` (no platform table has a `numeric(20,2)` column; G-92).
- `TenantContext` and `Money` contracts (Read first).

## Acceptance criteria

- [ ] `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=D` exits 0 (every row of spike D is `PASS` or `WAIVED D-nnn` with the id present in `specs/00-DECISIONS.md`; every named test class exists and is green).
- [ ] `./gradlew integrationTest --tests '*SpikeIT'` exits 0 for `FlywaySpikeIT`, `TenantRunAsSpikeIT`, `HibernateConverterSpikeIT`, `JdbcClientSpikeIT`, `JpaPropertiesSpikeIT`.

## Tests to write

- Integration (Testcontainers Postgres 16): `FlywaySpikeIT`, `TenantRunAsSpikeIT` (I-RLS-RUNAS-1..5), `HibernateConverterSpikeIT`, `JdbcClientSpikeIT`, `JpaPropertiesSpikeIT`.

## Out of scope

- Platform tables beyond `schema/platform/V1..V4`.
- Production `ModuleFlywayRunner`/`ModuleCatalog` (PI-02); hardened tenancy and ArchUnit rule 9 (PI-04); production identity entities (PI-09; the S0-16 test-only mapping of `identity.package` is not one, G-92).

## Assumptions and open questions

- A-GLB-03 (spec 01 s10): Boot 4 / Modulith 2 / Jackson 3 / Batch 6 / Security 7 API details are PROVISIONAL; this spike decides them. Default: record the observed result. STOP-AND-ASK: yes - a criterion that cannot be met is recorded with a proposed replacement and raised to the tech lead; never silently swap a library.
- A-PLT-07 (spec 01 s10): `TenantAwareDataSource` and the transaction wrapper are prototyped here and hardened by PI-04. STOP-AND-ASK: no.
- OQ-2 (this brief): S0-17 writes into `ledger.journal_line` (created in `schema/ledger/V1__ledger_core.sql`), which belongs to the ledger module. Default: apply the `schema/ledger/` files with the per-module runner in the test container; test data only. STOP-AND-ASK: no.
- Resolved (D-098): the `integrationTest` source set is declared by T0-SPIKE-A, a prerequisite of this task; PI-01 only adds `e2eTest` and wires `integrationTest` into `check`. Until PI-01 is DONE, run integration classes with `./gradlew integrationTest` explicitly. STOP-AND-ASK: yes, only if `./gradlew integrationTest` does not exist when the task starts (T0-SPIKE-A incomplete).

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

Spike tasks: "T0-SPIKE" in the last rule above means the five tasks T0-SPIKE-A..E (D-080); a criterion that fails is recorded, not fixed, in this task.

## Subtasks

None: the estimate (1.5 d) is below 2 days (09 s2 item 12); the task is one pull request.
