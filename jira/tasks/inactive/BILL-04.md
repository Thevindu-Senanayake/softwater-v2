---
id: BILL-04
summary: PenaltyRules for penalty, red bill and running balance (R3) and penalty ledger pairs (R4)
epic: SW-7
module: billing
tier: 1
sprint: S3
due: 2026-12-04
estimate_days: 2
depends_on: [BILL-02, BILL-03]
blocks: [BILL-06]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["4.2 Q1", "4.2 Q2", "4.3 R3", "4.3 R4", "4.4", "BILL-04"]
contracts: [com.softwater.customers.api.PenaltyRules, com.softwater.customers.api.RedBillRules, com.softwater.customers.api.PenaltyType, com.softwater.customers.api.RedBillCondition, com.softwater.customers.api.TariffView, com.softwater.ledger.api.BalanceQuery, com.softwater.ledger.api.FixedAccount, com.softwater.ledger.api.PostingPair]
schema_files: []
subtasks:
  - { id: BILL-04.1, summary: "PenaltyRules.evaluate and PenaltyResult (R3 steps 1-4, Q1)", estimate_days: 1 }
  - { id: BILL-04.2, summary: "PenaltyRules.pairs (R4), rounding, C46 and architecture rule", estimate_days: 1 }
---

## Goal

`billing.calc.PenaltyRules` computes the penalty, red-bill penalty, other charges, running balance and red-bill flag of one bill exactly as v1 `getPenaltyAmounts`, including quirk Q1, and builds the R4 penalty ledger pairs. The bill calculator (BILL-06) calls it once per bill.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 7, s5 (Money scale 2 HALF_UP)
- `specs/00-DECISIONS.md` D-044 (penalty type NONE = 0.00), D-054 (outstanding batch query)
- `specs/04-billing.md` s4.2 Q1/Q2, s4.3 R3 and R4, s4.4 E2, E3, E4, E4b, E9, E10, s10.1 (C09-C22, C46), card BILL-04
- `contracts/src/main/java/com/softwater/customers/api/TariffView.java`, `PenaltyRules.java`, `RedBillRules.java`, `PenaltyType.java`, `RedBillCondition.java` (same folder)
- `contracts/src/main/java/com/softwater/ledger/api/BalanceQuery.java` (`OutstandingPoint`)
- `contracts/src/main/java/com/softwater/ledger/api/FixedAccount.java`, `contracts/src/main/java/com/softwater/ledger/api/PostingPair.java`
- `$V1_REPO/src/ledger-service/src/bill/bill.service.ts` (lines 773-827 `getPenaltyAmounts`, 1045-1055 `calculatePenalty`)

## Preconditions

