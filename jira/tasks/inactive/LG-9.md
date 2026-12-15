---
id: LG-9
summary: Chart of accounts tree and pure-ledger P&L with REST endpoints and v1 chart fixtures
epic: SW-4
module: ledger
tier: 2
sprint: S12
due: 2027-02-05
estimate_days: 3
depends_on: [LG-2, LG-5, PI-07, TF-1, TF-2]
blocks: [LG-14]
labels: [v2-rewrite, ledger, chart, reports]
spec: specs/02-ledger.md
spec_sections: ["2.12", "2.13", "5.4", "7 rows 16-18", "8 L9", "12 LG-9"]
contracts: [com.softwater.ledger.api.ChartOfAccountQuery, com.softwater.ledger.api.ChartNode, com.softwater.ledger.api.ProfitAndLossQuery, com.softwater.ledger.api.BalanceQuery, com.softwater.ledger.api.AccountRegistryApi, com.softwater.ledger.api.FixedAccount, com.softwater.ledger.api.AccountType, com.softwater.platform.api.security.RequiresPermission]
schema_files: [schema/ledger/V1__ledger_core.sql]
subtasks:
  - { id: LG-9.1, summary: "ChartOfAccountService with lazy seeding, chart-expected fixtures and tests", estimate_days: 1 }
  - { id: LG-9.2, summary: "ProfitAndLossService over periodNet with unit tests", estimate_days: 1 }
  - { id: LG-9.3, summary: "ChartController, ProfitAndLossController and ChartPnlApiIT", estimate_days: 1 }
---

## Goal

`ChartOfAccountQuery.tree` returns the exact v1 chart structure (types filter, order, `clickable` flags) built from the `account` table, seeding fixed accounts lazily; `ProfitAndLossQuery.profitAndLoss` returns the pure-ledger P&L (non-clickable recursion, signed balances). Both are exposed as rows IT-SEC-LEDG-16..18.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 4, s5 (money strings), s9 DEV-B07
- `specs/00-DECISIONS.md` D-004 row 12, D-005, D-058, D-081
- `specs/02-ledger.md` s2 items 11-13, s4.3 (`ProfitAndLossQuery`), s4.4 (lazy seeding), s5.4 (catalogue and tree), s7 rows IT-SEC-LEDG-16..18, s8 L9, s9.1 U-CHART-1, U-PNL-1/2, s10.2 G-CHART, s12 card LG-9, Assumption A-LED-06
- `contracts/src/main/java/com/softwater/ledger/api/ChartOfAccountQuery.java`, `ChartNode.java`, `ProfitAndLossQuery.java`, `BalanceQuery.java` (`periodNet`)
- `schema/ledger/V1__ledger_core.sql` (`account.parent_code`, `is_leaf`, `active`)
- `$V1_REPO/src/libs/common/src/constants/fixed-account-type.ts`
- `$V1_REPO/src/ledger-service/src/chart-of-account/` (all files; `chart-of-account.service.ts`)
- `$V1_REPO/src/ledger-service/src/p-and-l/p-and-l.service.ts`, `$V1_REPO/src/ledger-service/src/p-and-l/p-and-l.controller.ts`

## Preconditions

