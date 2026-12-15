---
id: BILL-25
summary: Budget report, production-cost P&L and agent receipt report read models
epic: SW-7
module: billing
tier: 2
sprint: S14
due: 2027-02-16
estimate_days: 2
depends_on: [BILL-12, BILL-14, BILL-15, BILL-16, BILL-19, PI-07, TF-1, TF-2, TF-4]
blocks: [BILL-27B]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["8A budget", "8A production cost", "8A agent report", "BILL-25"]
contracts: [com.softwater.ledger.api.ProfitAndLossQuery, com.softwater.inventory.api.GrnSummaryApi, com.softwater.customers.api.ConnectionQuery, com.softwater.platform.api.time.BusinessClock]
schema_files: [schema/billing/V1__billing_schema.sql, schema/billing/V2__billing_plan_postings.sql]
subtasks:
  - { id: BILL-25.1, summary: "BudgetService and controller with all seven sections, BudgetServiceIT", estimate_days: 1 }
  - { id: BILL-25.2, summary: "Production cost, agent receipt report with cap, ITs", estimate_days: 1 }
---

## Goal

Billing serves the v1 budget report (seven sections from its own receipt, deposit, voucher, interest and fund-voucher tables), the production-cost P&L with consumption statistics, and the agent receipt report, keeping quirks Q17/Q17b and bounding the agent report at 20,000 rows.

## Read first

- `specs/00-ARCHITECTURE.md` s5 (bounded lists, read-only POSTs), s9 (DEV-A09, DEV-B07)
- `specs/00-DECISIONS.md` D-004 row 12, D-033 (business zone), D-052 (`GrnLine.productCode/totalCost`), D-053
- `specs/04-billing.md` s8A rows budget, production cost, agent report, s9 (Q17, Q17b), card BILL-25
- `schema/billing/V1__billing_schema.sql` (`connection_receipt`, `agent_deposit_receipt`, `voucher`, `expense`, `cash_interest`), `schema/billing/V2__billing_plan_postings.sql` (`fund_voucher`)
- `contracts/src/main/java/com/softwater/ledger/api/ProfitAndLossQuery.java`, `contracts/src/main/java/com/softwater/inventory/api/GrnSummaryApi.java`, `contracts/src/main/java/com/softwater/customers/api/ConnectionQuery.java` (`getDetails`)
- `$V1_REPO/src/ledger-service/src/budget/budget.service.ts`, `$V1_REPO/src/ledger-service/src/budget/dto/budget.dto.ts`, `$V1_REPO/src/ledger-service/src/agent-report/agent-report.service.ts`, `$V1_REPO/src/ledger-service/src/p-and-l/p-and-l.controller.ts` (lines 52-83)

## Preconditions

- BILL-12, BILL-14, BILL-15, BILL-16, BILL-19 DONE (their tables are written by billing code).
- Fakes `FakeProfitAndLossQuery` (TF-2), `FakeGrnSummaryApi` (TF-4); `FakeConnectionQuery` via BILL-12.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-07` provides `@Idempotent` and `IdempotencyCoverageTest`.

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/report/BudgetController.java`, `B/report/BudgetService.java` | create | `GET /budget` |
| `B/report/ProductionCostController.java` | create | `GET /p-and-l/production-cost` |
| `B/report/AgentReceiptReportController.java`, `B/report/AgentReceiptReportService.java` | create | `POST /agent/report/receipt` |
| `app/src/test/resources/readonly-posts.txt` | modify | `POST /agent/report/receipt` |
| `app/src/integrationTest/java/com/softwater/billing/report/BudgetServiceIT.java`, `ProductionCostIT.java`, `AgentReportIT.java` | create | integration |

## Behaviour