- BILL-02 DONE (`Flags`, `AccountRefs`, `Pairs`) and BILL-03 DONE (`LegacyEndDate`): `./gradlew test --tests '*LegacyEndDateTest'` exits 0.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/main/java/com/softwater/billing/calc/PenaltyRules.java` | create | `PenaltyResult evaluate(TariffView, Optional<OutstandingPoint>, LegacyEndDate legacyEnd, Flags)` and the R4 builder `List<PostingPair> pairs(PenaltyResult result, String connectionId, String displayName, String billCode, OperationPeriod period)` |
| `app/src/main/java/com/softwater/billing/calc/PenaltyResult.java` | create | amounts, `runningBalance`, `isRedBill` |
| `app/src/test/java/com/softwater/billing/calc/PenaltyRulesTest.java` | create | C09-C22, C18b, C46 |
| `app/src/test/java/com/softwater/billing/ArchitectureTests.java` | modify | add `noDoubleInBillingCalc` |

## Behaviour

`B` = `O.balance` where `O` = the outstanding point from `BalanceQuery.outstandingLegacyCompat(Batch)` (not the NORMAL stream balance).
1. `O` absent: all penalties 0, `runningBalance = 0`, `isRedBill=false`; stop.
2. If `redBill.hasRedBillPenalty` and `redBill.creditLimit < B` (strict):
   a. `NOT_PAID_IN_3_MONTHS`: `months = (end.year - led.year)*12 - led.month0 + end.month0`, floored at 0, `led` = `O.createdAt` in the business zone, `end` = `LegacyEndDate` (Q2). `months >= 3`: red-bill penalty = `calc(redBill.type, B, percentage, amount)`, `redBillOtherChargers = redBill.otherCharge`, `isRedBill=true`. `months < 3` with `q1EarlyReturn=true`: return `runningBalance=B`, `isRedBill=false`, no penalty at all.
   b. `NONE`: red penalty and other charge applied immediately, `isRedBill=true`.
   c. any other condition: `isRedBill=true`, no amounts.
   A red-bill hit never evaluates the normal penalty.
3. Else if `penalty.hasPenalty` and `penalty.creditLimit < B`: `penaltyAmount = calc(penalty.type, B, ...)`, `penaltyOtherChargers = penalty.otherCharge` (also when the type is `NONE`).
4. Else no penalty. `runningBalance = B` in every branch where `O` is present.
5. `calc(PERCENTAGE) = B x pct / 100` rounded HALF_UP to 2 dp; `calc(FIXED_AMOUNT) = fixed`; `calc(NONE or any other type) = 0.00`.
6. R4 pairs, only for amounts `> 0`, `PostingPair.transfer(Leg.normal(connection), Leg.normal(AccountRef.fixed(...)), amount, billCode, remark)`, both lines `withPeriod(operationYear, operationMonth)`, connection leg `AccountRef.connection(connectionId, displayName)`: red bill penalty Cr `405000` `RED BILL PENALTY CHARGES`; red bill other Cr `415000` `RED BILL PENALTY OTHER CHARGES`; penalty Cr `404000` `PENALTY CHARGES`; penalty other Cr `414000` `PENALTY OTHER CHARGES`.
7. Oracles: E2 (B 1250, limit 1000, 5 %, other 25: 62.50 and 25.00), E3, E4 (months 2, no penalty), E4b (months 3, red), E9 (5.005 to 5.01; 8.33325 to 8.33), E10 (type NONE: 0.00 and one pair 25.00 to `414000`).

## Interfaces

- Inputs: `customers.api.TariffView.penalty()/redBill()`, `ledger.api.BalanceQuery.OutstandingPoint`; output `PostingPair` list (contract types, not copied).
- No endpoint, table or event.

## Acceptance criteria

- [ ] `./gradlew test --tests '*PenaltyRulesTest'` exits 0 (C09-C22, C18b, C46 and oracles E2, E3, E4, E4b, E9, E10).
- [ ] `./gradlew test --tests '*ArchitectureTests'` exits 0 including rule `noDoubleInBillingCalc` (no `double`/`float` field, parameter or return type in `billing.calc`).

## Tests to write

- `PenaltyRulesTest` (unit, one named method per id): C09 `penalty_noOutstandingLedger_allZero`, C10 `penalty_percentage_above_limit`, C11 `penalty_fixedAmount`, C12 `penalty_balanceEqualsLimit_none`, C13 `penalty_typeNone_otherChargeStillApplied`, C14 `penalty_disabled`, C15 `red_conditionNone_percentage`, C16 `red_conditionNone_fixed_plusOther`, C17 `red_notPaid3Months_exactly3_isRed`, C18 `red_notPaid3Months_2months_earlyReturn_Q1`, C18b (Q1 off), C19 `red_balanceBelowRedLimit_fallsToNormalPenalty`, C20 `red_monthsNegative_floorsToZero`, C21 `red_unknownCondition_redWithoutAmounts`, C22 `penalty_rounding_halfUp_5_005_and_8_33325`, C46 `penalty_typeNone_isZeroNotNull`.
- `ArchitectureTests.noDoubleInBillingCalc` (ArchUnit).

## Out of scope

- Reading `outstanding` from the ledger (BILL-08).
- Bill aggregation and due formulas (BILL-06).

## Assumptions and open questions

- A-BIL-01: penalty type NONE stores `0.00` (D-044). Default `0.00`, test C46, golden GM-S31. Not STOP-AND-ASK.
- Resolved (D-098, spec 04 card BILL-04): the third parameter is the `LegacyEndDate` value of BILL-03, computed by the caller; the R4 pair builder is the method `PenaltyRules.pairs`, not a separate class. STOP-AND-ASK: no.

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
| BILL-04.1 | PenaltyRules.evaluate and PenaltyResult (R3 steps 1-4, Q1) | 1 d | `./gradlew test --tests '*PenaltyRulesTest'` exits 0 for C09-C21, C18b |
| BILL-04.2 | PenaltyRules.pairs (R4), rounding, C46 and architecture rule | 1 d | `./gradlew test --tests '*PenaltyRulesTest' --tests '*ArchitectureTests'` exits 0 |

Zero overlap: each subtask starts after the one above passes its acceptance check.
