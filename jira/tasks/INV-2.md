---
id: INV-2
summary: Units, product categories and products CRUD with keyset lookup and stock balance
epic: SW-6
module: inventory
tier: 1
sprint: S4
due: 2026-12-11
estimate_days: 2
depends_on: [INV-1, PI-07, TF-1]
blocks: [INV-4, INV-9]
labels: [v2-rewrite, inventory]
spec: specs/05-inventory-and-notifications.md
spec_sections: ["A2 R-INV-05, R-INV-07", "A7 product/category/unit rows", "A8 I3", "INV-2"]
contracts: [com.softwater.platform.api.paging.PageRequest, com.softwater.platform.api.paging.PageResponse, com.softwater.platform.api.paging.KeysetPage, com.softwater.platform.api.idempotency.Idempotent, com.softwater.platform.api.security.RequiresPermission, com.softwater.platform.api.security.Permission, com.softwater.platform.api.error.ErrorCode, com.softwater.platform.api.error.BusinessException]
schema_files: [schema/inventory/V1__inventory_schema.sql]
subtasks:
  - { id: INV-2.1, summary: "Unit and ProductCategory services, repositories, controllers and their API rows", estimate_days: 1 }
  - { id: INV-2.2, summary: "ProductService CRUD, soft delete guard, lookup keyset, balance, ProductApiIT", estimate_days: 1 }
---

## Goal

Inventory serves its reference data: global units, per-org product categories and products with list, keyset lookup, soft delete and the current stock balance per product. Every handler is permission-checked (D-INV-11) and every state-changing handler is idempotent (D-082). Opening stock is not part of this task.

## Read first

- `specs/00-ARCHITECTURE.md` s4 (module rules), s5 (cross-cutting conventions: idempotency, errors, paging)
- `specs/00-DECISIONS.md` D-014 (money as strings), D-020 and D-082 (idempotency), D-040 (permissions for v1 endpoints), D-060 (`unit` is global)
- `specs/05-inventory-and-notifications.md` A2 "Product, unit, category" R-INV-05, R-INV-07; A3 column notes; A7 common rules and rows `POST/GET/PATCH/DELETE /products`, `GET /products/lookup`, `/product-categories`, `/v1/units` (IT-API-INV-01..10); A8 I3; C2 IT-INV-PRD-01..05, IT-INV-IDEM-3, IT-API-INV-01..35; Deviations D-INV-11, D-INV-14; Assumptions A-INV-01, A-INV-04, A-GLB-01, A-GLB-02; card INV-2
- `specs/06-contracts.md` s7 (error codes), s7a (cross-cutting rules)
- `schema/inventory/V1__inventory_schema.sql` (`unit`, `product_category`, `product`, `product_stock`)
- `contracts/src/main/java/com/softwater/platform/api/paging/PageRequest.java`, `PageResponse.java`, `KeysetPage.java`
- `contracts/src/main/java/com/softwater/platform/api/idempotency/Idempotent.java`, `contracts/src/main/java/com/softwater/platform/api/security/RequiresPermission.java`, `contracts/src/main/java/com/softwater/platform/api/security/Permission.java`, `contracts/src/main/java/com/softwater/platform/api/error/ErrorCode.java`
- `$V1_REPO/src/inventory-service/src/product/product.service.ts`, `$V1_REPO/src/inventory-service/src/product-category/product-category.service.ts`

## Preconditions

- INV-1 DONE: `./gradlew integrationTest --tests '*InventoryRlsIT'` exits 0.
- PI-07 DONE: `./gradlew test --tests '*IdempotencyCoverageTest'` exits 0 (the `@Idempotent` mechanism exists).
- TF-1 DONE: `./gradlew test --tests '*FakeConformanceTest'` exits 0.

## Files to create or modify

