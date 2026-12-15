---
id: CUST-16
summary: Customers performance suite with statement-count budgets, N+1 guard and tariff JMH baseline
epic: SW-5
module: customers
tier: 2
sprint: S17
due: 2027-03-10
estimate_days: 3
depends_on: [CUST-11, CUST-7, T0-SPIKE-E, TF-1, TM-01]
blocks: []
labels: [v2-rewrite, customers, performance]
spec: specs/03-customers.md
spec_sections: ["9.5", "6", "10", "CUST-16"]
contracts: [com.softwater.customers.api.ConnectionQuery, com.softwater.customers.api.ReadingQuery, com.softwater.customers.api.ChargePlanQuery, com.softwater.customers.api.ChargePlanPosting, com.softwater.customers.api.MeterReadingApi]
schema_files: [schema/customers/V2__customers_tariff_connection.sql, schema/customers/V3__customers_metering.sql, schema/customers/V4__customers_plans.sql]
subtasks:
  - { id: CUST-16.1, summary: "perf-50k dataset loader, PerfPageBillableIT, PerfGetDetailsIT, PerfLatestReadingsIT", estimate_days: 1 }
  - { id: CUST-16.2, summary: "PerfLoadScheduledIT, PerfMarkPostedIT and NoRepeatedSqlIT", estimate_days: 1 }
  - { id: CUST-16.3, summary: "s10 metrics check and TariffCalculatorBench baseline via check-perf-baseline.sh", estimate_days: 1 }
---

## Goal

The bulk read and posting paths billing depends on (`pageBillable`, `getDetails`, `latestByConnection`, `loadScheduled`, `markPosted`) are guarded by deterministic statement-count budgets on a 50k-connection dataset, repeated SQL is detected, the s10 metrics exist, and the tariff calculator has a stored JMH baseline with a 120 % tolerance. A regression to N+1 queries fails CI.

## Read first

- `specs/00-ARCHITECTURE.md` s8 item 6 (metrics), s8a (no shared-runner clock thresholds without a baseline)
- `specs/00-DECISIONS.md` D-083 (acceptance rule: statement counts and `check-perf-baseline.sh`, no clock thresholds)
- `specs/03-customers.md` s6 (bulk/query design rules), s9.5 (dataset `perf-50k`, budget table, statement column is hard, time column informational), s10 (metrics and spans), card CUST-16
- `specs/07-testing-and-migration.md` s1.3 (Gradle wiring), s9.2 row TM-01 (script tools/ci/check-perf-baseline.sh, suites `customers` and `customers-tariff`, exit codes 0/1/2/3)
- `specs/06-contracts.md` s9 row S0-20 (`QueryCountAssert`)
- `contracts/src/main/java/com/softwater/customers/api/ConnectionQuery.java`, `ReadingQuery.java`, `ChargePlanQuery.java`, `ChargePlanPosting.java`, `MeterReadingApi.java` (same folder)
- `schema/customers/V2__customers_tariff_connection.sql`, `schema/customers/V3__customers_metering.sql`, `schema/customers/V4__customers_plans.sql`

## Preconditions

- CUST-7 and CUST-11 DONE: `./gradlew integrationTest --tests '*ReadingQueryIT' --tests '*ChargePlanPostingIT'` exits 0.
- T0-SPIKE-E DONE (`app/src/testFixtures/java/com/softwater/testsupport/QueryCountAssert.java` with `assertMax(n)`).
- TM-01 DONE (`tools/ci/check-perf-baseline.sh` exists and `bash tools/test/check-perf-baseline-test.sh` exits 0).
- TF-1 DONE.

## Files to create or modify

