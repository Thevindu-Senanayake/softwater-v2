---
id: BILL-22
summary: LedgerDirectory adapter, account-master, party and org listeners, operator-entry adjustments
epic: SW-7
module: billing
tier: 2
sprint: S14
due: 2027-02-15
estimate_days: 2
depends_on: [BILL-01, BILL-02, CUST-2, TF-1, TF-2]
blocks: [BILL-27B]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["2.7", "7C", "7D", "BILL-22"]
contracts: [com.softwater.ledger.api.spi.LedgerDirectory, com.softwater.ledger.api.spi.UserSummary, com.softwater.ledger.api.AccountRegistryApi, com.softwater.ledger.api.AccountRef, com.softwater.ledger.api.AccountType, com.softwater.ledger.api.FixedAccount, com.softwater.ledger.api.Book, com.softwater.ledger.api.event.OperatorEntryApproved, com.softwater.ledger.api.event.ApprovedLine, com.softwater.identity.api.event.AccountDefined, com.softwater.identity.api.event.AccountRenamed, com.softwater.identity.api.event.AccountDeactivated, com.softwater.identity.api.event.AccountMasterKind, com.softwater.identity.api.event.OrgCreated, com.softwater.identity.api.UserApi, com.softwater.customers.api.event.PartyAccountChanged, com.softwater.customers.api.event.PartyAccountKind, com.softwater.customers.api.ConnectionQuery, com.softwater.customers.api.PartyQuery]
schema_files: [schema/billing/V1__billing_schema.sql]
subtasks:
  - { id: BILL-22.1, summary: "LedgerDirectoryAdapter, OrgCreatedListener, PartyAccountListener with ITs", estimate_days: 1 }
  - { id: BILL-22.2, summary: "AccountMasterListener with opening balance, OperatorEntryAdjustmentListener, ITs", estimate_days: 1 }
---

## Goal

Billing feeds the ledger account registry from identity and customers master events, seeds fixed accounts for a new org, posts cash-account opening balances, implements the ledger's `LedgerDirectory` SPI, and turns approved operator entries on connection accounts into bill adjustments for the next run. All listeners join the producer's transaction (SYNC).

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 4 (SPI `LedgerDirectory` implemented by billing), rule 6 (SYNC)
- `specs/00-DECISIONS.md` D-005 (registry fed by billing), D-048 (opening balance), D-057 (`ApprovedLine`), D-058 (income-category map owner), D-068 (`PartyAccountChanged` name rules)
- `specs/04-billing.md` s2.7 (handler table, key `OPENING:{masterId}`), s7C, s7D, s10.1b `PC-ACC-1`, s10.2 `IT-ACC-1..4`, `IT-LDIR-1`, `IT-OEA-1..3`, card BILL-22
- `specs/06-contracts.md` s4.5 (account setup), s4.6 (operator entry approval)
- `schema/billing/V1__billing_schema.sql` (`bill_adjustment`)
- `contracts/src/main/java/com/softwater/ledger/api/spi/LedgerDirectory.java`, `contracts/src/main/java/com/softwater/ledger/api/AccountRegistryApi.java`, `contracts/src/main/java/com/softwater/ledger/api/event/OperatorEntryApproved.java`, `contracts/src/main/java/com/softwater/ledger/api/event/ApprovedLine.java`
- `contracts/src/main/java/com/softwater/identity/api/event/AccountDefined.java`, `contracts/src/main/java/com/softwater/identity/api/event/OrgCreated.java`, `contracts/src/main/java/com/softwater/customers/api/event/PartyAccountChanged.java`
- `$V1_REPO/src/org-service/src/current-asset-account-service/current-asset-account.service.ts` (lines 66-105), `$V1_REPO/src/ledger-service/src/ledger/operator-ledger-entry/operator-ledger-entry.service.ts` (lines 62-95), `$V1_REPO/src/ledger-service/src/invoice-adjustment/invoice-adjustment.service.ts`, `$V1_REPO/src/ledger-service/src/chart-of-account/chart-of-account.service.ts`, `$V1_REPO/src/libs/common/src/constants/fixed-account-type.ts`

## Preconditions

