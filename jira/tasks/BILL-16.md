---
id: BILL-16
summary: Inter-account cash transfer (P12) and cash interest (P13) postings
epic: SW-7
module: billing
tier: 2
sprint: S13
due: 2027-02-08
estimate_days: 1
depends_on: [BILL-01, BILL-02, CUST-2, PI-07, TF-1, TF-2]
blocks: [BILL-25, BILL-27B]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["7 P12-P13", "4.2 Q8", "BILL-16"]
contracts: [com.softwater.ledger.api.PostingApi, com.softwater.ledger.api.BalanceQuery, com.softwater.ledger.api.ReferenceSequenceApi, com.softwater.ledger.api.ReferenceType, com.softwater.ledger.api.FixedAccount, com.softwater.identity.api.CashAccountQuery]
schema_files: [schema/billing/V1__billing_schema.sql]
---

## Goal

Billing transfers money between two cash/bank accounts after a v1-compatible balance check (with the D-BIL-11 fix for accounts without ledger lines) and books cash interest to the cash-interest income account with the Q8 typing.

## Read first

- `specs/00-ARCHITECTURE.md` s5 (idempotency, errors)
- `specs/00-DECISIONS.md` D-004 (ownership matrix), D-054, D-082, D-089 (cash transfer without ledger lines)
- `specs/04-billing.md` s2.1 (`outstandingLegacyCompat`), s4.2 Q8, s7 rows P12, P13, s10.1b `PC-P12`, `PC-P13`, s10.2 `IT-P12-nobalance`, Deviations D-BIL-11, card BILL-16
- `schema/billing/V1__billing_schema.sql` (`cash_transfer`, `cash_interest`)
- `contracts/src/main/java/com/softwater/ledger/api/BalanceQuery.java`, `contracts/src/main/java/com/softwater/ledger/api/ReferenceType.java` (`INTER_CASH_ACCOUNT_TRANSFER`, `CASH_ACCOUNT_INTEREST`), `contracts/src/main/java/com/softwater/ledger/api/FixedAccount.java`, `contracts/src/main/java/com/softwater/identity/api/CashAccountQuery.java`
- `$V1_REPO/src/ledger-service/src/cash-transfer/cash-transfer.service.ts` (lines 27-110, 49-53), `$V1_REPO/src/ledger-service/src/cash-interest/cash-interest.service.ts` (lines 30-110)

## Preconditions

- BILL-01, BILL-02 DONE; fakes `FakeBalanceQuery`, `FakePostingApi`, `FakeReferenceSequenceApi` (TF-2), `FakeCashAccountQuery` (TF-1).
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-07` provides `@Idempotent` and `IdempotencyCoverageTest`.

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/payout/CashTransferController.java` | create | `/cash-transfers`, `/cash-interests` |
| `B/payout/CashTransferService.java` | create | P12 |
| `B/payout/CashInterestService.java` | create | P13 |
| `app/src/test/java/com/softwater/billing/PostingRecipesTest.java` | create or modify (BILL-12 and the other posting tasks BILL-13..BILL-21 are not all ordered: create the class if absent, otherwise add rows; on merge keep all rows, D-098) | rows `PC-P12`, `PC-P13` |
| `app/src/integrationTest/java/com/softwater/billing/payout/CashTransferIT.java` | create | insufficient cash, `IT-P12-nobalance`, codes |

## Behaviour

1. P12 `POST /cash-transfers` (`CASH_ACCOUNT_FULL`, idempotent): pre-check `BalanceQuery.outstandingLegacyCompat(orgId, from.accountCode)`, missing = 0; `amount > balance`: 400 `NOT_ENOUGH_CASH_TO_TRANSFER`, nothing written. Pair Dr `to.accountCode` / Cr `from.accountCode`; code `IAT-nnnn` (`INTER_CASH_ACCOUNT_TRANSFER`), key `IAT:{id}`.
2. A source account with no ledger line has balance 0, so any `amount > 0` answers 400 `NOT_ENOUGH_CASH_TO_TRANSFER` (D-BIL-11; v1 answered 500).
3. P13 `POST /cash-interests` (`CASH_ACCOUNT_FULL`, idempotent): Dr `account.accountCode` / Cr `FixedAccount.INCOME_CASH_INTEREST` (`450000`), credit leg typed ASSETS while `q8FixedAccountAliases`; code `INT_IN-nnnn` (`CASH_ACCOUNT_INTEREST`), key `INT:{id}`.
4. Reads use `CASH_ACCOUNT_READ` and `page/pageSize`.

## Interfaces

- Endpoints `/cash-transfers`, `/cash-interests` under `/v1/orgs/{orgId}`.
- Tables `cash_transfer`, `cash_interest`.

## Acceptance criteria

- [ ] `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*CashTransferIT'` exits 0 (`PC-P12`, `PC-P13`, insufficient cash gives 400 `NOT_ENOUGH_CASH_TO_TRANSFER`, `IT-P12-nobalance` (D-BIL-11), codes `IAT-0001`, `INT_IN-0001`).

## Tests to write

- `PostingRecipesTest` rows `PC-P12`, `PC-P13` (unit; ASSETS typing of `450000` under Q8).
- `CashTransferIT` (integration): insufficient balance 400; `IT-P12-nobalance` source without ledger line 400 and nothing written; code formats.
- The integration tests of this task declare `FakePostingApi` (TF-2), `FakeBalanceQuery` (TF-2), `FakeReferenceSequenceApi` (TF-2), `FakeCashAccountQuery` (TF-1) as `@Primary` beans in a nested `@TestConfiguration` and script or assert them there; the real implementations (LG-3, LG-5, LG-7, PI-20) are not prerequisites of this task, so the tests behave the same before and after those tasks merge (D-098).

## Out of scope

- Cash-account CRUD (identity); cash-account listing with balance (BILL-26).

## Assumptions and open questions

- A-BIL-31 (DEFAULT-NEEDS-HUMAN, finance): no-ledger-line source answers 400 (D-089). Not STOP-AND-ASK.
- A-BIL-03: P12 and P13 CONFIRMED against v1.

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

None: the estimate (1 d) is below 2 days (09 s2 item 12); the task is one pull request.
