---
id: BILL-14
summary: Agent deposit receipts and refunds, subscription receipts and refunds (P5-P8) with reversal
epic: SW-7
module: billing
tier: 2
sprint: S12
due: 2027-02-03
estimate_days: 2
depends_on: [BILL-01, BILL-02, CUST-2, PI-07, TF-1, TF-2]
blocks: [BILL-25, BILL-27B]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["7 P5-P8", "BILL-14"]
contracts: [com.softwater.ledger.api.PostingApi, com.softwater.ledger.api.ReverseCommand, com.softwater.ledger.api.BalanceQuery, com.softwater.ledger.api.ReferenceSequenceApi, com.softwater.ledger.api.ReferenceType, com.softwater.ledger.api.AgentBookAccounts, com.softwater.ledger.api.Book, com.softwater.identity.api.CashAccountQuery, com.softwater.customers.api.PartyQuery, com.softwater.billing.api.event.AgentDepositPosted]
schema_files: [schema/billing/V1__billing_schema.sql]
subtasks:
  - { id: BILL-14.1, summary: "AgentDepositService P5 with reversal and AgentRefundService P6", estimate_days: 1 }
  - { id: BILL-14.2, summary: "SubscriptionService P7, P8, controller, PostingTableIT rows", estimate_days: 1 }
---

## Goal

Billing records agent deposit receipts and refunds on the GENERAL book and subscription receipts and refunds on the AGENT book with the v1 pairs, publishes `AgentDepositPosted` with the balance after the deposit, and reverses deposit receipts with the D-BIL-10 guard.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 6, s5 (idempotency)
- `specs/00-DECISIONS.md` D-024 (AGENT book zero amounts), D-025 (agent ledger), D-082, D-087
- `specs/04-billing.md` s2.7 (keys `DEP`, `DEPREF`, `SUBREC`, `SUBREF`), s7 introduction (codes, digits) and rows P5-P8, s10.1b `PC-P05..PC-P08`, s10.2 I11, `IT-P4-double` (deposit part), Deviations D-BIL-10, card BILL-14
- `schema/billing/V1__billing_schema.sql` (`agent_deposit_receipt`, `agent_deposit_refund`, `subscription_receipt`, `subscription_refund`)
- `contracts/src/main/java/com/softwater/ledger/api/AgentBookAccounts.java`, `contracts/src/main/java/com/softwater/ledger/api/ReferenceType.java`, `contracts/src/main/java/com/softwater/customers/api/PartyQuery.java`, `contracts/src/main/java/com/softwater/billing/api/event/AgentDepositPosted.java`
- `$V1_REPO/src/ledger-service/src/agent-deposit-receipt/agent-deposit-receipt.service.ts` (lines 56-260), `$V1_REPO/src/ledger-service/src/agent-deposit-refund/agent-deposit-refund.service.ts` (lines 36-117), `$V1_REPO/src/ledger-service/src/subscription-receipt/subscription-receipt.service.ts` (lines 39-106), `$V1_REPO/src/ledger-service/src/subscription-refund/subscription-refund.service.ts` (lines 33-99)

## Preconditions

- BILL-01, BILL-02 DONE; fakes as BILL-12: `FakePostingApi`, `FakeReferenceSequenceApi`, `FakeBalanceQuery` (TF-2), `FakeCashAccountQuery` (TF-1), `FakePartyQuery` (CUST-2).
- `softwater.billing.receipt.allow-repeat-reversal` is bound in `BillingProperties` (BILL-12); if BILL-12 is not merged, bind it here.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-07` provides `@Idempotent` and `IdempotencyCoverageTest`.

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/agent/AgentDepositController.java` | create | endpoints below |
| `B/agent/AgentDepositService.java` | create | P5 and reversal |
| `B/agent/AgentRefundService.java` | create | P6 |
| `B/agent/SubscriptionService.java` | create | P7, P8 |
| repositories in `B/agent/` for the four tables | create | JdbcClient |
| `app/src/test/java/com/softwater/billing/PostingRecipesTest.java` | create or modify (BILL-12 and the other posting tasks BILL-13..BILL-21 are not all ordered: create the class if absent, otherwise add rows; on merge keep all rows, D-098) | rows `PC-P05..PC-P08` |
| `app/src/integrationTest/java/com/softwater/billing/PostingTableIT.java` | create or modify | I11 rows P5-P8 |
| `app/src/integrationTest/java/com/softwater/billing/BillingReadsApiIT.java` | create or modify | `IT-API-BILL-READS-1` cases for `/agent-deposits`, `/agent-deposit-refunds`, `/subscription-receipts`, `/subscription-refunds`; BILL-12, BILL-14, BILL-15 and BILL-19 add their routes to the same class and are not all ordered: create the class if absent, otherwise add methods; on merge keep all methods (D-098) |

## Behaviour

