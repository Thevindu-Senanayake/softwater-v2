---
id: CUST-5
summary: Tariff domain, TariffQuery, tariff REST and the pure TariffCalculator
epic: SW-5
module: customers
tier: 1
sprint: S4
due: 2026-12-11
estimate_days: 3
depends_on: [CUST-1, PI-06, PI-07, T0-SPIKE-E, TF-1]
blocks: [CUST-13, CUST-15, CUST-6, CUST-7]
labels: [v2-rewrite, customers, calc]
spec: specs/03-customers.md
spec_sections: ["5.1", "5.5", "4.1", "7", "9.1", "CUST-5"]
contracts: [com.softwater.customers.api.TariffQuery, com.softwater.customers.api.TariffView, com.softwater.customers.api.TariffRateView, com.softwater.customers.api.PenaltyRules, com.softwater.customers.api.RedBillRules, com.softwater.customers.api.RateBreakdown, com.softwater.customers.api.ReadingRateView, com.softwater.customers.api.RateType, com.softwater.customers.api.event.TariffChanged, com.softwater.platform.api.error.ErrorCode, com.softwater.platform.api.money.Money]
schema_files: [schema/customers/V2__customers_tariff_connection.sql]
subtasks:
  - { id: CUST-5.1, summary: "TariffCalculator port with TariffCalculatorTest T1..T9 and jqwik properties", estimate_days: 1 }
  - { id: CUST-5.2, summary: "TariffService, TariffRateValidator, TariffRepository and TariffQuery", estimate_days: 1 }
  - { id: CUST-5.3, summary: "TariffController CRUD, TariffServiceIT, TariffQueryCountIT", estimate_days: 1 }
---

## Goal

Tariffs with rate bands, penalty and red-bill rules can be created, updated in place (no versions, D-032), read and counted, and `TariffQuery` serves them to billing. `TariffCalculator` is a pure, I/O-free port of v1 `calculateAmountForReading` reproducing quirks Q1..Q3 to the cent; meter readings (CUST-7) and golden master G1 (CUST-15) depend on it.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 7 (pure calculators), s5 (money, `int` readings D-015, idempotency D-082)
- `specs/00-DECISIONS.md` D-015 (readings are int), D-032 (no tariff versions), D-082
- `specs/03-customers.md` s5.1 (algorithm, quirks, worked examples T1..T9, jqwik properties), s5.5 (tariff CRUD, rate validation D-CUST-10, `withConnectionCount`), s4.1 row `TariffQuery`, s4.2 row `TariffChanged`, s7 rows `POST /tariffs` and `GET /tariffs` (`IT-API-CUST-26`, `-27`), s9.1 row `TariffCalculatorTest`, s9.5 row `TariffCalculator.calculate`, Assumptions A-CUS-01, Deviations D-CUST-03, D-CUST-10, card CUST-5
- `specs/06-contracts.md` s5 (row `TariffChanged`), s7 (`NO_TARIFF_RATES` 422, `INVALID_READING_DIFFERENCE` 422, `DUPLICATE_TARIFF_NAME` 400)
- `contracts/src/main/java/com/softwater/customers/api/TariffQuery.java`, `TariffView.java`, `TariffRateView.java`, `PenaltyRules.java`, `RedBillRules.java`, `RateBreakdown.java`, `ReadingRateView.java`, `RateType.java` (same folder), `contracts/src/main/java/com/softwater/customers/api/event/TariffChanged.java`
- `schema/customers/V2__customers_tariff_connection.sql` (`tariff`, `tariff_rate`, `unique_name_org_id`)
- `$V1_REPO/src/connection-service/src/meter-reading/meter-reading.service.ts` (`calculateAmountForReading`), `$V1_REPO/src/connection-service/src/tariff/tariff.service.ts`, `$V1_REPO/src/connection-service/src/tariff-rate/tariff-rate.service.ts`, `$V1_REPO/src/connection-service/src/common/schema/tariff.entity.ts`

## Preconditions

