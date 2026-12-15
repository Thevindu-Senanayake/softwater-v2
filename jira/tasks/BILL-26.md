---
id: BILL-26
summary: Dashboard read model with org-keyed cache and withBalance list facades
epic: SW-7
module: billing
tier: 2
sprint: S14
due: 2027-02-18
estimate_days: 1
depends_on: [BILL-23, CUST-2, TF-1, TF-2]
blocks: [BILL-27B]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["8A dashboard", "8A facades", "BILL-26"]
contracts: [com.softwater.customers.api.ConnectionQuery, com.softwater.customers.api.ConnectionCounts, com.softwater.customers.api.PartyQuery, com.softwater.identity.api.CashAccountQuery, com.softwater.ledger.api.BalanceQuery, com.softwater.ledger.api.ProfitAndLossQuery, com.softwater.ledger.api.ChartOfAccountQuery]
schema_files: [schema/billing/V1__billing_schema.sql]
---

## Goal

`GET /dashboard` returns connection counts, P&L, the latest run and bill insights with the v1 org-keyed one-hour cache (Q16), and billing serves the collection GETs `/cash-accounts`, `/agents` and `/suppliers` with ledger balances (D-051).

## Read first

- `specs/00-ARCHITECTURE.md` s5 (bounded lists), s9 (DEV-A11, DEV-B07)
- `specs/00-DECISIONS.md` D-051 (cash accounts list and path owner), D-033
- `specs/04-billing.md` s8A rows dashboard, `GET /cash-accounts`, `GET /agents`, `GET /suppliers`, path-ownership paragraph, s9 (Q16), s12 (dashboard targets), card BILL-26
- `schema/billing/V1__billing_schema.sql` (`bill_run`, `bill`)
- `contracts/src/main/java/com/softwater/customers/api/ConnectionQuery.java` (`counts`), `contracts/src/main/java/com/softwater/customers/api/PartyQuery.java` (`agents`, `suppliers`), `contracts/src/main/java/com/softwater/identity/api/CashAccountQuery.java` (`list`), `contracts/src/main/java/com/softwater/ledger/api/BalanceQuery.java` (`balance`, `balances`), `contracts/src/main/java/com/softwater/ledger/api/ProfitAndLossQuery.java`
- `$V1_REPO/src/ledger-service/src/dashboard/dashboard.service.ts`, `$V1_REPO/src/org-service/src/current-asset-account-service/current-asset-account.service.ts` (lines 138-160), `$V1_REPO/src/auth-user-service/src/agent/agent.service.ts` (lines 161-177), `$V1_REPO/src/auth-user-service/src/supplier/supplier.service.ts` (lines 91-110)

## Preconditions

- BILL-23 DONE (`BillMonthWiseService`); fakes `FakeCashAccountQuery` (TF-1), `FakePartyQuery`, `FakeConnectionQuery` (CUST-2), `FakeBalanceQuery`, `FakeProfitAndLossQuery`, `FakeChartOfAccountQuery` (TF-2).

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/report/DashboardController.java`, `B/report/DashboardService.java` | create | `GET /dashboard` |
| `B/report/DashboardCache.java` | create | Caffeine, 1 h per org |
| `B/report/WithBalanceFacadeControllers.java` | create | three collection GETs |
| `app/src/integrationTest/java/com/softwater/billing/report/DashboardServiceIT.java` | create | integration |
| `app/src/test/java/com/softwater/billing/report/WithBalanceFacadesTest.java` | create | unit against fakes |

## Behaviour

1. `GET /dashboard?from&to&forceRefresh=false` (`LEDGER_READ`): `ConnectionQuery.counts` gives `allNumberOfConnection, pendingConnection, activeConnection, disconnectedConnection`; `pAndL = ProfitAndLossQuery.profitAndLoss(orgId, YearMonth(from), YearMonth(to), false)` mapped to `{name, isFixedAccount, type (1..5), accountCode, balance}`; `latestBillTask` = newest `bill_run` by `created_at` in the v1 `BillTask` shape; `openBillInsight`/`closedBillInsight` = month-wise insight for the latest run's year/month for OPEN / CLOSED; `readingSum/Avg/Max/Min` over CLOSED bills with `consumption > 0` for the month of `closedBillInsight ?? openBillInsight` (0 when none).
2. Cache (Q16, `q16DashboardCacheIgnoresRange`): Caffeine `expireAfterWrite` 1 h keyed by org only; `from/to` ignored on a hit; `forceRefresh=true` bypasses.
3. `GET /cash-accounts[?withBalance=true]` (`CASH_ACCOUNT_READ`): `CashAccountQuery.list(orgId)` (at most 1,000 rows); with `withBalance=true` adds `accountBalance = BalanceQuery.balances(orgId, GENERAL, codes, Stream.NORMAL, today)`, missing = 0.
4. `GET /agents` (`AGENT_READ`): `PartyQuery.agents(orgId, page)` plus `balance = BalanceQuery.balance(GENERAL, agentCode, NORMAL)` per agent.
5. `GET /suppliers?withBalance=true` (`SUPPLIER_READ`): `PartyQuery.suppliers(orgId, page)` plus balances from `BalanceQuery.balances(..., NORMAL, today)`; the returned page is sorted by balance ascending.
6. Identity and customers serve the other verbs of these paths; no `params = ...` mapping.

## Interfaces

- Endpoints `GET /dashboard`, `GET /cash-accounts`, `GET /agents`, `GET /suppliers`.
- Tables read: `bill_run`, `bill`.

## Acceptance criteria

- [ ] `./gradlew test integrationTest --tests '*DashboardServiceIT' --tests '*WithBalanceFacadesTest'` exits 0 (cache hit ignores a changed range under Q16, `forceRefresh` bypasses; facades against fakes: missing balance = 0, supplier page sorted by balance).

## Tests to write

- `DashboardServiceIT`: all fields; cache hit with another range returns cached data; `forceRefresh=true` recomputes.
- `WithBalanceFacadesTest` (unit): missing balance 0; supplier page sorted ascending; agents carry balance.
- The integration tests of this task declare `FakeConnectionQuery` (CUST-2), `FakePartyQuery` (CUST-2), `FakeCashAccountQuery` (TF-1), `FakeBalanceQuery` (TF-2), `FakeProfitAndLossQuery` (TF-2), `FakeChartOfAccountQuery` (TF-2) as `@Primary` beans in a nested `@TestConfiguration` and script or assert them there; the real implementations (CUST-12, CUST-6, LG-5, LG-9, PI-20) are not prerequisites of this task, so the tests behave the same before and after those tasks merge (D-098).

## Out of scope

- The underlying list CRUD (identity/customers); connection facades (BILL-31).

## Assumptions and open questions

- A-BIL-19: date-only `from/to` at start of day in `Asia/Colombo`. A-BIL-26: CONFIRMED (D-051). A-BIL-09: NORMAL stream. None STOP-AND-ASK.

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
