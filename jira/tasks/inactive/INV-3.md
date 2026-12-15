---
id: INV-3
summary: StockEngine with append-only movement log, stock queries, stock report and reconciliation
epic: SW-6
module: inventory
tier: 1
sprint: S5
due: 2026-12-18
estimate_days: 3
depends_on: [INV-1, PI-04, PI-07, TF-1]
blocks: [INV-4, INV-6, INV-9]
labels: [v2-rewrite, inventory]
spec: specs/05-inventory-and-notifications.md
spec_sections: ["A2 R-INV-08..11", "A5", "A7 stock rows", "A8 I4", "C2 IT-INV-STOCK-01..07", "INV-3"]
contracts: [com.softwater.platform.api.tenant.TenantContext, com.softwater.platform.api.error.BusinessException, com.softwater.platform.api.error.ErrorCode, com.softwater.identity.api.UserApi, com.softwater.platform.api.paging.AllowUnbounded, com.softwater.platform.api.audit.AuditLog, com.softwater.platform.api.security.RequiresRole, com.softwater.platform.api.security.Role, com.softwater.platform.api.idempotency.Idempotent]
schema_files: [schema/inventory/V1__inventory_schema.sql, schema/inventory/V3__inventory_guards.sql]
subtasks:
  - { id: INV-3.1, summary: "StockEngine.apply per A5 with lock order, conditional UPDATE, balances; StockEngineIT", estimate_days: 1 }
  - { id: INV-3.2, summary: "Concurrency and property tests, ArchUnit onlyStockEngineWritesStockTables", estimate_days: 1 }
  - { id: INV-3.3, summary: "Stock queries, CSV stock report with cap, reconciliation job and endpoint", estimate_days: 1 }
---

## Goal

`internal.stock.StockEngine` is the single writer of stock quantities: every change appends one `stock_movement` row with running batch and product balances, on-hand never goes negative, and concurrent issues cannot oversell. Stock batches, movements and the stock report are queryable, and a reconciliation job detects drift between the caches and the movement log without correcting it.

## Read first

- `specs/00-ARCHITECTURE.md` s4 (module rules), s5 (conventions), s9 DEV-A02 (stock report CSV cap 200,000), DEV-B01 (`runAsPlatform` allow-list)
- `specs/00-DECISIONS.md` D-059 (`forbid_change`, `APPEND_ONLY`), D-066 (`runAsPlatform` allow-list and platform-scope jobs), D-082 (idempotency)
- `specs/05-inventory-and-notifications.md` A2 "Stock" R-INV-08..11; A3 trigger replacement table; A5 (whole section: `MovementRequest`, `StockEngine` interface, algorithm steps 1-5, reconciliation, concurrency guarantee); A7 rows `GET /stock-batches`, `GET /stock-movements`, `GET /reports/stock`, `POST /v1/admin/inventory/reconcile` (IT-API-INV-11..13, 35); A8 I4; C2 IT-INV-STOCK-01..07; C6 PERF-INV-01, PERF-INV-04; Deviations D-INV-01, D-INV-03; Assumptions A-INV-09; card INV-3
- `specs/06-contracts.md` s8a (`runAsPlatform` allow-list: `inventory.internal.stock.StockReconciliationJob`)
- `schema/inventory/V1__inventory_schema.sql` (`stock_batch`, `product_stock`, `stock_movement` incl. `movement_type` values), `schema/inventory/V3__inventory_guards.sql`
- `contracts/src/main/java/com/softwater/platform/api/tenant/TenantContext.java`, `contracts/src/main/java/com/softwater/identity/api/UserApi.java` (`displayNames`), `contracts/src/main/java/com/softwater/platform/api/paging/AllowUnbounded.java`, `contracts/src/main/java/com/softwater/platform/api/audit/AuditLog.java`
- `$V1_REPO/src/inventory-service/src/stock-ledger/stock-ledger.service.ts`, `$V1_REPO/src/inventory-service/src/stock-report/stock-report.service.ts`

