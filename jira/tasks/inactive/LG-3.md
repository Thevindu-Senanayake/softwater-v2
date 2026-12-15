---
id: LG-3
summary: Posting core: PostingService post/postBatch with lock order, idempotency, sequences, outbox
epic: SW-4
module: ledger
tier: 1
sprint: S6
due: 2026-12-23
estimate_days: 5
depends_on: [LG-2, PI-06, T0-SPIKE-D, TF-1, TF-2]
blocks: [LG-10, LG-11, LG-12, LG-4, LG-5, LG-7, LG-8]
labels: [v2-rewrite, ledger, posting]
spec: specs/02-ledger.md
spec_sections: ["2.1-2.7", "3 rows 1-9", "4.1", "4.2", "5.1", "5.2", "5.3", "5.7", "8 L3", "12 LG-3"]
contracts: [com.softwater.ledger.api.PostingApi, com.softwater.ledger.api.PostingCommand, com.softwater.ledger.api.PostingPair, com.softwater.ledger.api.PostingLine, com.softwater.ledger.api.PostedEntry, com.softwater.ledger.api.event.LedgerEntryPosted, com.softwater.ledger.api.event.LedgerBatchPosted, com.softwater.platform.api.event.EventPublisher, com.softwater.platform.api.time.BusinessClock, com.softwater.platform.api.time.FinancialPeriods, com.softwater.platform.api.error.BusinessException, com.softwater.platform.api.error.ErrorCode, com.softwater.platform.api.money.Money]
schema_files: [schema/ledger/V1__ledger_core.sql, schema/ledger/V3__ledger_integrity.sql]
subtasks:
  - { id: LG-3.1, summary: "Input validation, normalize, PayloadHasher, PeriodGuard, compat property, unit tests", estimate_days: 1 }
  - { id: LG-3.2, summary: "Lock-ordered steps 2-7: idempotency pre-read, accounts, periods, balance rows, sequence lock", estimate_days: 1.5 }
  - { id: LG-3.3, summary: "Steps 8-14: running balances, txn numbers, inserts, balance update, events, metrics; PostingServiceIT", estimate_days: 1.5 }
  - { id: LG-3.4, summary: "LedgerConcurrencyIT, LedgerInvariantsProperties and architecture rules", estimate_days: 1 }
---

## Goal

`PostingService` implements `PostingApi.post` and `postBatch` exactly as the 14-step algorithm of 02 s5.2: all-or-nothing, idempotent by business key, deadlock-free lock order, gapless per-org transaction numbers from `org_sequence`, running balances under `FOR UPDATE`, outbox events in the same transaction. This replaces the racy v1 `ledger_trigger`.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rules 4-6, s5 (Money, time, errors)
- `specs/00-DECISIONS.md` D-001, D-020, D-021, D-024, D-025, D-026, D-033, D-055, D-056, D-062, D-081, D-085
- `specs/02-ledger.md` s2 items 1-7, s3 rows 1-9, s4.1, s4.2 (limits and error table), s4.7 (events), s5.1, s5.2 (steps 1-14 and compat switch), s5.3, s5.7, s8 L3, s9.1 (U-POST, U-HASH, U-PER, U-BAL), s9.2 (P-1..P-8), s9.3 (I-POST, T-CON-1..4, Outbox), s12 card LG-3, Assumptions A-LED-01, A-LED-02, A-LED-04, A-GLB-03
- `specs/06-contracts.md` s5 (event rows `LedgerEntryPosted`, `LedgerBatchPosted`), s7 (error catalogue), s8 (runAs)
- `contracts/src/main/java/com/softwater/ledger/api/PostingApi.java`, `PostingCommand.java`, `PostingPair.java`, `PostingLine.java`, `PostedEntry.java`, `AccountRef.java`
- `contracts/src/main/java/com/softwater/ledger/api/event/LedgerEntryPosted.java`, `LedgerBatchPosted.java`
- `contracts/src/main/java/com/softwater/platform/api/event/EventPublisher.java`, `contracts/src/main/java/com/softwater/platform/api/time/BusinessClock.java`, `contracts/src/main/java/com/softwater/platform/api/time/FinancialPeriods.java`
- `schema/ledger/V1__ledger_core.sql`, `schema/ledger/V3__ledger_integrity.sql`
- `$V1_REPO/src/ledger-service/src/ledger/ledger.repo.ts` (`saveAll`, lines 94-160)
- `$V1_REPO/src/ledger-service/src/common/sql/migrations/trigger.migration.ts` (lines 33-108)
- `docs/boot4-spike.md` row S0-17 (`JdbcClientSpikeIT`)

## Preconditions

