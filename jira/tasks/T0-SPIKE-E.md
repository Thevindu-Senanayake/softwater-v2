---
id: T0-SPIKE-E
summary: Spike E: Micrometer, OTLP and JSON logs, datasource-proxy query counting, pitest and test-retry
epic: SW-2
module: platform
tier: 1
sprint: S1
due: 2026-11-20
estimate_days: 1
depends_on: [T0-SPIKE-A]
blocks: [BILL-08, BILL-27A, BILL-31, CUST-11, CUST-16, CUST-17, CUST-18, CUST-19, CUST-5, CUST-6, CUST-7, CUST-8, PI-08, TM-01]
labels: [v2-rewrite, platform, spike]
spec: specs/01-platform-and-identity.md
spec_sections: ["4.11", "6 T0-SPIKE-E"]
contracts: []
schema_files: []
---

## Goal

The observability property names of Boot 4 (Prometheus scrape, OTLP trace export, one-JSON-object console logs with `traceId` and MDC `orgId`), statement counting with datasource-proxy through `QueryCountAssert`, and the pitest and test-retry Gradle plugins are proven and recorded as S0-19, S0-20 and S0-21 in `docs/boot4-spike.md`. PI-08, CUST-16, BILL-27A and TM-01 build on this record.

## Read first

- `specs/00-ARCHITECTURE.md` s2 (technology), s8a (acceptance rule)
- `specs/00-DECISIONS.md` D-008 (stack), D-080 (five spike tasks), D-083 (mechanical acceptance)
- `specs/06-contracts.md` s9 (spike criteria table and provisional samples)
- `specs/01-platform-and-identity.md` s4.11 (observability), s6 card T0-SPIKE-E
- `specs/03-customers.md` s9.5 (query-count use)
- `specs/04-billing.md` item I08
- `specs/07-testing-and-migration.md` s1.3 (pitest 1.15.0, junit5 plugin 1.2.1, test-retry 1.5.10 PROVISIONAL)

## Preconditions

- T0-SPIKE-A DONE: `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=A` exits 0.
- `bash contracts/compile.sh` exits 0.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/integrationTest/java/com/softwater/spike/{ObservabilitySpikeIT,QueryCountSpikeIT}.java` | create | S0-19, S0-20 |
| `app/src/testFixtures/java/com/softwater/testsupport/QueryCountAssert.java` | create | `assertMax(n)` over datasource-proxy counts |
| `app/testing-layers.gradle.kts` | create | pitest and test-retry plugin configuration (07 TM-01 extends it) |
| `gradle/libs.versions.toml` | modify | pin every version this spike uses with the pin date (Behaviour 2), including the pitest, pitest JUnit 5 and test-retry plugins as `[plugins]` aliases (G-93) |
| `app/build.gradle.kts` | modify | declare the pitest and test-retry plugins in the `plugins {}` block through their `libs.plugins` aliases (a script applied with `apply(from)` cannot resolve plugins by id) and add the single line `apply(from = "testing-layers.gradle.kts")`; nothing else (G-93) |
| `app/src/main/java/com/softwater/spike/ and app/src/test/java/com/softwater/spike/ (sample class and flaky sample test)` | create | S0-21 targets |
| `docs/boot4-spike.md` | modify | append rows S0-19, S0-20, S0-21 |

## Behaviour

1. For every criterion of this spike, one row is appended to `docs/boot4-spike.md`: versions pinned with date, result `PASS` or `WAIVED D-nnn`, evidence command, required spec changes. Rows of other spikes are not edited.
2. Every version used is pinned in `gradle/libs.versions.toml` with the pin date.
3. A criterion that fails is NOT fixed inside the spike: its row names the replacement and the spec sections to change; it becomes `WAIVED` only through a new decision id present in `specs/00-DECISIONS.md`.
4. S0-19: `ObservabilitySpikeIT` with the property names recorded in the doc - (a) `/actuator/prometheus` exposes `jvm_memory_used_bytes` and a custom counter, (b) a console log line is one JSON object containing `traceId` and an MDC `orgId`, (c) an OTLP trace export to a WireMock endpoint is received (endpoint property name recorded).
5. S0-20: `QueryCountSpikeIT` - datasource-proxy (or the named replacement) around Hikari counts the statements of a repository call and `QueryCountAssert.assertMax(n)` fails when the count exceeds `n`.
6. S0-21: `./gradlew pitest` runs on a sample class and writes a mutation report with mutation score > 0 using `info.solidsoft.pitest` and the JUnit 5 plugin at the pinned versions; `org.gradle.test-retry` re-runs a deliberately flaky sample test that passes on the second attempt; the pinned plugin versions are recorded.

## Interfaces

- No endpoint, event, table or contract. Actuator endpoint `/actuator/prometheus` in the test context only.

## Acceptance criteria

- [ ] `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=E` exits 0 (every row of spike E is `PASS` or `WAIVED D-nnn` with the id present in `specs/00-DECISIONS.md`; every named test class exists and is green).
- [ ] `./gradlew pitest` exits 0 on the sample class.
- [ ] `./gradlew integrationTest --tests '*ObservabilitySpikeIT' --tests '*QueryCountSpikeIT'` exits 0.

## Tests to write

- Integration: `ObservabilitySpikeIT` (a, b, c of S0-19), `QueryCountSpikeIT` (count and failing `assertMax`).
- Unit: the flaky sample test of S0-21 (fails on attempt 1, passes on attempt 2 under test-retry).

## Out of scope

- SLOs and dashboards (07).
- Production `ObservabilityConfig`, `MetricsBinder`, OpenAPI (PI-08).

## Assumptions and open questions

- A-GLB-03 (spec 01 s10): Boot 4 / Modulith 2 / Jackson 3 / Batch 6 / Security 7 API details are PROVISIONAL; this spike decides them. Default: record the observed result. STOP-AND-ASK: yes - a criterion that cannot be met is recorded with a proposed replacement and raised to the tech lead; never silently swap a library.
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
