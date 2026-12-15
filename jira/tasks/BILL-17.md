---
id: BILL-17
summary: Sync posting handlers for loan, fund, recovery, concession and new-connection payment (P15-P19)
epic: SW-7
module: billing
tier: 2
sprint: S13
due: 2027-02-08
estimate_days: 2
depends_on: [BILL-02, CUST-2, TF-1, TF-2]
blocks: [BILL-18, BILL-27B]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["2.7", "7A P15-P19", "BILL-17"]
contracts: [com.softwater.customers.api.event.LoanCreated, com.softwater.customers.api.event.FundCreated, com.softwater.customers.api.event.RecoveryCreated, com.softwater.customers.api.event.ConcessionApproved, com.softwater.customers.api.event.NewConnectionPaymentCreated, com.softwater.ledger.api.PostingApi, com.softwater.ledger.api.PostingCommand, com.softwater.ledger.api.PostingPair, com.softwater.ledger.api.AccountRef, com.softwater.ledger.api.FixedAccount, com.softwater.identity.api.CashAccountQuery]
schema_files: []
subtasks:
  - { id: BILL-17.1, summary: "LoanPostingHandler P15 and FundPostingHandler P16 with PC rows", estimate_days: 1 }
  - { id: BILL-17.2, summary: "Recovery P17, Concession P18, NewConnectionPayment P19, PlanPostingHandlersIT, arch rule", estimate_days: 1 }
---

## Goal

When customers creates a loan, fund, recovery, approved concession or new-connection payment and publishes the event in its own transaction, a billing handler joins that transaction and posts the plan's ledger entry with the exact v1 pairs; a posting failure rolls the plan back (D-004, D-011, DEV-B04).

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 6 (SYNC delivery class), s9 (DEV-B04)
- `specs/00-DECISIONS.md` D-004 rows 1-6, D-011 (delivery classes), D-041 (plan event payloads), D-056
- `specs/04-billing.md` s2.7 (handler table and keys `PLAN:{kind}:{id}`), s7A (pattern and table rows P15-P19), s10.1b `PC-P15..PC-P19`, card BILL-17
- `specs/06-contracts.md` s4.4 (plan creation flow), s5 (customers event rows)
- `contracts/src/main/java/com/softwater/customers/api/event/LoanCreated.java`, `FundCreated.java`, `RecoveryCreated.java`, `ConcessionApproved.java`, `NewConnectionPaymentCreated.java` (same folder)
- `contracts/src/main/java/com/softwater/ledger/api/AccountRef.java`, `contracts/src/main/java/com/softwater/ledger/api/FixedAccount.java`, `contracts/src/main/java/com/softwater/identity/api/CashAccountQuery.java`
- `$V1_REPO/src/connection-service/src/loan/loan.service.ts` (lines 194-375), `$V1_REPO/src/connection-service/src/fund/fund.service.ts` (lines 195-300), `$V1_REPO/src/connection-service/src/recovery/recovery.service.ts` (lines 225-335), `$V1_REPO/src/connection-service/src/concession/concession.service.ts` (lines 60-190), `$V1_REPO/src/connection-service/src/connection/connection.service.ts` (lines 455-575)

## Preconditions

