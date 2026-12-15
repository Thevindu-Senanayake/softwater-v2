---
id: TM-06A
summary: Migration engine: tools/migrate CLI, migration-lib, CSV mapping, transforms, ids, coverage IT
epic: SW-8
module: migration
tier: 2
sprint: S10
due: 2027-01-19
estimate_days: 5
depends_on: [PI-02, TM-03]
blocks: [CUST-15, INV-9, LG-12, PI-17, TM-06B, TM-07, TM-08, TM-09]
labels: [v2-rewrite, migration]
spec: specs/07-testing-and-migration.md
spec_sections: ["3.1", "3.2", "3.3", "3.4", "3.4.1", "3.5", "9.2 TM-06A"]
contracts: []
schema_files: [schema/platform/V4__platform_tooling_schemas.sql, schema/mapping/v1-to-v2.csv, schema/mapping/not-migrated.csv, schema/mapping/generated-columns.csv, schema/mapping/v1-entities.csv, schema/ledger/V3__ledger_integrity.sql]
subtasks:
  - { id: TM-06A.1, summary: "Gradle subprojects tools/migrate and migration-lib, Picocli CLI, mysql and jsonl sources, CSV reader", estimate_days: 1.5 }
  - { id: TM-06A.2, summary: "Transform vocabulary of 3.4.1 and type rules of 3.3 with NfcNormalization and ZoneConversion tests", estimate_days: 1.5 }
  - { id: TM-06A.3, summary: "Id strategy of 3.2, migration state tables, load order, OrgIdMapTest and MasterLoadIdempotencyIT", estimate_days: 1 }
  - { id: TM-06A.4, summary: "MappingCoversSchemaIT re-implementing checks M1-M5 against the Flyway container", estimate_days: 1 }
---

## Goal

`tools/migrate` (the only migration tool, D-029) loads v1 data into the v2 schemas driven solely by the mapping CSVs: sources MySQL and JSONL, the transform vocabulary implemented once in `:migration-lib` (reused by `goldenMasterTest`), the id strategy, checkpoints and idempotent re-runs. `MappingCoversSchemaIT` proves the CSVs cover the Flyway-migrated schema. Module tasks (PI-17, LG-12, CUST-15) and TM-06B/07/08/09 build on it.

## Read first

- `specs/00-ARCHITECTURE.md` s3 (modules and schemas), s6 (Flyway rule D-007), s9 DEV-B01 (`app.scope='ALL'`), DEV-B06 (connection id text), DEV-B12, DEV-B13
- `specs/00-DECISIONS.md` D-012 (org id), D-015 (integer readings), D-023 (id stores to owning module), D-026 (unbalanced pairs accepted and logged), D-029 (one tool), D-033 (zone), D-049, D-063 (`billTaskId` unchanged), D-069, D-073
- `specs/07-testing-and-migration.md` s3.1 (CLI, roles, `--source-zone` mandatory, state tables), s3.2 (id table), s3.3 (type, charset, time, money rules), s3.4 and s3.4.1 (files, per-database special rules, transform vocabulary), s3.5 (load order and parallelism), s1.5 (template database), s9.1 X7, s9.2 card TM-06A
- `specs/06-contracts.md` s6 (database migration contract), s8a (`runAsPlatform` allow-list)
- `specs/02-ledger.md` s10.1 (ledger rule; implemented in TM-07, only referenced here)
- `schema/platform/V4__platform_tooling_schemas.sql` (`migration.run`, `id_map`, `checkpoint`, `anomaly`, `org_state`), `schema/ledger/V3__ledger_integrity.sql` (`trg_pairs_balanced`, `is_migrated`)
- `schema/mapping/v1-to-v2.csv`, `schema/mapping/not-migrated.csv`, `schema/mapping/generated-columns.csv`, `schema/mapping/v1-entities.csv`, `tools/validate-mapping.sh` (checks M1-M8)
- `$V1_REPO/src/org-service/src/org/org-id-store/org-id-store.service.ts` (line 29), `$V1_REPO/src/connection-service/src/common/schema/connection.entity.ts` (lines 28-29), `$V1_REPO/src/auth-user-service/src/common/schema/customer.entity.ts` (lines 14-16), `$V1_REPO/src/connection-service/src/common/schema/meter-reading.entity.ts` (lines 30-31)

## Preconditions

- PI-02 DONE: `ModuleFlywayRunner` exists; `bash tools/validate-schema.sh` prints `SCHEMA VALIDATION: PASS`.
- TM-03 DONE: `tools/migrate/src/test/resources/v1-schema.sql` exists; `node tools/migrate/docs/check-inventory.js` exits 0.
- `bash tools/validate-mapping.sh` prints `MAPPING VALIDATION: PASS`.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `settings.gradle.kts` | modify | include `:migration-lib` and `:tools:migrate` (settings entries only) |
| `migration-lib/**` | create | transform vocabulary, CSV reader, mappers; reuses `Money` from `app` |
| `tools/migrate/**` | create | Picocli CLI `run`, `verify` (stub, TM-07), `status`; sources `mysql`, `jsonl`; engine, checkpoints |
| `tools/migrate/src/test/resources/jsonl-fixtures/**` | create | JSONL fixtures for tests |
| `app/src/integrationTest/java/com/softwater/testing/MappingCoversSchemaIT.java` | create | checks M1-M5 against the migrated container |
| `tools/migrate/src/integrationTest/java/com/softwater/migrate/MasterLoadIdempotencyIT.java` | create | two loads, equal hash |
| `tools/migrate/src/test/java/com/softwater/migrate/{OrgIdMapTest,NfcNormalizationTest,ZoneConversionTest}.java` | create | unit tests of the Tests section |

