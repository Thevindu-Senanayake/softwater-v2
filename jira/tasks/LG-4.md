---
id: LG-4
summary: ReversalService (reverse, reverseBatch) and PeriodService fiscal close/reopen
epic: SW-4
module: ledger
tier: 2
sprint: S9
due: 2027-01-15
estimate_days: 3
depends_on: [LG-3, PI-06, PI-07, TF-1, TF-2]
blocks: [BILL-27A, LG-10, LG-11, LG-6]
labels: [v2-rewrite, ledger, reversal, periods]
spec: specs/02-ledger.md
spec_sections: ["2.8", "4.2", "4.3", "5.5", "8 L4", "12 LG-4"]
contracts: [com.softwater.ledger.api.ReverseCommand, com.softwater.ledger.api.ReverseResult, com.softwater.ledger.api.PeriodApi, com.softwater.ledger.api.PostingApi, com.softwater.ledger.api.event.LedgerEntryReversed, com.softwater.ledger.api.event.FiscalPeriodClosed, com.softwater.ledger.api.event.FiscalPeriodReopened, com.softwater.platform.api.audit.AuditLog, com.softwater.platform.api.event.EventPublisher]
schema_files: [schema/ledger/V1__ledger_core.sql]
subtasks:
  - { id: LG-4.1, summary: "ReversalService reverse/reverseBatch with marker, REV/ lines, audit and tests", estimate_days: 1.5 }
  - { id: LG-4.2, summary: "PeriodService state/close/reopen/list with events, audit, properties and concurrency IT", estimate_days: 1.5 }
---

## Goal

References can be reversed exactly once (`PostingApi.reverse` and `reverseBatch`, period = now, `REV/` lines, `reversal_marker`), and fiscal periods can be closed and reopened (`PeriodApi`) so that no posting slips into a closed month. Both publish their events and write audit rows.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 6 (event delivery), s5 (errors)
- `specs/00-DECISIONS.md` D-020, D-087 (second reversal rejected), D-025
- `specs/02-ledger.md` s2 item 8, s4.1 (`ReverseCommand`, `ReverseResult`), s4.2 (reverse rules, errors), s4.3 (`PeriodApi`), s4.7, s5.3 (lock order, close vs post), s5.5 steps 1-4, s8 L4, s9.1 U-REV-1..4, s9.2 P-5/P-6, s9.3 I-REV-1..5, I-PER-1, T-CON-4, s12 card LG-4, Deviations D-L3, D-L9, Assumption A-LED-12
- `specs/06-contracts.md` s5 (event rows), s7 (errors)
- `contracts/src/main/java/com/softwater/ledger/api/ReverseCommand.java`, `ReverseResult.java`, `PeriodApi.java`, `PostingApi.java`
- `contracts/src/main/java/com/softwater/ledger/api/event/LedgerEntryReversed.java`, `FiscalPeriodClosed.java`, `FiscalPeriodReopened.java`
- `contracts/src/main/java/com/softwater/platform/api/audit/AuditLog.java`
- `schema/ledger/V1__ledger_core.sql` (`reversal_marker`, `fiscal_period`, `journal_line`)
- `$V1_REPO/src/ledger-service/src/ledger/ledger.service.ts` (`reverseByRefIdPrivate`, lines 430-505)

## Preconditions

- LG-3 DONE: `./gradlew integrationTest --tests '*PostingServiceIT' --tests '*LedgerConcurrencyIT'` exits 0.
- PI-07 DONE (`AuditLogImpl`): `./gradlew integrationTest --tests '*AuditIT'` exits 0.
- TF-1, TF-2 DONE: `./gradlew test --tests '*FakeConformanceTest'` exits 0.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-06` provides the real `EventPublisher` and outbox used by integration tests.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/main/java/com/softwater/ledger/internal/posting/ReversalService.java` | create | `reverse`, `reverseBatch` |
| `app/src/main/java/com/softwater/ledger/internal/posting/PostingService.java` | modify | delegate `PostingApi.reverse/reverseBatch` to `ReversalService` |
| `app/src/main/java/com/softwater/ledger/internal/period/PeriodService.java` | create | implements `PeriodApi` |
| `app/src/test/java/com/softwater/ledger/` | create | `ReversalServiceTest`, `LedgerReversalProperties` |
| `app/src/integrationTest/java/com/softwater/ledger/{ReversalServiceIT,PeriodServiceIT,LedgerPeriodConcurrencyIT}.java` | create | integration tests |

## Behaviour

