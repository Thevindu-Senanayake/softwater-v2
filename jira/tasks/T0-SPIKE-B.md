---
id: T0-SPIKE-B
summary: Spike B: Spring Modulith 2 verification, named interfaces and event delivery classes
epic: SW-2
module: platform
tier: 1
sprint: S1
due: 2026-11-20
estimate_days: 1
depends_on: [T0-SPIKE-A]
blocks: [BILL-01, CUST-1, INV-1, NOT-1, PI-01, PI-06, TM-02]
labels: [v2-rewrite, platform, spike]
spec: specs/01-platform-and-identity.md
spec_sections: ["2.1", "4.8", "4.14", "6 T0-SPIKE-B"]
contracts: []
schema_files: [schema/platform/V2__platform_modulith_events.sql]
---

## Goal

Spring Modulith 2 verifies the seven-module structure against the allowed-edges table, `@NamedInterface("api")` on every `platform.api.*` package merges into one interface `platform::api`, and SYNC and ASYNC event delivery behave as D-011 requires. `docs/boot4-spike.md` records S0-4, S0-5 and S0-8, including the column diff of `platform.event_publication` against `schema/platform/V2__platform_modulith_events.sql`.

## Read first

- `specs/00-ARCHITECTURE.md` s2 (technology), s8a (acceptance rule)
- `specs/00-DECISIONS.md` D-008 (stack), D-080 (five spike tasks), D-083 (mechanical acceptance)
- `specs/06-contracts.md` s9 (spike criteria table and provisional samples)
- `specs/00-ARCHITECTURE.md` s4 (allowed dependency edges table, named interfaces, event delivery classes rule 6)
- `specs/00-DECISIONS.md` D-011 (SYNC/ASYNC delivery)
- `specs/01-platform-and-identity.md` s2.1 (packages, module metadata, named interfaces), s4.8 (delivery classes), s4.14 (`ModularityTests`, `AllowedEdgesTest`), s6 card T0-SPIKE-B, s10 rows A-PLT-01, A-PLT-04, A-PLT-07
- `schema/platform/V2__platform_modulith_events.sql`

## Preconditions

- T0-SPIKE-A DONE: `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=A` exits 0.
- `bash contracts/compile.sh` exits 0.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/test/resources/allowed-edges.csv` | create | machine copy of the table in `00-ARCHITECTURE.md` s4 |
| `app/src/main/java/com/softwater/SoftwaterApplication.java` | create | `@SpringBootApplication`, `@ConfigurationPropertiesScan` (spec 01 s4); needed by `ApplicationModules.of(SoftwaterApplication.class)` in S0-4; PI-01 completes it (G-90) |
| `app/src/main/java/com/softwater/{platform,identity,ledger,customers,inventory,billing,notifications}/package-info.java` | modify | `@ApplicationModule(allowedDependencies = {...})` from `00-ARCHITECTURE.md` s4, so `verify()` checks the allowed-edges table (G-90) |
| `app/build.gradle.kts` | modify | add `B` to the spikes whose report gate sees the `integrationTest` classpath (`ModulithEventsSpikeIT`, G-90) |
| `app/src/test/java/com/softwater/architecture/{ModularityTests,ModularityNegativeTest,AllowedEdgesTest}.java` | create | S0-4, S0-5 |
| `app/src/integrationTest/java/com/softwater/spike/ModulithEventsSpikeIT.java` | create | S0-8 |
| `app/src/main/java/com/softwater/platform/api/{tenant,security,error,event,task,money,id,paging,idempotency,time,audit,files,crypto,installment}/package-info.java` | create | `@NamedInterface("api")` on each of the 14 packages |
| `app/src/main/java/com/softwater/<m>/api/package-info.java and .../api/event/package-info.java` | create | `@NamedInterface("api")` and `@NamedInterface("events")` for the six business modules |
| `docs/boot4-spike.md` | modify | append rows S0-4, S0-5, S0-8 |

## Behaviour

1. For every criterion of this spike, one row is appended to `docs/boot4-spike.md`: versions pinned with date, result `PASS` or `WAIVED D-nnn`, evidence command, required spec changes. Rows of other spikes are not edited.
2. Every version used is pinned in `gradle/libs.versions.toml` with the pin date.
3. A criterion that fails is NOT fixed inside the spike: its row names the replacement and the spec sections to change; it becomes `WAIVED` only through a new decision id present in `specs/00-DECISIONS.md`.
4. S0-4: `ModularityTests` runs `ApplicationModules.of(SoftwaterApplication.class).verify()` and passes with the allowed-edges table; `ModularityNegativeTest` (a class importing `billing.internal` from `customers`) makes `verify()` throw; several `platform.api.*` packages annotated `@NamedInterface("api")` form one interface `platform::api` (names `platform::api-tenant` do not exist); an `api` package split between the `contracts` jar and `app` works.
5. S0-5: `AllowedEdgesTest` reads `app/src/test/resources/allowed-edges.csv` and it equals the actual module graph (platform: none; identity: `platform::api`; the other rows as in `00-ARCHITECTURE.md` s4).
6. S0-8: `ModulithEventsSpikeIT` - an `@ApplicationModuleListener` runs after commit; the JDBC event-publication table is `platform.event_publication` and its columns equal `V2__platform_modulith_events.sql` (diff recorded; mismatches listed as required changes to V2, which PI-02 applies before first merge); a plain `@EventListener` + `@Transactional(MANDATORY)` runs in the publisher transaction and its exception rolls the publisher back.
7. PI-01 does not create the named-interface `package-info.java` files, `ModularityTests` or `AllowedEdgesTest`; only this task does (A-PLT-07).

## Interfaces

- Table `platform.event_publication` (read only; defined in `schema/platform/V2__platform_modulith_events.sql`).
- No endpoint and no contract change.

## Acceptance criteria

- [ ] `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=B` exits 0 (every row of spike B is `PASS` or `WAIVED D-nnn` with the id present in `specs/00-DECISIONS.md`; every named test class exists and is green).
- [ ] `./gradlew test --tests '*ModularityTests' --tests '*AllowedEdgesTest' --tests '*ModularityNegativeTest'` exits 0 (`ModularityNegativeTest` asserts that `verify()` throws).

## Tests to write

- Unit/architecture: `ModularityTests`, `ModularityNegativeTest`, `AllowedEdgesTest`.
- Integration: `ModulithEventsSpikeIT` (after-commit listener, column diff, SYNC rollback).

## Out of scope

- Module code and real events (PI-06 and module tasks).
- Editing `schema/platform/V2__platform_modulith_events.sql` (PI-02 applies listed changes).

## Assumptions and open questions

- A-GLB-03 (spec 01 s10): Boot 4 / Modulith 2 / Jackson 3 / Batch 6 / Security 7 API details are PROVISIONAL; this spike decides them. Default: record the observed result. STOP-AND-ASK: yes - a criterion that cannot be met is recorded with a proposed replacement and raised to the tech lead; never silently swap a library.
- A-PLT-01 (spec 01 s10): the column list of `platform.event_publication` for the pinned Modulith is unverified. Default: V2 as written. STOP-AND-ASK: yes until this spike records the diff.
- A-PLT-07 (spec 01 s10): overlapping files with PI-01 are owned as stated in Behaviour 7; the later merge rebases. STOP-AND-ASK: no.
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

None: the estimate (1 d) is below 2 days (09 s2 item 12); the task is one pull request.