- LG-2 DONE: `./gradlew integrationTest --tests '*AccountRegistryServiceIT'` exits 0.
- T0-SPIKE-D DONE (row S0-17 PASS in `docs/boot4-spike.md`).
- TF-1, TF-2 DONE: `./gradlew test --tests '*FakeConformanceTest'` exits 0.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-06` provides the real `EventPublisher` and outbox used by integration tests.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/main/java/com/softwater/ledger/internal/posting/{PostingService,LockOrder,PayloadHasher,PeriodGuard,SequenceAllocator,LedgerCompatProperties}.java` | create | posting core; `LedgerCompatProperties` binds `softwater.ledger.compat.unbalanced-pairs` |
| `app/src/main/java/com/softwater/ledger/internal/balance/BalanceStore.java` | create | balance rows, `FOR UPDATE`, batched update |
| `app/src/main/java/com/softwater/ledger/internal/posting/` (repository classes) | create | `JdbcClient` SQL text blocks, `batchUpdate` |
| `app/src/test/java/com/softwater/ledger/` | create | `PostingServiceTest`, `PayloadHasherTest`, `PeriodRuleTest`, `BalanceMathTest`, `LedgerInvariantsProperties` |
| `app/src/test/java/com/softwater/ledger/LedgerArchitectureTest.java` | modify (created by LG-2) | add the rules of acceptance item 4 |
| `app/src/integrationTest/java/com/softwater/ledger/{PostingServiceIT,LedgerConcurrencyIT}.java` | create | integration and concurrency tests |

## Behaviour

1. Validation without DB: per command 1..500 pairs, `idempotencyKey` non-blank <= 128, `referenceId` non-blank, amounts `signum() >= 0`, scale <= 2, per line exactly one of debit/credit positive or both zero, remark <= 500; per batch <= 2,000 commands and <= 10,000 pairs. Violations => `BusinessException(LEDGER_INVALID_POSTING)` (422).
2. GENERAL: an all-zero pair is dropped; a command left without pairs returns `PostedEntry.empty()` and writes nothing. AGENT: zero pairs and zero lines are stored (D-024).
3. Compat `REJECT` (default): debits != credits in a pair => `LEDGER_UNBALANCED` (422); GENERAL pair with exactly one zero line => `LEDGER_INVALID_POSTING`. `ACCEPT_AND_LOG`: both accepted, zero lines of a GENERAL pair omitted, entry stored with `compat_unbalanced = true`, WARN log without PII, counter `ledger.compat.unbalanced.accepted` + 1.
4. Normalize: period rule of s2.6 (supplied `periodYear/periodMonth` used only when all four values of the pair are set, else `BusinessClock.now()` in `BusinessClock.zone()` via `FinancialPeriods.calendarPeriod`); `fixed = FixedAccount.isFixedCode(code)`; `AccountType` from the registry, fallback `ref.type()` (D-L5).
5. Idempotency: `payload_hash = hex(SHA-256(canonicalJson(orgId, book, txnGroupKey, sourceType, sourceRef, pairs)))`, sorted keys, amounts as scale-2 strings, strings trimmed, excluding `createdBy` and `idempotencyKey`. Existing key with equal hash => `replayed=true` with stored line ids; different hash => `LEDGER_IDEMPOTENCY_CONFLICT` (409) for the whole batch. Re-checked under the `org_sequence` lock (step 7).
6. Lock order (`LockOrder`): `fiscal_period` FOR SHARE (sorted year, month) -> `account` inserts (sorted code; Caffeine cache key `(org,book,code)` 10 min) -> `account_balance` inserts/locks sorted `account_id, is_lending` (AGENT key `(account_id,false,false)`) -> `org_sequence` FOR UPDATE -> `ledger_transaction`/`journal_entry` inserts. Any CLOSED period => `LEDGER_PERIOD_CLOSED` (409), nothing written.
7. Transaction numbers: reuse `ledger_transaction` of an existing `txnGroupKey`; others from one `UPDATE org_sequence SET last_txn_no = last_txn_no + :n ... RETURNING last_txn_no`, assigned in input order (02 s6.2). `journal_entry` inserted with `transaction_id`, `source_type`, `source_ref`; no row returned => `UNEXPECTED_ERROR`.
8. Lines: multi-row insert per chunk of <= 1,000 pairs, never splitting a pair; `balance_after = running[key] += debit - credit`; `journal_line.is_connection := line.account().connection()`; `is_reverse` from `PostingLine.reverse`.
9. One batched `UPDATE account_balance SET balance, latest_line_id, version=version+1, updated_at=now()` per distinct key.
10. `EventPublisher.publish(LedgerEntryPosted)` once per `post`, one `LedgerBatchPosted` per `postBatch`, same transaction. Both methods join the caller transaction (`REQUIRED`); READ COMMITTED; no internal retry.
11. Metrics `ledger.post.duration`, `ledger.post.lines`, `ledger.lock.wait`, `ledger.compat.unbalanced.accepted`.

## Interfaces

- `PostingApi.post`, `PostingApi.postBatch` (`contracts/src/main/java/com/softwater/ledger/api/PostingApi.java`); `reverse`/`reverseBatch` are LG-4.
- Events `LedgerEntryPosted`, `LedgerBatchPosted` (ASYNC, outbox) - `contracts/src/main/java/com/softwater/ledger/api/event/`.
- Tables `account`, `fiscal_period`, `account_balance`, `org_sequence`, `ledger_transaction`, `journal_entry`, `journal_line` (`schema/ledger/V1__ledger_core.sql`). No endpoint.

## Acceptance criteria