- BILL-01, BILL-02 DONE; fakes `FakeAccountRegistryApi`, `FakePostingApi` (TF-2), `FakeUserApi` (TF-1), `FakeConnectionQuery`, `FakePartyQuery` (CUST-2).

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/account/LedgerDirectoryAdapter.java` | create | `implements LedgerDirectory` |
| `B/account/AccountMasterListener.java` | create | identity account events, opening balance |
| `B/account/PartyAccountListener.java` | create | `PartyAccountChanged` |
| `B/account/OrgCreatedListener.java` | create | `seedFixedAccounts` |
| `B/account/OperatorEntryAdjustmentListener.java` | create | s7C |
| `B/internal/accounts/IncomeCategoryAccountMap.java` | create | v1 income type to `FixedAccount` map (s7D, D-058) |
| `app/src/integrationTest/java/com/softwater/billing/account/{AccountListenersIT,LedgerDirectoryAdapterIT,OperatorEntryAdjustmentIT}.java` | create | `IT-ACC-1..4`, `IT-LDIR-1`, `IT-OEA-1..3` |
| `app/src/test/java/com/softwater/billing/PostingRecipesTest.java` | create or modify (BILL-12 and the other posting tasks BILL-13..BILL-21 are not all ordered: create the class if absent, otherwise add rows; on merge keep all rows, D-098) | row `PC-ACC-1` |

## Behaviour

1. `LedgerDirectoryAdapter`: `users(ids)` = `UserApi.displayNames` mapped to `UserSummary(id, displayName)`; `connectionNames(orgId, codes)` = `ConnectionQuery.displayNames`; `agentAccountCode(orgId, agentUserId, book)` = `PartyQuery.agentByUserId` giving `agentCode` for `Book.GENERAL`, `agentSubscriptionCode` for `Book.AGENT`, `Optional.empty()` when no agent.
2. `AccountMasterListener` (SYNC, MANDATORY) on `AccountDefined`: `AccountRegistryApi.register(orgId, Book.GENERAL, AccountRef.typed(accountCode, AccountType.ofCode(ledgerAccountType), accountName, subtype), parentCode, true)` with parent: CASH_ACCOUNT `101000` (subtype `CASH_ACCOUNT`) or `102000` (`BANK_ACCOUNT`); EXPENSE_CATEGORY `501000` PRODUCTION, `502000` ADMINISTRATION, `503000` MARKETING, `504000` FINANCE, `505000` MAINTENANCE, `506000` OTHER; INCOME_ACCOUNT `430000` OPERATION, `450000` NON_OPERATION. `AccountRenamed` calls `rename`, `AccountDeactivated` calls `deactivate`.
3. Opening balance: kind CASH_ACCOUNT and `openingBalance > 0`: `PostingCommand(..., key "OPENING:"+masterId, sourceType "OPENING_BALANCE", sourceRef openingReferenceId)` with one pair Dr the account (ASSETS, subtype) / Cr `FixedAccount.EQUITY_INITIAL_BALANCE`, `referenceId = openingReferenceId`, remark `"Opening Balance for " + accountName`; `openingBalance = 0` posts nothing.
4. `PartyAccountListener` (SYNC, MANDATORY): `CONNECTION` GENERAL, ASSETS, `AccountRef.connection(code, name)`, no parent; `AGENT_LIABILITY` GENERAL, LIABILITY, parent `203000`; `SUPPLIER` GENERAL, LIABILITY, parent `201000`; `FUND_CATEGORY` GENERAL, LIABILITY, parent `202000`; `AGENT_SUBSCRIPTION` `Book.AGENT`, ASSETS, no parent. Action DEFINED/RENAMED/DEACTIVATED maps to `register/rename/deactivate`; names per D-068.
5. `OrgCreatedListener` (SYNC, MANDATORY): `AccountRegistryApi.seedFixedAccounts(orgId)`.
6. `OperatorEntryAdjustmentListener` (SYNC, MANDATORY) on `OperatorEntryApproved`: for every `ApprovedLine` with `connection == true` insert `billing.bill_adjustment` (`connection_id = line.accountCode`, `debit_amount = line.debit`, `credit_amount = line.credit`, `reference_id = line.referenceId`, `status = SCHEDULE`, `bill_id` null); other lines insert nothing; a failure rolls the approval back.

## Interfaces

- SPI `ledger.api.spi.LedgerDirectory`; consumed SYNC events `AccountDefined/Renamed/Deactivated`, `PartyAccountChanged`, `OrgCreated`, `OperatorEntryApproved`.
- Table `billing.bill_adjustment`.

## Acceptance criteria

- [ ] `./gradlew test integrationTest --tests '*AccountListenersIT' --tests '*LedgerDirectoryAdapterIT' --tests '*OperatorEntryAdjustmentIT' --tests '*PostingRecipesTest'` exits 0 (`IT-ACC-1..4`, `IT-LDIR-1`, `IT-OEA-1..3`, `PC-ACC-1`).
- [ ] `E2E-BILL-14` (needs LG-8) is acceptance of BILL-27B (R3-001), not of this task.

## Tests to write

- `AccountListenersIT`: `IT-ACC-1` one event per kind gives the registry call with the right parent; `IT-ACC-2` opening balance posting, replay-safe; `IT-ACC-3` `openingBalance = 0` posts nothing; `IT-ACC-4` `OrgCreated` seeds.
- `LedgerDirectoryAdapterIT` (`IT-LDIR-1`, with `FakePartyQuery`).
- `OperatorEntryAdjustmentIT`: `IT-OEA-1` connection line creates a row; `IT-OEA-2` non-connection lines create nothing; `IT-OEA-3` listener failure rolls back the approval.
- `PostingRecipesTest` row `PC-ACC-1` (opening-balance pair).
- The integration tests of this task declare `FakeAccountRegistryApi` (TF-2), `FakeUserApi` (TF-1), `FakeConnectionQuery` (CUST-2), `FakePartyQuery` (CUST-2) as `@Primary` beans in a nested `@TestConfiguration` and script or assert them there; the real implementations (CUST-12, CUST-6, LG-2, PI-12) are not prerequisites of this task, so the tests behave the same before and after those tasks merge (D-098).

## Out of scope

- Account master CRUD (identity); party CRUD (customers); operator-entry approval itself (ledger).

## Assumptions and open questions

- A-BIL-08: agent-book subscription accounts have no chart parent (`register(..., Book.AGENT, ref, null, true)`). Not STOP-AND-ASK.
- Open (this brief): s7D defines `IncomeCategoryAccountMap` (D-058) but names no caller in this task. Default: create the map from `fixed-account-type.ts` with a unit test; no listener uses it here. Not STOP-AND-ASK.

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
| BILL-22.1 | LedgerDirectoryAdapter, OrgCreatedListener, PartyAccountListener with ITs | 1 d | `./gradlew integrationTest --tests '*LedgerDirectoryAdapterIT'` and `IT-ACC-1`, `IT-ACC-4` exit 0 |
| BILL-22.2 | AccountMasterListener with opening balance, OperatorEntryAdjustmentListener, ITs | 1 d | `./gradlew test integrationTest --tests '*AccountListenersIT' --tests '*OperatorEntryAdjustmentIT' --tests '*PostingRecipesTest'` exits 0 |

Zero overlap: each subtask starts after the one above passes its acceptance check.
