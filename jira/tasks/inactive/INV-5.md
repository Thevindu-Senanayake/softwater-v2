---
id: INV-5
summary: GRN return (debit note) and GIN with ledger postings and their reversals
epic: SW-6
module: inventory
tier: 2
sprint: S11
due: 2027-01-29
estimate_days: 3.5
depends_on: [INV-4, TF-1, TF-2]
blocks: [INV-9]
labels: [v2-rewrite, inventory]
spec: specs/05-inventory-and-notifications.md
spec_sections: ["A2 R-INV-25..29, R-INV-33", "A6 GRN_RETURN, GRN_RETURN_REVERSAL, GIN, GIN_REVERSAL", "A7 GRN-return/GIN rows", "A8 I8-I9", "INV-5"]
contracts: [com.softwater.ledger.api.PostingApi, com.softwater.ledger.api.ReverseCommand, com.softwater.ledger.api.ReverseResult, com.softwater.ledger.api.PostingLine, com.softwater.ledger.api.PostingPair, com.softwater.ledger.api.AccountRef, com.softwater.ledger.api.AccountType, com.softwater.platform.api.time.FinancialPeriods, com.softwater.platform.api.time.OperationPeriod, com.softwater.platform.api.time.BusinessClock, com.softwater.identity.api.ExpenseCategoryQuery, com.softwater.inventory.api.event.GrnReturnPosted, com.softwater.inventory.api.event.GinPosted, com.softwater.platform.api.error.ErrorCode]
schema_files: [schema/inventory/V1__inventory_schema.sql]
subtasks:
  - { id: INV-5.1, summary: "GrnReturnService create with both amount formulas, GRN_RETURN posting, GrnReturnAmountTest", estimate_days: 1 }
  - { id: INV-5.2, summary: "GRN return reversal with REVERSED_ALREADY guard and GrnReturnIT", estimate_days: 1 }
  - { id: INV-5.3, summary: "GinService create with operation period on both lines, GIN posting, GinPosted", estimate_days: 1 }
  - { id: INV-5.4, summary: "GIN reversal, controllers and API rows IT-API-INV-21..26", estimate_days: 0.5 }
---

## Goal

Inventory can return received stock to a supplier (debit note) and issue stock to an expense category (GIN), each with its ledger posting, and reverse either document exactly once. The corrected GRN return amount is the default, with the v1 formula available behind `compat.v1.grn-return-amount` for golden-master replay.

## Read first

- `specs/00-ARCHITECTURE.md` s4 (module rules), s5 (idempotency, errors)
- `specs/00-DECISIONS.md` D-021 (`FinancialPeriods` single implementation), D-082 (idempotency)
- `specs/05-inventory-and-notifications.md` s0.2 (compat flag `grn-return-amount`), s0.4 (ledger usage, reversal rule); A2 "GRN return" R-INV-25..27, "GIN" R-INV-28..29, "Period helper" R-INV-33; A4.3 rows `GrnReturnPosted`, `GinPosted`; A6 rows GRN_RETURN, GRN_RETURN_REVERSAL, GIN, GIN_REVERSAL; A7 rows `/grns/{grnId}/returns`, `/grn-returns*`, `/gins*` (IT-API-INV-21..26); A8 I8, I9; C1 UT-INV-GRNR-AMT-01..03, UT-INV-PERIOD-01..06; C2 IT-INV-GRNR-01..07, IT-INV-GIN-01..05, IT-INV-IDEM-3; Deviations D-INV-04; card INV-5
- `schema/inventory/V1__inventory_schema.sql` (`grn_return`, `grn_return_detail`, `gin`, `gin_detail`, `grn.returned_amount`, `stock_batch.returned_qty`)
- `contracts/src/main/java/com/softwater/ledger/api/PostingApi.java`, `ReverseCommand.java`, `ReverseResult.java`, `PostingLine.java` (`withPeriod`)
- `contracts/src/main/java/com/softwater/platform/api/time/FinancialPeriods.java`, `BusinessClock.java`; `contracts/src/main/java/com/softwater/identity/api/ExpenseCategoryQuery.java`
- `contracts/src/main/java/com/softwater/inventory/api/event/GrnReturnPosted.java`, `GinPosted.java`
- `$V1_REPO/src/inventory-service/src/grn-return/grn-return.service.ts`, `$V1_REPO/src/inventory-service/src/gin/gin.service.ts`

