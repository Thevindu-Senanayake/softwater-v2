---
id: LG-5
summary: Balance and statement queries incl. v1-compat group, balancesIncludingLegacy, query plans
epic: SW-4
module: ledger
tier: 2
sprint: S9
due: 2027-01-11
estimate_days: 4.5
depends_on: [LG-3, T0-SPIKE-D, TF-1, TF-2]
blocks: [BILL-27A, LG-10, LG-11, LG-6, LG-9]
labels: [v2-rewrite, ledger, queries]
spec: specs/02-ledger.md
spec_sections: ["2.9", "2.10", "2.11", "2.17", "4.3", "8 L5", "9.4", "12 LG-5"]
contracts: [com.softwater.ledger.api.BalanceQuery, com.softwater.ledger.api.StatementQuery, com.softwater.ledger.api.spi.LedgerDirectory, com.softwater.ledger.api.spi.UserSummary, com.softwater.platform.api.time.BusinessClock, com.softwater.platform.api.money.Money]
schema_files: [schema/ledger/V1__ledger_core.sql]
subtasks:
  - { id: LG-5.1, summary: "DetailedRemark, StatementFilterBuilder, StatementQueryImpl with unit tests", estimate_days: 1.5 }
  - { id: LG-5.2, summary: "BalanceQueryImpl core and v1-compat methods with BalanceQueryIT I-QRY-1..11", estimate_days: 1.5 }
  - { id: LG-5.3, summary: "balancesIncludingLegacy, PerfSeeder and QueryPlanIT", estimate_days: 1.5 }
---

## Goal

Billing and the REST layer can read the ledger: `BalanceQueryImpl` (all `BalanceQuery` methods, including the v1-compat group and `balancesIncludingLegacy`) and `StatementQueryImpl` (paged statement with v1 `detailedRemark` byte-for-byte), all with `JdbcClient`, each bulk method one statement, and only indexed plans on a 1M-line dataset.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 4, s5 (time zone, pagination), s9 DEV-A04 (bulk <= 2,000)
- `specs/00-DECISIONS.md` D-017, D-033, D-054, D-078, D-081, D-085
- `specs/02-ledger.md` s2 items 9, 10, 11, 17; s4.3; s4.6 (`LedgerDirectory`); s8 L5; s9.1 U-REM-1..6, U-STM-1..8; s9.3 I-QRY-1..13, I-PLAN-1; s9.4 (`PerfSeeder` shape); s12 card LG-5; Deviations D-L2, D-L6; Assumptions A-LED-07, A-LED-10, A-LED-14, A-GLB-03
- `contracts/src/main/java/com/softwater/ledger/api/BalanceQuery.java` (nested records incl. `BalanceWithLegacy`, Javadoc bounds)
- `contracts/src/main/java/com/softwater/ledger/api/StatementQuery.java`
- `contracts/src/main/java/com/softwater/ledger/api/spi/LedgerDirectory.java`, `UserSummary.java`
- `schema/ledger/V1__ledger_core.sql` (indexes `ix_line_outstanding`, `ix_line_migrated_ref`)
- `$V1_REPO/src/ledger-service/src/ledger/ledger.service.ts` (`getBalances` lines 128-188, `findAll`, `convertToDto`)
- `$V1_REPO/src/ledger-service/src/ledger/ledger.repo.ts` (lines 45-72, 192-201, `getBalanceFromToOperationDate`)
- `$V1_REPO/src/ledger-service/src/common/schema/ledger.entity.ts` (`detailedRemark` getter, lines 145-174)

## Preconditions

