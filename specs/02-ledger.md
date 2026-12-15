# Spec 02 - Ledger module (`com.softwater.ledger`)

Status: implementable (reconciled 2026-11-15 against `00-ARCHITECTURE.md`, `00-DECISIONS.md`, `06-contracts.md`, `contracts/`; round 3 of 2026-11-16 applies `06-resolutions.md` Part G.7.2: D-077..D-094).
Read `00-ARCHITECTURE.md` first; this file conforms to it except where listed in `## Deviations`. Source of truth for v1
behaviour: `softwater-backend/src/ledger-service/src/**` and `libs/common/src/constants/**` (paths quoted below are relative to
`softwater-backend/src`). Signatures are NOT repeated here: the compilable source is
`softwater-backend-v2/contracts/src/main/java/com/softwater/ledger/**` (rule C-1); this spec gives semantics only.

Module position (arch s4 rule 4): `ledger` depends on `platform::api` ONLY. Everything the ledger needs from other modules (user
names, connection customer names, agent account codes) comes through the SPI `ledger.api.spi.LedgerDirectory` (s4.6),
implemented by billing. Callers of ledger APIs: billing (all), inventory (`PostingApi` only). Anything that needs billing or
customers data (budget, dashboard, agent receipt report, production-cost P&L) is **not** in this module (D-L1, D-004 row 12).

---------------------------------------------------------------------------------------------------

## 1. Scope and v1 mapping

### 1.1 In scope (ledger owns; D-004 rows 13, 23, 24)
| Capability | v1 source | v2 class (package `com.softwater.ledger...`) |
|---|---|---|
| Posting (single and batch), idempotency, grouping into transactions | `ledger/ledger.service.ts` `create`, `createLedgerEntries`; `ledger/ledger.repo.ts` `saveAll`; trigger `ledger_trigger` | `internal.posting.PostingService`, `api.PostingApi` |
| Reversal by reference id (+ batch) | `ledger.service.ts` `reverseByRefId*` | `internal.posting.ReversalService`, `PostingApi.reverse/reverseBatch` |
| Running balances | trigger `ledger_trigger` + `ledger_balance` entity | `internal.balance.BalanceStore` (table `account_balance`) |
| Balance, last-entry and v1-compat queries | `ledger.service.ts` `getBalance`, `getBalances`, `getLastBalance`, `getConnectionBalance`; `ledger.repo.ts` `getTheOutStandingAmountOfAccount`, `getPreviousMigratedBalance` | `api.BalanceQuery`, `internal.query.BalanceQueryImpl` |
| Statement (paged ledger listing) | `ledger.service.ts` `findAll`, `findAllByAgentId`, `convertToDto`; `common/schema/ledger.entity.ts` `detailedRemark` | `api.StatementQuery`, `internal.query.StatementQueryImpl`, `internal.query.DetailedRemark` |
| Period net for reports | `ledger.repo.ts` `getBalanceFromToOperationDate` | `BalanceQuery.periodNet` |
| Fiscal periods (new: close/reopen) | none (v1 has no period locking) | `api.PeriodApi`, `internal.period.*` |
| Account registry + chart of accounts | `chart-of-account/chart-of-account.service.ts`; `libs/common/.../fixed-account-type.ts` | `api.AccountRegistryApi`, `internal.account.*`, `api.ChartOfAccountQuery` impl `internal.chart.ChartOfAccountService` |
| P&L (pure ledger) | `p-and-l/p-and-l.service.ts`, `p-and-l.controller.ts` (`GET :orgId/p-and-l`) | `api.ProfitAndLossQuery` impl `internal.report.ProfitAndLossService` |
| Operator (manual) ledger entries with approval | `ledger/operator-ledger-entry/*`, entities `operator-ledger-entry*.entity.ts` | `internal.manual.ManualEntryService` |
| Agent ledger (separate book) | `agent-ledger/*`, trigger `update_running_balance_agent_ledger`, `common/schema/agent-ledger.entity.ts` | same machinery with `Book.AGENT` (D-025) |
| Reference-number sequences (`REC-0001`, `OLE-0001`, `INV-0001` ...) - ALL `ReferenceType` values | `ledger-service-id-store/ledger-service-id-store.repo.ts`, `common/constants/ledger-service-id-type.ts` | `api.ReferenceSequenceApi`, `internal.sequence.*` (D-023) |

### 1.2 Not in scope (owned by other specs; ledger only supplies queries/posting)
Receipts, agent receipts, deposits, refunds, subscriptions, vouchers, supplier vouchers/refunds, cash transfer, cash interest, income,
fund voucher, credit invoice, balance migrator, unrecognized-receipt settlement, all plan-creation postings (loan, fund, recovery,
concession, new-connection payment, reconnect fee), `LedgerDirectory` implementation, account-master listeners, opening-balance
postings, budget, dashboard, agent receipt report, production-cost P&L: **spec 04 (billing)** (D-004 rows 1-12, 15-20, 22). Stock/GRN/GIN/invoice postings: spec 05 (D-004 row 21). Cash/bank
account, expense category, income account masters: spec 01 identity (D-004 row 16). Their v1 posting recipes the others reuse
are recorded in s10.3.

---------------------------------------------------------------------------------------------------

## 2. v1 behaviour that MUST be reproduced (extracted from code)

Each item is a test case in s9 (ID in brackets).

1. **Balance is signed**: `balance = previous + debit - credit` for every account type, regardless of
   asset/liability/income. Income accounts therefore carry negative balances. [U-BAL-1]
2. **Balance stream key** (from `ledger_balance` unique index, `ledger-balance.entity.ts:18`): `(orgId, accountCode, isLending, isOld)`.
   `isReverse` is **not** part of the key; a reversal line continues the same running balance. [U-BAL-2]
3. **isLending**: second sub-ledger of the same account code (connection "lending"/loan balance vs normal
   balance, see `getConnectionBalance`). **isOld**: legacy rows imported from the pre-ERP system; the trigger
   does NOT maintain balance/transactionId for them (`IF (NEW.isOld = 0)`, `trigger.migration.ts:33`); they carry their own stored
   balance. v2 keeps `is_lending`, `is_legacy`; new postings are always `is_legacy = false`.
4. **Pairing**: v1 posts in pairs `[CreateLedgerDto, CreateLedgerDto]` (one debit side, one credit side);
   `other` links each row to its partner. A pair where all four of `debit/credit` on both rows are 0 is skipped
   (`ledger.repo.ts:123-128` `saveAll`). v2: `pair_no`. The AGENT book never skips (`agent-ledger.repo.ts:13-38`). [U-POST-1, U-POST-AGT-ZERO]
5. **Transaction id**: per org numeric string = previous row's `transactionId + 1`, **unless** the row's
   `tempTransactionId` equals one used by any row of the last 5 minutes, in which case it reuses that row's
   `transactionId`. Callers create one `tempTransactionId` (`getRandomTempTransactionId()` -> UUIDv7) and share it
   across pairs/calls that must form one transaction; default is a random one per pair
   (`createLedgerEntries`: `c[0].tempTransactionId ?? c[1].tempTransactionId ?? random`). v2: `ledger_transaction`
   + `txnGroupKey` (explicit grouping, no time window - D-L4).
6. **Financial year/period** (`getFinancialYearAndPeriod` in `ledger.repo.ts`): `year = date.getFullYear()`,
   `period = date.getMonth() + 1` (calendar; the fiscal-year-from-April variant is commented out in v1 and stays
   dead). Rule in `saveAll`: if `hasFinancialPeriod` is false -> both rows get *now*; if true -> use the supplied
   year/period of each row only if all four values (year+period on both rows) are truthy, else *now* for both.
   `date` of every row = one `new Date()` per `saveAll` call. In v2 "supplied" = `PostingLine.periodYear/periodMonth` of BOTH lines;
   *now* = `BusinessClock.now()` in `BusinessClock.zone()`; calendar period via `FinancialPeriods.calendarPeriod(date)`. [U-PER-1..3]
7. `isFixedAccount` is recomputed in `saveAll` from `isFixedAccount(accountCode)` (code in fixed-account map) = `FixedAccount.isFixedCode`. [U-ACC-1]
8. **Reversal** (`reverseByRefIdPrivate`, `ledger.service.ts:430-505`): select all rows with `(orgId, referenceID)` ordered by id with `other`;
   for each unvisited pair produce a pair with debit/credit swapped, `isReverse = true`, `remark` replaced,
   `referenceID = 'REV/' + original` (`:470`, `:495`), `sourceTransactionId = original transactionId`, all other columns copied
   (accountCode, isLending, isConnection, accountName, flags ...), `createdBy` = reverser, one shared new
   `tempTransactionId` (=> one new transaction), saved with `hasFinancialPeriod = false` (`:503`; => period = now, **not**
   the original period). No rows found -> returns `[]`, no error. Double reversal is not prevented in v1 (D-L3). [U-REV-1..4]
9. **detailedRemark** (`ledger.entity.ts:145-174` getter): if `isOld` -> `remark`. Else build:
   `accountName` (if non-empty) + `' / '` if (`referenceID` non-empty OR `remark` non-empty); then `accountCode`
   (if non-empty) + `' / '` if `remark` non-empty; then `remark`. "Empty" = null/undefined/blank/the literal
   strings `'null'` and `'undefined'`. Quirk: the separator after `accountName` depends on referenceID/remark, not on
   accountCode. Reproduce byte for byte in `DetailedRemark.of(...)`. [U-REM-1..6]
10. **Statement query** (`findAll`): filters `orgId`; `date BETWEEN from AND to` only if both given;
    `accountCode`; `isLending = :isLending` only when `withLending` is falsy and `isLending` was provided;
    `debitAmount > 0` when `mode='debit'`, `creditAmount > 0` when `mode='credit'`. Additional OR-branch only when
    `isLending` is truthy: `remark LIKE '%Sales invoice%' AND isOld = true` (+ same date/org/account/mode filters)
    so legacy invoices show in the lending view. Order `id DESC`; offset pagination; `count` = rows matching the
    first branch only; `balance` = `balance` of the newest row matching the first branch when `accountCode` given.
    `withOtherAccount` adds partner info (for `isOld` rows: `{accountName:'', detailedRemark: remark}`).
    `withAccountName` replaces `accountName` of connection/lending rows (and partner) with the customer name
    (SPI `LedgerDirectory.connectionNames`). `StatementQuery.Filter.ignoreLending` = v1 `withLending`. [U-STM-1..8]
11. **Period net** (`getBalanceFromToOperationDate`): `SUM(debit) - SUM(credit)` over rows of `(org, account)`
    whose `(financialYear, financialPeriod)` month lies in `[from, to]` inclusive; **no** filter on
    isLending/isOld/isReverse; soft-deleted rows excluded; returns `null` when no rows (v2 returns `0.00`, D-L6). [U-PNL-1]
12. **P&L** (`p-and-l.service.ts`): take chart of accounts for types `[4,5]` (or `[5]` when `onlyExpenses`);
    depth-first; for a node with `clickable=true` emit `{accountCode, balance=periodNet, isFixedAccount, name, type}`;
    for `clickable=false` recurse into children and emit nothing for the parent. Order = chart order. [U-PNL-2]
13. **Chart of accounts** structure and `clickable` flags - see s5.4 (exact table). Fixed codes and duplicate-code
    quirks - see s5.4.
14. **Operator entries** (`operator-ledger-entry.service.ts`): create stores request (code `OLE-0001`, status
    PENDING) + staged pairs; approve is rejected with `ErrorCode.ALREADY_APPROVED` if status is already APPROVED
    (a REJECTED request may later be approved); on approval, for every pair the connection-account side(s) also
    create an invoice adjustment (v2: billing, via sync `OperatorEntryApproved`, D-004 row 14), then the pairs are posted with
    `hasFinancialPeriod = true`, `isOperatorLedgerEntry = true`. Account metadata is resolved from fixed map, cash accounts, fund/supplier/agent,
    expense/income categories, else connection; unknown => `ErrorCode.CANNOT_FIND_ACCOUNT`. [I-OPE-1..5]
15. **Agent book**: separate table; balance stream key is `(orgId, accountCode)` only; transaction id comes
    from id store type `AGENT_TRANSACTION_ID` (prefix `''`, 4-digit zero pad, e.g. `0001`), one id per `create`
    call (all pairs of the call share it); pairs are **not** skipped when zero; with `hasFinancialPeriod=true`
    the supplied periods are used as-is. Literal agent-book codes: `AgentBookAccounts.CASH_OR_BANK` (`102001`), `ADMIN_ACCOUNT` (`199000`). [I-AGT-1..4]
16. **Reference sequences** (`ledger-service-id-store.repo.ts:25-40`): value = `prefix + zeroPad(nextId, digits)`; digits
    from `getNumericDigits`: default 4, `SUPPLIER_REFUND_ID` 3, `SUBSCRIPTION_RETURN_ID` 0 (no padding); ids
    longer than `digits` are not truncated. `getNextIdWithGap(n)` returns the code for `nextId + n`;
    `increaseNextIdByCount(c)` advances by c. The 19 types and prefixes are exactly `ReferenceType` in contracts (verified against
    `common/constants/ledger-service-id-type.ts`). [U-SEQ-1..4]
