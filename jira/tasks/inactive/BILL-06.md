---
id: BILL-06
summary: Bill aggregate with due formulas and the pure BillCalculator (R5-R8, R10, R11)
epic: SW-7
module: billing
tier: 1
sprint: S4
due: 2026-12-11
estimate_days: 2
depends_on: [BILL-04, BILL-05, PI-01]
blocks: [BILL-08, BILL-23, BILL-28]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["4.1", "4.3", "4.4", "10.1", "BILL-06"]
contracts: [com.softwater.customers.api.ConnectionDetail, com.softwater.customers.api.ChargePlanQuery, com.softwater.customers.api.ChargePlanPosting, com.softwater.ledger.api.BalanceQuery, com.softwater.ledger.api.PostingPair, com.softwater.platform.api.money.Money]
schema_files: [schema/billing/V1__billing_schema.sql]
subtasks:
  - { id: BILL-06.1, summary: "Bill aggregate with R10 methods and BillTest", estimate_days: 1 }
  - { id: BILL-06.2, summary: "BillCalculator.calculate, C23-C45 rows, P1/P2/P4, coverage gate", estimate_days: 1 }
---

## Goal

`BillCalculator.calculate(BillingSnapshot)` produces the complete `BillResult` of one bill (bill columns, balanced posting pairs, effects) from a snapshot without I/O, reproducing v1 `bill.service.ts#create` per R5-R11 and quirks Q4, Q9, Q10. The `Bill` aggregate carries the R10 due formulas as methods.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 7, s5 (Money), s8 (definition of done)
- `specs/00-DECISIONS.md` D-039 (coverage gates), D-072 (receipt `posted_at` dropped), D-BIL-02 note in `specs/04-billing.md` Deviations
- `specs/04-billing.md` s4.1 (types), s4.2 Q4, Q9, Q10, s4.3 R5-R8, R10-R12, s4.4 E1, E7, E8, s10.1 (C23-C45, P1-P4), card BILL-06
- `schema/billing/V1__billing_schema.sql` (table `bill` columns)
- `contracts/src/main/java/com/softwater/customers/api/ChargePlanQuery.java` (`ReconnectFeeView`), `contracts/src/main/java/com/softwater/customers/api/ChargePlanPosting.java` (`ReconnectPosting`), `contracts/src/main/java/com/softwater/ledger/api/BalanceQuery.java` (`MigratedBalance`)
- `$V1_REPO/src/ledger-service/src/bill/bill.service.ts` (lines 386-390 Q9, 705-715), `$V1_REPO/src/ledger-service/src/common/schema/bill.entity.ts` (entity methods `getDueAmount`)

## Preconditions

- BILL-04 DONE (`./gradlew test --tests '*PenaltyRulesTest'` exits 0) and BILL-05 DONE (`./gradlew test --tests '*InstallmentSelectorTest'` exits 0).
- PI-01 DONE: `./gradlew jacocoTestCoverageVerification` exists with the D-039 gates (PI-01 configures JaCoCo).
- Mutation testing of `billing.calc` is not part of this task: it is acceptance item (10) of BILL-29, because the PIT configuration arrives with TM-01 (D-098).
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-01`.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/main/java/com/softwater/billing/calc/Bill.java` | modify | created by BILL-02 with the columns of `billing.bill` (G-94); add `dueAmount()`, `balanceAmountAt()`, `totalLendingAmount()`, `totalPenalty()` |
| `app/src/main/java/com/softwater/billing/calc/BillCalculator.java` | create | `BillResult calculate(BillingSnapshot)` |
| `app/src/test/java/com/softwater/billing/calc/BillCalculatorTest.java` | create | C23-C30, C30b, C40-C45, E1, E7, E8 |
| `app/src/test/java/com/softwater/billing/calc/BillTest.java` | create | R10 formulas |
| `app/src/test/java/com/softwater/billing/calc/BillCalculatorPropertiesTest.java` | modify | P1, P2, P4 |

## Behaviour