Paths: `I/` = `app/src/main/java/com/softwater/inventory/`, `IT/` = `app/src/integrationTest/java/com/softwater/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `I/internal/product/ProductService.java`, `ProductCategoryService.java`, `UnitService.java` | create | domain services (no opening stock) |
| `I/internal/product/ProductRepository.java` | create | product persistence, lookup keyset, balance join |
| `I/internal/product/ProductController.java`, `ProductCategoryController.java`, `UnitController.java` | create | A7 rows |
| `I/internal/product/*Request.java`, `*Response.java` | create | DTO records for the A7 bodies |
| `IT/inventory/product/ProductApiIT.java` | create | IT-INV-PRD-01..05 |
| `IT/inventory/InventoryApiIT.java` | create or modify | rows IT-API-INV-01..10; INV-3 (not a prerequisite) may have created the class first: then add methods; later tasks add their rows |
| `app/src/test/java/com/softwater/inventory/OpenApiSnapshotTest.java` | create | compares the inventory paths of `/v3/api-docs` with the committed snapshot (module-owned snapshot, D-098) |
| `app/src/test/resources/openapi/inventory.json` | create | committed OpenAPI snapshot of the paths of this task |

## Behaviour

1. R-INV-05: product `status` in {`ACTIVE`,`INACTIVE`}, `reorderLevel` integer nullable, `code` and `name` required; unit is global `{name, symbol}` with no `org_id`; category per org `{name, description}`.
2. Endpoints and permissions exactly as A7: products and categories read `PRODUCT_READ`, write `PRODUCT_FULL`; `/v1/units` (global path) read `PRODUCT_READ`, write `META_FULL`. Every POST/PATCH/DELETE carries `@Idempotent(required = true)`; missing `Idempotency-Key` -> 400 `VALIDATION_ERROR`.
3. `POST /products` returns `201 {productId, stockBatchId|null}`; in this task `openingStock` is not processed (INV-4) and `stockBatchId` is null.
4. R-INV-07: `GET /products` returns `balance` = `product_stock.quantity_on_hand`, 0 when no row exists; quantities are strings with up to 4 decimals.
5. `GET /products/lookup?q&limit&cursor` is keyset by name, `{data:[{id,name}], nextCursor}`; `limit > 200` -> 400 `VALIDATION_ERROR`.
6. Paging: `page` 1-based default 1, `pageSize` default 20, `pageSize=201` -> 400 `VALIDATION_ERROR`; response `{count, data}`.
7. `DELETE /products/{id}` is a soft delete; 409 `PRODUCT_IN_USE` when any `stock_batch` exists (D-INV-14). Deleting a category with products -> 409 `CATEGORY_IN_USE`; a unit in use -> 409 `UNIT_IN_USE`.
8. Not found: 404 `PRODUCT_NOT_FOUND`, `CATEGORY_NOT_FOUND`, `UNIT_NOT_FOUND`. A duplicate product `code` in one org is accepted (A-INV-01, non-unique index).

## Interfaces

- Endpoints (A7): `POST/GET /products`, `GET /products/lookup`, `GET/PATCH/DELETE /products/{id}`, `GET/POST/PATCH/DELETE /product-categories[/{id}]`, `GET/POST/PATCH/DELETE /v1/units[/{id}]`.
- Tables `inventory.unit`, `inventory.product_category`, `inventory.product`, `inventory.product_stock` (read) in `schema/inventory/V1__inventory_schema.sql`.
- Error codes `PRODUCT_NOT_FOUND`, `CATEGORY_NOT_FOUND`, `UNIT_NOT_FOUND`, `PRODUCT_IN_USE`, `CATEGORY_IN_USE`, `UNIT_IN_USE`, `VALIDATION_ERROR` (`ErrorCode.java`). No events.

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*ProductApiIT' --tests '*InventoryApiIT'` exits 0 (`pageSize=201` -> 400 `VALIDATION_ERROR`; deleting a category with products -> 409 `CATEGORY_IN_USE`; duplicate product code accepted in method `A_INV_01_duplicateCodeAllowed`; rows IT-API-INV-01..10).
- [ ] `./gradlew test --tests '*ArchitectureTests' --tests '*IdempotencyCoverageTest'` exits 0 (every handler of this task has `@RequiresPermission`, every non-GET one `@Idempotent(required=true)`).
- [ ] `./gradlew test --tests '*OpenApiSnapshotTest'` exits 0.

## Tests to write

- `ProductApiIT` (integration): IT-INV-PRD-01..05 (create, list, get, patch, soft delete; lookup keyset paging; product list `balance`); `A_INV_01_duplicateCodeAllowed`.
- `InventoryApiIT` (integration, MockMvc): IT-API-INV-01..10, one method per A7 row: status codes, error codes, permission matrix (403 `FORBIDDEN`), pagination bounds, money and quantities as strings; part of IT-INV-IDEM-3 (missing header -> 400 `VALIDATION_ERROR`).
- `OpenApiSnapshotTest`: subset check against `app/src/test/resources/openapi/inventory.json` (the paths of this task): every path in the snapshot file must equal the generated `/v3/api-docs` entry; generated paths absent from the file are ignored, so other tasks that add endpoints do not break it (D-098).

## Out of scope

- Opening stock (INV-4); stock queries and `GET /stock-batches` (INV-3); role grants in the identity seed (A-INV-04, identity owner).

## Assumptions and open questions

- A-INV-01 (ASSUMED-DEFAULT): `(org_id, product.code)` not unique; test `A_INV_01_duplicateCodeAllowed`. STOP-AND-ASK: no.
- A-GLB-01, A-GLB-02 (ASSUMED-DEFAULT): money as strings; `Idempotency-Key` required. STOP-AND-ASK: no.
- Resolved (D-098): each module owns its own snapshot test; this task creates `com.softwater.inventory.OpenApiSnapshotTest` (same pattern as ledger LG-6 and customers CUST-13).
- Resolved (D-098): `403 FORBIDDEN_ORG` is produced by the global `TenantAccessFilter` (PI-10) for every `/v1/orgs/{orgId}/**` path and asserted per endpoint by TM-13's authorization matrix. This task asserts only the cross-tenant 404 `NOT_FOUND` (RLS) and does not assert `FORBIDDEN_ORG`.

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
| INV-2.1 | Unit and ProductCategory services, repositories, controllers and their API rows | 1 d | IT-API-INV-07..10 methods of `InventoryApiIT` pass |
| INV-2.2 | ProductService CRUD, soft delete guard, lookup keyset, balance, ProductApiIT | 1 d | `./gradlew integrationTest --tests '*ProductApiIT'` exits 0 |