- CUST-1 DONE: `./gradlew integrationTest --tests '*SchemaIT'` exits 0.
- TF-1 DONE (`FakeEventPublisher`, `MutableBusinessClock`).
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-06` provides the real `EventPublisher` and outbox used by integration tests; `PI-07` provides `@Idempotent` and `IdempotencyCoverageTest`; `T0-SPIKE-E` provides `QueryCountAssert` (app/src/testFixtures/java/com/softwater/testsupport/QueryCountAssert.java).

## Files to create or modify

Paths: `C/` = `app/src/main/java/com/softwater/customers/internal/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `C/metering/calc/TariffCalculator.java` | create | pure calculator |
| `C/tariff/TariffService.java` | create | CRUD, implements `TariffQuery` |
| `C/tariff/TariffRateValidator.java` | create | D-CUST-10 validation |
| `C/tariff/TariffRepository.java` | create | SQL for `tariff`, `tariff_rate` |
| `C/web/TariffController.java` | create | `/tariffs` endpoints |
| `app/src/test/java/com/softwater/customers/internal/metering/calc/TariffCalculatorTest.java` | create | unit + jqwik |
| `app/src/integrationTest/java/com/softwater/customers/TariffServiceIT.java`, `TariffQueryCountIT.java` | create | integration |

## Behaviour

1. `RateBreakdown calculate(List<TariffRateView> rates, int readingDifference, boolean strictLegacy)`: copy and sort `rates` by `from` asc; empty -> 422 `NO_TARIFF_RATES`; `readingDifference < 0` -> 422 `INVALID_READING_DIFFERENCE`.
2. Zero case: `diff == 0` and `rates[0]` is `(from 0, to 0)` -> `consumption = 0`, `fixedRental = rates[0].rental`, one row `{FIXED_RENTAL, difference 0, from 0, to 0, charge 0, amount = rental}`.
3. If `rates[0]` is the `(0,0)` band and `diff > 0`, drop it. For each band in order: full band if `b.to < diff`: `units = (b.to - b.from) + 1`, add `units*charge`, row `{CONSUMPTION, units, units*charge, charge, from, to}`; current band if `b.to >= diff && b.from <= diff`: `units = (diff - b.from) + 1`, add `units*charge`, `fixedRental = b.rental`, rows `CONSUMPTION` (only if units > 0) then `FIXED_RENTAL {units, rental, charge, from, to}`; else skip. Result `consumption` = `readingDifference`.
4. Quirks kept with `strictLegacy = true` (property `customers.tariff.math-policy=LEGACY`): Q1 units above the top band are not billed and `fixedRental = 0`; Q2 a non-special band with `from = 0` charges one extra unit (1 unit at diff 0); Q3 overlaps and gaps are not validated. `CORRECTED` is not implemented (D-CUST-03).
5. Worked examples with `R1 = [(0,0,100,0),(1,10,150,20),(11,20,150,30),(21,999,200,45)]` (consumption charge / fixedRental): T1 diff 0 -> 0.00/100.00; T2 5 -> 100.00/150.00; T3 10 -> 200.00/150.00; T4 15 -> 350.00/150.00; T5 25 -> 725.00/200.00; T6 -1 -> `INVALID_READING_DIFFERENCE`. `R2 = [(0,0,100,0),(1,10,150,20)]` diff 15 -> T7 200.00/0.00 (Q1). `R3 = [(0,10,120,15)]`: diff 0 -> T8 15.00/120.00 (Q2); diff 3 -> T9 60.00/120.00. Rows exactly as s5.1 table.
6. Tariff CRUD in place: `unique (org_id, name)` -> 400 `DUPLICATE_TARIFF_NAME`; `deletedTariffRates` soft-deleted; `TariffChanged` published (ASYNC, `EventPublisher.publish`) on every update; no `version`/`effective_from`.
7. Rate validation on new saves only (never migrated data): `from <= to`, sorted, no overlap, a first `(0,0)` band carries the zero-consumption rental; violation -> `VALIDATION_ERROR`.
8. `TariffQuery.find(orgId, tariffId)` and `findAll(orgId, tariffIds)` (<= 2 statements, <= 2,000 ids, no `asOf`).
9. Endpoints (base `/v1/orgs/{orgId}`): `POST /tariffs`, `PATCH /tariffs/{id}`, `DELETE /tariffs/{id}` (`TARIFF_FULL`, `@Idempotent(required = true)`, body `TariffRequest` of s7); `GET /tariffs`, `GET /tariffs/{id}` (`TARIFF_READ`, paged, `?withConnectionCount=true` counts per status in one grouped query). Each tariff change writes `AuditLog.record(...)` (s10).