- BILL-02 DONE (`LedgerRemarks`, `PostingKeys`, `AccountRefs`); customers event records compile (`bash contracts/compile.sh` exits 0).
- Fakes `FakePostingApi` (TF-2), `FakeCashAccountQuery` (TF-1).

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/plan/LoanPostingHandler.java` | create | P15 |
| `B/plan/FundPostingHandler.java` | create | P16 |
| `B/plan/RecoveryPostingHandler.java` | create | P17 |
| `B/plan/ConcessionPostingHandler.java` | create | P18 |
| `B/plan/NewConnectionPaymentPostingHandler.java` | create | P19 |
| `app/src/test/java/com/softwater/billing/PostingRecipesTest.java` | create or modify (BILL-12 and the other posting tasks BILL-13..BILL-21 are not all ordered: create the class if absent, otherwise add rows; on merge keep all rows, D-098) | rows `PC-P15..PC-P19` |
| `app/src/integrationTest/java/com/softwater/billing/plan/PlanPostingHandlersIT.java` | create | `IT-PLAN-1..3` |
| `app/src/test/java/com/softwater/billing/ArchitectureTests.java` | modify | rule `syncEventsMustNotBeAsync` |

## Behaviour

Each handler is `@EventListener` + `@Transactional(propagation = MANDATORY)` (never `@Async`, never `BEFORE_COMMIT`) and builds ONE `PostingCommand(orgId, Book.GENERAL, key, null, event.actor(), sourceType, sourceRef, pairs)`; `referenceId` = plan code; no `withPeriod`. `Lend` = `Leg.lending(AccountRef.connectionLending(connectionId, connectionName))`; `Norm` = `Leg.normal(AccountRef.connection(connectionId, connectionName))`. Service and document pairs exist only when the amount is `> 0`. Pairs in this order:
1. P15 `LoanCreated`, `sourceType LOAN`, `sourceRef loanCode`, key `PLAN:LOAN:{loanId}`: `serviceCharge` Dr Lend / Cr `INCOME_SERVICE_CHARGE` (`406000`); `documentCharge` Dr Lend / Cr `INCOME_DOCUMENT_CHARGE` (`408000`); `interestAmount` Dr Lend / Cr `INCOME_LOAN_INTEREST` (`411000`); `discountAmount` Dr `EXPENSE_DISCOUNT_GIVEN` (`599001`) / Cr Lend; principal `loanAmount` (always) Dr Lend / Cr cash account `CashAccountQuery.byId(currentAssetAccountId)` (ASSETS, name, normal leg, subtype null). Remark `combine(remark, CHEQUE(chequeReference))` on every pair.
2. P16 `FundCreated`, `FUND`, key `PLAN:FUND:{fundId}`: `fundAmount` (always) Dr Lend / Cr `AccountRef.named(creditAccountCode, LIABILITY, creditAccountName)`; `serviceCharge` Cr `406000`; `documentCharge` Cr `408000`; remark `description`.
3. P17 `RecoveryCreated`, `RECOVERY`, key `PLAN:RECOVERY:{recoveryId}`: `charge` (always) Dr Lend / Cr `AccountRef.named(creditAccountCode, INCOME, creditAccountName)`; service and document as P16; remark `description`.
4. P18 `ConcessionApproved`, `CONCESSION`, key `PLAN:CONCESSION:{concessionId}`: `concessionAmount` (always) Dr Lend / Cr Norm, remark `combine('CONCESSION', description, concessionAmount, customerName)` with the amount as plain 2-decimal text (`200.00`); service Cr `406000`; document Cr `408000`, remark `description`.
5. P19 `NewConnectionPaymentCreated`, `NEW_CONNECTION_PAYMENT`, `sourceRef paymentCode`, key `PLAN:NEWCONN:{paymentCode}`: `amount` (always) Dr Lend / Cr `INCOME_NEW_CONNECTION` (`412000`); service and document as P16; remark `remark`.
6. A posting failure propagates and rolls back the publishing transaction; replay of the same event gives `replayed=true` and no duplicate lines.

## Interfaces

- Consumed SYNC events: `LoanCreated`, `FundCreated`, `RecoveryCreated`, `ConcessionApproved`, `NewConnectionPaymentCreated`.
- `PostingApi.post`; no billing table, no endpoint.

## Acceptance criteria

- [ ] `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*PlanPostingHandlersIT' --tests '*ArchitectureTests'` exits 0 (`PC-P15..PC-P19`, `IT-PLAN-1..3`, rule `syncEventsMustNotBeAsync`).
- [ ] `E2E-BILL-11` (needs CUST-10A/10B/11) is acceptance of BILL-27B (R3-001), not of this task.

## Tests to write

- `PostingRecipesTest` rows `PC-P15` (all five pair kinds, zero omissions), `PC-P16`, `PC-P17`, `PC-P18`, `PC-P19`.
- `PlanPostingHandlersIT`: `IT-PLAN-1` each event in a customers-style transaction gives the expected `PostingCommand` on `FakePostingApi`; `IT-PLAN-2` a `FakePostingApi` that throws rolls the publishing transaction back, nothing persisted; `IT-PLAN-3` replay gives `replayed=true` from `FakePostingApi` (same key, same payload) and no second command. Real ledger lines are asserted against the real modules by `PlanPostingE2E` (E2E-BILL-11) of BILL-27B.
- `ArchitectureTests.syncEventsMustNotBeAsync` (ArchUnit).
- The integration tests of this task declare `FakePostingApi` (TF-2), `FakeCashAccountQuery` (TF-1) as `@Primary` beans in a nested `@TestConfiguration` and script or assert them there; the real implementations (LG-3, PI-20) are not prerequisites of this task, so the tests behave the same before and after those tasks merge (D-098).

## Out of scope

- Installment schedules (customers); reconnect fee P20 (BILL-18).

## Assumptions and open questions

- A-BIL-15: concession amount rendered with `Money.amount().toPlainString()` (`200.00`). A-BIL-07: CONFIRMED (D-056). None STOP-AND-ASK.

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
| BILL-17.1 | LoanPostingHandler P15 and FundPostingHandler P16 with PC rows | 1 d | `PC-P15`, `PC-P16` rows of `PostingRecipesTest` exit 0 |
| BILL-17.2 | Recovery P17, Concession P18, NewConnectionPayment P19, PlanPostingHandlersIT, arch rule | 1 d | `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*PlanPostingHandlersIT' --tests '*ArchitectureTests'` exits 0 |

Zero overlap: each subtask starts after the one above passes its acceptance check.
