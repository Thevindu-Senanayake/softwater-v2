---
id: TF-2
summary: Ledger contract fakes (9) in testFixtures with the FakePostingApi test
epic: SW-4
module: testing
tier: 1
sprint: S4
due: 2026-12-11
estimate_days: 3
depends_on: [TF-1]
blocks: [BILL-07, BILL-08, BILL-11, BILL-12, BILL-14, BILL-15, BILL-16, BILL-17, BILL-18, BILL-19, BILL-20, BILL-21, BILL-22, BILL-23, BILL-24, BILL-25, BILL-26, BILL-31, INV-4, INV-5, INV-6, LG-2, LG-3, LG-4, LG-5, LG-7, LG-9]
labels: [v2-rewrite, ledger, testing, fakes]
spec: specs/02-ledger.md
spec_sections: ["4", "4.6", "12 TF-2"]
contracts: [com.softwater.ledger.api.PostingApi, com.softwater.ledger.api.BalanceQuery, com.softwater.ledger.api.StatementQuery, com.softwater.ledger.api.PeriodApi, com.softwater.ledger.api.ReferenceSequenceApi, com.softwater.ledger.api.AccountRegistryApi, com.softwater.ledger.api.ChartOfAccountQuery, com.softwater.ledger.api.ProfitAndLossQuery, com.softwater.ledger.api.spi.LedgerDirectory, com.softwater.ledger.api.PostingCommand, com.softwater.ledger.api.PostedEntry, com.softwater.ledger.api.ReverseCommand, com.softwater.ledger.api.ReverseResult, com.softwater.platform.api.error.BusinessException, com.softwater.platform.api.error.ErrorCode]
schema_files: []
subtasks:
  - { id: TF-2.1, summary: "FakePostingApi with idempotency, recorded commands and its unit test", estimate_days: 1 }
  - { id: TF-2.2, summary: "FakeBalanceQuery (all methods), FakeStatementQuery, FakePeriodApi", estimate_days: 1 }
  - { id: TF-2.3, summary: "Sequence, registry, chart, P&L and LedgerDirectory fakes; conformance green", estimate_days: 1 }
---

## Goal

Every ledger contract interface has one in-memory fake in the shared `testFixtures` source set (nine fakes with owner TF-2 in `specs/fakes.csv`), so ledger tasks LG-2..LG-9 and the billing and inventory tasks can test against the ledger before the real implementation exists. TF-2 is the only task that delivers ledger fakes (D-079).

## Read first

- `specs/00-ARCHITECTURE.md` s4 (module rules), s9 DEV-B02 (`testFixtures`)
- `specs/00-DECISIONS.md` D-061, D-067, D-079 (fakes: one package, one owner), D-062 (`PostedEntry.empty()`)
- `specs/02-ledger.md` s4.1 (core types), s4.2 (PostingApi semantics and error table), s4.3 (queries), s4.6 (SPI), s12 "Fakes" paragraph and card TF-2
- `specs/06-contracts.md` s10 (fakes table, package rule, `FakeConformanceTest`)
- `specs/06-resolutions.md` G.2.3 (TF-2 card text)
- `specs/fakes.csv` (rows with `owner_task` TF-2)
- `contracts/src/main/java/com/softwater/ledger/api/PostingApi.java`, `PostingCommand.java`, `PostedEntry.java`, `ReverseCommand.java`, `ReverseResult.java`
- `contracts/src/main/java/com/softwater/ledger/api/BalanceQuery.java`, `StatementQuery.java`, `PeriodApi.java`, `ReferenceSequenceApi.java`, `AccountRegistryApi.java`, `ChartOfAccountQuery.java`, `ProfitAndLossQuery.java`
- `contracts/src/main/java/com/softwater/ledger/api/spi/LedgerDirectory.java`

## Preconditions