- Tier 2: not in the 2026-12-31 release candidate.
- LG-2, LG-5 DONE: `./gradlew integrationTest --tests '*AccountRegistryServiceIT' --tests '*BalanceQueryIT'` exits 0.
- PI-07 DONE; TF-1, TF-2 DONE: `./gradlew test --tests '*FakeConformanceTest'` exits 0.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/main/java/com/softwater/ledger/internal/chart/ChartOfAccountService.java` | create | implements `ChartOfAccountQuery` |
| `app/src/main/java/com/softwater/ledger/internal/report/ProfitAndLossService.java` | create | implements `ProfitAndLossQuery` |
| `app/src/main/java/com/softwater/ledger/internal/web/{ChartController,ProfitAndLossController}.java` | create | endpoints 16-18 |
| `app/src/test/resources/ledger/chart-expected/chart-1.json` .. `chart-5.json` | create | expected trees; header comments cite the v1 files and line numbers read |
| `app/src/test/java/com/softwater/ledger/` | create | `ChartOfAccountServiceTest`, `ChartMatchesV1FixedAccountsTest`, `ProfitAndLossServiceTest` |
| `app/src/integrationTest/java/com/softwater/ledger/ChartPnlApiIT.java` | create | permission IT |
| `app/src/test/resources/readonly-posts.txt` | modify | list the read-only POST of row 16 (OQ-1) |

## Behaviour

1. `tree(orgId, types)` calls `ChartSeeder` when the org has no fixed accounts; top-level groups filtered by `types`, order as 02 s5.4: ASSETS `101000` (not clickable; cash-book children), `102000` (not clickable; bank children), `103000`; LIABILITY `200000`, `201000` (suppliers), `202000` (fund profiles), `203000` (agents); EQUITY `301000`; INCOME clickable 401000, 402000, 412000, 404000, 414000, 405000, 415000, 406000, 407000, 408000, 409000, 413000, 411000, then `430000` and `450000` (not clickable, category children); `403000`/`410000` absent; EXPENSE `501000`, `502000`, `503000` (+ `599001` non-clickable child), `504000`, `505000`, `506000`.
2. Children come from `account.parent_code`, ordered `created_at, code`; deactivated accounts are hidden.
3. `profitAndLoss(orgId, from, to, onlyExpenses)`: chart for types `[4,5]` (`[5]` when `onlyExpenses`), depth-first; clickable node => row `{accountCode, balance = periodNet(from..to), fixedAccount, name, type}`; non-clickable => recurse into children, no row for the parent; order = chart order; balances signed (income negative).
4. `599001` and `450000` never appear as P&L rows (A-LED-06).
5. Endpoints: 16 `POST /v1/orgs/{orgId}/chart-of-account/query` body `[1..5]` (read-only POST, no `@Idempotent`), 17 `GET /v1/orgs/{orgId}/chart-of-account?types=1,2`, both `CHART_OF_ACCOUNT`; 18 `GET /v1/orgs/{orgId}/p-and-l?fromYear&fromMonth&toYear&toMonth&onlyExpenses=false` (`P_AND_L_READ`, months 1..12, balances as money strings).

## Interfaces

- `ChartOfAccountQuery.tree`, `ProfitAndLossQuery.profitAndLoss` (`contracts/src/main/java/com/softwater/ledger/api/`); consumes `BalanceQuery.periodNet`.
- Tables `account`, `journal_line`. Endpoints IT-SEC-LEDG-16..18. No event.

## Acceptance criteria

- [ ] `./gradlew test --tests '*ChartMatchesV1FixedAccountsTest'` exits 0 (the tree for `[1..5]` equals `chart-expected/chart-1..5.json`).
- [ ] `./gradlew test --tests '*ProfitAndLossServiceTest'` exits 0 (`599001` and `450000` absent; range 2026-11..2027-01 crosses the year boundary; U-PNL-1/2).
- [ ] `./gradlew integrationTest --tests '*ChartPnlApiIT'` exits 0 (`IT-SEC-LEDG-16..18` permissions, E2E-LEDG-01 part).

## Tests to write

- `ChartOfAccountServiceTest` (unit, `FakeAccountRegistryApi` where needed): U-CHART-1 tree shape per type.
- `ChartMatchesV1FixedAccountsTest`: tree vs `chart-expected` fixtures.
- `ProfitAndLossServiceTest` (`FakeBalanceQuery`, `MutableBusinessClock`): U-PNL-1 (inclusive months, 12->1), U-PNL-2 (non-clickable recursion, order).
- `ChartPnlApiIT`: `IT-SEC-LEDG-16..18` 401/403/2xx.

## Out of scope

- Production-cost P&L, budget, dashboard (billing, spec 04).
- Golden-master capture of `golden-master/ledger/chart-*.json` (LG-13; no LG-9 -> LG-13 edge; differences become diff decisions in TM-09).

## Assumptions and open questions

- A-LED-06 (02): chart quirks preserved. STOP-AND-ASK: no.
- OQ-1 (this brief): 02 s7 row 16 is a read-only POST; 00 s5 requires it to be listed in `app/src/test/resources/readonly-posts.txt` (PI-07). Default: add the line `POST /v1/orgs/{orgId}/chart-of-account/query` to that file. STOP-AND-ASK: no.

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
| LG-9.1 | ChartOfAccountService with lazy seeding, chart-expected fixtures and tests | 1 d | `./gradlew test --tests '*ChartOfAccountServiceTest' --tests '*ChartMatchesV1FixedAccountsTest'` exits 0 |
| LG-9.2 | ProfitAndLossService over periodNet with unit tests | 1 d | `./gradlew test --tests '*ProfitAndLossServiceTest'` exits 0 |
| LG-9.3 | ChartController, ProfitAndLossController and ChartPnlApiIT | 1 d | `./gradlew integrationTest --tests '*ChartPnlApiIT'` exits 0 |

Sum of subtask estimates = 3 d.
