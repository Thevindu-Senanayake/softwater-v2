---
id: T0-SPIKE-C
summary: Spike C: Spring Batch 6 tenancy and control, retry API, Testcontainers 2
epic: SW-2
module: platform
tier: 1
sprint: S1
due: 2026-11-20
estimate_days: 1.5
depends_on: [T0-SPIKE-A]
blocks: [BILL-08, BILL-09, BILL-10, LG-6, LG-8, PI-02, TM-01]
labels: [v2-rewrite, platform, spike]
spec: specs/01-platform-and-identity.md
spec_sections: ["6 T0-SPIKE-C"]
contracts: [com.softwater.platform.api.tenant.TenantContext]
schema_files: [schema/platform/V3__platform_batch.sql]
---

## Goal

Spring Batch 6 runs partitioned, tenant-scoped chunks on the `platform.batch_` tables, can be stopped and restarted, the retry API of Framework 7 (or Spring Retry) is named, and Testcontainers 2 starts Postgres 16 with the roles script. `docs/boot4-spike.md` records S0-9, S0-10, S0-14 and S0-15; the bill-run (BILL-08..BILL-10) and the ledger tasks LG-6, LG-8 build on this record.

## Read first

- `specs/00-ARCHITECTURE.md` s2 (technology), s8a (acceptance rule)
- `specs/00-DECISIONS.md` D-008 (stack), D-080 (five spike tasks), D-083 (mechanical acceptance)
- `specs/06-contracts.md` s9 (spike criteria table and provisional samples)
- `specs/01-platform-and-identity.md` s6 card T0-SPIKE-C, s4.3 item 4 (`TenantStepListener`), s3.1 (V3 batch tables), s10 rows A-PLT-02, A-PLT-04, A-PLT-07
- `specs/04-billing.md` s5.2, s5.3 (bill-run job usage)
- `specs/02-ledger.md` s5.1 (retry usage)
- `specs/07-testing-and-migration.md` s1.4, s1.5 (Testcontainers snippet marked PROVISIONAL)
- `schema/platform/V3__platform_batch.sql`
- `contracts/src/main/java/com/softwater/platform/api/tenant/TenantContext.java`

## Preconditions

- T0-SPIKE-A DONE: `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=A` exits 0.
- `docker/postgres/init/01-roles.sql` exists (roles `softwater_owner`, `softwater_app`).
- `bash contracts/compile.sh` exits 0.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/integrationTest/java/com/softwater/spike/{BatchTenantSpikeIT,BatchControlSpikeIT,TestcontainersSpikeIT}.java` | create | S0-9, S0-14, S0-15 |
| `app/src/test/java/com/softwater/spike/RetrySpikeTest.java` | create | S0-10 |
| `docs/boot4-spike.md` | modify | append rows S0-9, S0-10, S0-14, S0-15 |

## Behaviour

1. For every criterion of this spike, one row is appended to `docs/boot4-spike.md`: versions pinned with date, result `PASS` or `WAIVED D-nnn`, evidence command, required spec changes. Rows of other spikes are not edited.
2. Every version used is pinned in `gradle/libs.versions.toml` with the pin date.
3. A criterion that fails is NOT fixed inside the spike: its row names the replacement and the spec sections to change; it becomes `WAIVED` only through a new decision id present in `specs/00-DECISIONS.md`.
4. S0-9: `BatchTenantSpikeIT` - Spring Batch 6 uses table prefix `platform.batch_` and its DDL equals `schema/platform/V3__platform_batch.sql` (diff recorded); a partitioned step (`TaskExecutorPartitionHandler` or its named successor) runs two partitions, each inside `TenantStepListener`, writing rows for two organisations that RLS keeps apart.
5. S0-10: the retry API is named (Framework 7 core retry or Spring Retry); `RetrySpikeTest` shows 3 attempts with backoff then success, and a non-retryable exception is not retried; the doc lists the lines of `02-ledger.md` s5.1 and `04-billing.md` s5.3 to change.
6. S0-14: `BatchControlSpikeIT` - `JobOperator.stop` on a running chunked job ends it in status STOPPED between chunks; restart of a FAILED execution resumes after the last committed chunk; `JobLauncherTestUtils` (or its named successor) launches a job in a test.
7. S0-15: `TestcontainersSpikeIT` with Testcontainers 2.x starts `postgres:16` using the class and package names recorded in the doc (they replace the 1.x-style `new PostgreSQLContainer<>("postgres:16")` of 07 s1.5; PI-01 uses the recorded names when it creates `PostgresTestContainer`, D-098) and runs `docker/postgres/init/01-roles.sql`; the `KafkaContainer` class name is recorded, not started.

## Interfaces

- Tables `platform.batch_*` (diff against `schema/platform/V3__platform_batch.sql`, read only).
- `TenantContext.runAs` from `contracts/src/main/java/com/softwater/platform/api/tenant/TenantContext.java`.

## Acceptance criteria

- [ ] `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=C` exits 0 (every row of spike C is `PASS` or `WAIVED D-nnn` with the id present in `specs/00-DECISIONS.md`; every named test class exists and is green).
- [ ] `./gradlew integrationTest --tests '*BatchTenantSpikeIT' --tests '*BatchControlSpikeIT' --tests '*TestcontainersSpikeIT'` exits 0.

## Tests to write

- Integration: `BatchTenantSpikeIT`, `BatchControlSpikeIT`, `TestcontainersSpikeIT`.
- Unit: `RetrySpikeTest` (3 attempts then success; non-retryable not retried).

## Out of scope

- The bill-run job (BILL-08).
- Hardened `TenantStepListener` (PI-04); editing `schema/platform/V3__platform_batch.sql` (PI-02 applies listed changes).

## Assumptions and open questions

- A-GLB-03 (spec 01 s10): Boot 4 / Modulith 2 / Jackson 3 / Batch 6 / Security 7 API details are PROVISIONAL; this spike decides them. Default: record the observed result. STOP-AND-ASK: yes - a criterion that cannot be met is recorded with a proposed replacement and raised to the tech lead; never silently swap a library.
- A-PLT-02 (spec 01 s10): Spring Batch 6 DDL for `platform.batch_*` is unverified. Default: V3 as written (Batch 5 schema with prefix). STOP-AND-ASK: yes until S0-9 records the diff.
- OQ-2 (this brief): S0-9 needs a `TenantStepListener` and a tenant-aware datasource, which T0-SPIKE-D prototypes and PI-04 hardens; neither is a prerequisite. Default: a test-local listener under `app/src/integrationTest/java/com/softwater/spike/`. STOP-AND-ASK: no.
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