1. `reverse`: under the s5.3 lock order, select lines of `journal_line` joined to `journal_entry` with `org_id`, `book`, `reference_id`, `is_reverse=false`, `is_legacy=false` and, when `sourceType` is non-null, `journal_entry.source_type = sourceType`; grouped by `(entry_id, pair_no)`, ordered by `id`.
2. No line found => `ReverseResult(lineIds=[], transactionNo=null, nothingToReverse=true)`, no error. Any `is_legacy` line with that reference => `LEDGER_INVALID_POSTING` (D-L9).
3. `INSERT INTO reversal_marker(org_id, book, reference_id, reversing_entry_id)`; PK conflict => `LEDGER_ALREADY_REVERSED` (409, D-L3).
4. One command: per source pair two lines with debit/credit swapped, account, lending, name, flags and customerName copied, `referenceId = 'REV/' + original`, `remark = command.remark`, `sourceTransactionNo` = original transaction label, `is_reverse=true`, period = now, operator flag copied, one generated `txnGroupKey`; posted through the s5.2 path with the command's `idempotencyKey`; `source_type`/`source_ref` copied from the original entry.
5. `EventPublisher.publish(LedgerEntryReversed)` and `AuditLog.record("LEDGER_REVERSE", ...)` per reference.
6. `reverseBatch`: same per command in input order, one transaction, all-or-nothing, at most 2,000 commands (else `LEDGER_INVALID_POSTING`).
7. `PeriodApi.state` creates the row OPEN if absent; `close` takes `FOR UPDATE`, is idempotent, publishes `FiscalPeriodClosed` and records audit action `LEDGER_PERIOD_CLOSE`; `reopen` requires a non-blank reason (else `VALIDATION_ERROR` 400), publishes `FiscalPeriodReopened` and records audit action `LEDGER_PERIOD_REOPEN` with the reason; `list(orgId, year)` returns the year's rows.
8. After `close` commits, any posting with a line in that month fails with `LEDGER_PERIOD_CLOSED` (FOR SHARE vs FOR UPDATE).

## Interfaces

- `PostingApi.reverse`, `reverseBatch`; `PeriodApi.state`, `close`, `reopen`, `list` (paths in Read first).
- Events `LedgerEntryReversed`, `FiscalPeriodClosed`, `FiscalPeriodReopened` (ASYNC, outbox).
- Tables `journal_line`, `journal_entry`, `reversal_marker`, `fiscal_period`. No endpoint (LG-6).

## Acceptance criteria

- [ ] `./gradlew test --tests '*ReversalServiceTest'` exits 0 (U-REV-1..4: swap, `REV/` prefix, flags copied, period = now).
- [ ] `./gradlew integrationTest --tests '*ReversalServiceIT' --tests '*PeriodServiceIT'` exits 0 (second reversal => `LEDGER_ALREADY_REVERSED`; nothing to reverse => `nothingToReverse=true`, `transactionNo=null`; legacy line => `LEDGER_INVALID_POSTING`; `reverseBatch` with one failing command writes nothing; `close` then post into that month fails; `reopen` without reason => `VALIDATION_ERROR`).
- [ ] `./gradlew test --tests '*LedgerReversalProperties'` exits 0 (P-5, P-6).
- [ ] `./gradlew integrationTest --tests '*LedgerPeriodConcurrencyIT'` exits 0 (T-CON-4).

## Tests to write

- `ReversalServiceTest` (unit, `FakeEventPublisher`, `FakeAuditLog`, `MutableBusinessClock`): U-REV-1..4 incl. `sourceType` filter.
- `ReversalServiceIT`: I-REV-1..3 (multi-pair, nothing to reverse, double reverse 409, legacy rejection), I-REV-4 (`reverseBatch` all-or-nothing), I-REV-5 (`sourceType` restriction).
- `PeriodServiceIT`: I-PER-1 (lazily created periods OPEN; close/reopen audit rows and events).
- `LedgerReversalProperties` (jqwik 1,000 tries): P-5 closed period, P-6 reversal neutrality.
- `LedgerPeriodConcurrencyIT`: T-CON-4 close vs post, no deadlock, no line in P after close commits.

## Out of scope

- REST endpoints for reversal and periods (LG-6).
- Operator-entry approval (LG-8); billing reversal flows (spec 04).

## Assumptions and open questions

- A-LED-12 (02): reopen needs a mandatory reason; blank => 400 `VALIDATION_ERROR`. STOP-AND-ASK: no.
- OQ-2 (this brief): 02 does not say which bean exposes `PostingApi.reverse/reverseBatch` (LG-3 card: `PostingService` implements `post/postBatch`). Default: `PostingService` stays the single `PostingApi` bean and delegates to `ReversalService`. STOP-AND-ASK: no.
- Resolved (D-098): 02 names the audit action only for reversal (`LEDGER_REVERSE`); close and reopen use `LEDGER_PERIOD_CLOSE` and `LEDGER_PERIOD_REOPEN` (same pattern; `AuditLog.record` takes the action as a string). STOP-AND-ASK: no.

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
| LG-4.1 | ReversalService reverse/reverseBatch with marker, REV/ lines, audit and tests | 1.5 d | `./gradlew test --tests '*ReversalServiceTest'` and `./gradlew integrationTest --tests '*ReversalServiceIT'` exit 0 |
| LG-4.2 | PeriodService state/close/reopen/list with events, audit, properties and concurrency IT | 1.5 d | `./gradlew integrationTest --tests '*PeriodServiceIT' --tests '*LedgerPeriodConcurrencyIT'` and `./gradlew test --tests '*LedgerReversalProperties'` exit 0 |

Sum of subtask estimates = 3 d.
