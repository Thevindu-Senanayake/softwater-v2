---
id: BILL-12
summary: Connection receipts P1-P4 (cash, unrecognized, agent) and receipt reversal with adjustment
epic: SW-7
module: billing
tier: 1
sprint: S7
due: 2026-12-31
estimate_days: 3
depends_on: [BILL-01, BILL-02, CUST-2, PI-07, TF-1, TF-2]
blocks: [BILL-13, BILL-25, BILL-27A, INV-9, NOT-6]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["7 P1-P4", "4.2 Q7", "4.2 Q11", "BILL-12"]
contracts: [com.softwater.ledger.api.PostingApi, com.softwater.ledger.api.PostingCommand, com.softwater.ledger.api.ReverseCommand, com.softwater.ledger.api.BalanceQuery, com.softwater.ledger.api.ReferenceSequenceApi, com.softwater.ledger.api.ReferenceType, com.softwater.ledger.api.AgentBookAccounts, com.softwater.ledger.api.FixedAccount, com.softwater.ledger.api.Book, com.softwater.identity.api.CashAccountQuery, com.softwater.customers.api.PartyQuery, com.softwater.billing.api.event.ReceiptPosted, com.softwater.billing.api.event.ReceiptChannel, com.softwater.platform.api.security.RequiresRole]
schema_files: [schema/billing/V1__billing_schema.sql]
subtasks:
  - { id: BILL-12.1, summary: "ReceiptService P1, P2 with codes, ReceiptPosted and list/get endpoints", estimate_days: 1 }
  - { id: BILL-12.2, summary: "Agent receipt P3 and P3b with credit and Q11 checks, AgentRulesIT", estimate_days: 1 }
  - { id: BILL-12.3, summary: "ReceiptReversalService P4, repeat-reversal flag, reversal and idempotency ITs", estimate_days: 1 }
---

## Goal

Billing records connection receipts (cash/bank, unrecognized, agent) with the exact v1 ledger pairs, publishes `ReceiptPosted` for SMS, and reverses receipts per P4 including the bill adjustment for a POSTED receipt and the D-BIL-10 guard against a second reversal. Receipts stay `SCHEDULE` until a bill run consumes them.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 6 (`publishLocal` for PII), s5 (idempotency D-082, errors)
- `specs/00-DECISIONS.md` D-016, D-072 (receipt timestamps dropped), D-082, D-087 (second reversal rejected)
- `specs/04-billing.md` s2.7 (keys `REC`, `REVREC`, `RECAGT`), s4.2 Q7 and Q11, s7 introduction and rows P1, P2, P3, P3b, P4, s10.1b `PC-P01..PC-P04`, s10.2 I04, I14, `IT-P4-double`, `IT-IDEM-BILL-1..3`, Deviations D-BIL-10, card BILL-12
- `specs/06-contracts.md` s4.8 (receipts and SMS), s5 (row `ReceiptPosted`), s7 (error codes)
- `schema/billing/V1__billing_schema.sql` (`connection_receipt`, `bill_adjustment`)
- `contracts/src/main/java/com/softwater/ledger/api/PostingApi.java`, `contracts/src/main/java/com/softwater/ledger/api/ReverseCommand.java`, `contracts/src/main/java/com/softwater/ledger/api/AgentBookAccounts.java`, `contracts/src/main/java/com/softwater/ledger/api/BalanceQuery.java`
- `contracts/src/main/java/com/softwater/identity/api/CashAccountQuery.java`, `contracts/src/main/java/com/softwater/customers/api/PartyQuery.java` (`agentByUserId`)
- `contracts/src/main/java/com/softwater/billing/api/event/ReceiptPosted.java`, `contracts/src/main/java/com/softwater/billing/api/event/ReceiptChannel.java`
- `$V1_REPO/src/ledger-service/src/connection-receipt/connection-receipt.service.ts` (lines 110-316, 467-571), `$V1_REPO/src/ledger-service/src/connection-receipt/connection-receipt.controller.ts` (lines 88-100)

## Preconditions