## Preconditions

- INV-4 DONE: `./gradlew integrationTest --tests '*GrnIT'` exits 0.
- Fakes `FakePostingApi` (TF-2), `FakeExpenseCategoryQuery`, `FakeEventPublisher`, `MutableBusinessClock` (TF-1) exist; `./gradlew test --tests '*FakeConformanceTest'` exits 0.

## Files to create or modify

Paths: `I/` = `app/src/main/java/com/softwater/inventory/`, `IT/` = `app/src/integrationTest/java/com/softwater/`, `UT/` = `app/src/test/java/com/softwater/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `I/internal/purchasing/{GrnReturnService,GrnReturnController}.java` | create | debit note and reversal |
| `I/internal/issue/{GinService,GinController}.java` | create | GIN and reversal |
| `IT/inventory/purchasing/GrnReturnIT.java`, `IT/inventory/issue/GinIT.java` | create | integration tests |
| `UT/inventory/purchasing/GrnReturnAmountTest.java` | create | UT-INV-GRNR-AMT-01..03 |
| `IT/inventory/InventoryApiIT.java` | modify | rows IT-API-INV-21..26 |

## Behaviour

1. R-INV-25: `POST /grns/{grnId}/returns {description, grnReturnDetails[{stockId, quantity}]}`; a `stockId` outside the GRN -> 422 `STOCK_NOT_IN_GRN`; duplicates -> 400 `DUPLICATE_STOCK`; `quantity > quantity_on_hand` -> 400 `INSUFFICIENT_QTY_TO_RETURN` (pre-check before `StockEngine`). Per detail: movement `-q` with `returnedDelta=+q`, `reference = debitNoteCode` (`DEBIT_NOTE_ID`).
2. R-INV-26: default amount `Σ(q x unit_cost)`, `grn.returned_amount += amount`, `grn.net_amount` unchanged; API `netAmount` of a GRN = `net_amount - returned_amount`. With `compat.v1.grn-return-amount=true`: `oldNet - Σ(cost x current quantity of all stocks of the GRN)`.
3. A6 GRN_RETURN: `SUP` -> `INV`, amount = return amount, remark = description, key `grn-return:{returnId}`; then `publish(GrnReturnPosted)`.
4. R-INV-27 reversal `POST /grn-returns/{id}/reverse {remark}`: `transaction_status='REVERSED'` -> 400 `REVERSED_ALREADY` checked first; `PostingApi.reverse(ReverseCommand(orgId, GENERAL, debitNoteCode, "GRN_RETURN", remark, actor, "grn-return-rev:{returnId}"))` (`nothingToReverse=true` accepted); stock `+q`, `returnedDelta=-q`, movement `reference = 'REV/' + debitNoteCode`, `is_reversed=true`; `grn.returned_amount -= amount`; status `REVERSED`, `reversed_by`, `reversed_at`, `reverse_remark`.
5. R-INV-28: `POST /gins {type?, expenseCategoryId, operationMonth(0..11), description, details[{stockId, quantity, description?}]}`; at least one detail; duplicates 400 `DUPLICATE_STOCK`; over on-hand 400 `NOT_ENOUGH_STOCK {stockId}`; missing `operationMonth` 422 `OPERATION_MONTH_REQUIRED` (checked before the period call); unknown category 404 `EXPENSE_CATEGORY_NOT_FOUND` (`ExpenseCategoryQuery.byId`); `type` accepted and ignored. Detail `cost = unit_cost`, `netAmount = cost x q`; movement `-q`, `reference = ginCode` (`GIN_ID`).
6. R-INV-33 / A6 GIN: period = `FinancialPeriods.fromOperationMonth(operationMonth, clock.today())`; pair `EXP` (`AccountRef.typed(accountCode, AccountType.EXPENSE, name, type().name())`) -> `INV`, amount `gin.netAmount`, both lines `.withPeriod(year, month)`, key `gin:{ginId}`; then `publish(GinPosted)`.
7. R-INV-29 GIN reversal `POST /gins/{id}/reverse {remark}`: same guard and status fields; `reverse(..., ginCode, "GIN", ..., "gin-rev:{ginId}")`; stock `+q`; movement `reference = 'REV/' + ginCode`, `is_reversed=true`.
8. Permissions `GRN_RETURN_FULL`, `GRN_RETURN_READ`, `GIN_FULL`, `GIN_READ`; every POST `@Idempotent(required=true)`.

## Interfaces

- Endpoints: `POST /grns/{grnId}/returns`, `GET /grn-returns`, `GET /grn-returns/{id}`, `POST /grn-returns/{id}/reverse`, `POST/GET /gins`, `GET /gins/{id}`, `POST /gins/{id}/reverse`.
- Events `GrnReturnPosted`, `GinPosted` (outbox). Tables `grn_return`, `grn_return_detail`, `gin`, `gin_detail`, `grn`, `stock_batch`, `stock_movement`.

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*GrnReturnIT' --tests '*GinIT'` exits 0 (reversal restores batch quantities and `returned_amount`; GIN command lines both carry `periodYear/periodMonth`; `POST /gins` without `Idempotency-Key` -> 400 `VALIDATION_ERROR`, IT-INV-IDEM-3).
- [ ] `./gradlew test --tests '*GrnReturnAmountTest'` exits 0 (flag true vs false differ by exactly `soldQty x cost`, UT-INV-GRNR-AMT-01..03).