## Preconditions

- INV-1 DONE: `./gradlew integrationTest --tests '*InventoryRlsIT'` exits 0.
- TF-1 DONE: `FakeUserApi` exists; `./gradlew test --tests '*FakeConformanceTest'` exits 0.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-04` provides the `runAsPlatformAllowList` ArchUnit rule and RLS tenant context; `PI-07` provides `@Idempotent` and `IdempotencyCoverageTest`.

## Files to create or modify

Paths: `I/` = `app/src/main/java/com/softwater/inventory/`, `IT/` = `app/src/integrationTest/java/com/softwater/`, `UT/` = `app/src/test/java/com/softwater/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `I/internal/stock/{StockEngine,StockEngineImpl,MovementRequest,MovementType,StockMovement}.java` | create | engine per A5 |
| `I/internal/stock/{StockQueryService,StockController,StockReportService,StockReconciliationJob}.java` | create | queries, report, reconciliation |
| `IT/inventory/stock/{StockEngineIT,StockConcurrencyIT,StockReconciliationIT}.java` | create | IT-INV-STOCK-01..07 |
| `UT/inventory/stock/StockEnginePropertyTest.java` | create | PT-INV-STOCK-01 |
| `app/src/test/java/com/softwater/architecture/ArchitectureTests.java` | modify | rule `onlyStockEngineWritesStockTables`; `runAsPlatformAllowList` covers the job |
| `IT/inventory/InventoryApiIT.java` | create or modify | rows IT-API-INV-11..13, 35; INV-2 also creates this class and is not a prerequisite: create it if INV-2 has not merged, otherwise add methods; on merge keep both sets of methods |

## Behaviour

1. `StockEngine.apply(orgId, requests)` runs with MANDATORY propagation and returns movements in input order. Empty list, `signedQuantity == 0` or scale > 4 -> 422 `INVALID_QUANTITY`.
2. Lock order: requests sorted stable by `(productId, batchId)`; `INSERT INTO product_stock ... ON CONFLICT DO NOTHING` per distinct product, then `SELECT ... ORDER BY product_id FOR UPDATE`.
3. Per request: conditional `UPDATE inventory.stock_batch SET quantity_on_hand = quantity_on_hand + :q, returned_qty = returned_qty + :returnedDelta ... WHERE ... quantity_on_hand + :q >= 0 AND returned_qty + :returnedDelta >= 0 RETURNING quantity_on_hand`; 0 rows -> 404 `STOCK_NOT_FOUND` when the batch does not exist, else 400 `NOT_ENOUGH_STOCK {stockId}`. Then update `product_stock` (`version = version + 1`) and insert the `stock_movement` row with `batch_balance_after` and `product_balance_after` from both RETURNING clauses (R-INV-09).
4. Only `StockEngine` writes `stock_batch.quantity_on_hand`, `stock_batch.returned_qty`, `product_stock`, `stock_movement` (ArchUnit `onlyStockEngineWritesStockTables`).
5. `GET /stock-batches` and `GET /stock-movements` (newest first, `createdBy:{id,displayName}` via `UserApi.displayNames`) with `PRODUCT_READ`, paged per A7.
6. `GET /reports/stock` (R-INV-11, `totalCost = quantity_on_hand x unit_cost`, D-INV-03): paged JSON, or `Accept: text/csv` streamed with `@AllowUnbounded(max=200000, deviation="DEV-A02")`; the endpoint counts first and answers 400 `VALIDATION_ERROR` before any byte when more than 200,000 rows would be returned.
7. `POST /v1/admin/inventory/reconcile` (`@RequiresRole(Role.ADMIN)`, `@Idempotent`) answers 202 and recomputes `Σ stock_movement.quantity` per batch and product for the caller's org; emits metric `inventory_stock_drift_total` and an audit entry; never corrects data.
8. The nightly all-org schedule enumerates orgs under `runAsPlatform` (`select distinct org_id from inventory.stock_batch`) and writes inside `runAs(orgId)` (D-066).