Paths: `IT/` = `app/src/integrationTest/java/com/softwater/customers/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `TariffCalculatorBench.java` (package `com.softwater.customers.internal.metering.calc`, JMH source set wired in `app/testing-layers.gradle.kts`) | create | JMH bench for `TariffCalculator.calculate` (moved from CUST-5, D-098); the JMH Gradle plugin is chosen under A-CUS-17 (STOP-AND-ASK) |
| `IT/{PerfPageBillableIT,PerfGetDetailsIT,PerfLatestReadingsIT,PerfLoadScheduledIT,PerfMarkPostedIT}.java` | create | budget tests on `perf-50k` |
| `IT/NoRepeatedSqlIT.java` | create | `QueryCountAssert.assertNoRepeatedSql(3)` for the five flows |
| `app/testing-layers.gradle.kts` | modify (created by T0-SPIKE-E, extended by TM-01) | add the JMH Gradle plugin chosen under A-CUS-17 and its `jmh` source set; nothing else in the file changes |
| `specs/perf-baseline-customers.json` | create | first accepted JMH run, committed alone |

## Behaviour

1. Dataset `perf-50k`: 50,000 connections in 10 zones, 50,000 active meters, 600,000 readings, 60,000 open plans, 400,000 installments (Postgres 16 Testcontainers).
2. Statement budgets asserted through `QueryCountAssert` (hard failure, no "decision logged" path): `pageBillable` full walk with limit 2,000 (25 pages) 1 per page; `getDetails(2000)` 4; `latestByConnection(2000,3)` 3; `loadScheduled(2000)` 7; `markPosted` (2,000 connections, about 6,000 installments) 8; fetch + mark for 50k connections (25 chunks) <= 25 x (4+3+7+8); `MeterReadingApi.record` single <= 8.
3. The millisecond column of s9.5 (3.0 s walk, 250 ms, 300 ms, 300 ms, 1.5 s, 45 s, 40 ms) and the 5-microsecond tariff figure are informational and are not asserted.
4. `NoRepeatedSqlIT`: the same SQL text is executed at most 3 times in each of the five flows of item 2 (`pageBillable`, `getDetails`, `latestByConnection`, `loadScheduled`, `markPosted`).
5. Metrics of s10 exist after the flows run: `customers.reading.recorded`, `customers.reading.rate_mismatch`, `customers.plan.created{kind}`, `customers.installments.posted{kind}`, `customers.markposted.duration`, `customers.ids.allocated{type}`, `concession_approve_swallowed_total`; spans `markPosted`, `record`, `pageBillable`.
6. `bash tools/ci/check-perf-baseline.sh customers-tariff` compares the JMH `TariffCalculatorBench` mean against `specs/perf-baseline-customers.json` (fail above 120 %); exit 3 when the baseline file is absent, after which the first accepted run is committed alone.

## Interfaces

- Contracts under test (front matter); `QueryCountAssert` (T0-SPIKE-E); `tools/ci/check-perf-baseline.sh` (TM-01).

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests 'Perf*IT'` exits 0: the budgets of s9.5 are asserted as statement counts through `QueryCountAssert` (deterministic); a missed budget fails the test.
- [ ] `./gradlew integrationTest --tests '*NoRepeatedSqlIT'` exits 0 (`QueryCountAssert.assertNoRepeatedSql(3)` for the five flows).
- [ ] `bash tools/ci/check-perf-baseline.sh customers-tariff` exits 0 on the runner label `perf` (JMH `TariffCalculatorBench` mean within 120 % of `specs/perf-baseline-customers.json`); on shared runners this item is report-only and not part of acceptance.

## Tests to write

- `PerfPageBillableIT`, `PerfGetDetailsIT`, `PerfLatestReadingsIT`, `PerfLoadScheduledIT`, `PerfMarkPostedIT` (performance): one budget each from Behaviour 2; `PerfMarkPostedIT` also runs the 50k fetch + mark loop.
- `NoRepeatedSqlIT` (performance): Behaviour 4.
- A metrics assertion inside `PerfMarkPostedIT` for Behaviour 5.

## Out of scope

- v1 baseline capture G-PERF-0 (spec 07); system load tests (k6, spec 07 s7.1); fixing slow queries found here (the owning CUST task).

## Assumptions and open questions

- The `perf-50k` dataset loader is not assigned to any file or task in the specs; this brief places it inside the Perf IT classes (shared helper in `IT/`). STOP-AND-ASK if TM-01 already ships a dataset builder that must be reused.
- `QueryCountAssert.assertNoRepeatedSql(int)` is named by card CUST-16 but T0-SPIKE-E only lists `assertMax(n)`. STOP-AND-ASK if the method is missing from the delivered class.
- The `MeterReadingApi.record` budget (<= 8) and the 50k loop are in s9.5 but not named in the card's test list; they are asserted in `PerfMarkPostedIT` / `PerfLatestReadingsIT`. Not STOP-AND-ASK.
- Tier 2: depends on tier-2 CUST-7, CUST-11.

Rule: if an item marked STOP-AND-ASK affects the work, stop and ask the human; never choose silently.

- A-CUS-17 (D-098): which JMH Gradle plugin and version to add to `app/testing-layers.gradle.kts` is not fixed by any source. STOP-AND-ASK: yes (tech lead), before adding the plugin.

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
| CUST-16.1 | perf-50k dataset loader, PerfPageBillableIT, PerfGetDetailsIT, PerfLatestReadingsIT | 1 d | `./gradlew integrationTest --tests 'PerfPageBillableIT' --tests 'PerfGetDetailsIT' --tests 'PerfLatestReadingsIT'` exits 0 |
| CUST-16.2 | PerfLoadScheduledIT, PerfMarkPostedIT and NoRepeatedSqlIT | 1 d | `./gradlew integrationTest --tests 'Perf*IT' --tests '*NoRepeatedSqlIT'` exits 0 |
| CUST-16.3 | s10 metrics check and TariffCalculatorBench baseline via check-perf-baseline.sh | 1 d | `bash tools/ci/check-perf-baseline.sh customers-tariff` exits 0 on runner label `perf` |
