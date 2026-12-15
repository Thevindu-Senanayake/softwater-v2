---
id: BILL-05
summary: InstallmentSelector (R9) and installment posting rules for all six plan sources
epic: SW-7
module: billing
tier: 1
sprint: S2
due: 2026-11-27
estimate_days: 2
depends_on: [BILL-02]
blocks: [BILL-06, BILL-24]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["4.2 Q5", "4.2 Q6", "4.3 R9", "4.4 E5", "4.4 E6", "BILL-05"]
contracts: [com.softwater.platform.api.installment.InstallmentSource, com.softwater.platform.api.installment.InstallmentLine, com.softwater.platform.api.installment.PostedInstallment, com.softwater.platform.api.installment.PostedStatus, com.softwater.platform.api.installment.InstallmentType, com.softwater.platform.api.installment.InstallmentKind, com.softwater.ledger.api.PostingPair, com.softwater.ledger.api.AccountRef]
schema_files: []
subtasks:
  - { id: BILL-05.1, summary: "InstallmentSelector.select with C31-C35, C33b and property P3", estimate_days: 1 }
  - { id: BILL-05.2, summary: "InstallmentPostingRules: remarks, pairs, concession rule, C36-C39, C38b", estimate_days: 1 }
---

## Goal

`billing.calc.InstallmentSelector` is the only installment selector in the code base (D-003): it picks which installments of a LOAN, FUND, CONCESSION, RECOVERY, NEW_CONNECTION or MATERIAL_ISSUE source go on the next bill exactly as v1, and `InstallmentPostingRules` turns the selection into ledger pairs, bill totals and `PostedInstallment` effects.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 7 (pure calculators)
- `specs/00-DECISIONS.md` D-003 (installment posting owner), D-056 (per-line connection flag), D-001
- `specs/04-billing.md` s4.2 Q5/Q6, s4.3 R9 (algorithm, remark table, concession extra rule), s4.4 E5/E6, s10.1 (C31-C39, P3), card BILL-05
- `contracts/src/main/java/com/softwater/platform/api/installment/InstallmentSource.java`, `InstallmentLine.java`, `PostedInstallment.java`, `PostedStatus.java`, `InstallmentType.java`, `InstallmentKind.java` (same folder)
- `contracts/src/main/java/com/softwater/ledger/api/AccountRef.java` (`connection`, `connectionLending`), `contracts/src/main/java/com/softwater/ledger/api/PostingPair.java`
- `$V1_REPO/src/connection-service/src/loan/loan-bill.service.ts` (lines 96-100, Q6)
- `$V1_REPO/src/connection-service/src/fund/bill-fund.service.ts`, `$V1_REPO/src/connection-service/src/concession/bill-concession.service.ts`, `$V1_REPO/src/connection-service/src/recovery/bill-recovery.service.ts`, `$V1_REPO/src/connection-service/src/connection/connection-payment/connection-payment-bill.service.ts`, `$V1_REPO/src/inventory-service/src/invoice/invoice-bill.service.ts` (selection and posting rules only)
- `$V1_REPO/src/ledger-service/src/bill/bill.service.ts` (lines 705-715, Q5)

## Preconditions