- [ ] `./gradlew test --tests '*PostingServiceTest' --tests '*PayloadHasherTest' --tests '*PeriodRuleTest' --tests '*BalanceMathTest'` exits 0.
- [ ] `./gradlew integrationTest --tests '*PostingServiceIT'` exits 0 (atomic entry+lines+balances+outbox; replay `replayed=true`; conflict `LEDGER_IDEMPOTENCY_CONFLICT`; closed period `LEDGER_PERIOD_CLOSED` with nothing written; GENERAL all-zero pair => `PostedEntry.empty()`, AGENT zero pair stored; `REJECT` => `LEDGER_UNBALANCED`/`LEDGER_INVALID_POSTING`; `ACCEPT_AND_LOG` stores a flagged entry and increments the counter; `journal_entry.transaction_id` set at insert).
- [ ] `./gradlew integrationTest --tests '*LedgerConcurrencyIT'` exits 0 (T-CON-1..3, retry disabled, 0 exceptions; T-CON-4 is LG-4's).
- [ ] `./gradlew test --tests '*LedgerArchitectureTest'` exits 0 (no UPDATE/DELETE SQL on journal tables in main code, no jOOQ import, no JPA import in `ledger.internal`).

## Tests to write

- `PostingServiceTest` (unit, `FakeEventPublisher`, `MutableBusinessClock`, `FakeTenantContext`): U-POST-1..7, U-POST-AGT-ZERO, U-POST-REVLINE, U-POST-CONN-FLAG.
- `PayloadHasherTest` U-HASH-1; `PeriodRuleTest` U-PER-1..3 (incl. 2026-12-31T20:00Z = 2027-01 in `Asia/Colombo`); `BalanceMathTest` U-BAL-1/2.
- `LedgerInvariantsProperties` (jqwik, seeded): P-1..P-8 (see open question OQ-1).
- `PostingServiceIT`: I-POST-1..5, I-POST-COMPAT-1/2, I-POST-REVLINE-2, Outbox (rolled-back post leaves no outbox row).
- `LedgerConcurrencyIT`: T-CON-1 (64 threads x 50 posts, `txn_no` = {1..3200}, < 60 s), T-CON-2 (opposite orders, 10,000 iterations), T-CON-3 (32 duplicates => 1 entry, 31 `replayed=true`); T-CON-4 is LG-4's.

## Out of scope

- Reversal and fiscal-period close/reopen (LG-4); queries (LG-5); REST (LG-6); reference sequences and the AGENT `transactionLabel` format (LG-7).
- `FakePostingApi` (TF-2).

## Assumptions and open questions

- OQ-1 (this brief, prerequisite gap): P-5, P-6 and T-CON-4 need `PeriodApi.close/reopen` and `reverse`, which LG-4 delivers after this task (LG-4 owns `LedgerReversalProperties` P-5/P-6 and `LedgerPeriodConcurrencyIT` T-CON-4). Resolved (D-098): LG-3 implements P-1..P-4, P-7, P-8 and T-CON-1..3, and drives closed periods in `PostingServiceIT` by inserting a `fiscal_period` row with `status='CLOSED'` via raw SQL; P-5, P-6 and T-CON-4 are LG-4's. STOP-AND-ASK: no.
- Resolved (D-098): the real `EventPublisher` (PI-06) and `TenantContextImpl` (PI-04) are ancestors of LG-3 (`specs/task-dag.csv`). STOP-AND-ASK: no.
- OQ-3 (this brief): repository class names are not fixed by 02. Default: classes in `ledger.internal.posting` ending in `Repository`, one per table group. STOP-AND-ASK: no.
- A-LED-01, A-LED-04 (02): default `REJECT`; compat omits zero lines. STOP-AND-ASK: no. A-LED-02: explicit `txnGroupKey`, no 5-minute window. STOP-AND-ASK: no.
- A-GLB-03 (02): `JdbcClient` batch/locking under RLS PROVISIONAL until S0-17 PASS. STOP-AND-ASK: yes.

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
| LG-3.1 | Input validation, normalize, PayloadHasher, PeriodGuard, compat property, unit tests | 1 d | `./gradlew test --tests '*PayloadHasherTest' --tests '*PeriodRuleTest' --tests '*BalanceMathTest'` exits 0 |
| LG-3.2 | Lock-ordered steps 2-7: idempotency pre-read, accounts, periods, balance rows, sequence lock | 1.5 d | `./gradlew integrationTest --tests '*PostingServiceIT'` exits 0 for I-POST-4, I-POST-5 and the closed-period case |
| LG-3.3 | Steps 8-14: running balances, txn numbers, inserts, balance update, events, metrics; PostingServiceIT | 1.5 d | `./gradlew test --tests '*PostingServiceTest'` and `./gradlew integrationTest --tests '*PostingServiceIT'` exit 0 |
| LG-3.4 | LedgerConcurrencyIT, LedgerInvariantsProperties and architecture rules | 1 d | `./gradlew integrationTest --tests '*LedgerConcurrencyIT'` and `./gradlew test --tests '*LedgerArchitectureTest' --tests '*LedgerInvariantsProperties'` exit 0 |

Sum of subtask estimates = 5 d.