## Tests to write

- `GrnReturnAmountTest` (unit): UT-INV-GRNR-AMT-01..03.
- `GrnReturnIT`: IT-INV-GRNR-01..07 (effects, `INSUFFICIENT_QTY_TO_RETURN`, `STOCK_NOT_IN_GRN`, duplicate, partial sale with both flag values, reversal restores, double reversal 400 `REVERSED_ALREADY`).
- `GinIT`: IT-INV-GIN-01..05 and UT-INV-PERIOD-01..06 cases as called by GIN (same month, January with December, `null` -> 422 `OPERATION_MONTH_REQUIRED`, clamp to 12).
- `InventoryApiIT`: IT-API-INV-21..26. E2E-INV-04 is written in INV-9.
- The integration tests of this task declare `FakePostingApi` (TF-2), `FakeExpenseCategoryQuery` (TF-1) as `@Primary` beans in a nested `@TestConfiguration` and script or assert them there; the real implementations (LG-3, PI-20) are not prerequisites of this task, so the tests behave the same before and after those tasks merge (D-098).

## Out of scope

- Invoices (INV-6), complaints (INV-8); `FinancialPeriods` implementation (platform).

## Assumptions and open questions

- A-INV-07 (ASSUMED-DEFAULT): finance accepts D-INV-04 behaviour. STOP-AND-ASK: no.
- OQ-1 (this brief): `GrnReturnPosted.amount` under the compat flag is not stated. Default: the posted amount. STOP-AND-ASK: no.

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
| INV-5.1 | GrnReturnService create with both amount formulas, GRN_RETURN posting, GrnReturnAmountTest | 1 d | `./gradlew test --tests '*GrnReturnAmountTest'` exits 0 |
| INV-5.2 | GRN return reversal with REVERSED_ALREADY guard and GrnReturnIT | 1 d | `./gradlew integrationTest --tests '*GrnReturnIT'` exits 0 |
| INV-5.3 | GinService create with operation period on both lines, GIN posting, GinPosted | 1 d | IT-INV-GIN-01..03 methods of `GinIT` pass |
| INV-5.4 | GIN reversal, controllers and API rows IT-API-INV-21..26 | 0.5 d | `./gradlew integrationTest --tests '*GinIT'` exits 0 and IT-API-INV-21..26 pass |