1. All POSTs: one transaction, idempotent, codes from `ReferenceSequenceApi.next` (`DEPOSIT_RECEIPT_ID`, `DEPOSIT_REFUND_RECEIPT_ID`, `SUBSCRIPTION_RECEIPT_ID`, `SUBSCRIPTION_RETURN_ID` with 0 digits giving `REF_AGT_SUB<n>`), keys of s2.7, `sourceRef = code`.
2. P5 `POST /agent-deposits` (`AGENT_FULL`): Dr cash account / Cr agent liability `agent.agentCode`; unknown agent 400 `NO_AGENT_FOUND_FOR_GIVEN_AGENT_ID`; then `publishLocal(AgentDepositPosted)` with `balanceAfter = -(priorBalance - amount)`.
3. P5 reversal `POST /agent-deposits/{id}/reverse` (`AGENT_FULL`): `PostingApi.reverse(...,"AGENT_DEPOSIT",...)`; `CANNOT_REVERSE_POSTED_RECEIPT` check; second reversal (`transaction_status` REVERSED): 400 `REVERSED_ALREADY` unless `allow-repeat-reversal=true`.
4. P6 `POST /agent-deposit-refunds` (`AGENT_FULL`): Dr agent liability `agent.agentCode` / Cr cash account.
5. P7 `POST /subscription-receipts` (`AGENT_FULL`), `Book.AGENT`: Dr `AgentBookAccounts.CASH_OR_BANK` (`102001`, "Cash or Bank") / Cr `agent.agentSubscriptionCode`.
6. P8 `POST /subscription-refunds` (`AGENT_FULL`), `Book.AGENT`: Dr `agent.agentSubscriptionCode` / Cr `102001`.
7. Reads `GET /agent-deposits`, `GET /agent-deposits/{id}` and the list reads of the other three resources use `AGENT_READ` and `page/pageSize`.
- Read endpoints (spec 04 s7): `GET /agent-deposits`, `/agent-deposit-refunds`, `/subscription-receipts`, `/subscription-refunds` (each `?page&pageSize` and `/{id}`, `AGENT_READ`), newest first, 404 `NOT_FOUND` (v1 `GET agent-deposit-receipt`, `agent-deposit-refund`, `subscription-receipt`, `subscription-refund`).

## Interfaces

- Endpoints `POST/GET /agent-deposits`, `POST /agent-deposits/{id}/reverse`, `/agent-deposit-refunds`, `/subscription-receipts`, `/subscription-refunds`.
- Tables `agent_deposit_receipt`, `agent_deposit_refund`, `subscription_receipt`, `subscription_refund`; event `AgentDepositPosted` (local).

## Acceptance criteria

- [ ] `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*PostingTableIT'` exits 0 (`PC-P05..PC-P08`, I11 rows P5-P8, deposit part of `IT-P4-double`).
- [ ] `E2E-BILL-04` is acceptance of BILL-27B (R3-001), not of this task.
- [ ] `./gradlew integrationTest --tests '*BillingReadsApiIT'` exits 0 for the agent deposit, refund and subscription cases.

## Tests to write

- `PostingRecipesTest` rows `PC-P05`, `PC-P06`, `PC-P07`, `PC-P08` (unit).
- `PostingTableIT` rows P5-P8 (integration, real ledger in BILL-27B; against fakes here) and the deposit part of `IT-P4-double`.
- `IT-API-BILL-READS-1` (`BillingReadsApiIT`, agent and subscription cases): paging, tenant isolation, 404.
- The integration tests of this task declare `FakePostingApi` (TF-2), `FakeBalanceQuery` (TF-2), `FakeReferenceSequenceApi` (TF-2), `FakeCashAccountQuery` (TF-1), `FakePartyQuery` (CUST-2) as `@Primary` beans in a nested `@TestConfiguration` and script or assert them there; the real implementations (CUST-12, LG-3, LG-5, LG-7, PI-20) are not prerequisites of this task, so the tests behave the same before and after those tasks merge (D-098).

## Out of scope

- Agent master CRUD (customers); agent receipt P3 (BILL-12).

## Assumptions and open questions

- A-BIL-03: P6 and P8 have not been compared with v1 line by line (P5, P7 CONFIRMED). STOP-AND-ASK on any mismatch found between the v1 sources above and rows P6/P8.
- A-BIL-30 (DEFAULT-NEEDS-HUMAN): second deposit reversal rejected (D-087). Not STOP-AND-ASK.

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
| BILL-14.1 | AgentDepositService P5 with reversal and AgentRefundService P6 | 1 d | `PC-P05`, `PC-P06` rows of `PostingRecipesTest` exit 0 |
| BILL-14.2 | SubscriptionService P7, P8, controller, PostingTableIT rows | 1 d | `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*PostingTableIT'` exits 0 |

Zero overlap: each subtask starts after the one above passes its acceptance check.