- BILL-01, BILL-02 DONE; fakes `FakePostingApi`, `FakeReferenceSequenceApi`, `FakeBalanceQuery` (TF-2), `FakeCashAccountQuery`, `FakeEventPublisher` (TF-1), `FakePartyQuery` (CUST-2).
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-07` provides `@Idempotent` and `IdempotencyCoverageTest`.

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/internal/BillingProperties.java` | modify | bind `softwater.billing.receipt.allow-repeat-reversal` (default false, D-087) |
| `B/receipt/ConnectionReceiptController.java` | create | endpoints below |
| `B/receipt/ReceiptService.java` | create | P1, P2, P3, P3b |
| `B/receipt/ReceiptReversalService.java` | create | P4 |
| `B/receipt/ReceiptRepository.java` | create | JdbcClient |
| `B/receipt/ReceiptPostedMapper.java` | create | event fields, channel |
| `app/src/test/java/com/softwater/billing/PostingRecipesTest.java` | create or modify (BILL-12 and the other posting tasks BILL-13..BILL-21 are not all ordered: create the class if absent, otherwise add rows; on merge keep all rows, D-098) | `PC-P01..PC-P04` (later billing tasks add their recipe rows) |
| `app/src/integrationTest/java/com/softwater/billing/receipt/{ConcurrentReceiptsIT,AgentRulesIT,ReceiptIdempotencyIT,ReceiptReversalIT}.java` | create | I04, I14, `IT-IDEM-BILL-1..3`, `IT-P4-double` |
| `app/src/integrationTest/java/com/softwater/billing/BillingReadsApiIT.java` | create or modify | `IT-API-BILL-READS-1` connection-receipt cases; BILL-14, BILL-15 and BILL-19 add their routes to the same class and are not ordered with this task: create the class if absent, otherwise add methods; on merge keep all methods (D-098) |

## Behaviour

1. All operations: one transaction, `@Idempotent(required = true)`, code `ReferenceSequenceApi.next(orgId, ReferenceType.RECEIPT_ID)` (`REC-0001`), `sourceType` = operation, `sourceRef` = code, key from the receipt id generated before posting.
2. P1 `POST /connection-receipts` with `cashAccountId` and `connectionId` (`@RequiresRole(AGENT, ADMIN, USER)` + `CONNECTION_RECEIPT_FULL`): Dr cash account (`CashAccountQuery.byId`: `accountCode`, name, ASSETS, subtype `currentAssetType`) / Cr connection NORMAL; status `SCHEDULE`; remark `combine(customerName, description, CHEQUE(chequeReference))`; then `publishLocal(ReceiptPosted)` with `channel` BANK for bank accounts, CASH otherwise.
3. P2 (empty `connectionId`): Dr cash account / Cr `FixedAccount.LIABILITY_RECEIPT_UNRECOGNIZED` (`200000`, LIABILITY); remark `combine(description, DATE(unrecognizedPaymentDate,'Payment Date '), CHEQUE(chequeReference))`; stored with `connection_id` null.
4. P3 (caller role AGENT, no `cashAccountId`), `Book.GENERAL`: Dr agent liability `agent.agentCode` (LIABILITY, agent name) / Cr connection NORMAL; requires `abs(BalanceQuery.balance(GENERAL, agentCode, NORMAL)) >= amount` else 400 `NO_SUFFICIENT_CREDIT_AMOUNT`; stores `agentId`, `agentCommission = agent.commission` (`PartyQuery.agentByUserId`); `channel` AGENCY.
5. P3b, `Book.AGENT`, key `RECAGT:{receiptId}`: Dr `agent.agentSubscriptionCode` (ASSETS) amount `agent.commission` / Cr `AgentBookAccounts.ADMIN_ACCOUNT` (`199000`); Q11 (`q11AgentSubscriptionCheck`): 400 `NO_SUFFICIENT_SUBSCRIPTION_AMOUNT` when `balance < 0 && balance > agent.creditLimit`.
6. P4 `POST /connection-receipts/{id}/reverse` `{remark}` (`CONNECTION_RECEIPT_FULL`, plus `RECEIPT_REVERSAL_AFTER_POSTED` when status POSTED): `PostingApi.reverse(ReverseCommand(orgId, GENERAL, receiptCode, "RECEIPT", remark, by, "REVREC:{id}"))` once (skipped if `reversedAt` set); agent receipt: `Book.AGENT` pair Dr `199000` / Cr `agentSubscriptionCode` amount `receipt.agentCommission ?? agent.commission`, reference `REV/<code>`; POSTED and caller AGENT: 400 `CANNOT_REVERSE_POSTED_RECEIPT`; was POSTED: insert `bill_adjustment` (debit = amount, credit 0, `reference_id = 'REV/<code>'`); set `transactionStatus=REVERSED`, `reversedAt/By/Remark`; status `CANCELED` (Q7).
7. Second reversal (`transaction_status` REVERSED): 400 `REVERSED_ALREADY`, nothing written. With `allow-repeat-reversal=true`: guard skipped, agent pair posted again, ledger reversal still skipped, no second adjustment, reversal fields overwritten.
8. `GET /connection-receipts` (`page/pageSize`, `{count,data}`, newest first) and `GET /connection-receipts/{id}` (404 `NOT_FOUND`) with `CONNECTION_RECEIPT_FULL` (spec 04 s7 read paragraph; v1 `GET connection-receipt`).