## Behaviour

1. CLI: `migrate run --source mysql://...|jsonl:<dir> --target jdbc:postgresql://... --source-zone <zone> [--org <ORG-code>]... [--tables a,b] [--mode load|reload|verify] [--dry-run] [--parallel 4] [--batch 5000]`; `migrate status --target ...`. Configuration only from env vars (`MIGRATE_SOURCE_URL`, `MIGRATE_TARGET_URL`); secrets never printed; never writes to MySQL. Target role `softwater_owner` with `app.scope='ALL'`.
2. The CSVs are the only mapping source; each `transform` name of s3.4.1 is implemented once in `:migration-lib`.
3. Ids per s3.2: business strings verbatim (duplicate -> `ERROR CODE_DUPLICATE`, row skipped); uuid keys `UUID_CAST` (non-uuid -> `uuid_v5`, `migration.id_map` row, `WARN ID_NOT_UUID`); `ORG<n>` -> new uuid in `migration.id_map(source_db='ORG', source_table='organization', ...)`, unknown code -> `ERROR ORG_UNKNOWN`, empty `orgId` on `user` -> `org_id = null`; `IDMAP_NEW_UUID` / `IDMAP_LOOKUP(<table>)`; `billTaskId` copied unchanged.
4. Types per s3.3: decimals read as strings, `SCALE_GT_2` WARN + HALF_UP; `DECIMAL_FROM_INT`; readings `integer`; `ZONE_TS` with `--source-zone`, microseconds kept; `ZONE_DATE`; `ENUM_TEXT` unknown -> `ERROR ENUM_UNKNOWN`; `BOOL_NULL_FALSE` + INFO; text NFC-normalised, `WARN DUPLICATE_UNDER_CI`; soft-deleted transactional rows excluded with `SOFT_DELETED_EXCLUDED`; `ENCRYPT_SECRET`; `STORAGE_KEY`.
5. Load order of s3.5 steps 1-8 per org; `--parallel N` orgs; chunks by `(orgId, id)` with `migration.checkpoint`; ledger entries inserted with `is_migrated = true`; no trigger disabled in `load`.
6. Re-run: masters upsert by v1 id (`ON CONFLICT`), transactional rows `ON CONFLICT DO NOTHING`; a second load gives an identical result hash.

## Interfaces

- Tables `migration.run`, `migration.id_map`, `migration.checkpoint`, `migration.anomaly` (`schema/platform/V4__platform_tooling_schemas.sql`); target tables of `schema/mapping/v1-to-v2.csv`.
- Gradle tasks `:tools:migrate:test`, `:tools:migrate:integrationTest`.

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*MappingCoversSchemaIT'` exits 0 (checks M1-M5 of `tools/validate-mapping.sh` against the migrated container).
- [ ] `./gradlew :tools:migrate:integrationTest --tests '*MasterLoadIdempotencyIT'` exits 0 (masters and customers graph load twice with identical result hash).
- [ ] `./gradlew :tools:migrate:test` exits 0 including `OrgIdMapTest` (`ORG12` -> uuid, unknown code -> `ORG_UNKNOWN`), `NfcNormalizationTest`, `ZoneConversionTest`.

## Tests to write

- `MappingCoversSchemaIT` (integration): M1-M5 against Flyway schema.
- `MasterLoadIdempotencyIT` (integration): two loads, equal hash.
- `OrgIdMapTest` (unit): mapping and `ORG_UNKNOWN`.
- `NfcNormalizationTest` (unit): `නම` / `தமிழ்` byte equality after NFC; `DUPLICATE_UNDER_CI`.
- `ZoneConversionTest` (unit): `Asia/Colombo` -> `timestamptz`, month-boundary case, microseconds kept.

## Out of scope

- Anomaly report, `--dry-run`, `--mode reload` (TM-06B); ledger and stock rebuild and `migrate verify` checks (TM-07); reconciliation (TM-08); module mapping rows (PI-17, LG-12, CUST-15, INV-9).

## Assumptions and open questions

- A-MIG-02: `--source-zone Asia/Colombo` always passed explicitly. A-MIG-03 CONFIRMED. A-MIG-19: empty `orgId` for ADMIN/OBSERVER -> null. None STOP-AND-ASK.
- `settings.gradle.kts` is owned by 01 (D-039); this task adds only the two include entries the card requires (`:migration-lib` settings entry). Not STOP-AND-ASK.
- `--mode verify` and `migrate verify` are wired as commands here; their checks are TM-07.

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
| TM-06A.1 | Gradle subprojects tools/migrate and migration-lib, Picocli CLI, mysql and jsonl sources, CSV reader | 1.5 d | `./gradlew :tools:migrate:test` exits 0 with a CSV-reader test |
| TM-06A.2 | Transform vocabulary of 3.4.1 and type rules of 3.3 with NfcNormalization and ZoneConversion tests | 1.5 d | `./gradlew :tools:migrate:test --tests '*NfcNormalizationTest' --tests '*ZoneConversionTest'` exits 0 |
| TM-06A.3 | Id strategy of 3.2, migration state tables, load order, OrgIdMapTest and MasterLoadIdempotencyIT | 1 d | `./gradlew :tools:migrate:integrationTest --tests '*MasterLoadIdempotencyIT'` exits 0 |
| TM-06A.4 | MappingCoversSchemaIT re-implementing checks M1-M5 against the Flyway container | 1 d | `./gradlew integrationTest --tests '*MappingCoversSchemaIT'` exits 0 |