1. `GET /budget?from&to` (`LEDGER_READ`) answers `{receipts, otherDebits, deposits, expenseVouchers, supplierVouchers, fundVoucher, agencyRefunds}` (money strings). `from/to` are ISO instants; a date-only value is the start of that day in `Asia/Colombo`.
2. `receipts`: connection receipts with `created_at` in range, `agent_id` null, `status != CANCELED`, grouped by cash account to `{accountCode, name, amount}`.
3. `deposits`: agent deposit receipts in range with `transaction_status != 'CANCELED'` (reversed deposits included, Q17b) per agent with total > 0 to `{accountCode: agentCode, name, amount}`.
4. `expenseVouchers`: vouchers in range to `{code: voucherCode, children: per expense category {name, accountCode, amount}}`.
5. `otherDebits`: sum of `cash_interest.amount` with `date` in range `> 0` gives `[{accountCode: '', name: 'Bank Interest', amount}]`.
6. `supplierVouchers`: `{code, children: GRN lines {name: "<productName>/<unitCost>*<initialQty> Qty", accountCode: GrnLine.productCode, amount: GrnLine.totalCost}}` via `GrnSummaryApi.summaries(orgId, grnIds, true)` in chunks of 500.
7. `fundVoucher`: `{code, children:[{name: [categoryName, reason, remark] joined by '\n', accountCode: fundCategoryCode, amount}]}`.
8. `agencyRefunds`: always `[]` while `q17BudgetAgencyRefundsEmpty` (default true).
9. `GET /p-and-l/production-cost?fromYear&fromMonth&toYear&toMonth` (`P_AND_L_READ`): `{data, readingSum, readingAvg, readingMax, readingMin}`; `data = ProfitAndLossQuery.profitAndLoss(orgId, from, to, true)`; stats over CLOSED bills with `consumption > 0` whose first-of-month `(operation_year, operation_month)` lies between the first day of `from` and the last day of `to`.
10. `POST /agent/report/receipt` (`AGENT_READ`, read-only) `{agentId[], fields[], transactionPeriod:[from,to], sortBy: transactionTime|accountNumber, type: receipt|deposit|receiptAndDeposit}`: receipt rows (filter `agent_id in agentId[]` only when non-empty, else all receipts; `accountNumber = connection_id`, `receiptAmount`, `refNumber = receipt_code`, `status = transaction_status`, `agencyName` = customer display name only when `fields` has `agencyName`); deposit rows (`accountNumber` = cash account code, `agencyName` = cash account name, `depositAmount`); sorted by `accountNumber` (locale compare) or `dateTime`; more than 20,000 rows: 400 `VALIDATION_ERROR`.

## Interfaces

- Endpoints `GET /budget`, `GET /p-and-l/production-cost`, `POST /agent/report/receipt`.
- Tables read: `connection_receipt`, `agent_deposit_receipt`, `voucher`, `expense`, `cash_interest`, `fund_voucher`, `bill`.

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*BudgetServiceIT' --tests '*ProductionCostIT' --tests '*AgentReportIT'` exits 0 (every budget section incl. `agencyRefunds` empty under Q17; empty `agentId[]` returns all receipts; 20,001 rows gives 400 `VALIDATION_ERROR`).
- [ ] `./gradlew test --tests '*IdempotencyCoverageTest'` exits 0.

## Tests to write

- `BudgetServiceIT`: one case per section, Q17 and Q17b, date-only range.
- `ProductionCostIT`: P&L data from `FakeProfitAndLossQuery`, statistics month window.
- `AgentReportIT`: empty `agentId[]`, `agencyName` only when requested, deposit row fields, sorting, 20,001-row cap.
- The integration tests of this task declare `FakeProfitAndLossQuery` (TF-2), `FakeGrnSummaryApi` (TF-4), `FakeConnectionQuery` (CUST-2) as `@Primary` beans in a nested `@TestConfiguration` and script or assert them there; the real implementations (CUST-6, INV-4, LG-9) are not prerequisites of this task, so the tests behave the same before and after those tasks merge (D-098).

## Out of scope

- Pure `GET /p-and-l` (ledger); dashboard (BILL-26).

## Assumptions and open questions

- A-BIL-19: date-only `from/to` = start of day in `Asia/Colombo`. A-BIL-27: CONFIRMED (D-052). A-BIL-20: 20,000-row cap. A-BIL-04: permissions. None STOP-AND-ASK.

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
| BILL-25.1 | BudgetService and controller with all seven sections, BudgetServiceIT | 1 d | `./gradlew integrationTest --tests '*BudgetServiceIT'` exits 0 |
| BILL-25.2 | Production cost, agent receipt report with cap, ITs | 1 d | `./gradlew integrationTest --tests '*ProductionCostIT' --tests '*AgentReportIT'` exits 0 |

Zero overlap: each subtask starts after the one above passes its acceptance check.