## Interfaces

- `TariffQuery` implemented by `TariffService`; result types `TariffView`, `TariffRateView`, `PenaltyRules`, `RedBillRules`; calculator output `RateBreakdown(consumptionCharge, fixedRental, rates, consumption)` with `ReadingRateView` rows of `RateType` CONSUMPTION / FIXED_RENTAL.
- Event `TariffChanged(tariffId)` ASYNC. Tables `customers.tariff`, `customers.tariff_rate`.

## Acceptance criteria

- [ ] `./gradlew test --tests '*TariffCalculatorTest'` exits 0 (T1..T9, negative diff, empty list, jqwik properties).
- [ ] `./gradlew integrationTest --tests '*TariffServiceIT'` exits 0 (`DUPLICATE_TARIFF_NAME` 400; in-place update publishes `TariffChanged`).
- [ ] `./gradlew integrationTest --tests '*TariffQueryCountIT'` exits 0 (`findAll(100)` <= 2 statements).

## Tests to write

- `TariffCalculatorTest` (unit, table-driven + jqwik): T1..T9 with exact rows; negative diff; empty list -> `NO_TARIFF_RATES`; properties: monotone non-decreasing up to the top band for contiguous bands from 1, sum of CONSUMPTION rows equals consumption charge, zero or one FIXED_RENTAL row; `CORRECTED` case `@Disabled("D-CUST-03")`.
- `A_CUS_01_strictLegacyDefaultTest` (unit): the default policy is `LEGACY` / `strictLegacy = true`.
- `TariffServiceIT` (integration): duplicate name, in-place update with `deletedTariffRates`, `TariffChanged` published, validation errors of Behaviour 7.
- `TariffQueryCountIT` (integration): `findAll(100)` <= 2 statements.

## Out of scope

- Tariff versioning (D-032); the JMH baseline check `check-perf-baseline.sh customers-tariff` (CUST-16); meter readings (CUST-7); golden master G1 (CUST-15).

## Assumptions and open questions

- A-CUS-01: quirks Q1/Q2 kept (`strictLegacy = true`). Not STOP-AND-ASK.
- Resolved (D-098): `TariffQueryCountIT` counts statements with `QueryCountAssert` of T0-SPIKE-E (`app/src/testFixtures/java/com/softwater/testsupport/QueryCountAssert.java`), an ancestor of this task. STOP-AND-ASK: no.
- Resolved (D-098): `TariffCalculatorBench` (JMH) is created by CUST-16, the customers performance task, not here; this task has no benchmark.
- Resolved (D-098): `TariffServiceIT` asserts `TariffChanged` through the real `EventPublisher` of PI-06 (`EventPublisherImpl`), an ancestor of this task. STOP-AND-ASK: no.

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
| CUST-5.1 | TariffCalculator port with TariffCalculatorTest T1..T9 and jqwik properties | 1 d | `./gradlew test --tests '*TariffCalculatorTest'` exits 0 |
| CUST-5.2 | TariffService, TariffRateValidator, TariffRepository and TariffQuery | 1 d | `./gradlew integrationTest --tests '*TariffServiceIT'` exits 0 |
| CUST-5.3 | TariffController CRUD, TariffServiceIT, TariffQueryCountIT | 1 d | `./gradlew integrationTest --tests '*TariffQueryCountIT'` exits 0 |