1. R5: `connectionReconnectAmount` = sum of `scheduledReconnectFees` amounts (status SCHEDULE, plus CANCELED while `q4ReconnectIncludesCanceled`); each becomes `ReconnectPosting(reconnectId, billId)` in `Effects`; no ledger pair for reconnects.
2. R6: `postedReceiptAmount` = sum of SCHEDULE receipts (any `created_at`); their ids go to `Effects.receiptIds`; `lastPaidReceiptDate` = date of the newest `createdAt` or null. No logic reads `postedAt/rescheduledAt/repostedAt`.
3. R7: previous CLOSED non-old bill present: `previousBillDueAmount = prev.dueAmount()`, `afterDate = prev.createdAt`; with `q10PreviousBillWins` any previous CLOSED bill wins even with due 0. Else `previousBillDueAmount = migratedBalance.balance` or 0, `afterDate = migratedBalance.postedAt` (absent: no lower bound).
4. R8: `adj = sum(debit) - sum(credit)` over SCHEDULE adjustments with `createdAt > afterDate`; `billDiscount = discount`; `billAdjustment = adj - billDiscount` (Q9); adjustment ids go to `Effects.adjustmentIds`.
5. R9 via `InstallmentSelector`/`InstallmentPostingRules.calculate(BillingSnapshot)` (its `Result` folds into `Bill` totals, `BillResult.pairs` and `Effects`, G-98); R3/R4 via `PenaltyRules`.
6. R10 (copy exactly): `totalLending = totalLoan + totalConcession + totalFund + recovery + invoice + newConnection`; `totalPenalty = redBillPenalty + redBillOther + penalty + penaltyOther + connectionReconnect`; `dueAmount = previousBillDueAmount - postedReceiptAmount + connectionReconnect + redBillPenalty + redBillOther + penalty + penaltyOther + totalLending + currentReadingFixedCharge + consumptionCharge + billAdjustment`; `balanceAmountAt = previousBillDueAmount - postedReceiptAmount + totalPenalty + totalLending + billAdjustment`. Never stored.
7. R11: `status=OPEN`, `isOld=false`, `consumptionCharge=0`, `currentReadingFixedCharge=0`, reading fields null, `runningBalance = B or 0`, special notes copied when enabled, `premisesNumber` and `billingZoneId` from the connection.
8. Zero-amount components produce no pairs; all pairs of a bill are balanced (debit = credit).
9. Oracles: E1 (due 500.00; after reading 340 + 120: 960.00), E7 (`billAdjustment = 30.00`, `billDiscount = 20.00`), E8 (reconnect 1500.00 while Q4).

## Interfaces

- `BillingSnapshot` and `BillResult` (BILL-02), contract types listed in front matter. Table `billing.bill` columns mirrored in `Bill` (no persistence here).

## Acceptance criteria

- [ ] `./gradlew test --tests '*BillCalculatorTest' --tests '*BillTest' --tests '*BillCalculatorPropertiesTest'` exits 0 (C23-C30, C30b, C40-C45, oracles E1, E7, E8; P1, P2, P4).
- [ ] `./gradlew jacocoTestCoverageVerification` exits 0 with 90 % line / 85 % branch on `billing.calc`.

## Tests to write

- `BillCalculatorTest` (unit): C23 `previous_closedBillDueUsed`, C24 `previous_closedBillZeroDue_stillWinsOverMigrated_Q10`, C25 `previous_noBill_migratedBalanceUsed`, C26 `previous_noBillNoMigrated_zero`, C27 `receipts_sumAndLastPaidDate`, C28 `adjustments_debitMinusCreditMinusDiscount`, C29 `discount_zero_whenDisabled`, C30 `reconnect_includesCanceled_Q4`, C30b (Q4 off), C40 `due_formula_allComponents`, C41 `balanceAmountAt_excludesConsumption`, C42 `ledgerLines_balancedPerBill`, C43 `zeroAmountComponents_noLines`, C44 `specialNotes_copiedWhenEnabled`, C45 `billCode_format_pad4_and_5digits`.
- `BillTest` (unit): each R10 formula.
- `BillCalculatorPropertiesTest` (jqwik 1000 tries, also with corrected flags): P1 lines balanced, P2 `dueAmount` equals recomputation from columns, P4 deterministic.

## Out of scope

- Persistence of bills and the batch writer (BILL-08).
- Reading the snapshot inputs from other modules (BILL-08).

## Assumptions and open questions

- A-BIL-06: no previous bill and no migrated balance means no lower bound on adjustment `created_at`. Default as stated; not STOP-AND-ASK.
- A-BIL-05: Q4 and Q10 flags stay `true`. Not STOP-AND-ASK.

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
| BILL-06.1 | Bill aggregate with R10 methods and BillTest | 1 d | `./gradlew test --tests '*BillTest'` exits 0 |
| BILL-06.2 | BillCalculator.calculate, C23-C45 rows, P1/P2/P4, coverage gate | 1 d | `./gradlew test --tests '*BillCalculatorTest' --tests '*BillCalculatorPropertiesTest' jacocoTestCoverageVerification` exits 0 |

Zero overlap: each subtask starts after the one above passes its acceptance check.