- TF-1 DONE: `./gradlew test --tests '*FakeConformanceTest'` exits 0 (the conformance test exists and already checks TF-2 fakes once present).
- `bash contracts/compile.sh` exits 0.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/testFixtures/java/com/softwater/ledger/testfixtures/FakePostingApi.java` | create | posting fake |
| `app/src/testFixtures/java/com/softwater/ledger/testfixtures/{FakeBalanceQuery,FakeStatementQuery,FakePeriodApi}.java` | create | query and period fakes |
| `app/src/testFixtures/java/com/softwater/ledger/testfixtures/{FakeReferenceSequenceApi,FakeAccountRegistryApi,FakeChartOfAccountQuery,FakeProfitAndLossQuery,FakeLedgerDirectory}.java` | create | remaining fakes |
| `app/src/test/java/com/softwater/ledger/testfixtures/FakePostingApiTest.java` | create | unit test of the posting fake |

## Behaviour

1. Each fake implements every method of its contract in memory, supports scripted returns and records calls; no contract type is copied or re-declared; package `com.softwater.ledger.testfixtures`.
2. `FakePostingApi` assigns increasing entry ids, records every `PostingCommand` in call order and exposes `commands()`; supports `post`, `postBatch`, `reverse`, `reverseBatch`.
3. `FakePostingApi`: same `idempotencyKey` and same payload => the stored `PostedEntry` is returned again; same key with another payload => `BusinessException(ErrorCode.LEDGER_IDEMPOTENCY_CONFLICT)`.
4. `postBatch` returns results in input order.
5. `FakeBalanceQuery` serves scripted values for ALL methods, including `latestBalances`, `balancesIncludingLegacy` and `outstandingLegacyCompatBatch`.
6. `FakeLedgerDirectory` returns scripted `users`, `connectionNames` and `agentAccountCode` values.

## Interfaces

- The nine interfaces of the front matter (paths under `contracts/src/main/java/com/softwater/ledger/api/`).
- Error code `LEDGER_IDEMPOTENCY_CONFLICT` (`contracts/src/main/java/com/softwater/platform/api/error/ErrorCode.java`).
- No endpoint, event or table.

## Acceptance criteria

- [ ] `./gradlew test --tests '*FakeConformanceTest'` exits 0 with the nine ledger fakes present.
- [ ] `./gradlew test --tests '*FakePostingApiTest'` exits 0 (idempotent replay, conflict => `LEDGER_IDEMPOTENCY_CONFLICT`, batch order).

## Tests to write

- `FakePostingApiTest` (unit): replay of the same key and payload returns the first `PostedEntry`; same key, other payload throws `BusinessException` with `LEDGER_IDEMPOTENCY_CONFLICT`; `postBatch` of three commands returns three results in input order and `commands()` lists them in order.
- `FakeConformanceTest` (TF-1) covers completeness and package of all nine fakes.

## Out of scope

- Real posting, reversal and queries (LG-3, LG-4, LG-5).
- Platform and identity fakes (TF-1); customers fakes (CUST-2); inventory fakes (TF-4).
- `LedgerDirectory` real implementation (billing).

## Assumptions and open questions

- OQ-1 (this brief): "same payload" is not defined for the fake. Default: equality of the command with `createdBy` and `idempotencyKey` ignored (mirrors the hash rule of 02 s5.2 step 2). STOP-AND-ASK: no.
- OQ-2 (this brief): the card says a replay returns "the same `PostedEntry`"; 02 s4.1 says the real API sets `replayed=true`. Default: return the stored entry with `replayed=true`. STOP-AND-ASK: no.
- OQ-3 (this brief): values returned for unscripted calls are not fixed. Default: `Money` zero, empty `Optional`, empty map or list; `reverse` without a scripted result returns `nothingToReverse=true` with `transactionNo` null. STOP-AND-ASK: no.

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
| TF-2.1 | FakePostingApi with idempotency, recorded commands and its unit test | 1 d | `./gradlew test --tests '*FakePostingApiTest'` exits 0 |
| TF-2.2 | FakeBalanceQuery (all methods), FakeStatementQuery, FakePeriodApi | 1 d | `./gradlew compileTestFixturesJava` exits 0 and the three classes implement every contract method |
| TF-2.3 | Sequence, registry, chart, P&L and LedgerDirectory fakes; conformance green | 1 d | `./gradlew test --tests '*FakeConformanceTest'` exits 0 |

Sum of subtask estimates = 3 d.
