---
id: BILL-03
summary: Legacy operation-period resolver and JS-date end-date emulation for the calculator
epic: SW-7
module: billing
tier: 1
sprint: S2
due: 2026-11-27
estimate_days: 2
depends_on: [BILL-02]
blocks: [BILL-04]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["4.2 Q2", "4.2 Q3", "4.3 R2", "4.3 R3", "4.4", "BILL-03"]
contracts: [com.softwater.platform.api.time.FinancialPeriods, com.softwater.platform.api.time.OperationPeriod, com.softwater.platform.api.time.BusinessClock]
schema_files: []
subtasks:
  - { id: BILL-03.1, summary: "JsDate helper and LegacyEndDate with C06-C08, C06b", estimate_days: 1 }
  - { id: BILL-03.2, summary: "PeriodResolver with C01-C05, C04b", estimate_days: 1 }
---

## Goal

`billing.calc` can resolve the bill's operation period exactly as v1 did (rule R2, quirk Q3) and compute the legacy month-gap end date (quirk Q2) with JavaScript `Date` overflow semantics, each with a corrected variant behind its flag. The penalty rules (BILL-04) consume both.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 7 (pure calculators), s5 (time: `Asia/Colombo`, `FinancialPeriods` only)
- `specs/00-DECISIONS.md` D-021 (`FinancialPeriods` single implementation), D-033 (business time zone)
- `specs/04-billing.md` s4.2 rows Q2 and Q3, s4.3 R2 and the `LegacyEndDate` paragraph of R3, s4.4 E4/E4b, s10.1 (C01-C08), card BILL-03
- `contracts/src/main/java/com/softwater/platform/api/time/FinancialPeriods.java`, `contracts/src/main/java/com/softwater/platform/api/time/OperationPeriod.java`, `contracts/src/main/java/com/softwater/platform/api/time/BusinessClock.java`
- `$V1_REPO/src/util/financial-year-util.ts` (lines 15-34)
- `$V1_REPO/src/ledger-service/src/bill/bill.service.ts` (lines 154-171, end date)

## Preconditions

- BILL-02 DONE: `./gradlew test --tests '*QuirkFlagsDefaultTest'` exits 0 (`Flags` exists).
- `FinancialPeriods` is available from the platform contracts (`bash contracts/compile.sh` exits 0).

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`, `BT/` = `app/src/test/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/calc/legacy/JsDate.java` | create | JS `Date(year, month0, day)` overflow and `setMonth` overflow |
| `B/calc/legacy/LegacyEndDate.java` | create | Q2 end date and its corrected variant |
| `B/calc/PeriodResolver.java` | create | explicit year+month, else `FinancialPeriods.fromOperationMonth`, Q3 flag |
| `BT/calc/PeriodResolverTest.java` | create | C01-C05, C04b |
| `BT/calc/LegacyEndDateTest.java` | create | C06-C08, C06b |

## Behaviour

1. When the request carries `operationYear` and `operationMonth` (1-12), `PeriodResolver` returns `new OperationPeriod(year, month)`.
2. Otherwise it returns `FinancialPeriods.fromOperationMonth(m0, today)` with `m0` = the 0-based client month and `today = BusinessClock.today()`; billing keeps no copy of this rule.
3. With `q3LegacyPeriod=false`: month `m0+1`, year of `today`, no January rollback.
4. Oracles: today 2026-11-18, `m0=10` gives (2026, 11); `m0=9` gives (2026, 10); today 2027-01-03, `m0=11` gives (2026, 12) and `m0=0` gives (2027, 1); today 2026-03-10, `m0=11` gives (2026, 12) (Q3 quirk preserved).
5. `LegacyEndDate(today, input0)`: `d0` = weekday of `today` (Sunday=0..Saturday=6); `month0` = 0-based month of `today`; `diff = |input0 - (month0 + 1)|`; `end = JsDate(year, month0, d0)` (day 0 = last day of the previous month, overflow normalised); then `end.setMonth(end.month0 - diff)` with JS overflow (Mar 31 to Feb 31 becomes Mar 3). Only `end.year` and `end.month0` are consumed.
6. Oracle: today Wed 2026-11-18, `input0=10`: `diff=1`, `end = Date(2026,10,3)` then Oct 3 2026.
7. With `q2LegacyEndDate=false`: `end` = last day of the bill's operation month.

## Interfaces

- `platform.api.time.FinancialPeriods.fromOperationMonth`, `OperationPeriod`, `BusinessClock` (injected value only; `billing.calc` takes `LocalDate today` as input).
- No endpoint, table or event.

## Acceptance criteria

- [ ] `./gradlew test --tests '*PeriodResolverTest' --tests '*LegacyEndDateTest'` exits 0 (C01-C08, C04b, C06b including the Sunday-run and 31st-run oracles of s4.4).
- [ ] `./gradlew test --tests '*ArchitectureTests.calcIsPure'` exits 0.

## Tests to write

- `PeriodResolverTest` (unit): C01 `period_inputEqualsCurrentMonth`, C02 `period_inputBeforeCurrentMonth`, C03 `period_januaryTodayDecemberInput_previousYear`, C04 `period_marchTodayInput11_legacyQuirk`, C05 `period_explicitYearMonthOverrides`, C04b (Q3 off: corrected year).
- `LegacyEndDateTest` (unit): C06 `legacyEndDate_sundayFallsInPreviousMonth`, C07 `legacyEndDate_wednesdayDiff1_oct3`, C08 `legacyEndDate_marchOverflowRollsForward`, C06b (Q2 off: last day of operation month).

## Out of scope

- Penalty maths and the month count (BILL-04).
- The `FinancialPeriods` implementation (platform).

## Assumptions and open questions

None - all facts are fixed by the sources above.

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
| BILL-03.1 | JsDate helper and LegacyEndDate with C06-C08, C06b | 1 d | `./gradlew test --tests '*LegacyEndDateTest'` exits 0 |
| BILL-03.2 | PeriodResolver with C01-C05, C04b | 1 d | `./gradlew test --tests '*PeriodResolverTest'` exits 0 |

Zero overlap: each subtask starts after the one above passes its acceptance check.