- BILL-02 DONE: `Flags`, `AccountRefs`, `Pairs` exist; `./gradlew test --tests '*QuirkFlagsDefaultTest'` exits 0.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/main/java/com/softwater/billing/calc/InstallmentSelector.java` | create | `select(InstallmentSource, Flags) -> List<InstallmentLine>` |
| `app/src/main/java/com/softwater/billing/calc/InstallmentPostingRules.java` | create | remark prefix per `InstallmentKind`, pair builder, concession extra rule; package-private `Result calculate(BillingSnapshot)` (s4.3 card, G-98) |
| `app/src/test/java/com/softwater/billing/calc/InstallmentSelectorTest.java` | create | C31-C39, C33b, C38b, E5, E6 |
| `app/src/test/java/com/softwater/billing/calc/BillCalculatorPropertiesTest.java` | create | `p3` (jqwik, tries = 1000) |

## Behaviour

1. Sort installments by `installmentNumber` ascending. `has0` = an installment with number 0 and status SCHEDULE exists; `hasDown` = a `DOWN_PAYMENT` installment with status SCHEDULE exists.
2. Iterate in order into an insertion-ordered index set: if `has0`, for each installment whose type is in {DOWN_PAYMENT, SERVICE_CHARGE, DOCUMENT_CHARGE} add it if SCHEDULE; for the first other installment: if `hasDown` then `break`, else add it without a status check (Q6, `q6SelectorNoStatusCheck`) and `break`. If not `has0`: add the first SCHEDULE installment and `break`.
3. Then add every installment with `addToBill && SCHEDULE`.
4. With Q6 off the selector never selects a non-SCHEDULE installment (property P3).
5. Each selected installment becomes `PostedInstallment(kind, parentId, parentCode, connectionId, installmentId, type, number, amount, billId)`.
6. Ledger pair per installment: Dr connection NORMAL (`Leg.normal(AccountRef.connection(...))`) / Cr connection LENDING (`Leg.lending(AccountRef.connectionLending(connectionId, displayName))`), same amount, period = operation period, `referenceId` = parent code (`loanCode`, `fundCode`, `code`, `recoveryCode`, `paymentCode`, `invoiceCode`), remark prefix: LOAN `Loan Installment (<type>)`, FUND `Funding Installment (<type>)`, CONCESSION `Concession Installment (<type>)`, RECOVERY `Recovery Installment (<type>)`, NEW_CONNECTION `New Connection Installment (<type>)`, MATERIAL_ISSUE `Material Issue Installment (<type>)`.
7. Bill totals `totalLoanAmount`, `totalFundAmount`, `totalConcessionAmount`, `recoveryAmount`, `invoiceAmount` accumulate; `newConnectionAmount` = the last parent's amount while Q5 (`q5NewConnectionLastWins`), accumulated when off.
8. Concession extra rule: when `concession.postedStatus == SCHEDULE` at selection, `billAdjAmount = concessionAmount`, the concession becomes POSTED and `billAdjustment -= billAdjAmount` (E6: second run no reduction).
9. Oracle E5: #0 DOWN_PAYMENT 500 S, #1 MONTHLY 300 S, #2 MONTHLY 300 S posts 500 only; next run posts 300; with `addToBill` on #2 the first run posts 800.

## Interfaces

- `platform.api.installment.*`, `ledger.api.PostingPair`, `AccountRef` (contract types). No endpoint, table or event.

## Acceptance criteria

- [ ] `./gradlew test --tests '*InstallmentSelectorTest' --tests '*BillCalculatorPropertiesTest'` exits 0 (C31-C39, C33b, C38b, oracles E5, E6; property P3 with tries = 1000).

## Tests to write

- `InstallmentSelectorTest` (unit): C31 `installments_no0_firstScheduledOnly`, C32 `installments_0AndDown_postsFeeTypesThenStops`, C33 `installments_0NoDown_postsFirstNonFeeEvenIfPosted_Q6`, C33b (Q6 off), C34 `installments_addToBill_postsExtra`, C35 `installments_allPosted_nothing`, C36 `concession_firstPosting_reducesAdjustment`, C37 `concession_secondPosting_noReduction`, C38 `newConnection_multiple_lastWins_Q5`, C38b (Q5 off), C39 `invoice_remarkAndReference`.
- `BillCalculatorPropertiesTest.p3` (property, jqwik 1000 tries).

## Out of scope

- State changes in customers/inventory (their `markPosted`, called by BILL-08).
- `GET /connections/{id}/next-installments` (BILL-24).

## Assumptions and open questions

- A-BIL-05: Q5 and Q6 are intended v1 behaviour; flags stay `true` until golden-master evidence. Not STOP-AND-ASK.
- A-BIL-07: CONFIRMED (D-056), lending leg via `AccountRef.connectionLending`.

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
| BILL-05.1 | InstallmentSelector.select with C31-C35, C33b and property P3 | 1 d | `./gradlew test --tests '*BillCalculatorPropertiesTest.p3'` and C31-C35 of `InstallmentSelectorTest` exit 0 |
| BILL-05.2 | InstallmentPostingRules: remarks, pairs, concession rule, C36-C39, C38b | 1 d | `./gradlew test --tests '*InstallmentSelectorTest'` exits 0 |

Zero overlap: each subtask starts after the one above passes its acceptance check.