## Interfaces

- Tables `inventory.stock_batch`, `inventory.product_stock`, `inventory.stock_movement` (`schema/inventory/V1__inventory_schema.sql`); trigger `trg_stock_movement_immutable` (`V3__inventory_guards.sql`).
- Endpoints `GET /stock-batches`, `GET /stock-movements`, `GET /reports/stock`, `POST /v1/admin/inventory/reconcile`.
- Error codes `INVALID_QUANTITY`, `STOCK_NOT_FOUND`, `NOT_ENOUGH_STOCK`, `VALIDATION_ERROR`. No events.

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*StockEngineIT' --tests '*StockConcurrencyIT' --tests '*StockReconciliationIT'` exits 0 (IT-INV-STOCK-01..07: exactly 33 successes and final on-hand 1; 500 opposite-order iterations without deadlock; UPDATE/DELETE on `stock_movement` fails; a CSV request over the cap answers 400 before any byte is streamed).
- [ ] `./gradlew test --tests '*ArchitectureTests' --tests '*StockEnginePropertyTest'` exits 0 (rules `onlyStockEngineWritesStockTables` and `runAsPlatformAllowList`; PT-INV-STOCK-01).

## Tests to write

- `StockEngineIT`: IT-INV-STOCK-01 (running `product_balance_after` across batches), -02 (UPDATE/DELETE rejected by trigger and `APPEND_ONLY`), -06 (4 decimals accepted, 5 rejected 422 `INVALID_QUANTITY`), -07 (CSV over 200,000 rows -> 400 before streaming).
- `StockConcurrencyIT`: IT-INV-STOCK-03 (50 threads x 3 units from 100 -> 33 succeed, 17 `NOT_ENOUGH_STOCK`, on-hand 1, `Σ movements = on-hand`), -04 (A,B vs B,A, 500 iterations, no deadlock).
- `StockReconciliationIT`: IT-INV-STOCK-05 (injected drift reported, data unchanged).
- `StockEnginePropertyTest` (jqwik): PT-INV-STOCK-01, caches equal `Σ stock_movement.quantity`.
- `InventoryApiIT`: IT-API-INV-11..13, IT-API-INV-35. PERF-INV-01 and PERF-INV-04 scenarios are measured by INV-9.

## Out of scope

- Ledger postings and document services (INV-4, INV-5, INV-6); scheduling infrastructure beyond the job bean; perf baseline gate (INV-9).

## Assumptions and open questions

- A-INV-09 (confirmed, D-066): the job self-enumerates orgs. STOP-AND-ASK: no.
- Resolved (D-098): the ArchUnit `runAsPlatform` allow-list (`runAsPlatformAllowList`, rule 9 of `ArchitectureTests`) is created by PI-04 and already names `inventory.internal.stock.StockReconciliationJob` (06 s8a); `@Idempotent` is PI-07. Both tasks are ancestors of INV-3. Never create a second rule. STOP-AND-ASK: no.
- OQ-2 (this brief): the card lists "nightly scheduling" as out of scope yet Behaviour 8 describes the nightly schedule. Default: deliver the job class callable by a schedule; the cron wiring is the same bean. STOP-AND-ASK: no.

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
| INV-3.1 | StockEngine.apply per A5 with lock order, conditional UPDATE, balances; StockEngineIT | 1 d | `./gradlew integrationTest --tests '*StockEngineIT'` exits 0 |
| INV-3.2 | Concurrency and property tests, ArchUnit onlyStockEngineWritesStockTables | 1 d | `./gradlew integrationTest --tests '*StockConcurrencyIT'` and `./gradlew test --tests '*StockEnginePropertyTest' --tests '*ArchitectureTests'` exit 0 |
| INV-3.3 | Stock queries, CSV stock report with cap, reconciliation job and endpoint | 1 d | `./gradlew integrationTest --tests '*StockReconciliationIT'` exits 0 and IT-API-INV-11..13, 35 pass |