17. **v1-compat queries used by billing** (D-001, D-004; verified in `ledger.repo.ts`):
    - `migratedBalance` = `getPreviousMigratedBalance` (`:45-72`): `findOne` where `orgId`, `accountCode = connectionCode`,
      `referenceID LIKE 'MI_BAL-%'` OR `LIKE 'CMIG-%'`, `createdAt < date` (date defaults to now), order `id DESC`; NO `isLending`, NO `isOld` filter. [I-QRY-7]
    - `outstandingLegacyCompat` = `getTheOutStandingAmountOfAccount` (`:192-201`): where `orgId`, `accountCode`, `isLending = false` only
      (legacy rows included, reverse rows included), order `createdAt DESC`. v1 has no tie-break; v2 adds `id DESC` (A-LED-14, golden scenario
      GM-S05 "equal createdAt"). Used for the bill penalty input (`bill.service.ts:763-767`); GM-S23 "penalty with `isOld` rows" must be captured. [I-QRY-8, I-QRY-9]
    - `latestBalances` = batch form of "newest line of the stream per `(code, lending)`" (one statement, `legacy=false`, **at most 2,000 keys**, D-085), used by the bill run. [I-QRY-10]
    - `balancesIncludingLegacy(orgId, codes, asOf)` (D-078; billing's connection-balance report) = v1 `getBalances` with `isLending = false`, `isOld = null` (`ledger-service/src/ledger/ledger.service.ts:128-188`): all rows of the code (legacy included, no `isReverse` filter at the call), `balance` = `balance` of the newest line (`id DESC`) of the code with `l0.date <= endOf(asOf)` in `BusinessClock.zone()` (no date limit when `asOf` is null), `legacy` = the `isOld` flag of the newest line of the code (`:158-170`, that subquery has NO date limit in v1: v2 takes the flag of the same line as the balance, see A-LED-14), codes without lines absent, at most 2,000 codes, one statement. [I-QRY-12, I-QRY-13]

---------------------------------------------------------------------------------------------------

## 3. v1 trigger / DB-rule disposition table

| # | v1 rule (location) | v2 home | Notes |
|---|---|---|---|
| 1 | `ledger_trigger` BEFORE INSERT: reuse `transactionId` for same `tempTransactionId` within 5 min (`trigger.migration.ts:33-52`; window literal at `:40` and `:49`) | `PostingService` + `ledger_transaction(group_key)` unique | explicit key, window dropped (D-L4) |
| 2 | Same trigger: `transactionId = previous + 1` per org, `CONVERT(previousId, UNSIGNED INTEGER) + 1` (`:53-63`, at `:62`) | `org_sequence` atomic block allocation (s5.2 step 9) | fixes duplicate-id race |
| 3 | Same trigger: `balance = lb.balance + debit - credit` from `ledger_balance` (`:65-76`, signed formula at `:76`) | `BalanceStore` under `FOR UPDATE` row locks; stored in `journal_line.balance_after` | fixes lost-update race |
| 4 | Same trigger: upsert `ledger_balance` row (`:77-90`) | `BalanceStore.ensureRows` (sorted `INSERT ... ON CONFLICT DO NOTHING`) | |
| 5 | `ledger_balance_after_insert`: set `latestLedgerId` (`:96-108`, after-insert trigger at `:101`) | `account_balance.latest_line_id` updated in same statement batch | |
| 6 | `update_running_balance_agent_ledger` BEFORE INSERT (`:105-124` as cited by the verifier; re-check line numbers while coding) | same service, `book = AGENT` (stream key without lending/legacy) | |
| 7 | `ledger_balance` unique index `(orgId, accountCode, isLending, isOld)` (`ledger-balance.entity.ts:18`) | PK of `account_balance` | |
| 8 | `saveAll` skips all-zero pairs; sets `date`, `isFixedAccount`, period (`ledger.repo.ts:94-160`) | `PostingService.normalize` | |
| 9 | `saveAll` batch `UPDATE ... SET otherId` (`:150-153`) | `journal_line.pair_no` (no self-FK, no UPDATE) | immutable rows |
| 10 | Indexes: `(accountCode,orgId)`, `idx_ledger_temp_txn_created_at`, `idx_ledger_org_id`, `idx_ledger_account_balance_lookup` | indexes in `schema/ledger/V1__ledger_core.sql` | tempTxn index replaced by `ledger_transaction.group_key` unique; two partial/compat indexes added for s2.17 |
| 11 | `WithCreatedUpdatedDeletedDateWrapper`: `createdAt/updatedAt/deletedAt`, `softDelete`, `remove`, `removeAll` (hard delete) | **dropped** for journal tables; immutability triggers + revoked privileges | bill rollback `ledgerRepo.delete(ids)` (`bill.service.ts:746`) becomes plain transaction rollback |
| 12 | `TempTransactionIdUuidMigration` (INT->VARCHAR(36)) | n/a | `group_key text` |
| 13 | `LedgerBalanceBackfillMigration` (latest row per key by `createdAt DESC, id DESC`) | mapping rule in `schema/mapping/v1-to-v2.csv (ledger rows)` (s10.1) | recompute from sums instead (D-L7, D-025) |
| 14 | `decimal(20,2)` money | `numeric(20,2)` + `Money` | |
| 15 | Enum check on `accountType` (1..5) | `account.type smallint check between 1 and 5` | account type now comes from registry (D-L5) |
| 16 | No DB-level debit=credit guarantee | statement-level trigger `ledger.check_pairs_balanced` (V3) | new, stricter; flagged `compat_unbalanced` entries exempt (D-026) |
| 17 | No period locking | `fiscal_period` + `FOR SHARE` locks (s5.2) | new, all periods OPEN by default, so behaviour-equal |

---------------------------------------------------------------------------------------------------

## 4. Public API (`com.softwater.ledger.api`) - contracts are the definition

All types below exist in `contracts/src/main/java/com/softwater/ledger/api/` and compile with the rest of `contracts/`. This spec
defines semantics only; it never redefines a type (C-1). `Money` is `com.softwater.platform.api.money.Money` (accessor `amount()`,
`plus`, `minus`, `negate`, `isZero`, `isPositive`, `signum`). Org id is `java.util.UUID` (D-012). The SPI and events are in
`ledger.api.spi` and `ledger.api.event`. Other modules may write adapters; adapters are internal classes, never in `api`.

### 4.1 Core types (semantics)
| Contract type | Semantics added by this spec |
|---|---|
| `Book{GENERAL,AGENT}`, `AccountType{ASSETS(1)..EXPENSE(5)}` | Same tables, discriminator column `book` (D-025). There is no `Side`, `SubLedger`, `MAIN`. Lending is a boolean on the leg (v1 `isLending`). |
| `AccountRef(code,type,name,subtype,connection)` | `name` is the snapshot stored on each line; `null` for fixed accounts means "use catalogue name". `type` from the registry wins over the caller-supplied type (D-L5). |
| `PostingLine`, `PostingPair` (`Leg`, `transfer(...)`) | Component `reverse` (last) and `asReversal()` (D-055): stored as `is_reverse`; explicit reversal lines posted by the caller (billing reading reversal): no `reversal_marker`, no `LEDGER_ALREADY_REVERSED`, stream key unchanged, balance trigger treats them as normal lines (U-POST-REVLINE, I-POST-REVLINE-2). `journal_line.is_connection := line.account.connection()`; `AccountRef.connectionLending(id, name)` marks the lending leg (lending leg false, normal leg true, same account row; U-POST-CONN-FLAG, D-056). Exactly one of debit/credit positive, or both zero. GENERAL: all-zero pair skipped; AGENT: zeros stored (D-024). Periods used only when all four values are set (s2.6). |
| `PostingCommand(orgId, book, idempotencyKey, txnGroupKey, createdBy, sourceType, sourceRef, pairs)` | 1..500 pairs; `idempotencyKey` required, <= 128 chars, unique per `(orgId, book)`. `sourceType`/`sourceRef` are stored on `journal_entry` (`source_type`, `source_ref`). There is **no entry date** - v1 stamps rows with the save time, v2 with `BusinessClock.now()`. |
| `PostedEntry(entryId, transactionNo, transactionLabel, lineIds, replayed)` | `transactionLabel`: GENERAL `"123"`, AGENT zero-padded to 4 (`"0123"`). `PostedEntry.empty()` (`entryId 0`, `transactionNo 0`, no lines) when every pair of a GENERAL command is an all-zero pair (v1 skips them; no entry is created). `replayed=true` when the key existed with the same payload hash. |
| `ReverseCommand(orgId, book, referenceId, sourceType, remark, createdBy, idempotencyKey)` | Reverses every non-reversal line with that `referenceId`; `sourceType` (nullable) restricts to entries whose `journal_entry.source_type` equals it (billing uses `BILL`, `METER_READING`). |
| `ReverseResult(lineIds, transactionNo, nothingToReverse)` | `transactionNo` null when nothing to reverse (v1 returned `[]`). |
| `FixedAccount` | v1 `FixedAccountType` with codes; declaration order = v1 first-entry-wins (`412000` -> `INCOME_NEW_CONNECTION`, `450000` -> `INCOME_CASH_INTEREST`). Nobody hard-codes account numbers. |
| `AgentBookAccounts` | `CASH_OR_BANK="102001"`, `ADMIN_ACCOUNT="199000"`; AGENT-book only; auto-registered on first use. |

### 4.2 `PostingApi` (semantics)
- `post(cmd)` = `postBatch(List.of(cmd)).get(0)`. All four methods join the caller's transaction (`REQUIRED`, C-5) and never open `REQUIRES_NEW`.
- `postBatch`: all-or-nothing, input order, max 2,000 commands and 10,000 pairs per call (else `LEDGER_INVALID_POSTING`; DEV-A04). Intended for bill-run chunks.
- `reverse`: s5.5; second reversal of the same `(book, referenceId)` -> `LEDGER_ALREADY_REVERSED`. `reverseBatch`: many references in one transaction, input order, max 2,000 (run cancellation, 06 s4.2).
- Failures are `BusinessException(ErrorCode)` only (C-7); there are no ledger-specific exception classes. Mapping:

| Situation | ErrorCode | HTTP |
|---|---|---|
| debits != credits in a pair (after zero-pair skip) while compat switch is `REJECT` | `LEDGER_UNBALANCED` | 422 |
| closed fiscal period | `LEDGER_PERIOD_CLOSED` | 409 |
| same idempotency key, different payload hash | `LEDGER_IDEMPOTENCY_CONFLICT` | 409 |
| second reversal of the same reference | `LEDGER_ALREADY_REVERSED` | 409 |
| negative amount, both debit and credit > 0, scale > 2, blank referenceId/idempotencyKey, > 500 pairs, > 2,000 commands, legacy-line reversal, GENERAL pair with exactly one zero line (compat `REJECT`) | `LEDGER_INVALID_POSTING` | 422 |
| unknown account (operator entry / lookup) | `CANNOT_FIND_ACCOUNT` (v1 code, v1 status) | 400 |
| operator entry already approved | `ALREADY_APPROVED` (v1 code, v1 status) | 400 |
| operator entry / period row not visible | `NOT_FOUND` | 404 |

### 4.3 Queries (semantics)
`BalanceQuery`: `balance`, `balances` (asOf = end of that day in `BusinessClock.zone()`; v1 `l0.date <= endOf('day')`), `connectionBalance`
(normal = lending false, lending = lending true, both legacy false), `lastEntry`, `periodNet` (ZERO when none), `periodOf`, and the v1-compat
group of s2.17: `latestBalances` (<= 2,000 keys, one statement), `balancesIncludingLegacy` (<= 2,000 codes, one statement, D-078), `migratedBalance`, `outstandingLegacyCompat`, `outstandingLegacyCompatBatch(orgId, Collection<String>)` (D-054: one statement, <= 2,000 codes, `distinct on (account_code)` ordered `created_at desc, id desc`; query text in s2.17; golden scenarios GM-S23, GM-S05; tie-break `id DESC`).
`StatementQuery.Filter` uses **1-based `page`** and `pageSize` 1..200 (D-017). `StatementQuery.Row.createdBy` is `StatementQuery.CreatedBy(id, displayName)` resolved through `LedgerDirectory.users`.
`PeriodApi`: `state` creates the row as OPEN if absent; `close` idempotent; `reopen` audited (`AuditLog`), REST needs `LEDGER_FULL`.
`ProfitAndLossQuery.profitAndLoss(orgId, from, to, onlyExpenses)`: s2.12; billing composes the production-cost P&L from it.

### 4.4 Account registry and chart
`AccountRegistryApi` - callers: **billing only** (D-005): its `AccountDefined/Renamed/Deactivated`, `PartyAccountChanged` and `OrgCreated` listeners call
`register`, `rename`, `deactivate`, `seedFixedAccounts` (06 s4.5). Ledger has **no `OrgCreated` listener and no dependency on identity**.
- `register(orgId, book, ref, parentCode, leaf)`: idempotent upsert on `(org, book, code)`; updates `name`/`parent_code`/`is_leaf`/`active=true` (registry path may update; the posting hot path never does).
- `rename`, `deactivate` (keeps history, `active=false`, hidden from the chart), `find`.
- `seedFixedAccounts(orgId)`: inserts every `FixedAccount` code once (names per s5.4) and the static chart skeleton parents; idempotent; guarded by
  `pg_advisory_xact_lock(hashtextextended('ledger-seed:' || orgId, 0))`. `ChartOfAccountQuery.tree` also calls it lazily when the org has no fixed accounts, so a missing billing event never yields an empty chart.
- Postings do **not** require prior registration: `PostingService` upserts the `AccountRef` from the command (cache first, `ON CONFLICT DO NOTHING`; never updates an existing row on the hot path).
- `ChartOfAccountQuery.tree(orgId, types)`: s5.4.

### 4.5 Reference sequences (single owner: ledger, D-023, DEV-B09)
`ReferenceSequenceApi.next/nextBlock` for **all 19 `ReferenceType` values** (OPERATOR_LEDGER_ENTRY, VOUCHER_ID, INCOME_ID, TRANSACTION_ID, AGENT_TRANSACTION_ID, RECEIPT_ID,
UNRECOGNIZED_SETTLE_RECEIPT_ID, SUPPLIER_REFUND_ID, AGENT_ID, DEPOSIT_RECEIPT_ID, DEPOSIT_REFUND_RECEIPT_ID, SUBSCRIPTION_RECEIPT_ID, SUBSCRIPTION_RETURN_ID, BILL_CODE,
INTER_CASH_ACCOUNT_TRANSFER, CASH_ACCOUNT_INTEREST, plus FUND_VOUCHER (`FNVOU-`, 3 digits), CREDIT_INVOICE_ID (`CRINV-`, 3), METER_READING_AND_BALANCE_MIGRATOR (`MI_BAL-`, 3); D-049). **Billing MUST NOT create sequence tables** (`billing.id_sequence` and `IdSequenceService` are deleted, D-023); customers, inventory and identity keep their own separate v1 stores.
`TRANSACTION_ID` and `AGENT_TRANSACTION_ID` are superseded by `org_sequence` and exist only so the migration can seed `reference_sequence` and so `ReferenceType` stays equal to the v1 enum; no v2 code calls `next` for them.
`nextBlock(count)` 1..100,000 reserves consecutive codes atomically. v1 `increaseNextId` was a separate call after `getNextId`, so concurrent callers could get the same code; v2 `next` is one `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` (SQL in s6.2).

### 4.6 SPI the ledger consumes (`ledger.api.spi.LedgerDirectory`, implemented by billing `LedgerDirectoryAdapter`, D-011/DEV-B08)
`users(Set<UUID>)`, `connectionNames(orgId, Set<String>)`, `agentAccountCode(orgId, agentUserId, book)` (GENERAL: agentCode, AGENT: agentSubscriptionCode). Ledger tests use `FakeLedgerDirectory` (owner task TF-2, source set `app/src/testFixtures/java/com/softwater/ledger/testfixtures/`, package `com.softwater.ledger.testfixtures`; billing ships none, D-079) (no Mockito on a contract, C-8).

### 4.7 Events (`com.softwater.ledger.api.event`; catalogue rows in 06 s5)
| Event | Delivery | Outbox | When |
|---|---|---|---|
| `LedgerEntryPosted` | ASYNC | yes (`EventPublisher.publish`) | once per `post` (not per `postBatch`) |
| `LedgerBatchPosted` | ASYNC | yes | once per `postBatch` (never one per entry) |
| `LedgerEntryReversed` | ASYNC | yes | per reversed reference |
| `FiscalPeriodClosed`, `FiscalPeriodReopened` | ASYNC | yes | close / reopen |
| `OperatorEntryApproved(requestId, code, approvedBy, lines: ApprovedLine[])` | **SYNC**, `publishLocal` | no | approval transaction; billing handles it with `@EventListener` + `@Transactional(MANDATORY)` and creates invoice adjustments atomically (v1 `operator-ledger-entry.service.ts:79-100`; `ApprovedLine` final, D-057); a failing handler rolls the approval back |

Consumed events: none (the `OrgCreated` listener of the earlier draft is removed, D-005).

---------------------------------------------------------------------------------------------------

## 5. Behaviour specification

### 5.1 Conventions
- Isolation: **READ COMMITTED** with explicit row locks. Never REPEATABLE READ/SERIALIZABLE.
- Every ledger transaction runs with `app.org_id` set by the platform (`TenantContext`, 06 s8); RLS uses only `platform.current_org()`.
- Time source: injected `BusinessClock`; zone `BusinessClock.zone()` = `Asia/Colombo` (D-033; `TenantContext.zoneId()` returns the same value). OQ-8 is resolved.
- DB access (D-081): `JdbcClient` / `NamedParameterJdbcTemplate` with SQL as text blocks in repository classes and `batchUpdate` for multi-row inserts; no jOOQ, no code generation, no Spring Data JDBC. **No JPA anywhere in `ledger.internal`** (00 s2); a repository class never mixes JPA and JDBC. Capability verified by S0-17 (`JdbcClientSpikeIT`, T0-SPIKE-D).
- Retry: none inside the service for 40001/40P01. The REST layer retries operator approval at most twice using the retry mechanism chosen by spike criterion S0-10 (T0-SPIKE-C; **PROVISIONAL** until `docs/boot4-spike.md` row S0-10 is `PASS`, 06 s9; do not copy a `@Retryable` sample before then; tested with `FakeTaskRetryHandler`, owner TF-1).

### 5.2 Posting algorithm (`PostingService.postBatch(commands)`)
Input validation (no DB): per command <= 500 pairs, `idempotencyKey` non-blank <= 128, `referenceId` non-blank, amounts `signum() >= 0`, scale <= 2,
**per line exactly one of debit/credit positive or both zero**, remark <= 500; batch <= 2,000 commands / 10,000 pairs.

Zero and unbalanced pairs (property `softwater.ledger.compat.unbalanced-pairs` = `REJECT` (default) | `ACCEPT_AND_LOG`, D-026, D-L8):
- GENERAL: a pair whose four amounts are all zero is dropped (v1). A command left with no pairs returns `PostedEntry.empty()` and writes nothing.
- AGENT: zero pairs and zero lines are **kept and stored** (D-024; DDL `check (amount >= 0 and (amount > 0 or book = 'AGENT'))`). Test U-POST-AGT-ZERO, I-AGT-4.
- A pair whose debits != credits => `LEDGER_UNBALANCED`; a GENERAL pair with exactly one zero line => `LEDGER_INVALID_POSTING`. With `ACCEPT_AND_LOG` both are accepted instead: zero-amount lines of a GENERAL pair are omitted from storage (they carry no balance effect), the entry is stored with `compat_unbalanced = true` (the integrity trigger skips flagged entries), a WARN is logged without PII and counter `ledger.compat.unbalanced.accepted` is incremented. `ACCEPT_AND_LOG` is the setting of the golden-master replay profile and of the migration tool; D-L8 is "approved" only after audit query 10.1(b) is clean on the anonymised snapshot (cutover gate, s11). Tests I-POST-COMPAT-1..2.

Then, in ONE transaction:
1. **Normalize**: apply period rule (s2.6) per pair using `BusinessClock` now; set `fixed = FixedAccount.isFixedCode(code)`; derive `AccountType` from the registry (fallback: `ref.type()`), ignoring caller-provided mismatches (D-L5).
2. **Idempotency pre-read** (no lock): `SELECT id, payload_hash ... WHERE org_id=? AND book=? AND idempotency_key = ANY(?)`.
   Existing key with equal hash => result `replayed=true` (load line ids); different hash => `LEDGER_IDEMPOTENCY_CONFLICT` (whole batch fails). `payload_hash = hex(SHA-256(canonicalJson(orgId, book, txnGroupKey, sourceType, sourceRef, pairs)))`; canonical JSON: sorted keys, amounts as plain strings with scale 2, strings trimmed; **excludes** `createdBy` and `idempotencyKey`.
3. Collect `newCommands` (not replayed). If empty => return results.
4. **Resolve accounts**: for every `AccountRef` -> `account.id` via cache (Caffeine, key `(org,book,code)`, 10 min; DEV-B03) else `INSERT ... ON CONFLICT (org_id,book,code) DO NOTHING` then `SELECT`. Done in sorted code order.
5. **Periods**: `INSERT INTO fiscal_period ... ON CONFLICT DO NOTHING` for each distinct `(org, year, month)` in sorted order, then `SELECT ... FOR SHARE` (sorted). Any `status='CLOSED'` => `LEDGER_PERIOD_CLOSED`. (Close uses `FOR UPDATE`, so a posting can never slip past a concurrent close.)
6. **Balance rows**: stream key per line = `(account_id, lending, legacy=false)`; sorted distinct keys `ORDER BY account_id, is_lending`; `INSERT ... ON CONFLICT DO NOTHING` for missing rows, then `SELECT ... FROM account_balance WHERE (org_id,account_id,is_lending,is_legacy) IN (...) ORDER BY account_id, is_lending FOR UPDATE`. AGENT book: key fixed to `(account_id,false,false)`.
7. **Sequence lock and idempotency re-check**: `INSERT INTO org_sequence(org_id,book,last_txn_no) VALUES (?,?,0) ON CONFLICT DO NOTHING`, `SELECT ... FOR UPDATE` on that row. Under this lock re-run step 2 for `newCommands` (a concurrent identical request has committed by now): any command whose key now exists is turned into a replay (compare hash). This removes the duplicate race without consuming numbers.
8. **Compute in memory**: walk the remaining commands in input order, pairs in order, lines first->second; maintain `running[key]`; `signed = debit - credit`; `balance_after = running[key] += signed`.
9. **Transaction numbers**: for each new command with a non-null `txnGroupKey` already present in `ledger_transaction`, reuse that `id/txn_no`; `n` = number of other transactions needed (one per command, shared per distinct new `txnGroupKey`). `UPDATE org_sequence SET last_txn_no = last_txn_no + :n WHERE org_id=? AND book=? RETURNING last_txn_no` => block `[last-n+1 .. last]`, assigned in input order; insert `ledger_transaction` rows. A rollback un-issues numbers (gapless for committed data).
10. **Entry headers**: `INSERT INTO journal_entry (..., transaction_id, source_type, source_ref, compat_unbalanced ...) ... ON CONFLICT (org_id,book,idempotency_key) DO NOTHING RETURNING id` - the header is inserted **with** `transaction_id`; journal tables are never updated (V3 forbids UPDATE and revokes the privilege). A row not returned despite the step-7 lock is an internal error (`UNEXPECTED_ERROR`), not a replay.
11. **Lines**: multi-row `INSERT INTO journal_line` per chunk of <= 1,000 pairs; **never split a pair across statements** (the statement-level balance trigger checks pairs within one statement).
12. **Balances**: `UPDATE account_balance SET balance=?, latest_line_id=?, version=version+1, updated_at=now()` one batched statement per distinct key with the final running value and last line id.
13. **Events**: `EventPublisher.publish(LedgerEntryPosted)` per `post`, one `LedgerBatchPosted` per `postBatch`, in the same transaction (outbox row + in-process).
14. Return `PostedEntry` list in input order.

### 5.3 Concurrency analysis (must be reproduced as tests T-CON-*)
- **No lost balance update**: any transaction that changes a stream's balance first holds the `account_balance` row `FOR UPDATE`, reads the committed value (READ COMMITTED returns the latest committed row after the lock wait), adds its delta, writes, commits. Two writers on the same stream are strictly serialized.
- **No deadlock**: all lock acquisition follows a total order (`LockOrder.acquire(...)`, used by post, postBatch, reverse, reverseBatch, manual approval): `fiscal_period` (FOR SHARE, sorted by year, month) -> `account` inserts (sorted code) -> `account_balance` inserts/locks (sorted `account_id, is_lending`) -> `org_sequence` row -> `ledger_transaction` / `journal_entry` inserts. No path acquires an earlier-order lock after a later-order one. Unique-index waits on `ledger_transaction.group_key` / `journal_entry` idempotency key can only be on rows inserted by a transaction that already holds the sequence lock, i.e. one we would be waiting on anyway, so they cannot close a cycle.
- **No duplicate / gapless txn_no**: assigned from one `UPDATE ... RETURNING` on the `org_sequence` row held under lock until commit.
- **Period close vs post**: `FOR SHARE` vs `FOR UPDATE` conflict => mutual exclusion; shared locks do not block each other.
- **Idempotent concurrent duplicates**: pre-read + re-check under the sequence lock + unique constraint `(org_id, book, idempotency_key)` => exactly one writer inserts, the others return `replayed=true`.
- **Hot accounts** (e.g. `402000` income consumption is touched by every bill): all writers of the same stream serialize on that row for the duration of their transaction, and all writers of one org serialize on `org_sequence`. Bill runs therefore post in chunks of 200-500 bills (target hold time < 1 s, s9.4). Cross-org contention is nil. If measurement shows contention, switch hot fixed income accounts to `account.track_running_balance=false` (column exists, default true). Not enabled in v2.0 (A-LED-05).

### 5.4 Chart of accounts (exact v1 structure, `chart-of-account.service.ts`)
Fixed accounts catalogue = `FixedAccount` in contracts (code <- `FixedAccountType`; **copied exactly, including duplicates**; see its Javadoc and `libs/common/src/constants/fixed-account-type.ts:51-87`):
```
401000 INCOME_FIXED_RENTAL      402000 INCOME_CONSUMPTION        403000 INCOME_RECONNECTION
404000 INCOME_PENALTY           405000 INCOME_RED_BILL_PENALTY   406000 INCOME_SERVICE_CHARGE
407000 INCOME_MAINTENANCE_CHARGE 408000 INCOME_DOCUMENT_CHARGE   409000 INCOME_SALES_MARGIN
410000 INCOME_SALES_INTEREST    411000 INCOME_LOAN_INTEREST      412000 INCOME_NEW_CONNECTION  (= also INCOME_FUNDING_INTEREST)
413000 INCOME_DISCOUNT_RECEIVED 414000 INCOME_PENALTY_OTHER      415000 INCOME_RED_BILL_PENALTY_OTHER
430000 INCOME_OPERATION         450000 INCOME_NON_OPERATION      (= also INCOME_CASH_INTEREST)
101000 ASSET_CASH_ACCOUNT       102000 ASSET_BANK_ACCOUNT        103000 ASSET_INVENTORY
200000 LIABILITY_RECEIPT_UNRECOGNIZED 201000 LIABILITY_ACCOUNT_PAYABLE 202000 LIABILITY_FUNDING 203000 LIABILITY_AGENT
301000 EQUITY_INITIAL_BALANCE
501000 EXPENSE_PRODUCTION 502000 EXPENSE_ADMIN 503000 EXPENSE_MARKETING 504000 EXPENSE_FINANCE
505000 EXPENSE_MAINTAINS 506000 EXPENSE_OTHER 599001 EXPENSE_DISCOUNT_GIVEN
```
One `account` row per code. Name of a fixed account = **first** `FixedAccount` constant for that code (`FixedAccount.ofCode`): `412000 -> INCOME_NEW_CONNECTION`, `450000 -> INCOME_CASH_INTEREST`. The income-category -> fixed-account map (`accountMap` in `fixed-account-type.ts`, e.g. consumption -> `402000`) is NOT in ledger: it needs identity's `IncomeCategoryType` and ledger may not import identity; billing holds it and passes `FixedAccount`/codes (Requests to architect R-02-6). Ledger's `FixedAccountCatalog` is only the ordered list over `FixedAccount`.

Chart tree (types requested filter the top-level groups; order = array order; `clickable` = leaf=true):
- ASSETS(1): `101000` cash (not clickable; children = cash-book accounts, clickable) · `102000` bank (not clickable; children = bank accounts) · `103000` inventory (clickable).
- LIABILITY(2): `200000` (clickable) · `201000` payable (children = suppliers) · `202000` funding (children = fund profiles, code = fundCode) · `203000` agent (children = agents, code = agentCode).
- EQUITY(3): `301000` (clickable).
- INCOME(4): clickable, in this order: 401000, 402000, 412000, 404000, 414000, 405000, 415000, 406000, 407000, 408000, 409000, 413000, 411000; then `430000` (not clickable; children = OPERATION income categories) · `450000` (not clickable; children = NON_OPERATION income categories). 403000/410000 are **not** in the tree.
- EXPENSE(5): `501000`, `502000` (children by category type PRODUCTION/ADMINISTRATION) · `503000` marketing (children = MARKETING categories + `599001` **non-clickable** child) · `504000` FINANCE · `505000` MAINTENANCE · `506000` OTHER.
Tree is built from the `account` table via `parent_code` (children are registered by billing through `AccountRegistryApi.register`); children ordering = `created_at, code`.
Quirks kept (A-LED-06): `599001` non-clickable => absent from P&L; cash-interest income posts to `450000` which is non-clickable => absent from P&L.

### 5.5 Reversal (`ReversalService.reverse` / `reverseBatch`)
1. Lock order as s5.3. Select pairs: `journal_line` joined to `journal_entry` where `org_id=? AND book=? AND reference_id=? AND is_reverse=false AND is_legacy=false [AND journal_entry.source_type = :sourceType]`, grouped by `(entry_id, pair_no)`, ordered by `id`. None => `ReverseResult(nothingToReverse=true)` (no error, v1 parity). Any `is_legacy` line with that reference => `LEDGER_INVALID_POSTING` (v1 would write zero-balance rows, D-L9).
2. Already reversed? `INSERT INTO reversal_marker(org_id,book,reference_id,reversing_entry_id)` - PK `(org_id,book,reference_id)`; conflict => `LEDGER_ALREADY_REVERSED` (D-L3).
3. Build one command: for each source pair, two lines with debit/credit swapped; copy account, lending, name, flags, customerName; `referenceId='REV/'+original`; `remark = command.remark`; `sourceTransactionNo = original transaction label`; `is_reverse=true`; period = now; `operatorEntry` copied. One new transaction (generated `txnGroupKey`). Posted through s5.2 with the command's `idempotencyKey`; `source_type`/`source_ref` copied from the original entry.
4. `EventPublisher.publish(LedgerEntryReversed)` and `AuditLog.record("LEDGER_REVERSE", ...)`.
`reverseBatch` runs the same per command in input order inside one transaction (all-or-nothing).

### 5.6 Manual (operator) entries (`ManualEntryService`; D-004 rows 13-14)
- `create(orgId, List<OperatorEntryDto>, user)`: one `ReferenceSequenceApi.next(OPERATOR_LEDGER_ENTRY)` code; request row (`PENDING`, `request_id = entries[0].requestId`, remark = `entries[0].remark`); for each DTO build the pair exactly as v1 `preview`
  (debit line: `debit=amount`, `isLending = metaDebit.connection ? isDebitAccountLending : false`, `connection = metaDebit.connection ? !isDebitAccountLending : false`; credit analogous; `referenceId = request code`; `accountType = connection ? ASSETS : first digit of code`; periods from DTO). Account metadata via `AccountRegistryApi.find`; absent => `BusinessException(CANNOT_FIND_ACCOUNT, accountNumber)`.
- `approve(orgId, id, user, isApproved)`: transaction; load request; status APPROVED => `ALREADY_APPROVED`; set status APPROVED/REJECTED + `approvedBy`; on approve: `EventPublisher.publishLocal(OperatorEntryApproved)` (sync, same transaction; billing creates invoice adjustments) then `PostingApi.post` with ONE command per staged pair (each its own transaction number - v1 gave each pair its own random temp id), `operatorEntry=true`, periods from staged data (fallback now per s2.6), idempotency key `OPE:<requestId>:<pairNo>`, `sourceType=OPERATOR_ENTRY`, `sourceRef=<code>`. `AuditLog.record("OPERATOR_ENTRY_APPROVE", ...)`.

### 5.7 Agent book
Same code path with `Book.AGENT`: stream key ignores lending/legacy; transaction numbers from `org_sequence(org, 'AGENT')`; `transactionLabel` zero-padded to 4 digits; zero-amount pairs are **kept** (D-024) - implement as a `book==AGENT` branch in the validation/skip step; one transaction for all pairs of a command (v1 `createWithManager` took one id per call). The AGENT book is NOT folded into the GENERAL chain (D-025); `source_type='AGENT_LEDGER'` is not used.

---------------------------------------------------------------------------------------------------

## 6. Database (schema `ledger`) - the SQL files are the single source of truth

Flyway rule (00 s6, 06 s6): one Flyway instance for module `ledger`, history table `ledger.flyway_schema_history`, location `db/migration/ledger`, plain integer
versions `V1..V4`, applied after `platform` and `identity`; ledger SQL references only schema `ledger` and `platform` objects. RLS only through
`call platform.enable_tenant_rls(...)` (no `ledger.current_org()`, no hand-written policy); migrations that create tables end with `call platform.grant_app('ledger')`.
OQ-6 (version scheme) is decided and closed.

### 6.1 Files
| File | Purpose | Tables / objects |
|---|---|---|
| [`schema/ledger/V1__ledger_core.sql`](../schema/ledger/V1__ledger_core.sql) | Core journal model | `account`, `fiscal_period`, `org_sequence`, `ledger_transaction`, `journal_entry` (with `source_type`, `source_ref`, `compat_unbalanced`), `journal_line` (`check (amount >= 0 and (amount > 0 or book = 'AGENT'))`), `account_balance`, `reversal_marker`, `reference_sequence`; indexes incl. `ix_line_outstanding`, `ix_line_migrated_ref`; ends with `grant_app` |
| [`schema/ledger/V2__ledger_manual_entries.sql`](../schema/ledger/V2__ledger_manual_entries.sql) | Operator entries | `operator_entry_request`, `operator_entry_line`; ends with `grant_app` |
| [`schema/ledger/V3__ledger_integrity.sql`](../schema/ledger/V3__ledger_integrity.sql) | Guards | function `ledger.check_pairs_balanced` + statement trigger `trg_pairs_balanced` (skips `is_migrated` and `compat_unbalanced` entries), immutability triggers via `platform.forbid_change()` on `journal_line`, `journal_entry`, `ledger_transaction`, `reversal_marker`, `revoke update, delete, truncate` for `softwater_app` (runs after the grants of V1/V2) |
| [`schema/ledger/V4__ledger_rls.sql`](../schema/ledger/V4__ledger_rls.sql) | Tenant isolation | `platform.enable_tenant_rls` on all 11 tables |

Notes that the SQL cannot say: (1) `journal_entry` is fully immutable - `transaction_id` is set at insert time (s5.2 steps 7-10), the earlier "NULL -> value" exception is deleted. (2) AGENT zero amounts: `amount >= 0` is allowed only when `book = 'AGENT'`. (3) The pair-balance trigger is a statement-level `AFTER INSERT` trigger with a transition table (a deferrable constraint trigger would have to be row-level). (4) Unset `app.org_id` => `platform.current_org()` is NULL => no rows visible and inserts fail (fail closed). (5) `softwater_app` has insert/select (+ update on `account_balance`, `org_sequence`, `fiscal_period`, `reference_sequence`, `account`, `operator_entry_request`, `operator_entry_line`) and no delete anywhere on journal tables.

### 6.2 Atomic sequence statements (reference)
```sql
-- org txn numbers (block of :n), after the org_sequence row was locked (s5.2 step 7)
update ledger.org_sequence set last_txn_no = last_txn_no + :n where org_id = :org and book = :book
returning last_txn_no;                       -- numbers (last-n+1 .. last)

-- reference codes (block of :n)
insert into ledger.reference_sequence(org_id, type, prefix, next_id) values (:org, :type, :prefix, 1 + :n)
on conflict (org_id, type) do update set next_id = ledger.reference_sequence.next_id + :n
returning next_id - :n as first_id;
```

---------------------------------------------------------------------------------------------------

## 7. REST API (`/v1`, problem+json errors; permissions from v1 `permission.const.ts` = `Permission` enum)

Common rules (06 s7a, 00 s5):
- All endpoints require a valid JWT. `{orgId}` must equal the caller's tenant: mismatch => 403 `FORBIDDEN_ORG` (ADMIN/OBSERVER excepted as in 01); blank/`undefined` => 400 `INVALID_ORG`; a resource id of another tenant inside the caller's own org => 404 `NOT_FOUND` (RLS makes it invisible).
- Pagination: `page` (1-based) and `pageSize` (default 20, max 200); response `{ "count": n, "data": [...] }` (statement endpoints add `balance`). `pageSize` > 200 => 400 `VALIDATION_ERROR`. No unbounded endpoint (no deviation needed).
- Money: JSON **strings with 2 decimals** (D-014, normative; input accepts string or number). Timestamps ISO-8601 UTC.
- Every state-changing endpoint carries `@Idempotent(required = true)` (header `Idempotency-Key`; missing => 400 `VALIDATION_ERROR`); `PostingApi` keeps its own business `idempotencyKey` (service level, D-020).
- Annotations: `@RequiresPermission(any={...})`, `@RequiresRole`, `@Authenticated`; no `@PreAuthorize`. Each row has a permission test `IT-SEC-LEDG-nn` (401 without token, 403 without permission, 200/2xx with it).
- Error `code`s (`ALREADY_APPROVED` is ledger's operator-entry code; customers also raises it for concessions, 06 s7 row 30, D-090): `CANNOT_FIND_ACCOUNT` (400), `ALREADY_APPROVED` (400), `NOT_FOUND` (404), `LEDGER_UNBALANCED` (422), `LEDGER_PERIOD_CLOSED` (409), `LEDGER_IDEMPOTENCY_CONFLICT` (409), `LEDGER_ALREADY_REVERSED` (409), `LEDGER_INVALID_POSTING` (422), `VALIDATION_ERROR` (400).

| Sec id | v2 endpoint | v1 equivalent | Permission | Idempotent | Request -> Response |
|---|---|---|---|---|---|
| IT-SEC-LEDG-01 | `GET /v1/orgs/{orgId}/ledger/entries` | `GET :orgId/ledger` | `LEDGER_READ` | n/a | query: `accountCode, from, to, mode(debit\|credit), isLending, withLending, withOtherAccount, withDetailedRemark, withAccountName, page, pageSize` -> `{data: StatementRow[], count: number, balance?: "123.45"}`; `StatementRow` = v1 `LedgerModel` property names (`id` as string, `transactionId`, `referenceID`, `date`, `createdAt`, `accountType`, `accountCode`, `accountName`, `isFixedAccount`, `isConnection`, `isLending`, `isReverse`, `isOld`, `debitAmount`, `creditAmount`, `balance`, `sourceTransactionId`, `customerName`, `financialYear`, `financialPeriod`, `createdBy` (`{id, displayName}`), `remark`, `detailedRemark`, `other{accountName,accountCode,isLending,isFixedAccount,detailedRemark,isConnection}`) so the existing front end keeps working |
| IT-SEC-LEDG-02 | `GET /v1/orgs/{orgId}/ledger/connections/{connectionCode}/balance` | `GET :orgId/ledger/connections/:id/balance` | `LEDGER_READ` | n/a | -> `{normalBalance: "0.00", lendingBalance: "0.00"}` |
| IT-SEC-LEDG-03 | `GET /v1/orgs/{orgId}/ledger/last-entry` | `GET :orgId/ledger/last-entry` (**unauthenticated in v1**, D-L13) | `LEDGER_READ` | n/a | `accountCode` required, `isLending=false`, `isReverse` (optional; absent = no filter, D-L2) -> StatementRow or `null` |
| IT-SEC-LEDG-04 | `GET /v1/orgs/{orgId}/ledger/financial-year-period` | `.../financial-year-period` | `LEDGER_READ` | n/a | `referenceId?, transactionId?` -> `{referenceId, transactionId, financialYear, financialPeriod}` (all null when no match) |
| IT-SEC-LEDG-05 | `GET /v1/orgs/{orgId}/ledger/by-agent-code` | `.../by-agent-code` | `LEDGER_READ`, or role AGENT (own id forced) | n/a | `agentId, withOtherAccount, withDetailedRemark, page, pageSize` -> same page shape; account code via `LedgerDirectory.agentAccountCode(GENERAL)` |
| IT-SEC-LEDG-06 | `GET /v1/ledger/balance/{accountCode}` | `GET ledger/balance/:accountCode` (JwtGuard) | `@Authenticated`; org from token | n/a | -> JSON money string (`"0.00"` when none); `isLending=false`, no reverse filter |
| IT-SEC-LEDG-07 | `GET /v1/orgs/{orgId}/agent-ledger` | `agent-ledger.controller.ts:67` | `AGENT_READ` | n/a | Book.AGENT statement; `agentSubscriptionCode` used for agents; order `createdAt DESC` |
| IT-SEC-LEDG-08 | `GET /v1/orgs/{orgId}/agent-ledger/by-agent-code` | `agent-ledger.controller.ts:32-55` (JwtGuard; role AGENT forces own id, `:46`) | `AGENT_READ`, or role AGENT | n/a | Book.AGENT statement by agent |
| IT-SEC-LEDG-09 | `GET /v1/agent-ledger` | `agent-ledger.controller.ts:57-65` | `@RequiresRole(AGENT)` | n/a | own Book.AGENT statement |
| IT-SEC-LEDG-10 | `POST /v1/orgs/{orgId}/operator-ledger` | `POST :orgId/operator-ledger` | `OPERATOR_LEDGER_ENTRY_FULL` | `@Idempotent(required=true)` | body `OperatorEntryDto[]` `{requestId:int, sourceReferenceId?, sourceTransactionId?, amount:"string", debitAccountNumber, creditAccountNumber, isDebitAccountLending, isCreditAccountLending, remark, financialPeriod:int, financialYear:int}` -> 201 `{requestId: uuid, code: "OLE-0001"}` (v1 returned 200 empty) |
| IT-SEC-LEDG-11 | `POST /v1/orgs/{orgId}/operator-ledger/preview` | `.../preview` | `OPERATOR_LEDGER_ENTRY_FULL` | no (read-only computation, creates nothing) | one DTO -> `[PostingLinePreview, PostingLinePreview]` |
| IT-SEC-LEDG-12 | `GET /v1/orgs/{orgId}/operator-ledger` | list | `OPERATOR_LEDGER_ENTRY_READ` | n/a | -> requests with `createdBy`/`approvedBy` as `{id, displayName}`, order `createdAt DESC`, paged |
| IT-SEC-LEDG-13 | `GET /v1/orgs/{orgId}/operator-ledger/{id}` | one | `OPERATOR_LEDGER_ENTRY_READ` | n/a | -> request + `entries` sorted `createdAt ASC` then `debit DESC` |
| IT-SEC-LEDG-14 | `POST /v1/orgs/{orgId}/operator-ledger/{id}/approve` | `.../approve` | `OPERATOR_LEDGER_ENTRY_APPROVE` | `@Idempotent(required=true)` | body `{isApproved: boolean}` -> 204; 400 `ALREADY_APPROVED` |
| IT-SEC-LEDG-15 | `POST /v1/orgs/{orgId}/ledger/reversals` | (internal in v1; billing and others call `PostingApi.reverse` directly with their own permissions `RECEIPT_REVERSAL_AFTER_POSTED` / `VOUCHER_REVERSAL`) | `LEDGER_FULL` | `@Idempotent(required=true)` | header `Idempotency-Key`; body `{referenceId, remark, sourceType?, book?}` -> `{transactionNo, lineIds[], nothingToReverse}`; service key `REVREST:{book}:{referenceId}` |
| IT-SEC-LEDG-16 | `POST /v1/orgs/{orgId}/chart-of-account/query` | `POST :orgId/chart-of-account` (body = type numbers) | `CHART_OF_ACCOUNT` | no (read) | body `[1,2,3,4,5]` -> `ChartNode[]` `{name, isFixedAccount, type, accountCode, clickable, children}` |
| IT-SEC-LEDG-17 | `GET /v1/orgs/{orgId}/chart-of-account?types=1,2` | alias | `CHART_OF_ACCOUNT` | n/a | same |
| IT-SEC-LEDG-18 | `GET /v1/orgs/{orgId}/p-and-l` | `GET :orgId/p-and-l` | `P_AND_L_READ` | n/a | `fromYear, fromMonth, toYear, toMonth` (all required, month 1..12), `onlyExpenses=false` -> `[{name, isFixedAccount, type, accountCode, clickable, balance:"-1200.00"}]` (signed, income negative as v1) |
| IT-SEC-LEDG-19 | `GET /v1/orgs/{orgId}/fiscal-periods?year=` | new | `LEDGER_READ` | n/a | -> `PeriodState[]` |
| IT-SEC-LEDG-20 | `POST /v1/orgs/{orgId}/fiscal-periods/{year}/{month}/close` | new | `LEDGER_FULL` | `@Idempotent(required=true)` | -> `PeriodState`; event `FiscalPeriodClosed`; audit |
| IT-SEC-LEDG-21 | `POST /v1/orgs/{orgId}/fiscal-periods/{year}/{month}/reopen` | new | `LEDGER_FULL` | `@Idempotent(required=true)` | body `{reason}` (required) -> `PeriodState`; event `FiscalPeriodReopened`; audit |

Accounting endpoints for `income`, `cash-transfer`, `cash-interest`, `expense`, vouchers, receipts, `cash-accounts`/`agents`/`suppliers` listings with balance -> spec 04. P&L `production-cost` (adds meter-reading stats from billing) -> spec 04, composing `ProfitAndLossQuery`.
Account registry has **no REST surface** (internal `AccountRegistryApi`, billing is the only caller).

---------------------------------------------------------------------------------------------------

## 8. Implementation steps (each step ends with its tests green; task ids in s12 map 1:1)

Prerequisites are task ids, exactly the `prerequisites` column of `specs/task-dag.csv` (listed per card in s12; on conflict the CSV wins, D-091): PI-02 for the schema step, TF-1 and TF-2 (fakes) and T0-SPIKE-C/D (spike gates) for the code steps. Platform pieces (`ModuleFlywayRunner`, `enable_tenant_rls/grant_app/forbid_change`, Testcontainers Postgres, `Money`, `TenantContext`, `EventPublisher`, `BusinessClock`, `AuditLog`) are consumed through their TF-1 fakes in unit tests (rule P2, D-079).

**L1 - Schema migrations.** The four SQL files of s6 exist in `schema/ledger/`. Add `LedgerSchemaIT` (Testcontainers): Flyway on an empty DB (platform then ledger), tables/indexes exist; inserting an unbalanced pair via raw SQL fails with `23514`; `UPDATE`/`DELETE` on `journal_line` fails; RLS returns 0 rows without `app.org_id`; AGENT zero amount accepted, GENERAL zero rejected. *Done:* IT green; `schema-check` clean.
**L2 - Domain & registry.** `FixedAccountCatalog` (ordered list over `FixedAccount`), `AccountRepository`, `AccountRegistryService implements AccountRegistryApi`, `ChartSeeder` (called by `seedFixedAccounts` and lazily by the chart query; no `OrgCreated` listener). *Done:* U-ACC-1, U-CHART-1, I-REG-1..3.
**L3 - Posting core.** `PostingService`, `LockOrder`, `BalanceStore`, `SequenceAllocator`, `PayloadHasher`, `PeriodGuard`, `JdbcClient` repositories (D-081), `PostingApi` bean, compat property (`FakePostingApi` is delivered by TF-2, not here). Implement s5.2 steps 1-14 exactly. *Done:* U-POST-*, P-* and I-POST-* green.
**L4 - Reversal & fiscal periods.** `ReversalService` (`reverse`, `reverseBatch`), `reversal_marker`, `PeriodService` (`FOR UPDATE` on close/reopen, events, audit). *Done:* U-REV-*, I-REV-*, I-PER-*.
**L5 - Queries.** `BalanceQueryImpl` (incl. `latestBalances`, `migratedBalance`, `outstandingLegacyCompat`, `outstandingLegacyCompatBatch`, `balancesIncludingLegacy`), `StatementQueryImpl`, `DetailedRemark`, `PerfSeeder` (1M-line generator for I-PLAN-1). SQL uses only indexed paths; fakes come from TF-2. *Done:* U-REM-*, U-STM-*, U-BAL-*, I-QRY-*, I-PLAN-1.
**L6 - REST layer.** Controllers/DTOs of s7 (except operator, chart, P&L), `@RequiresPermission`/`@RequiresRole`, problem+json mapping, OpenAPI annotations, `@Idempotent`. *Done:* MockMvc tests, `IT-SEC-LEDG-01..09,15,19..21`, OpenAPI snapshot.
**L7 - Reference sequences & agent book.** `ReferenceSequenceImpl` (s6.2, formats s2.16) and the `Book.AGENT` branch. *Done:* U-SEQ-*, I-AGT-1..4, T-CON-5.
**L8 - Manual entries.** `ManualEntryService`, tables of V2, endpoints, sync `OperatorEntryApproved` via `publishLocal`; a listener test double in `ledger` tests (billing's real listener lives in spec 04) asserts in-transaction delivery and that a thrown exception rolls back posting and status. *Done:* I-OPE-*, `IT-SEC-LEDG-10..14`.
**L9 - Chart & P&L.** `ChartOfAccountService`, `ProfitAndLossService`, endpoints. *Done:* U-PNL-*, E2E-LEDG-01, golden compare G-CHART/G-PNL, `IT-SEC-LEDG-16..18`.
**L10 - Migration rules & audit queries.** `schema/mapping/v1-to-v2.csv (ledger rows)` rules (s10.1) and audit SQL files under `tools/migrate/audit/ledger/` consumed by `tools/migrate` (07). *Done:* I-MIG-* with v1-shaped fixtures.
**L11 - Observability & audit.** Micrometer: `ledger.post.duration{batch}`, `ledger.post.lines`, `ledger.lock.wait`, `ledger.balance.drift.rows` (Prometheus `ledger_balance_drift_rows`; nightly job recomputing sums vs `account_balance`; gauge must be 0), `ledger.unbalanced.entries` (must be 0), `ledger.compat.unbalanced.accepted`. OTel spans on `post/reverse/close`. Audit rows via `AuditLog` for reverse/close/reopen/approve. *Done:* metrics asserted in tests.
**L12 - Hardening.** Performance tests (s9.4), concurrency tests (s9.3) in nightly profile, ArchUnit rules (`ledgerImportsOnlyPlatform`, journal-immutability), README section. *Done:* all gates in s11.

---------------------------------------------------------------------------------------------------

## 9. Test specification

Frameworks: JUnit Jupiter 6 (D-099), AssertJ, jqwik, Testcontainers (Postgres 16), Spring Boot Test, MockMvc/REST Assured, ArchUnit, Modulith. Naming `<Class>Test` (unit), `<Class>IT` (integration, Gradle `integrationTest`), `<Class>E2E` (`e2eTest`). IDs below must appear in `@DisplayName`/`@Tag` so `SpecCoverageTest` can trace coverage. Samples using `@MockBean`/`@SpyBean` are PROVISIONAL (06 s9).

### 9.1 Unit (no DB)
- **U-BAL-1/2** signed balance math (income negative; reversal continues stream; lending vs normal independent).
- **U-PER-1** `hasFinancialPeriod=false` => now; **U-PER-2** supplied both lines => used; **U-PER-3** any of four missing => now for both; December->year boundary; business-zone near midnight (UTC 2026-12-31T20:00Z in `Asia/Colombo` = 2027-01).
- **U-ACC-1** fixed detection; `412000`->`INCOME_NEW_CONNECTION`, `450000`->`INCOME_CASH_INTEREST` names.
- **U-POST-1** GENERAL zero pair dropped (`PostedEntry.empty()`); **U-POST-2** one zero line + one non-zero => `LEDGER_INVALID_POSTING` (compat `REJECT`); **U-POST-3** debit!=credit => `LEDGER_UNBALANCED`; **U-POST-4** both debit and credit > 0; **U-POST-5** scale 3; **U-POST-6** blank referenceId; **U-POST-7** 501 pairs; **U-POST-AGT-ZERO** AGENT zero pair kept.
- **U-HASH-1** payload hash stable under key order/whitespace, ignores `createdBy`/`idempotencyKey`, changes on any amount and on `sourceType/sourceRef`.
- **U-REV-1..4** reversal pair construction: swap, `REV/` prefix, source txn label, period=now, copy flags; legacy line => error; second reversal => `LEDGER_ALREADY_REVERSED`; `sourceType` filter.
- **U-REM-1..6** `DetailedRemark` truth table: (isOld) ; (name+ref+code+remark) ; (name only) ; (name, remark, no ref, no code) ; literals `"null"`/`"undefined"` ignored ; blanks. Expected strings in `DetailedRemarkTest` (derive from the v1 getter; include the quirk case: name="A", ref="R", code="", remark="" => `"A / "`).
- **U-SEQ-1..4** format: `REC-0007`, `SUP_REF-007`, `REF_AGT_SUB12`, `INV-12345` (no truncation), `" UN/REC-0001"` (leading space), block of 3 from next_id 5 => `INV-0005..0007`; **U-SEQ-5** all 19 `ReferenceType` prefix/digits equal the v1 table; formats `FNVOU-007`, `CRINV-1000` (no truncation), `MI_BAL-001`.
- **U-STM-1..8** filter builder: mode, lending vs withLending, OR-branch for lending (`Sales invoice` + legacy), date only when both bounds.
- **U-CHART-1** tree shape per type; **U-PNL-1** period-range inclusive of `from`/`to` months, boundaries 12->1; **U-PNL-2** non-clickable recursion, order.
- **ArchUnit** (`LedgerArchitectureTest`): `ledger.internal..` not accessed from other modules; **`ledgerImportsOnlyPlatform`** (`ledger` depends only on `platform.api` + JDK/Spring/libs); no ledger-specific exception classes; no `@PreAuthorize`; no UPDATE/DELETE SQL on journal tables in main code; `ModularityTests.verify()`.

### 9.2 Property tests (jqwik, 1,000 tries each, seeded; failures print seed)
Generators: random orgs (<=3), accounts (<=12 incl. shared hot ones), random balanced pairs (amounts 0.01-1,000,000.00, scale 2), random batch shapes, random lending flags, random periods within a 3-year window.
- **P-1 Balanced**: for every committed `(entry_id, pair_no)` `SUM(signed_amount)=0`; for every entry `SUM(signed_amount)=0` (compat-flagged and migrated entries excluded).
- **P-2 Balances equal sums**: for every `account_balance` row, `balance = SUM(signed_amount)` over lines with the same key; and for every account's stream the sequence of `balance_after` ordered by `id` satisfies `balance_after[i] = balance_after[i-1] + signed[i]`, first = signed[0].
- **P-3 Immutability**: any `UPDATE`/`DELETE` on journal tables via raw SQL fails (random columns/rows), including as `softwater_app`.
- **P-4 Idempotent retry**: posting the same command N in [2,5] times (sequentially, and interleaved with other commands) leaves row counts and balances equal to posting once; results have `replayed=true` after the first.
- **P-5 Closed period**: after `close(ym)`, any command containing a line in `ym` fails with `LEDGER_PERIOD_CLOSED` and writes nothing; reopen => succeeds.
- **P-6 Reversal neutrality**: post random commands then reverse each reference => per-account net of (original + reversal) = 0 and balances return to their pre-state values.
- **P-7 Gapless numbering**: committed `txn_no` per org form `1..K` with no gaps, no duplicates, after random mixes of successful and rolled-back batches.
- **P-8 Atomic batch**: a batch whose k-th command is invalid writes nothing.

### 9.3 Integration (Testcontainers Postgres; real per-module Flyway; app role `softwater_app`)
- **I-POST-1** single post writes entry+transaction+lines+balances+outbox row atomically; **I-POST-2** `postBatch` of 500 commands one transaction (assert single `xmin`); **I-POST-3** shared `txnGroupKey` across two calls => same `txn_no`; **I-POST-4** idempotency conflict (same key, different payload) => 409 `LEDGER_IDEMPOTENCY_CONFLICT` and no writes; **I-POST-5** account auto-registration + RLS isolation between two orgs (cross-org read returns 0 rows; cross-org insert fails); **I-POST-COMPAT-1** `ACCEPT_AND_LOG` stores an unbalanced pair flagged `compat_unbalanced`, counter incremented, trigger does not fire; **I-POST-COMPAT-2** default `REJECT` rejects the same command with 422 and writes nothing.
- **I-REG-1** `register` upsert + chart parent/child; **I-REG-2** `seedFixedAccounts` twice is a no-op and concurrent seeding (advisory lock) creates each code once; **I-REG-3** `rename`/`deactivate` keep history and hide from chart.
- **T-CON-1 Concurrent same accounts**: 64 threads x 50 `post` calls each, all touching 5 shared accounts + 1 private account per thread, random pair orientation. Retry **disabled**. Assert: 0 exceptions (no `40P01`/`40001`), `txn_no` set = `{1..3200}` exactly, every shared account `balance = SUM(signed)`, P-2 chain valid, wall time < 60 s.
- **T-CON-2 Opposite lock orders**: threads A posts pairs (X->Y), thread B (Y->X) on the same two accounts, 10,000 iterations each; assert no deadlock.
- **T-CON-3 Concurrent duplicates**: 32 threads post the same command/key simultaneously => exactly 1 entry; 31 results `replayed=true`; no `txn_no` gap.
- **T-CON-4 Close vs post**: loop posting into period P while another thread closes P; after close commits no new line with period P exists; no deadlock; posting threads get `LEDGER_PERIOD_CLOSED` afterwards.
- **T-CON-5 Reference sequence**: 64 threads x 100 `next()` => 6,400 unique codes, contiguous.
- **I-REV-1..3** reverse by reference (multi-pair), nothing to reverse, double reverse 409, legacy-line rejection; **I-REV-4** `reverseBatch` all-or-nothing; **I-REV-5** `sourceType` restriction.
- **I-PER-1** lazily created periods are OPEN; close/reopen audit and events.
- **I-QRY-1..6** balances (asOf end-of-day in business zone), `connectionBalance`, `lastEntry` with/without reverse filter, `periodNet` ranges, statement pagination and `balance` field, `periodOf`; **I-QRY-7** `migratedBalance` (`MI_BAL-`/`CMIG-`, `postedBefore` strict, any stream, `id DESC`); **I-QRY-8** `outstandingLegacyCompat` includes legacy and reverse lines, `lending=false` only, order `createdAt DESC, id DESC` (GM-S05 equal `createdAt`); **I-QRY-9** `outstandingLegacyCompat` with `isOld` rows (GM-S23); **I-QRY-10** `latestBalances` for 2,000 keys in one statement (a 2,001st key is rejected as the contract Javadoc bound says, C-6, asserted); **I-QRY-11** `outstandingLegacyCompatBatch` equals N single calls and issues exactly 1 statement (statement-count assertion); **I-QRY-12** `balancesIncludingLegacy` returns the legacy flag of the newest line (a code whose newest line is legacy => `legacy=true`; a newer non-legacy line flips it), absent codes omitted; **I-QRY-13** `balancesIncludingLegacy` with `asOf` excludes lines posted after the end of that day in `Asia/Colombo` and `asOf = null` takes the newest line; both with one statement.
- **I-PLAN-1** 1M-line seed; `EXPLAIN (FORMAT JSON)` of statement/balance/periodNet/outstanding/migrated queries shows index scans only.
- **I-AGT-1..3** agent book numbering `0001`, zero pairs kept, stream independence from lending; **I-AGT-4** zero-commission pair stored.
- **I-OPE-1..5** create -> pending, preview math, approve posts N transactions, `ALREADY_APPROVED`, listener exception rolls back posting and status.
- **I-MIG-1..6** migration rules (see s10) incl. unbalanced v1 pairs, `isOld` rows, non-numeric `transactionId`, drifted `balance`, rerun idempotency.
- **Outbox**: `LedgerEntryPosted` row written in the same transaction; rolled-back post leaves no outbox row.

### 9.4 Performance (tag `perf`, nightly; Testcontainers Postgres 16 with `shared_buffers=512MB`, 4 vCPU reference runner)
Seed generator `PerfSeeder` (created by LG-5, reused by LG-14; `app/src/integrationTest/java/com/softwater/ledger/PerfSeeder.java`) uses 1 org, 20,000 connection accounts, 12 fixed accounts.
| ID | Scenario | Target (fail the build if p95 exceeds) |
|---|---|---|
| PF-1 | `postBatch` with 500 commands x 5 pairs (bill chunk) into hot fixed accounts | <= 1.5 s |
| PF-2 | 10,000 commands x 1 pair (= 20,000 lines) as 20 chunks of 500 | <= 25 s total |
| PF-3 | single `post` of 1 pair, 16 concurrent clients, 60 s | p95 <= 40 ms, 0 errors |
| PF-4 | `balance`/`balances(200 codes)` on 1M-line table | p95 <= 10 ms / <= 60 ms |
| PF-5 | statement page (pageSize 50) for an account with 1M lines | p95 <= 120 ms |
| PF-6 | P&L for 12 months across full chart (about 40 leaves) | <= 400 ms |
Measure with JUnit + `System.nanoTime` histograms (HdrHistogram) and export to Prometheus; REST scenarios (PF-3/5/6) also with k6 scripts in `app/src/perfTest/k6/`. These targets are hypotheses, not facts: the first accepted run is committed alone as `specs/perf-baseline-ledger.json` (commit "perf-baseline-ledger", human gate HG-1, LG-14); afterwards `bash tools/ci/check-perf-baseline.sh ledger` (owner TM-01) fails when a measured p95 exceeds the target above or 120 % of the stored value. The 50,000-bills-in-6-minutes SLO hypothesis of billing (D-043) depends on PF-1/PF-2.

### 9.5 End-to-end (black box over HTTP, full app + Postgres container; Redis is not used, D-028)
- **E2E-LEDG-01** (was E-1) bootstrap org -> seed chart -> `POST` operator entry -> approve -> statement shows both lines with correct `detailedRemark` -> balance endpoints agree -> P&L shows the income/expense line.
- **E2E-LEDG-02** (was E-2) post a receipt-like command through a test-only controller, reverse it via `POST .../ledger/reversals`, verify `REV/` rows, zero net, `LEDGER_ALREADY_REVERSED` 409.
- **E2E-LEDG-03** (was E-3) close period, attempt posting -> 409 problem+json with `code=LEDGER_PERIOD_CLOSED`; reopen with reason -> success; audit rows exist.
- **E2E-LEDG-04** (was E-4) tenant isolation: JWT of org A requesting org B path => 403 `FORBIDDEN_ORG`; org B's operator entry id requested inside org A => 404 `NOT_FOUND`; blank org => 400 `INVALID_ORG`; forged `app.org_id` impossible.
- **E2E-LEDG-05** (was E-5) pagination caps: `pageSize=1000` => 400 `VALIDATION_ERROR`; `page=0` => 400; unbounded queries rejected.
- **E2E-LEDG-06** (was E-6) OpenAPI document contains every s7 endpoint; snapshot test.
- **E2E-LEDG-07** operator entries: create -> PENDING; approve -> posted + `OperatorEntryApproved` delivered (test double) ; second approve -> 400 `ALREADY_APPROVED`; reject a second request; re-approve a REJECTED request succeeds; missing `Idempotency-Key` on create/approve -> 400 `VALIDATION_ERROR`; replay with same key returns the first response; OBSERVER token (`Role.OBSERVER`, A-IDN-02): `GET /v1/orgs/{orgId}/operator-ledger` -> 200 and `POST /v1/orgs/{orgId}/operator-ledger/{id}/approve` -> 403 `FORBIDDEN` (R3-010).
- **E2E-LEDG-08** period close blocks posting: close period P; `POST operator approve` whose lines fall in P => 409 `LEDGER_PERIOD_CLOSED` and request status unchanged; v1-compat `outstandingLegacyCompat` still readable; reopen restores posting.

---------------------------------------------------------------------------------------------------

## 10. Data migration (v1 MySQL -> v2 Postgres) and golden-master hooks

`tools/migrate` (07 s3) is the **only** migration tool (D-029). Ledger contributes its rows in `schema/mapping/v1-to-v2.csv`, `not-migrated.csv` and `generated-columns.csv` (every v2 table and column named there must exist in the migrated schema; checked by `tools/validate-mapping.sh` and `MappingCoversSchemaIT`, CI job `mapping-validate`, D-073) and audit SQL files `tools/migrate/audit/ledger/*.sql`; there is no `tools/migrate-ledger`. The tool runs as `softwater_owner` with `app.scope='ALL'` and `softwater.ledger.compat.unbalanced-pairs=ACCEPT_AND_LOG`. This section is the single rule for legacy chains, drift and the agent book (D-025).

### 10.1 Mapping rules (idempotent via `legacy_ledger_id`)
Input: v1 DB `ledger_service` tables `ledger`, `ledger_balance`, `agent_ledger`, `operator_ledger_entry*`, `ledger_service_id_store`.
1. **Audit queries first** (SQL files `a_missing_pair.sql`, `b_unequal_sides.sql`, `c_is_old_counts.sql`, `d_non_numeric_txn.sql`, `e_balance_drift.sql`, `f_duplicate_txn.sql`, `g_soft_deleted.sql`; output in the report): (a) ledger rows whose pair is missing/`other` null; (b) transactions where `SUM(debitAmount) <> SUM(creditAmount)` per `(orgId, transactionId)` and per `(row, other)` pair; (c) distinct `isOld` counts; (d) non-numeric `transactionId`; (e) per stream `(orgId, accountCode, isLending, isOld)` compare stored latest `balance` with `SUM(debit)-SUM(credit)` (**drift**); (f) duplicate `(orgId, transactionId)` collisions caused by the v1 race; (g) rows with `deletedAt IS NOT NULL`. Result of (b) gates D-L8 (A-LED-01).
2. **Accounts**: distinct `(orgId, accountCode)` -> `account` (type: fixed catalogue or registry owner data; else from `ledger.accountType`; names from latest row). `parent_code` is filled later by billing's registry feeding (post-migration `seedFixedAccounts` + master replay).
3. **Periods**: create `fiscal_period` rows for every `(orgId, financialYear, financialPeriod)` seen, status OPEN.
4. **Entries/lines**: stream rows ordered by `id`; pair with `other`; one `journal_entry` per `(orgId, transactionId)` (numeric) with `is_migrated=true`, `idempotency_key='legacy:'||min(id)`, `payload_hash='legacy'`, `posted_at=date`; `ledger_transaction.txn_no = transactionId::bigint`; non-numeric/empty => `transaction_id NULL`, `legacy_transaction_id`. Lines: `side/amount` from debit/credit (a v1 row with both > 0 splits into two lines and is listed in the report; a v1 GENERAL row with zero amount is not stored and is listed, A-LED-04), `balance_after = v1 balance` (stored), flags copied, `legacy_ledger_id = id`, `created_at = v1 createdAt` (needed by `outstandingLegacyCompat`), `is_legacy = isOld`. Soft-deleted rows are skipped but listed.
5. **account_balance** := `SUM(signed_amount)` per stream (truth is the sum, D-L7, D-025); `latest_line_id` := newest line by `(posted_at, id)`. Drift report lists streams where this differs from v1 stored latest `balance`; decision log required per org before cutover; stored balances are never copied.
6. **org_sequence** := `MAX(txn_no)` per org/book (FUND_VOUCHER, CREDIT_INVOICE_ID, METER_READING_AND_BALANCE_MIGRATOR counters are copied from v1 `connection_common_id_store`, D-049); **reference_sequence** := v1 `nextId` + `prefix` per `(org, type)`.
7. **Agent book** from `agent_ledger` likewise in the same tables with `book='AGENT'`, stream key `(org, account)`; `transactionId` like `0007` => `txn_no=7`; it is NOT folded into the GENERAL chain.
8. **Operator entries**: copy requests/lines (status preserved).
9. **Reconciliation report** `reconciliation.md`: counts per table, sums per org/account/period vs v1 (must match to the cent), the audit-query results, and a checksum of `(orgId, accountCode, SUM(debit), SUM(credit))` rows.

### 10.2 Golden master - what to capture from v1 (store under `golden-master/ledger/`, JSON, one file per case, schema in `golden-master/README.md`)
| Case | Capture | v2 comparison |
|---|---|---|
| G-LEDGER-DUMP | for chosen orgs/months: all `ledger` rows (id, transactionId, referenceID, accountCode, isLending, isOld, isReverse, debit, credit, balance, financialYear/Period, remark, sourceTransactionId, other.id) | after migration: line-by-line equality on account, amounts, balance_after, flags, period, remark, reference; transaction grouping equal as a partition (ids equal only for numeric ones) |
| G-BAL | per stream latest balance + `getConnectionBalance` for 200 sampled connections | exact (2 dp) equality with `account_balance`/`connectionBalance` unless a drift decision exists |
| G-STM | HTTP `GET :orgId/ledger` responses for 30 parameter combinations (mode, lending, withLending, dates, withOther, withDetailedRemark, pages) | field-by-field after mapping `id`; `detailedRemark` byte-equal; `count`/`balance` equal |
| G-PNL | `GET p-and-l` for 12 ranges incl. year boundary and `onlyExpenses` | equal list (order, names, balances to cent; v1 `null` = `"0.00"`) |
| G-CHART | `POST chart-of-account` for `[1..5]` with seeded master data | tree equality (names, codes, clickable, order), compared by `gm-diff` (TM-09); LG-9 does not depend on this capture (it tests against its own `chart-expected` fixtures, G.3.2) |
| G-REPLAY | instrumented v1 harness records every call's input (`orgId`, pairs, `hasFinancialPeriod`, `tempTransactionId` grouping) and resulting rows during a replayed bill run + receipts + reversals on the anonymised DB | adapter maps inputs to `PostingCommand` (strip supplied periods when `hasFinancialPeriod=false`; same `tempTransactionId` => same `txnGroupKey`); outputs compared on account, amounts, running balances, periods, flags, grouping partition; runs with compat `ACCEPT_AND_LOG`. Differences classified as diff decisions in `golden-master/decisions/diff-decisions.yml` (registry seeds of `## Deviations`; accountType normalisation D-L5, stale `last-entry` D-L2 are pre-approved) |
| G-REV | reversal of 50 sampled references | same lines as v1 pair-swap rules except period=now |
| G-SEQ | `getNextId`/`getNextIdWithGap` strings for each `LedgerServiceIdType` for sample counters | exact |
| GM-S05 / GM-S23 | v1 `getTheOutStandingAmountOfAccount` with equal `createdAt` rows, and with `isOld` rows present (penalty input of `bill.service.ts:763-767`) | `outstandingLegacyCompat` returns the same row/balance; any difference is logged |

### 10.3 v1 posting recipes other modules reuse (verified in code)
- Cash transfer (`cash-transfer.service.ts`): refuse if `amount > latest balance(from, lending=false)` (`NOT_ENOUGH_CASH_TO_TRANSFER`); pair: **debit** `to` cash account, **credit** `from`; reference `IAT-0001`; accountType ASSETS both. (billing P12)
- Cash interest (`cash-interest.service.ts`): pair: debit cash account, credit fixed `450000` (`INCOME_CASH_INTEREST`, accountType stored ASSETS in v1); reference `INT_IN-0001`; remark `LedgerRemarkUtil.combine('INTEREST_RECEIVED', DATE(date), remark)`. (billing P13)
- Income (`income.service.ts`): pair: debit cash account, credit income-category account; shared `tempTransactionId`; reference `INC-0001`; remark `combine(remark, DATE(date), CHEQUE(chequeReference))`. (billing P23)

---------------------------------------------------------------------------------------------------

## 11. Acceptance checklist (all must be true; each item is a command, a named test or human gate HG-1, D-083)
- [ ] `bash tools/validate-schema.sh` prints `SCHEMA VALIDATION: PASS`; `bash tools/ci/check-schema.sh` exits 0; `./gradlew integrationTest --tests '*LedgerSchemaIT'` exits 0 (V1..V4 after platform, `validateOnMigrate`); `grep -rn "ddl-auto" app/src/main/resources` prints only `validate` or `none`.
- [ ] Every v1 rule in s3 is covered: `SpecCoverageTest` exits 0 for the U-/I-/T- ids of s2/s3/s9 (tagged methods contain assertions) and `node tools/check-diff-decisions.js --spec 02` exits 0 (every `D-L` id has a registry entry).
- [ ] `./gradlew test integrationTest` exits 0; `./gradlew test --tests '*LedgerInvariantsProperties'` exits 0 with tries = 1000; LG-11 acceptance (1) (20 consecutive `LedgerConcurrencyIT` runs) exits 0.
- [ ] `bash tools/ci/check-perf-baseline.sh ledger` exits 0 and `test -f docs/signoff/HG-1.md` (LG-14).
- [ ] `./gradlew test --tests '*ModularityTests' --tests '*AllowedEdgesTest' --tests '*ArchitectureTests' --tests '*LedgerArchitectureTest'` exits 0 (incl. `ledgerImportsOnlyPlatform`, no jOOQ/JPA in `ledger.internal`, no UPDATE/DELETE SQL on journal tables).
- [ ] `./gradlew e2eTest --tests '*LedgerE2E'` and `./gradlew integrationTest --tests '*BalanceDriftJobIT'` exit 0 (they assert `ledger_balance_drift_rows` = 0, `ledger.unbalanced.entries` = 0 and `ledger.compat.unbalanced.accepted` = 0 after the e2e suite); after migration of the golden DB the same gauges are asserted by `LedgerMigrationRulesIT`.
- [ ] Golden master: `gm-diff` (TM-09) reports 0 undecided diffs for the G-* cases and `node tools/check-diff-decisions.js --spec 02` exits 0 (decisions live in `golden-master/decisions/diff-decisions.yml`; while TM-09 is not merged this item is listed in the release-candidate checklist instead).
- [ ] `./gradlew test --tests '*OpenApiSnapshotTest' --tests '*IdempotencyCoverageTest'` and `./gradlew integrationTest --tests '*LedgerApiIT' --tests '*OperatorEntryApiIT' --tests '*ChartPnlApiIT'` exit 0 (every s7 row has `IT-SEC-LEDG-nn` with 401/403/2xx; state-changing endpoints reject a missing `Idempotency-Key`, rule 00 s5, D-082).
- [ ] `./gradlew integrationTest --tests '*LedgerSchemaIT.appRoleCannotDeleteJournal'` exits 0 (app role privileges).
- [ ] Contract checks with billing are BILL-29 acceptance items (1)-(2) (spec 04: `LedgerDirectoryAdapter`, `OperatorEntryApproved` listener, billing sole caller of `AccountRegistryApi.register`); ledger side: `./gradlew test --tests '*ReferenceSequenceOwnershipTest'` exits 0 (no billing sequence table).
- [ ] **Cutover gate for D-L8** is not a ledger task item: the output of `tools/migrate/audit/ledger/b_unequal_sides.sql` on the anonymised snapshot (0 rows, otherwise the production property stays `ACCEPT_AND_LOG`) is an item of the 07 s5.4 go/no-go checklist (HG-7).

---------------------------------------------------------------------------------------------------

## Deviations (from 00-ARCHITECTURE.md and from v1 behaviour)

Architecture deviations (all registered or resolved by `00-ARCHITECTURE.md` s9):
- **D-L1** (resolved; DEV-B07) Budget, dashboard, agent receipt report and the production-cost P&L variant need receipts, vouchers, bill tasks, connection counts and meter readings (billing/customers data); ledger depends only on `platform` (rule 4), so only the pure-ledger P&L stays here; the rest are in spec 04 s8A (`BalanceQuery`, `ProfitAndLossQuery`). Arch s3 already says so.
- **D-L10** (revised by D-004/D-005) Ledger owns the **account registry + tree**; it is populated by **billing only** through `AccountRegistryApi` (identity owns the cash/expense/income masters, customers publish `PartyAccountChanged`, billing listens). No new obligation on specs 01 and 03.
- **D-L11** (DEV-B08) Ledger exposes SPI `LedgerDirectory` implemented in billing (inverse dependency, allowed because billing -> ledger).
- **D-L12** (DEV-B09) Reference sequences (`ReferenceSequenceApi`) live in ledger (as in v1 `ledger_service_id_store`) and are used by billing for receipts/bill codes; billing has no sequence table.
- Registered by the architecture and relied on here: DEV-A04 (internal bulk arguments <= 2,000), DEV-B03 (Caffeine caches), DEV-B04 (SYNC same-transaction event `OperatorEntryApproved`), DEV-B12/B13 (schemas, per-module Flyway).

Behaviour deviations (all candidates for the diff-decision log of 07):
- **D-L2** `last-entry`/`getBalance` with `isReverse=false` returned the newest *non-reversal* row (stale after a reversal) in v1; v2 returns the true latest unless `isReverse` is explicitly supplied. (`outstandingLegacyCompat` keeps the v1 semantics for billing.)
- **D-L3** v1 allowed reversing the same reference repeatedly; v2 rejects the second reversal (`LEDGER_ALREADY_REVERSED`).
- **D-L4** v1 reused a transaction number when the same `tempTransactionId` appeared within 5 minutes; v2 uses explicit `txnGroupKey` with no time window (A-LED-02).
- **D-L5** v1 `ledger.accountType` was caller-supplied and inconsistent (income/liability accounts posted as ASSETS in cash-interest/income); v2 derives type from the account registry.
- **D-L6** Period net returns `0.00` instead of `null` when no rows.
- **D-L7** After migration `account_balance` = sum of lines (v1 stored balance could drift under concurrency); drift is reported, not silently copied (D-025).
- **D-L8** Pairs with unequal debits/credits or a single zero line are rejected (v1 stored them) - **approved only after audit 10.1(b) is clean**; until then the switch `softwater.ledger.compat.unbalanced-pairs` stays (D-026) and the cutover checklist carries the gate.
- **D-L9** Reversing `isOld` (legacy) lines is rejected (v1 produced rows with balance 0).
- **D-L13** `GET last-entry` requires authentication (v1 had no `JwtGuard`).
- **D-L14** Operator-entry endpoints use permissions `OPERATOR_LEDGER_ENTRY_*` instead of `RequireRole(ADMIN)`; ADMIN role must include them.
- **D-L15** (new) Pagination is `page` (1-based)/`pageSize` default 20 (D-017) instead of the 0-based `size` default 50 of the earlier draft; the reversal REST endpoint, operator create/approve and period close/reopen require `Idempotency-Key` (D-020).

Registry seeds (D-084; entries of section `registry:` of `golden-master/decisions/diff-decisions.yml`, checked by `node tools/check-diff-decisions.js`, owner TM-09; `decisions` lists the GM-D ids, filled when TM-09 or LG-13 records them - none exist yet):

| registry id | specId | kind | decisions | rationale |
|---|---|---|---|---|
| D-L1 | 02 | not-observable | [] | budget/dashboard/agent report/production-cost P&L served by billing (DEV-B07); same routes and payloads |
| D-L2 | 02 | intentional | [] (pre-approved, LG-13) | `last-entry` returns the true latest line unless `isReverse` is supplied |
| D-L3 | 02 | intentional | [] | second reversal of a reference rejected (`LEDGER_ALREADY_REVERSED`) |
| D-L4 | 02 | intentional | [] | explicit `txnGroupKey` replaces the 5-minute `tempTransactionId` window |
| D-L5 | 02 | intentional | [] (pre-approved, LG-13) | account type from the registry, not the caller |
| D-L6 | 02 | intentional | [] | period net `0.00` instead of `null` |
| D-L7 | 02 | intentional | [] | migrated `account_balance` = sum of lines; drift reported |
| D-L8 | 02 | intentional | [] | unequal / single-zero-line pairs rejected (gate: audit 10.1(b)) |
| D-L9 | 02 | intentional | [] | reversing legacy lines rejected |
| D-L10 | 02 | not-observable | [] | account registry fed by billing (architecture) |
| D-L11 | 02 | not-observable | [] | SPI `LedgerDirectory` implemented by billing (DEV-B08) |
| D-L12 | 02 | not-observable | [] | reference sequences owned by ledger (DEV-B09) |
| D-L13 | 02 | intentional | [] | `GET last-entry` requires authentication |
| D-L14 | 02 | intentional | [] | operator-entry permissions instead of `RequireRole(ADMIN)` |
| D-L15 | 02 | intentional | [] | 1-based `page`/`pageSize`; `Idempotency-Key` per 00 s5 (D-082) |

## Assumptions and unknowns

Columns per `00-ARCHITECTURE.md` s10 (plus evidence). STOP-AND-ASK = the implementer must not guess: stop the task, record the question here and raise it to the architect.

| Id | Unverified fact / unknown | Why unverified (evidence) | Default | Marker | STOP-AND-ASK | Owner | Affected tasks |
|---|---|---|---|---|---|---|---|
| A-LED-01 | Production data has no unequal pairs / single-zero-line pairs (replaces OQ-4 part 1) | audit 10.1(b) not run; v1 only skips all-zero pairs (`ledger.repo.ts:123-128`) | property `softwater.ledger.compat.unbalanced-pairs=REJECT`; switch exists; migration/replay use `ACCEPT_AND_LOG` | ASSUMED-DEFAULT (test `I-POST-COMPAT-1/2`) | no (gate at cutover) | finance | LG-3, LG-12 |
| A-LED-02 | No caller relies on cross-request `tempTransactionId` grouping within 5 minutes (OQ-5) | search showed callers generate the id at the start of one operation; billing/receipt specs not fully compared | explicit `txnGroupKey` | ASSUMED-DEFAULT | no | engineering | LG-3, LG-13 |
| A-LED-03 | `isOld` rows, drift and non-numeric `transactionId` exist in production (OQ-4 part 2) | needs audit queries 10.1(a,c,d,e) on real data | legacy stream kept (`is_legacy`, `transaction_id NULL` allowed); drift reported | STOP-AND-ASK before migration | yes | finance | LG-12 |
| A-LED-04 | A v1 GENERAL row with a zero amount (single-zero-line pair) must be stored | `check (amount > 0 or book='AGENT')` (D-024) forbids it; in compat mode the zero line is omitted and listed in the report | omit zero line, keep the non-zero line, flag entry | ASSUMED-DEFAULT (test `I-POST-COMPAT-1`, `I-MIG-3`) | no | finance | LG-3, LG-12 |
| A-LED-05 | Hot fixed income accounts can keep per-line running balance (OQ-7) | PF-1 not measured | `track_running_balance=true` everywhere | ASSUMED-DEFAULT | no | engineering | LG-14 |
| A-LED-06 | Chart quirks preserved: `599001` and cash-interest `450000` are hidden from P&L (OQ-1, OQ-2) | v1 behaviour confirmed by `chart-of-account.service.ts`; intent unknown | preserved | ASSUMED-DEFAULT | no | finance | LG-9 |
| A-LED-07 | v1 `getBalances` with `isOld === null` returns the `isOld` flag of the newest row; no ledger caller uses it (OQ-9) | other modules not fully grepped | omitted in `BalanceQuery.balances` | ASSUMED-DEFAULT | no | engineering | LG-5 |
| A-LED-08 | Agent `transactionId` `0007` maps to `txn_no=7` | derived from `AGENT_TRANSACTION_ID` 4-digit pad | numeric parse | ASSUMED-DEFAULT (test `I-MIG-5`) | no | engineering | LG-12 |
| A-LED-09 | `fiscal_period.year between 2000 and 2100` covers all migrated rows | not audited | check kept; migration fails loudly otherwise | ASSUMED-DEFAULT | no | engineering | LG-1, LG-12 |
| A-LED-10 | v1 `outstandingLegacyCompat` tie-break for equal `createdAt` (v1 `order createdAt DESC` only, MySQL order undefined) | GM-S05 not captured | `id DESC` | ASSUMED-DEFAULT | no | finance | LG-5, LG-13 |
| A-LED-11 | CLOSED (D-059, D-060): `schema-check` rule 3 scans the whole module (RLS in V4 stays); `platform.forbid_change()` takes no arguments, works on any schema, raises SQLSTATE 42501 | resolved by architect | as in `schema/ledger/V1..V4` | CONFIRMED | no | tech lead | LG-1 |
| A-LED-12 | Reopening a period needs a mandatory reason string | new feature, not in v1 | reason required (400 `VALIDATION_ERROR` if blank) | ASSUMED-DEFAULT | no | finance | LG-4, LG-6 |
| A-LED-14 | v1 `getBalances(isLending=false, isOld=null)` (`ledger-service/src/ledger/ledger.service.ts:142-170`) correlates the balance subquery on `l0.isReverse = l.isReverse` and groups by `accountCode` without aggregation (MySQL picks an arbitrary row), and its `isOld` subquery has no date limit; v2 `balancesIncludingLegacy` returns the balance of the newest line (`id DESC`) not after the end of `asOf` and the legacy flag of that same line | v1 result is non-deterministic when a code has both reverse and non-reverse rows; GM capture (LG-13, G-BAL) not run | newest line overall, flag of the same line | ASSUMED-DEFAULT (tests I-QRY-12, I-QRY-13) | no | finance | LG-5, BILL-31 |
| A-LED-13 | Period list endpoint uses `LEDGER_READ` (spec earlier gave `LEDGER_FULL` for all period endpoints) | new endpoint, no v1 evidence | `LEDGER_READ` for `GET`, `LEDGER_FULL` for close/reopen | ASSUMED-DEFAULT (test `IT-SEC-LEDG-19`) | no | product | LG-6 |
| A-GLB-01 | Front end accepts money as strings (D-014) | not confirmed with recorded v1 traffic | strings | ASSUMED-DEFAULT | no | front-end | LG-6 |
| A-GLB-02 | Front end can send `Idempotency-Key` on all state-changing ledger calls (D-020) | v1 clients do not | required | ASSUMED-DEFAULT | no | front-end | LG-6, LG-8 |
| A-GLB-03 | Boot 4 / Modulith 2 / retry API details (06 s9), including the REST retry for operator approval (S0-10) and `JdbcClient` batch/locking behaviour under RLS (S0-17) | spikes T0-SPIKE-C (S0-10) and T0-SPIKE-D (S0-17) not run | spike result in `docs/boot4-spike.md` | STOP-AND-ASK until the S0-10 / S0-17 rows are `PASS` (only for the PROVISIONAL snippets) | yes | tech lead | LG-3, LG-5, LG-6, LG-7, LG-8 |

Open questions of the earlier draft: OQ-1/OQ-2 -> A-LED-06; OQ-3 deleted (strings are normative, D-014); OQ-4 -> A-LED-01/03; OQ-5 -> A-LED-02; OQ-6 resolved (s6); OQ-7 -> A-LED-05; OQ-8 resolved (single zone, D-033); OQ-9 -> A-LED-07; OQ-10 -> total fixed to 52.5 days incl. TF-2 (s12, round 3).

## 12. Jira-ready task list (estimates in ideal engineer-days)

Common to every task: **Prerequisites are task ids and equal the `prerequisites` column of `specs/task-dag.csv` (D-091; the CSV wins on conflict; `lint-briefs` checks it)**. Coverage gates of D-039 (90 % line / 85 % branch for `ledger.internal.posting|balance`); no TODO without a Jira key; every acceptance item is a command with an exit code, a named test, or the human gate HG-1 (D-083, 00 s8a). "Out of scope" lists what is explicitly another task. Package root `com.softwater.ledger` under `app/src/main/java/` (tests under `app/src/test|integrationTest|e2eTest/java/`; fakes under `app/src/testFixtures/java/com/softwater/<m>/testfixtures/`, D-079). Spec links: section numbers of this file. Data access is `JdbcClient` (D-081) in every card that touches SQL. v1 paths are relative to `$V1_REPO/src` (D-086).

**Fakes (D-079, G.2.1).** The ledger fakes - `FakePostingApi`, `FakeBalanceQuery`, `FakeStatementQuery`, `FakePeriodApi`, `FakeReferenceSequenceApi`, `FakeAccountRegistryApi`, `FakeChartOfAccountQuery`, `FakeProfitAndLossQuery`, `FakeLedgerDirectory` - are delivered by **TF-2 only**. Delivered by LG-1..LG-14: **none** (each card says "Fakes delivered: none"). The real-implementation task keeps its fake in sync in the same pull request when a contract changes (`FakeConformanceTest`, TF-1). Fakes consumed from TF-1 (platform): `FakeEventPublisher` (LG-3, LG-4, LG-8 failure injection for the SYNC rollback test), `MutableBusinessClock` (LG-3, LG-5, LG-9), `FakeAuditLog` (LG-4, LG-8), `FakeTenantContext` (LG-3..LG-9), `FakeTaskRetryHandler` (LG-6, LG-8).

Total: TF-2 3 + LG-1..LG-14 (2+3+5+3+4.5+3+2+3+3+4+4+5+4+4 = 49.5) = **52.5 days** (G.6; scope additions of earlier reconciliations - compat switch, v1-compat queries, `reverseBatch`, registry seeding, idempotent REST - are absorbed in LG-3/4/5/6; LG-5 gained 0.5 d for `balancesIncludingLegacy`). Critical path inside the ledger: **TF-2 -> LG-2 -> LG-3 -> LG-5 -> LG-6 -> LG-11 -> LG-14 = 26.5 d** (3+3+5+4.5+3+4+4; LG-11 was omitted in the earlier text, R2B-014); with T0-SPIKE-A, PI-01, TF-1 in front the earliest finish of LG-14 is working day 33.5 (`specs/task-dag.csv`). LG-12 and LG-13 run in parallel (LG-12 after LG-3, LG-7, TM-06A; LG-13 after TM-03, TM-04). There is no LG-9 -> LG-13 edge (G.3.2).

### TF-2 - Ledger contract fakes (3 d) - owner spec 02; full text in 06-resolutions.md G.2.3
- Prerequisites (CSV): TF-1. Delivers the nine fakes above under `app/src/testFixtures/java/com/softwater/ledger/testfixtures/`: `FakePostingApi` (increasing entry ids, honours `idempotencyKey`, records `commands()`, supports `post/postBatch/reverse/reverseBatch`), `FakeBalanceQuery` (scripted balances for ALL methods incl. `balancesIncludingLegacy`, `outstandingLegacyCompatBatch`, `latestBalances`), `FakeStatementQuery`, `FakePeriodApi`, `FakeReferenceSequenceApi`, `FakeAccountRegistryApi`, `FakeChartOfAccountQuery`, `FakeProfitAndLossQuery`, `FakeLedgerDirectory` (scripted).
- Acceptance: (1) `./gradlew test --tests '*FakeConformanceTest'` exits 0 for the ledger package; (2) `./gradlew test --tests '*FakePostingApiTest'` exits 0 (idempotent replay, conflict => `LEDGER_IDEMPOTENCY_CONFLICT`, batch order). Out of scope: real posting (LG-3). Spec links: 06 s10; s4.

### LG-1 - Ledger Flyway verification (2 d)
- Prerequisites (CSV): PI-02. Contract symbols: none. Fakes delivered: none.
- Files to create/modify: verify `schema/ledger/V1__ledger_core.sql`..`V4__ledger_rls.sql` (already in repo; fix defects only); create `app/src/integrationTest/java/com/softwater/ledger/LedgerSchemaIT.java`; add `ledger` to `schema/modules.txt` if missing (no other module's files).
- Behaviour: s6 exactly; migrations run after platform and identity; history table `ledger.flyway_schema_history`.
- Tables touched: all 11 ledger tables. Endpoints/events: none.
- Acceptance: (1) `./gradlew integrationTest --tests '*LedgerSchemaIT'` exits 0 (Flyway V1..V4 on empty Postgres 16 after platform; raw `INSERT` of an unbalanced GENERAL pair fails with SQLSTATE `23514`; same pair in a `compat_unbalanced=true` entry succeeds; `UPDATE`/`DELETE` on `journal_line|journal_entry|ledger_transaction|reversal_marker` fails, also as `softwater_app`; AGENT zero-amount line inserts and GENERAL zero-amount line fails; without `app.org_id` `select count(*)` returns 0 on every table and insert fails); (2) `bash tools/ci/check-schema.sh` exits 0 for `schema/ledger`; (3) `bash tools/validate-schema.sh` prints `SCHEMA VALIDATION: PASS`.
- Tests: `LedgerSchemaIT` (`flywayAppliesAfterPlatform`, `unbalancedPairRejected23514`, `compatFlaggedEntryExempt`, `journalTablesImmutable`, `agentZeroAmountAllowed`, `rlsFailsClosed`, `appRoleCannotDeleteJournal`).
- Out of scope: Java code; platform SQL. Spec links: s6, s3 rows 10-17, L1.

### LG-2 - Domain model, fixed-account catalogue, account registry (3 d)
- Prerequisites (CSV): LG-1, TF-1, TF-2. Contract symbols `AccountRegistryApi`, `AccountRef`, `FixedAccount`, `AccountType`, `Book`, `ChartNode`; platform `TenantContext`, `Ids`. Fakes delivered: none (`FakeAccountRegistryApi` is TF-2).
- Files: `internal/account/FixedAccountCatalog.java`, `AccountRepository.java` (`JdbcClient`), `AccountRegistryService.java` (implements `AccountRegistryApi`), `ChartSeeder.java`; `app/src/main/java/com/softwater/ledger/api/package-info.java` (`@NamedInterface("api")`), `.../api/event/package-info.java` (`@NamedInterface("events")`), `.../api/spi/package-info.java` (the `api` and `api/event` files already exist from T0-SPIKE-B; this task makes them equal these values, D-098).
- Behaviour: s4.4 and s5.4; seeding advisory-locked and idempotent; names per first-wins rule; NO `OrgCreated` listener, NO import of identity.
- Tables: `account`. Endpoints: none. Events: none.
- Acceptance: (1) `./gradlew test --tests '*FixedAccountCatalogTest' --tests '*ChartSeederTest'` exits 0 (34 `FixedAccount` constants, 32 distinct codes; `412000` named `INCOME_NEW_CONNECTION`, `450000` named `INCOME_CASH_INTEREST`); (2) `./gradlew integrationTest --tests '*AccountRegistryServiceIT'` exits 0 (`seedFixedAccounts` twice leaves the count unchanged; `register` is an idempotent upsert; `deactivate` keeps history); (3) `./gradlew test --tests '*LedgerArchitectureTest'` exits 0 (`ledgerImportsOnlyPlatform`) and `! grep -rn "com.softwater.identity" app/src/main/java/com/softwater/ledger` exits 0.
- Tests: `FixedAccountCatalogTest` (U-ACC-1), `ChartSeederTest` (U-CHART-1 part), `AccountRegistryServiceIT` (I-REG-1..3), `LedgerArchitectureTest.ledgerImportsOnlyPlatform`.
- Out of scope: chart query (LG-9); billing callers. Spec links: s4.1, s4.4, s5.4, L2.

### LG-3 - Posting core (5 d)
- Prerequisites (CSV): PI-06, LG-2, T0-SPIKE-D, TF-1, TF-2. Contract symbols `PostingApi`, `PostingCommand`, `PostingPair`, `PostingLine`, `PostedEntry`, `LedgerEntryPosted`, `LedgerBatchPosted`; platform `EventPublisher`, `BusinessClock`, `BusinessException`, `ErrorCode`. Fakes delivered: none (`FakePostingApi` is TF-2). Fakes consumed (TF-1): `FakeEventPublisher`, `MutableBusinessClock`, `FakeTenantContext`.
- Files: `internal/posting/PostingService.java` (implements `PostingApi.post/postBatch`), `LockOrder.java`, `PayloadHasher.java`, `PeriodGuard.java`, `SequenceAllocator.java`, `internal/balance/BalanceStore.java`, `internal/posting/LedgerCompatProperties.java` (`softwater.ledger.compat.unbalanced-pairs`), `JdbcClient` repositories with SQL text blocks and `batchUpdate` (D-081; no jOOQ).
- Behaviour: s5.2 steps 1-14, s5.3, s5.7 (AGENT branch included for validation/stream key; numbering label in LG-7), compat switch, `PostedEntry.empty()`, metrics `ledger.post.duration`, `ledger.post.lines`, `ledger.lock.wait`, `ledger.compat.unbalanced.accepted`.
- Tables: `account`, `fiscal_period`, `account_balance`, `org_sequence`, `ledger_transaction`, `journal_entry`, `journal_line`. Events: `LedgerEntryPosted`, `LedgerBatchPosted` (publish). Endpoints: none.
- Acceptance: (1) `./gradlew test --tests '*PostingServiceTest' --tests '*PayloadHasherTest' --tests '*PeriodRuleTest' --tests '*BalanceMathTest'` exits 0; (2) `./gradlew integrationTest --tests '*PostingServiceIT'` exits 0 (atomic entry+lines+balances+outbox; replay `replayed=true`; conflict `LEDGER_IDEMPOTENCY_CONFLICT`; closed period `LEDGER_PERIOD_CLOSED` with nothing written; GENERAL all-zero pair => `PostedEntry.empty()`, AGENT zero pair stored; default `REJECT` => `LEDGER_UNBALANCED`/`LEDGER_INVALID_POSTING`; `ACCEPT_AND_LOG` stores a flagged entry and increments the counter; `journal_entry.transaction_id` set at insert); (3) `./gradlew integrationTest --tests '*LedgerConcurrencyIT'` exits 0 (T-CON-1..3, retry disabled, 0 exceptions; T-CON-4 is LG-4's, D-098); (4) `./gradlew test --tests '*LedgerArchitectureTest'` exits 0 (no UPDATE/DELETE SQL on journal tables in main code, no jOOQ import, no JPA import in `ledger.internal`).
- Tests: `PostingServiceTest` (U-POST-1..7, U-POST-AGT-ZERO, U-POST-REVLINE, U-POST-CONN-FLAG), `PayloadHasherTest` (U-HASH-1), `PeriodRuleTest` (U-PER-1..3), `BalanceMathTest` (U-BAL-1/2), `LedgerInvariantsProperties` (P-1..P-4, P-7, P-8; P-5, P-6 in LG-4), `PostingServiceIT` (I-POST-1..5, I-POST-COMPAT-1/2, I-POST-REVLINE-2), `LedgerConcurrencyIT` (T-CON-1..3).
- Out of scope: reversal (LG-4), queries (LG-5), REST (LG-6), sequences/label (LG-7). Spec links: s2.1-2.7, s3 rows 1-9, s5.1-5.3, L3.

### LG-4 - Reversal service and fiscal periods (3 d)
- Prerequisites (CSV): PI-06, LG-3, PI-07, TF-1, TF-2. Contract symbols `ReverseCommand`, `ReverseResult`, `PeriodApi`, `LedgerEntryReversed`, `FiscalPeriodClosed`, `FiscalPeriodReopened`; platform `AuditLog` (`FakeAuditLog`, TF-1). Fakes delivered: none (`FakePeriodApi` is TF-2).
- Files: `internal/posting/ReversalService.java` (`reverse`, `reverseBatch`), `internal/period/PeriodService.java` (implements `PeriodApi`).
- Behaviour: s5.5 (sourceType filter, marker, `REV/` lines, period=now, legacy rejection), `reverseBatch` all-or-nothing (<= 2,000), `close` takes `FOR UPDATE`, idempotent; `reopen` requires non-blank reason, audited; events published.
- Tables: `journal_line`, `reversal_marker`, `fiscal_period`. Events: three above. Endpoints: none (LG-6).
- Acceptance: (1) `./gradlew test --tests '*ReversalServiceTest'` exits 0 (U-REV-1..4: swap, `REV/` prefix, flags copied, period = now); (2) `./gradlew integrationTest --tests '*ReversalServiceIT' --tests '*PeriodServiceIT'` exits 0 (second reversal => `LEDGER_ALREADY_REVERSED`; nothing to reverse => `nothingToReverse=true`, `transactionNo=null`; legacy line => `LEDGER_INVALID_POSTING`; `reverseBatch` with one failing command writes nothing; `close` then post into that month fails; `reopen` without reason => `VALIDATION_ERROR`); (3) `./gradlew test --tests '*LedgerReversalProperties'` exits 0 (P-5, P-6); (4) `./gradlew integrationTest --tests '*LedgerPeriodConcurrencyIT'` exits 0 (T-CON-4).
- Out of scope: REST endpoints. Spec links: s5.5, s4.3 (PeriodApi), L4.

### LG-5 - Balance and statement queries (4.5 d)
- Prerequisites (CSV): LG-3, T0-SPIKE-D, TF-1, TF-2. Contract symbols `BalanceQuery` (+ nested records, incl. `BalanceWithLegacy`), `StatementQuery`, `LedgerDirectory`, `UserSummary`. Fakes delivered: none (`FakeBalanceQuery`, `FakeStatementQuery`, `FakeLedgerDirectory` are TF-2; TF-2 keeps `FakeBalanceQuery.balancesIncludingLegacy` in sync). Estimate 4 -> 4.5 d for `balancesIncludingLegacy`.
- Files: `internal/query/BalanceQueryImpl.java`, `StatementQueryImpl.java`, `DetailedRemark.java`, `StatementFilterBuilder.java` (all `JdbcClient`, D-081); `app/src/integrationTest/java/com/softwater/ledger/PerfSeeder.java` (1M-line generator, reused by LG-14).
- Behaviour: s2.9, s2.10, s2.11, s2.17, s4.3: all `BalanceQuery` methods incl. `latestBalances` (<= 2,000 keys, one statement), `migratedBalance`, `outstandingLegacyCompat`, `outstandingLegacyCompatBatch` (<= 2,000 codes, one statement), **`balancesIncludingLegacy`** (v1 `ledger-service/src/ledger/ledger.service.ts:128-188` with `isLending=false`, `isOld=null`: balance of the newest line of the code, legacy flag of the newest line, `before` = end of `asOf` in `Asia/Colombo`, <= 2,000 codes, one statement; A-LED-14); statement with `page` 1-based, `pageSize` <= 200.
- Tables: `journal_line`, `account_balance`, `account`, `fiscal_period`. Endpoints/events: none.
- Acceptance: (1) `./gradlew test --tests '*DetailedRemarkTest' --tests '*StatementFilterBuilderTest'` exits 0 (U-REM-1..6 byte-equal truth table, U-STM-1..8); (2) `./gradlew integrationTest --tests '*BalanceQueryIT'` exits 0 (I-QRY-1..13: `outstandingLegacyCompat` includes legacy rows, order `createdAt DESC, id DESC`; `migratedBalance` order `id DESC`; `periodNet` `0.00` when none; `balances` asOf = end of day in `Asia/Colombo`; `latestBalances` at 2,000 keys and `outstandingLegacyCompatBatch` each issue exactly 1 statement; `balancesIncludingLegacy`: I-QRY-12 legacy flag from the newest line, I-QRY-13 asOf excludes later lines); (3) `./gradlew integrationTest --tests '*QueryPlanIT'` exits 0 (I-PLAN-1: `EXPLAIN (FORMAT JSON)` of every query on the 1M-line `PerfSeeder` dataset contains no node `Seq Scan` on `journal_line`).
- Tests: `DetailedRemarkTest` (U-REM-1..6), `StatementFilterBuilderTest` (U-STM-1..8), `BalanceQueryIT` (I-QRY-1..13), `QueryPlanIT` (I-PLAN-1).
- Out of scope: REST mapping (LG-6); `LedgerDirectory` implementation (billing). Spec links: s2.9-2.11, s2.17, s4.3, L5.

### LG-6 - REST controllers, problem+json, OpenAPI (3 d)
- Prerequisites (CSV): LG-4, LG-5, PI-07, PI-10, T0-SPIKE-C, TF-1. Contract symbols `Permission`, `RequiresPermission`, `RequiresRole`, `Authenticated`, `Idempotent`, `PageRequest`, `PageResponse`. Fakes delivered: none.
- Files: `internal/web/LedgerController.java`, `AgentLedgerController.java`, `FiscalPeriodController.java`, `ReversalController.java`, DTOs `StatementRowDto` (v1 property names), `PeriodDto`, `ReversalRequest`.
- Behaviour: s7 rows IT-SEC-LEDG-01..09, 15, 19..21: permissions, `@Idempotent(required=true)` on 15, 20, 21 (rule 00 s5, D-082), org-path check (403 `FORBIDDEN_ORG` from the PI-10 `TenantAccessFilter`), money strings, `page`/`pageSize`, role AGENT forced agent id; v1 `last-entry` now authenticated. `ALREADY_APPROVED` stays a ledger code (LG-8) but customers also raises it (06 s7 row 30, D-090).
- Endpoints: those rows. Events: via services. Tables: none directly.
- Acceptance: (1) `./gradlew integrationTest --tests '*LedgerApiIT'` exits 0 (`IT-SEC-LEDG-01..09,15,19,20,21`: 401 without token, 403 without permission, 2xx with it); (2) `./gradlew integrationTest --tests '*LedgerTenantApiIT'` exits 0 (`pageSize=201` => 400 `VALIDATION_ERROR`; foreign `{orgId}` => 403 `FORBIDDEN_ORG`; E2E-LEDG-04, -05); (3) `./gradlew test integrationTest --tests '*IdempotencyCoverageTest'` exits 0 for the ledger controllers (missing `Idempotency-Key` on 15/20/21 => 400 `VALIDATION_ERROR`, replay returns the first response); (4) `./gradlew test --tests '*OpenApiSnapshotTest'` exits 0 (snapshot lists the rows).
- Tests: `LedgerControllerTest`/`LedgerApiIT` (`IT-SEC-LEDG-01..09,15,19,20,21`), `OpenApiSnapshotTest` (E2E-LEDG-06 part), `LedgerTenantApiIT` (E2E-LEDG-04, -05).
- Out of scope: operator, chart and P&L endpoints (LG-8, LG-9). Spec links: s7, L6.

### LG-7 - Reference sequences and AGENT book labels (2 d)
- Prerequisites (CSV): LG-3, T0-SPIKE-D, TF-1, TF-2. Contract symbols `ReferenceSequenceApi`, `ReferenceType`, `AgentBookAccounts`. Fakes delivered: none (`FakeReferenceSequenceApi` is TF-2).
- Files: `internal/sequence/ReferenceSequenceService.java` (implements `ReferenceSequenceApi`), `ReferenceSequenceRepository.java` (`JdbcClient`, SQL of s6.2); AGENT `transactionLabel` formatting in `PostingService`.
- Behaviour: s4.5, s2.15, s2.16, s6.2; all 19 types; `nextBlock` 1..100,000; no padding for `SUBSCRIPTION_RETURN_ID`, 3 digits for `SUPPLIER_REFUND_ID`, leading-space prefix kept.
- Tables: `reference_sequence`, `org_sequence`. Endpoints/events: none.
- Acceptance: (1) `./gradlew test --tests '*ReferenceSequenceTest'` exits 0 (U-SEQ-1..5, formats equal `ReferenceType.format`); (2) `./gradlew integrationTest --tests '*ReferenceSequenceIT' --tests '*AgentBookIT'` exits 0 (T-CON-5: 64 threads x 100 `next()` => 6,400 unique contiguous codes; AGENT label `0001`; I-AGT-1..4); (3) `./gradlew test --tests '*ReferenceSequenceOwnershipTest'` exits 0 (greps `schema/billing` for `id_sequence` and fails if present).
- Out of scope: billing usage. Spec links: s4.5, s2.15-2.16, s5.7, L7.

### LG-8 - Operator (manual) entries (3 d)
- Prerequisites (CSV): PI-06, LG-3, LG-7, PI-07, T0-SPIKE-C, TF-1. Contract symbols `OperatorEntryApproved`, `ApprovedLine`, `AccountRegistryApi.find`, `PostingApi`. Fakes delivered: none. Fakes consumed (TF-1): `FakeEventPublisher` (SYNC failure injection), `FakeAuditLog`, `FakeTaskRetryHandler`.
- Files: `internal/manual/ManualEntryService.java`, `ManualEntryRepository.java` (`JdbcClient`), `OperatorEntryController.java`, DTOs `OperatorEntryDto`, `PostingLinePreview`; test double `RecordingOperatorEntryListener` in `src/test`.
- Behaviour: s5.6 and rows IT-SEC-LEDG-10..14: create (201, code `OLE-nnnn`), preview (not idempotent), list/get, approve (`@Idempotent`; `ALREADY_APPROVED`; REJECTED may later be approved); approval calls `publishLocal(OperatorEntryApproved)` then posts one command per staged pair with key `OPE:<requestId>:<pairNo>`.
- Tables: `operator_entry_request`, `operator_entry_line` (+ postings). Events: `OperatorEntryApproved` (SYNC, no outbox). Endpoints: rows 10-14.
- Acceptance: (1) `./gradlew test --tests '*ManualEntryServiceTest'` exits 0; (2) `./gradlew integrationTest --tests '*ManualEntryIT'` exits 0 (I-OPE-1..5: unknown account => 400 `CANNOT_FIND_ACCOUNT`; approve twice => 400 `ALREADY_APPROVED`; a listener exception rolls back postings AND status); (3) `./gradlew integrationTest --tests '*OperatorEntryApiIT'` exits 0 (`IT-SEC-LEDG-10..14` permissions, E2E-LEDG-07).
- Out of scope: billing's invoice-adjustment listener (spec 04 s7C). Spec links: s5.6, s4.7, L8.

### LG-9 - Chart of accounts and P&L (3 d)
- Prerequisites (CSV): LG-2, LG-5, PI-07, TF-1, TF-2. Contract symbols `ChartOfAccountQuery`, `ChartNode`, `ProfitAndLossQuery`. Fakes delivered: none (`FakeChartOfAccountQuery`, `FakeProfitAndLossQuery` are TF-2).
- Files: `internal/chart/ChartOfAccountService.java`, `internal/report/ProfitAndLossService.java`, `internal/web/ChartController.java`, `ProfitAndLossController.java`; expected fixtures `app/src/test/resources/ledger/chart-expected/chart-1.json`..`chart-5.json` (committed by this task; header comments cite the v1 sources read: `libs/common/src/constants/fixed-account-type.ts` and `ledger-service/src/chart-of-account/*`, with line numbers).
- Behaviour: s5.4 tree (types filter, order, clickable flags, lazy seeding), s2.12 P&L (non-clickable recursion, signed balances, `periodNet` over the month range), rows IT-SEC-LEDG-16..18.
- Tables: `account`, `journal_line`. Endpoints: rows 16-18.
- Acceptance: (1) `./gradlew test --tests '*ChartMatchesV1FixedAccountsTest'` exits 0 (the tree for `[1..5]` equals `chart-expected/chart-1..5.json`); LG-13 captures `golden-master/ledger/chart-*.json` later and `gm-diff` (TM-09, G-CHART cases) compares them to v2, any difference becoming a diff decision - there is no LG-9 -> LG-13 edge; (2) `./gradlew test --tests '*ProfitAndLossServiceTest'` exits 0 (`599001` and `450000` absent from P&L rows; range 2026-11..2027-01 crosses the year boundary; U-PNL-1/2); (3) `./gradlew integrationTest --tests '*ChartPnlApiIT'` exits 0 (`IT-SEC-LEDG-16..18` permissions, E2E-LEDG-01 part).
- Tests: `ChartOfAccountServiceTest` (U-CHART-1), `ChartMatchesV1FixedAccountsTest`, `ProfitAndLossServiceTest` (U-PNL-1/2), `ChartPnlApiIT`.
- Out of scope: production-cost P&L, budget, dashboard (billing). Spec links: s5.4, s2.12, L9.

### LG-10 - Unit and property tests (4 d)
- Prerequisites (CSV): PI-16, LG-3, LG-4, LG-5, TF-1. Files: test classes of s9.1 and s9.2 not already listed above (`DetailedRemarkTest`, `ReferenceFormatTest`, `LedgerInvariantsProperties` completion with seeded generators in `LedgerGenerators.java`). Fakes delivered: none.
- Behaviour: jqwik 1,000 tries per property, seed printed on failure.
- Acceptance (D-083, G.3.2): (1) `SpecCoverageTest` exits 0 (ids present as `@Tag` AND each tagged method contains an assertion call, bytecode scan); (2) `./gradlew jacocoTestCoverageVerification` exits 0 with 90 % line / 85 % branch on `ledger.internal.posting` and `ledger.internal.balance`; (3) `./gradlew pitest -Pmutation.targetClasses='com.softwater.ledger.internal.posting.*,com.softwater.ledger.internal.balance.*'` exits 0 with mutationThreshold 70; (4) `./gradlew test --tests '*LedgerInvariantsProperties'` exits 0 (P-1..P-8 with tries = 1000).
- Out of scope: IT/e2e. Spec links: s9.1-9.2.

### LG-11 - Integration and concurrency suite, ArchUnit (4 d)
- Prerequisites (CSV): LG-3, LG-4, LG-5, LG-6, LG-7, LG-8, TF-1. Files: `LedgerConcurrencyIT` (T-CON-1..5), `ReversalServiceIT`, `LedgerArchitectureTest` (`ledgerImportsOnlyPlatform`, no ledger exception classes, no `@PreAuthorize`, no journal UPDATE/DELETE), Modulith verification entry. Fakes delivered: none.
- Acceptance: (1) `for i in $(seq 20); do ./gradlew integrationTest --tests '*LedgerConcurrencyIT' --rerun-tasks || exit 1; done` exits 0 (T-CON-1..5 twenty consecutive runs); (2) `./gradlew test --tests '*LedgerArchitectureTest' --tests '*ModularityTests' --tests '*AllowedEdgesTest'` exits 0 (`AllowedEdgesTest` has ledger -> platform only).
- Out of scope: performance. Spec links: s9.3, s9.1 ArchUnit.

### LG-12 - Ledger migration mapping rules and audit queries (5 d)
- Prerequisites (CSV): LG-3, LG-7, TM-06A (the `tools/migrate` engine, CSV reader, transforms and `MappingCoversSchemaIT`; replaces the prose "X-tasks", D-085). Fakes delivered: none.
- Files: `schema/mapping/v1-to-v2.csv (ledger rows)`, `tools/migrate/audit/ledger/a_missing_pair.sql`, `b_unequal_sides.sql`, `c_is_old_counts.sql`, `d_non_numeric_txn.sql`, `e_balance_drift.sql`, `f_duplicate_txn.sql`, `g_soft_deleted.sql`; `app/src/integrationTest/.../ledger/LedgerMigrationRulesIT.java` with v1-shaped fixtures. NO `tools/migrate-ledger` and no ledger-specific tool.
- Behaviour: s10.1 steps 1-9 as rules consumed by `tools/migrate` (accounts, periods, entries/lines with `created_at` = v1 createdAt, sums-based `account_balance`, `org_sequence`, `reference_sequence`, agent book, operator entries, reconciliation figures).
- Tables touched: all ledger tables (written by the tool as `softwater_owner`, `app.scope='ALL'`, compat `ACCEPT_AND_LOG`).
- Acceptance: (1) `./gradlew integrationTest --tests '*LedgerMigrationRulesIT'` exits 0 (I-MIG-1..6: unbalanced pairs and zero-amount rows migrated/flagged and listed, `isOld`, non-numeric txn id, drift reported not copied, rerun creates no duplicate `legacy_ledger_id`, agent book; sums per org/account/period equal v1 to the cent on the fixture); (2) `./gradlew integrationTest --tests '*MappingCoversSchemaIT'` exits 0 for the ledger rows (every v2 ledger table and column is named in the mapping files; D-073); (3) `bash tools/validate-mapping.sh` exits 0.
- Out of scope: the tool engine, CLI, reconciliation framework (spec 07). Spec links: s10.1, A-LED-01/03/04/08.

### LG-13 - Golden-master capture for ledger (4 d)
- Preconditions: **tier 2** until `docs/inputs/EXT-1.md` exists (anonymised v1 MySQL snapshot, D-092, A-EXT-01). Prerequisites (CSV): TM-05, TM-09, TM-03, TM-04 (golden-master README schema and capture harness). Fakes delivered: none.
- Files: `golden-master/ledger/*.json` per case of s10.2, instrumented v1 harness under `golden-master/harness/ledger/` (copy of the v1 repo wrapper; the v1 repo is never modified), registry entries and pre-approved decisions in `golden-master/decisions/diff-decisions.yml` (seeds of `## Deviations`).
- Behaviour: capture G-LEDGER-DUMP, G-BAL, G-STM, G-PNL, G-CHART, G-REPLAY, G-REV, G-SEQ, GM-S05, GM-S23.
- Acceptance: (1) `node golden-master/tools/validate-scenarios.js` exits 0 for the ledger case files (each validates against the `golden-master/README.md` schema); (2) `node tools/check-diff-decisions.js --spec 02` exits 0 (every `D-L` id has a registry entry; D-L2 and D-L5 are pre-approved entries); (3) `./gradlew integrationTest --tests '*GoldenMasterLedgerIT'` exits 0 (replay comparisons; skipped only when the fixtures are absent, in which case the task stays tier 2).
- Out of scope: v1 repo changes. Spec links: s10.2.

### LG-14 - Performance, observability, nightly drift job, e2e suite (4 d)
- Prerequisites (CSV): LG-6, LG-9, LG-11, PI-07, TF-1, TM-01 (owner of `check-perf-baseline.sh`). Files: `LedgerPerfIT` (PF-1..6, reuses `PerfSeeder` of LG-5), `app/src/perfTest/k6/ledger-*.js`, `internal/ops/BalanceDriftJob.java`, `specs/perf-baseline-ledger.json` (first accepted run, committed alone), e2e classes `LedgerE2E` (E2E-LEDG-01..08). Fakes delivered: none.
- Behaviour: s9.4, s9.5, L11, L12: gauges `ledger.balance.drift.rows` (Prometheus `ledger_balance_drift_rows`), `ledger.unbalanced.entries` (0 after e2e), spans on post/reverse/close, audit rows for reverse/close/reopen/approve.
- Acceptance (D-083, G.3.2): (1) `bash tools/ci/check-perf-baseline.sh ledger` exits 0: for each of PF-1..PF-6 the p95 measured by `LedgerPerfIT` is at most the target of the PF table in s9.4 AND at most 120 % of the value in `specs/perf-baseline-ledger.json` (script exit 3 when the file is absent: the first accepted run is committed alone as commit "perf-baseline-ledger", gate HG-1); (2) `./gradlew e2eTest --tests '*LedgerE2E'` exits 0 (E2E-LEDG-01..08); (3) `./gradlew integrationTest --tests '*BalanceDriftJobIT'` exits 0 and the test asserts gauge `ledger_balance_drift_rows` = 0 after a seeded run; (4) `test -f docs/signoff/HG-1.md` (human gate HG-1, approver tech lead: the stored baseline is representative of the CI runner; without it the task is machine-done and dependents start).
- Tests: `LedgerPerfIT`, `LedgerE2E`, `BalanceDriftJobIT`. Out of scope: billing 50,000-bill SLO test (spec 04). Spec links: s9.4-9.5, s11, L11-L12.

## Reconciliation log

Finding / patch item -> status -> location.

| Finding / item | Status | Location |
|---|---|---|
| V-001 / P02-1 (contracts-only API; semantic additions) | APPLIED | s4 (all Java blocks deleted; s4.1-4.3, s2.17) |
| V-001 / P02-2 (`source_type`, `source_ref`, `compat_unbalanced`; reversal by sourceType) | APPLIED | `schema/ledger/V1__ledger_core.sql`; s5.5 |
| V-018 / P02-3 (AGENT zero amounts; tests U-POST-AGT-ZERO, I-AGT-4) | APPLIED | s5.2, s5.7, `V1` check constraint, s9.1, s9.3 |
| V-033 / P02-4 (compat switch, metric, gate, I-POST-COMPAT-1..2) | APPLIED | s5.2, `V3`, s9.3, s11, Deviations D-L8, A-LED-01 |
| V-005, V-006, V-009 / P02-5 (billing-only registry callers, no OrgCreated listener, lazy seed, ArchUnit, LG-2) | APPLIED | s4.4, s4.7, s9.1, s11, Deviations, LG-2 |
| V-007, V-010 / P02-6 (plain-integer files, platform RLS, grant_app, revokes, OQ-6) | APPLIED | s6, `schema/ledger/V1..V4` |
| V-011 / P02-7 (`amount()`, `requireOrg`, `EventPublisher`, retry, zone) | PARTIAL | applied throughout; REST retry for operator approval stays PROVISIONAL until spike S0-10 (s5.1, A-GLB-03) |
| V-013 / P02-8 (`page`/`pageSize`, `{count,data}`) | APPLIED | s4.3, s7 |
| V-014 / P02-9 (`BusinessException` mapping, v1 statuses 400) | APPLIED | s4.2 table, s7 |
| V-016 / P02-10 (`@Idempotent` on reversals, operator create/approve, period close/reopen) | APPLIED | s7 Idempotent column |
| V-012 / P02-11 (money strings normative; OQ-3 deleted) | APPLIED | s7 common rules, Assumptions |
| V-017, V-038 / P02-12 (`@RequiresPermission`, `IT-SEC-LEDG-nn`) | APPLIED | s7, L6 |
| V-022, V-050 / P02-13 (single rule, `tools/migrate`, audit SQL files) | PARTIAL | s10 rewritten; the audit SQL and `ledger.yml` files are defined as LG-12 deliverables and not created in this patch |
| V-026 / P02-14 (sole sequence owner, 19 types, no billing table) | APPLIED | s4.5, LG-7 acceptance (4) |
| V-029 / P02-15 (v1-compat queries; GM-S23, GM-S05; `id DESC`) | APPLIED | s2.17, s4.3, s10.2, I-QRY-7..10, A-LED-10 |
| V-043 / P02-16 (trigger citations 33-52, 53-63, 65-76) | APPLIED | s3 rows 1-5 (row 6 retains the verifier's cite, flagged for re-check) |
| V-040 / P02-17 (total 49 days) | APPLIED | s12 |
| V-031 / P02-18 (LG-1 prerequisites; no OrgCreated in L2; L8 uses contract event) | APPLIED | s8, s12 |
| V-035 / P02-19 (E2E-LEDG-07, -08) | APPLIED | s9.5 |
| V-024 / P02-20 (E-1..E-6 -> E2E-LEDG-01..06) | APPLIED | s9.5 |
| P02-21 (Assumptions A-LED-01..03, A-GLB-01) | APPLIED | `## Assumptions and unknowns` |
| V-030, V-008 (Boot 4 provisional markers) | APPLIED | s5.1, s9, A-GLB-03 |
| V-025 (D-046 removed endpoints), V-041 (Redis) | NOT-APPLICABLE | no such text in 02 except "Redis container" in old E2E, removed in s9.5 |
| V-023, V-049 (Gradle/CI ownership) | NOT-APPLICABLE | owned by spec 01 |

### Round 3 (2026-11-16; 06-resolutions.md G.7.2 and findings naming 02)

| Finding / item | Status | Location |
|---|---|---|
| G.7.2-1 / R2B-005 (JdbcClient, no jOOQ / Spring Data JDBC, D-081) | APPLIED | s5.1, L3, L5, LG-2/3/5/7/8 files, LG-3 acceptance (4), s11 |
| G.7.2-1 / R2A-013, R2B-015 (fakes moved to TF-2; one package, D-079) | APPLIED | s4.6, L3, L5, s12 "Fakes" paragraph; every LG card says "Fakes delivered: none" |
| G.7.2-2 / R2A-012 (`latestBalances` <= 2,000, D-085) | APPLIED | s2.17, s4.3, I-QRY-10, LG-5 |
| G.7.2-2 / D-078 (`balancesIncludingLegacy`, I-QRY-12/13, LG-5 4.5 d) | APPLIED | s2.17 (v1 `ledger.service.ts:128-188` verified), s4.3, s9.3, LG-5, A-LED-14 |
| G.7.2-3 (TF-2 card, LG-2 needs TF-2) | APPLIED | s12 TF-2, LG-2 |
| G.7.2-4 / R2B-003, R2A-009 (prerequisites = CSV; LG-12 -> TM-06A) | APPLIED | s8 preamble, every s12 card; no differences from `specs/task-dag.csv` |
| G.7.2-5 / R2B-009 (LG-9, LG-10, LG-14 acceptance per G.3.2; HG-1) | APPLIED | s12 LG-9, LG-10, LG-14; s9.4 baseline JSON |
| LG-9 vs LG-13 golden-master dependency | APPLIED | LG-9 `chart-expected` fixtures, s10.2 G-CHART, no LG-9 -> LG-13 edge |
| D-083 (non-mechanical acceptance items rewritten) | APPLIED | all s12 cards, s11 |
| G.7.2-6 / R2B-014 (critical path, total 52.5) | APPLIED | s12 header (TF-2 -> LG-2 -> LG-3 -> LG-5 -> LG-6 -> LG-11 -> LG-14 = 26.5 d; LG-14 earliest day 33.5) |
| G.7.2-7 / R2A-007 (idempotency per 00 s5; D-L registry seeds, D-084) | PARTIAL | LG-6, s11, Deviations registry table; GM-D decision ids do not exist yet (filled by TM-09/LG-13) |
| G.7.2-8 (`ALREADY_APPROVED` also raised by customers) | APPLIED | s7 common rules, LG-6 |
| D-092 (EXT-1 gates LG-13 to tier 2) | APPLIED | LG-13 Preconditions |
| R2B-005-adjacent: `PerfSeeder` for I-PLAN-1 (2b LG-5 note) | APPLIED | s9.4, LG-5, LG-14 |
| R2A-004 (`schema-check` rule 4, D-077) | NOT-APPLICABLE | no ledger SQL change; V1/V2 end with `grant_app`, V3/V4 create no tables |
| SQL changes in `schema/ledger` | NOT-APPLICABLE | none; `validate-schema.sh` not required |

## Requests to architect

Round 3 (answered in round 4: R-02-8 by D-095, R-02-9 by D-096; kinds and the `observable: false` default by D-097): R-02-8 - D-084 kinds allow only intentional|quirk-kept|not-observable; the architecture deviations D-L1, D-L10..D-L12 are seeded as `not-observable`: confirm or exempt them from the registry. R-02-9 - registry `decisions` need GM-D ids that do not exist yet; confirm that `check-diff-decisions.js` tolerates empty lists until LG-13/TM-09 record them.

Earlier requests: none open; see `06-resolutions.md` (R-02-1 -> D-060, R-02-2 -> D-059, R-02-3/4 -> D-061, R-02-5 -> D-062, R-02-6 -> D-058, R-02-7 -> D-057).


Follow-up resolutions (06-resolutions.md s3.2) applied: journal_line.is_connection (D-056), PostingLine.reverse/asReversal (D-055), outstandingLegacyCompatBatch (D-054), 19 ReferenceType members (D-049), ApprovedLine final (D-057), testFixtures fakes incl. FakeLedgerDirectory (D-061), A-LED-11 closed (D-059/D-060), Requests to architect emptied. Reconciliation-log rows above for P02-5/P02-14/P02-6 now read 19 types and FakeLedgerDirectory.