## Interfaces

- Endpoints `POST/GET /connection-receipts`, `GET /connection-receipts/{id}`, `POST /connection-receipts/{id}/reverse`.
- Tables `connection_receipt`, `bill_adjustment`; event `ReceiptPosted` (local).

## Acceptance criteria

- [ ] `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*ConcurrentReceiptsIT' --tests '*AgentRulesIT' --tests '*ReceiptIdempotencyIT' --tests '*ReceiptReversalIT'` exits 0 (`PC-P01..PC-P04`, I04, I14 incl. 400 `NO_SUFFICIENT_CREDIT_AMOUNT`, `IT-IDEM-BILL-1..3`, `IT-P4-double` with the flag false and true, code format `REC-0001`).
- [ ] `./gradlew integrationTest --tests '*BillingReadsApiIT'` exits 0 for the connection-receipt cases.

## Tests to write

- `PostingRecipesTest` (unit, table-driven): rows `PC-P01`, `PC-P02`, `PC-P03`, `PC-P03b`, `PC-P04` (exact pairs, accounts, sides, remarks, references, adjustment row).
- `ConcurrentReceiptsIT` (I04): 50 threads on one connection; codes unique, the amounts of the commands recorded by `FakePostingApi` sum to the receipts, no deadlock escapes.
- The integration classes declare `FakePostingApi`, `FakeReferenceSequenceApi`, `FakeBalanceQuery` (TF-2), `FakeCashAccountQuery` (TF-1) and `FakePartyQuery` (CUST-2) as `@Primary` beans in a nested `@TestConfiguration` and script balances, agents and cash accounts there; the real ledger, identity and customers implementations are not prerequisites of this task (D-098).
- `AgentRulesIT` (I14): insufficient credit, Q11 matrix, agent cannot reverse POSTED receipt.
- `ReceiptIdempotencyIT`: `IT-IDEM-BILL-1` replay same key/body, `-2` same key other body 409 `IDEMPOTENCY_KEY_REUSED`, `-3` missing header 400 `VALIDATION_ERROR`.
- `ReceiptReversalIT`: `IT-P4-double` (flag false and true).
- `IT-API-BILL-READS-1` (`BillingReadsApiIT`, connection-receipt cases): paging, tenant isolation, 404.

## Out of scope

- Unrecognized-receipt settlement P14 (BILL-13); agent deposits (BILL-14); E2E scenarios (BILL-27A/B).

## Assumptions and open questions

- A-BIL-09: agent-credit check uses `Stream.NORMAL`. A-BIL-10: channel mapping AGENCY/BANK/CASH. A-BIL-28: v2 reversal route. A-BIL-05: Q7, Q11 flags `true`. None STOP-AND-ASK.
- A-BIL-30 (DEFAULT-NEEDS-HUMAN, finance): second reversal rejected with 400 `REVERSED_ALREADY`, flag default false. Not STOP-AND-ASK; implement the default.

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
| BILL-12.1 | ReceiptService P1, P2 with codes, ReceiptPosted and list/get endpoints | 1 d | `PC-P01`, `PC-P02` rows of `PostingRecipesTest` and `ConcurrentReceiptsIT` exit 0 |
| BILL-12.2 | Agent receipt P3 and P3b with credit and Q11 checks, AgentRulesIT | 1 d | `./gradlew integrationTest --tests '*AgentRulesIT'` exits 0 |
| BILL-12.3 | ReceiptReversalService P4, repeat-reversal flag, reversal and idempotency ITs | 1 d | `./gradlew integrationTest --tests '*ReceiptReversalIT' --tests '*ReceiptIdempotencyIT'` exits 0 |

Zero overlap: each subtask starts after the one above passes its acceptance check.