- Tier 2: not in the 2026-12-31 release candidate.
- LG-3 DONE: `./gradlew integrationTest --tests '*PostingServiceIT'` exits 0.
- T0-SPIKE-D DONE (row S0-17 PASS); TF-1, TF-2 DONE: `./gradlew test --tests '*FakeConformanceTest'` exits 0.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/main/java/com/softwater/ledger/internal/query/{BalanceQueryImpl,StatementQueryImpl,DetailedRemark,StatementFilterBuilder}.java` | create | queries (`JdbcClient`) |
| `app/src/integrationTest/java/com/softwater/ledger/PerfSeeder.java` | create | 1M-line generator (1 org, 20,000 connection accounts, 12 fixed accounts), reused by LG-14 |
| `app/src/test/java/com/softwater/ledger/` | create | `DetailedRemarkTest`, `StatementFilterBuilderTest` |
| `app/src/integrationTest/java/com/softwater/ledger/{BalanceQueryIT,QueryPlanIT}.java` | create | integration tests |

## Behaviour

1. `balance`, `balances` (asOf = end of that day in `BusinessClock.zone()`), `connectionBalance` (normal = lending false, lending = lending true, both legacy false), `lastEntry` (true latest unless `reverse` is supplied, D-L2), `periodNet` (`SUM(debit)-SUM(credit)` over months `[from,to]`, no lending/legacy/reverse filter, `0.00` when none, D-L6), `periodOf`.
2. `latestBalances`: newest line per `(code, lending)`, `legacy=false`, at most 2,000 keys, one statement; the 2,001st key is rejected as the contract Javadoc says.
3. `migratedBalance`: newest (`id DESC`) line of `accountCode = connectionCode` with `reference_id LIKE 'MI_BAL-%'` or `'CMIG-%'` and created before `postedBefore` (strict), any stream.
4. `outstandingLegacyCompat`: lines of `accountCode` with `lending=false` only (legacy and reverse included), order `created_at DESC, id DESC`. `outstandingLegacyCompatBatch`: same for <= 2,000 codes, one statement, `distinct on (account_code)`.
5. `balancesIncludingLegacy(orgId, codes, asOf)`: per code the balance of the newest line (`id DESC`) with date <= end of `asOf` in `Asia/Colombo` (no limit when `asOf` null), `legacy` = `is_legacy` of that same line; codes without lines absent; <= 2,000 codes; one statement.
6. `DetailedRemark.of(...)` reproduces the v1 getter byte for byte (legacy => remark; else name + `' / '` when ref or remark non-empty, code + `' / '` when remark non-empty, remark; "empty" = null, blank, `'null'`, `'undefined'`).
7. Statement: filters of 02 s2.10 (`ignoreLending` = v1 `withLending`; lending OR-branch `remark LIKE '%Sales invoice%' AND legacy`), order `id DESC`, `page` 1-based, `pageSize` 1..200, `count` over the first branch, `balance` of the newest first-branch row when `accountCode` is given; `Row.createdBy` resolved through `LedgerDirectory.users`; customer names through `LedgerDirectory.connectionNames`.

## Interfaces

- `BalanceQuery`, `StatementQuery` (`contracts/src/main/java/com/softwater/ledger/api/`); SPI `LedgerDirectory` consumed (`.../api/spi/`).
- Tables read: `journal_line`, `account_balance`, `account`, `fiscal_period`. No endpoint, no event.

## Acceptance criteria

- [ ] `./gradlew test --tests '*DetailedRemarkTest' --tests '*StatementFilterBuilderTest'` exits 0 (U-REM-1..6 byte-equal, U-STM-1..8).
- [ ] `./gradlew integrationTest --tests '*BalanceQueryIT'` exits 0 (I-QRY-1..13, incl. exactly 1 statement for `latestBalances` at 2,000 keys and for `outstandingLegacyCompatBatch`).
- [ ] `./gradlew integrationTest --tests '*QueryPlanIT'` exits 0 (I-PLAN-1: `EXPLAIN (FORMAT JSON)` of every query on the `PerfSeeder` dataset has no `Seq Scan` node on `journal_line`).

## Tests to write

- `DetailedRemarkTest` (unit): U-REM-1..6 incl. quirk name="A", ref="R", code="", remark="" => `"A / "`.
- `StatementFilterBuilderTest` (unit): U-STM-1..8.
- `BalanceQueryIT` (integration; declares `FakeLedgerDirectory` (TF-2) as a `@Primary` bean in a nested `@TestConfiguration`, because the real `LedgerDirectory` is billing's BILL-22, not a prerequisite, D-098): I-QRY-1..6, I-QRY-7 (`migratedBalance`), I-QRY-8/9 (GM-S05 equal `createdAt`, GM-S23 legacy rows), I-QRY-10 (2,000 keys, 2,001 rejected), I-QRY-11 (batch equals N single calls, 1 statement), I-QRY-12 (legacy flag of newest line), I-QRY-13 (`asOf` excludes later lines; null takes newest).
- `QueryPlanIT`: I-PLAN-1.

## Out of scope

- REST mapping (LG-6); `LedgerDirectory` implementation (billing).
- Perf targets PF-1..6 and baseline (LG-14).

## Assumptions and open questions

- A-LED-07 (02): v1 `isOld === null` flag variant omitted in `balances`. STOP-AND-ASK: no.
- A-LED-10 (02): tie-break `id DESC` for equal `createdAt`. STOP-AND-ASK: no.
- A-LED-14 (02): `balancesIncludingLegacy` takes newest line overall and the flag of that line. STOP-AND-ASK: no.
- A-GLB-03 (02): `JdbcClient` under RLS PROVISIONAL until S0-17 PASS. STOP-AND-ASK: yes.
- Resolved (D-098): `TenantContextImpl` (PI-04) is an ancestor of LG-5 (`specs/task-dag.csv`). STOP-AND-ASK: no.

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
| LG-5.1 | DetailedRemark, StatementFilterBuilder, StatementQueryImpl with unit tests | 1.5 d | `./gradlew test --tests '*DetailedRemarkTest' --tests '*StatementFilterBuilderTest'` exits 0 |
| LG-5.2 | BalanceQueryImpl core and v1-compat methods with BalanceQueryIT I-QRY-1..11 | 1.5 d | `./gradlew integrationTest --tests '*BalanceQueryIT'` exits 0 for I-QRY-1..11 |
| LG-5.3 | balancesIncludingLegacy, PerfSeeder and QueryPlanIT | 1.5 d | `./gradlew integrationTest --tests '*BalanceQueryIT' --tests '*QueryPlanIT'` exits 0 |

Sum of subtask estimates = 4.5 d.
