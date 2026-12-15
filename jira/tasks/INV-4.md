---
id: INV-4
summary: Opening stock, purchase orders, GRN with ledger posting and GrnSummaryApi
epic: SW-6
module: inventory
tier: 1
sprint: S6
due: 2026-12-23
estimate_days: 4
depends_on: [CUST-2, INV-2, INV-3, PI-06, TF-1, TF-2, TF-4]
blocks: [INV-5, INV-6, INV-9]
labels: [v2-rewrite, inventory]
spec: specs/05-inventory-and-notifications.md
spec_sections: ["A2 R-INV-03, R-INV-06, R-INV-12, R-INV-13, R-INV-13a, R-INV-13b", "A4.2", "A6 OPENING_STOCK, GRN", "A7 PO/GRN rows", "A8 I5-I7", "INV-4"]
contracts: [com.softwater.ledger.api.PostingApi, com.softwater.ledger.api.PostingCommand, com.softwater.ledger.api.PostingPair, com.softwater.ledger.api.AccountRef, com.softwater.ledger.api.FixedAccount, com.softwater.ledger.api.AccountType, com.softwater.ledger.api.Book, com.softwater.ledger.api.PostedEntry, com.softwater.customers.api.PartyQuery, com.softwater.platform.api.event.EventPublisher, com.softwater.inventory.api.event.GrnReceived, com.softwater.inventory.api.GrnSummaryApi, com.softwater.platform.api.idempotency.Idempotent, com.softwater.platform.api.security.RequiresPermission]
schema_files: [schema/inventory/V1__inventory_schema.sql]
subtasks:
  - { id: INV-4.1, summary: "Opening stock in ProductService.create with StockEngine and OPENING_STOCK posting", estimate_days: 1 }
  - { id: INV-4.2, summary: "PurchaseOrderService create/list/get/status machine and controller", estimate_days: 1 }
  - { id: INV-4.3, summary: "GrnService.create with batches, movements, GRN posting, GrnReceived", estimate_days: 1 }
  - { id: INV-4.4, summary: "GrnSummaryService, grns/with-po, GRN list/get, idempotency replay, API rows", estimate_days: 1 }
---

## Goal

Stock enters inventory: a product can be created with opening stock, purchase orders follow the R-INV-12 status machine, a PO converts to a GRN that creates batches and movements and posts the ledger entry, and billing reads GRN summaries through `GrnSummaryApi`. Every document and its ledger posting commit or roll back together.

## Read first

- `specs/00-ARCHITECTURE.md` s4 (module rules; outbox `publish`), s5 (idempotency, errors)
- `specs/00-DECISIONS.md` D-052 (`GrnLine` product code and total cost), D-062 (`PostedEntry.empty()`), D-079 (fakes), D-082 (idempotency)
- `specs/05-inventory-and-notifications.md` s0.4 (ledger usage); A2 R-INV-03, R-INV-06, R-INV-12, R-INV-13, R-INV-13a, R-INV-13b; A4.2; A4.3 row `GrnReceived`; A6 notation and rows OPENING_STOCK and GRN; A7 rows `POST /products` (opening stock), `/purchase-orders*`, `/grns*` (IT-API-INV-14..20); A8 I5, I6, I7; C2 IT-INV-PRD-06, IT-INV-PO-01..04, IT-INV-GRN-01..05, IT-INV-GRN-SUM-1..2, IT-INV-IDEM-1..2; Deviations D-INV-06, D-INV-10, D-INV-12; Assumptions A-INV-05, A-INV-07; card INV-4
- `specs/06-contracts.md` s5 (event catalogue row `GrnReceived`), s10 (fakes)
- `schema/inventory/V1__inventory_schema.sql` (`purchase_order`, `purchase_order_detail`, `grn`, `stock_batch`, `stock_movement`, `document_sequence`)
- `contracts/src/main/java/com/softwater/ledger/api/PostingApi.java`, `PostingCommand.java`, `PostingPair.java`, `AccountRef.java`, `FixedAccount.java`
- `contracts/src/main/java/com/softwater/customers/api/PartyQuery.java` (`supplier`, `suppliers`), `contracts/src/main/java/com/softwater/inventory/api/GrnSummaryApi.java`, `contracts/src/main/java/com/softwater/inventory/api/event/GrnReceived.java`
- `$V1_REPO/src/inventory-service/src/product/product.service.ts`, `$V1_REPO/src/inventory-service/src/purchase-order/purchase-order.service.ts`, `$V1_REPO/src/inventory-service/src/grn/grn.service.ts`

## Preconditions

- INV-2 and INV-3 DONE: `./gradlew integrationTest --tests '*ProductApiIT' --tests '*StockEngineIT'` exits 0.
- Fakes present: `FakePostingApi` (TF-2), `FakePartyQuery` (CUST-2), `FakeEventPublisher` (TF-1), `FakeGrnSummaryApi` (TF-4); `./gradlew test --tests '*FakeConformanceTest'` exits 0.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-06` provides the real `EventPublisher` and outbox used by integration tests.

## Files to create or modify

Paths: `I/` = `app/src/main/java/com/softwater/inventory/`, `IT/` = `app/src/integrationTest/java/com/softwater/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `I/internal/purchasing/{PurchaseOrderService,GrnService,GrnSummaryService,PurchaseOrderController,GrnController}.java` | create | PO, GRN, `GrnSummaryApi` implementation |
| `I/internal/product/ProductService.java` | modify | opening stock (R-INV-06) |
| `IT/inventory/purchasing/{PurchaseOrderIT,GrnIT}.java` | create | PO and GRN tests |
| `IT/inventory/product/OpeningStockIT.java` | create | IT-INV-PRD-06 |
| `IT/inventory/InventoryApiIT.java` | modify | rows IT-API-INV-14..20 |
| `app/src/testFixtures/java/com/softwater/inventory/testfixtures/FakeGrnSummaryApi.java` | modify only when the contract changes | keep the TF-4 fake in sync |

## Behaviour

1. R-INV-06: `POST /products` with `openingStock` creates one `stock_batch` (`is_initial_stock=true`, `initial_qty=quantity`, no GRN), one movement through `StockEngine` (+quantity, `is_initial_stock=true`, `reference=null`) and, only if `cost x quantity > 0`, one posting A6 OPENING_STOCK: `Leg.normal(fixed(ASSET_INVENTORY))` -> `Leg.normal(fixed(EQUITY_INITIAL_BALANCE))`, `sourceRef` = `IIS-nnn` (counter increments, R-INV-03), key `inv-opening:{batchId}`, remark per A6. Zero cost posts nothing and does not fail.
2. R-INV-12: PO statuses `PENDING`, `REJECTED`, `APPROVED`, `SWITCHED`, `CANCELED`; allowed `PENDING -> APPROVED|REJECTED|CANCELED`, `APPROVED -> CANCELED`; others -> 409 `INVALID_PO_TRANSITION`. `SWITCHED` is set only by GRN creation.
3. R-INV-13: PO `netAmount = Σ(cost x quantity)`, detail `totalCost = cost x quantity`; `supplierAccountCode` copied from `PartyQuery.supplier` at creation; unknown supplier 404 `SUPPLIER_NOT_FOUND`, unknown product 404 `PRODUCT_NOT_FOUND`.
4. R-INV-13a: `POST /grns {purchaseOrderId, description?}`: GRN id = PO id, code from `GRN_ID`, `netAmount` = Σ PO details, supplier copied, PO set `SWITCHED`; one batch per detail; one `+quantity` movement per batch with `reference = grnCode`. PO in `SWITCHED`, `REJECTED`, `CANCELED` -> 409 `PO_NOT_CONVERTIBLE`; GRN already exists -> 409 `GRN_ALREADY_EXISTS`; `PENDING` and `APPROVED` allowed.
5. GRN posting A6 row GRN: `INV` -> `SUP` (`AccountRef.named(supplier.accountCode, AccountType.LIABILITY, supplier.name)`), amount `grn.netAmount`, remark = description, key `grn:{grnId}`, `Book.GENERAL`; then `EventPublisher.publish(GrnReceived)`. A throwing `PostingApi` rolls back batches, movements and PO status.
6. R-INV-13b: `GET /grns/with-po?supplierId` lists GRNs `{code,id,type:'grn'}` then POs with `advancedPayment` `{code,id,type:'po'}`, paged.
7. `GrnSummaryApi.summaries` per A4.2: at most 500 ids else `IllegalArgumentException("chunk too large")`; `lines` empty unless `includeDetails`; `GrnLine.productCode` from `product.code`, `totalCost = quantityOnHand x unitCost`; `netAmount` original, `returnedAmount` = `grn.returned_amount`.
8. All POST/PATCH handlers carry `@Idempotent(required = true)`; permissions per A7 (`PO_FULL`, `PO_READ`, `PO_TO_GRN`, `GRN_READ`, `PRODUCT_FULL`).

## Interfaces

- Endpoints: `POST/GET /purchase-orders`, `GET /purchase-orders/{id}`, `PATCH /purchase-orders/{id}/status`, `POST/GET /grns`, `GET /grns/{id}`, `GET /grns/with-po`; `POST /products` (opening stock part).
- Contract implemented: `com.softwater.inventory.api.GrnSummaryApi`. Event `GrnReceived` (outbox, ASYNC).
- Tables `purchase_order`, `purchase_order_detail`, `grn`, `stock_batch`, `stock_movement`, `document_sequence`.

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*GrnIT' --tests '*PurchaseOrderIT' --tests '*OpeningStockIT'` exits 0 (GRN posts exactly one `PostingCommand` equal to the A6 row, fields asserted on `FakePostingApi`; replay of `POST /grns` with the same key creates one GRN, IT-INV-IDEM-1; second conversion -> 409 `GRN_ALREADY_EXISTS`; `CANCELED` PO -> 409 `PO_NOT_CONVERTIBLE`; throwing `PostingApi` rolls back batches, movements and PO status; zero-cost opening stock posts nothing and does not fail; `A_INV_05_pendingPoConvertible`; IT-INV-GRN-SUM-1..2).
- [ ] `./gradlew test --tests '*FakeConformanceTest'` exits 0 (`FakeGrnSummaryApi` of TF-4 still implements `GrnSummaryApi`).

## Tests to write

- `OpeningStockIT`: IT-INV-PRD-06 (batch, movement, OPENING_STOCK command, `IIS-` increment, rollback when `PostingApi` throws, zero cost).
- `PurchaseOrderIT`: IT-INV-PO-01..04 (net amount, status machine, `advancedPayment` listing, unknown product 404).
- `GrnIT`: IT-INV-GRN-01..05, IT-INV-GRN-SUM-1..2, IT-INV-IDEM-1, IT-INV-IDEM-2 (same key other body -> 409 `IDEMPOTENCY_KEY_REUSED`), `A_INV_05_pendingPoConvertible`.
- `InventoryApiIT`: IT-API-INV-14..20.
- `OpeningStockIT`, `PurchaseOrderIT`, `GrnIT` and `InventoryApiIT` declare `FakePostingApi` (TF-2, with its failure injection for the rollback cases) and `FakePartyQuery` (CUST-2, scripted suppliers) as `@Primary` beans in a nested `@TestConfiguration`; the real ledger and customers implementations are not prerequisites of this task (D-098).

## Out of scope

- GRN returns and GIN (INV-5); invoices (INV-6); v1 `payGRNs` (not carried over).

## Assumptions and open questions

- A-INV-05 (ASSUMED-DEFAULT): `PENDING` PO convertible; test `A_INV_05_pendingPoConvertible`. STOP-AND-ASK: no.
- A-INV-07 (ASSUMED-DEFAULT): finance accepts D-INV-10 and D-INV-12. STOP-AND-ASK: no.
- OQ-1 (this brief): the card does not say which sprint-S5 role grants exist for `PO_TO_GRN` and `GRN_READ`; A-INV-04 places grants in the identity seed. Default: tests grant the permissions through the TF-1 test principals. STOP-AND-ASK: no.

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
| INV-4.1 | Opening stock in ProductService.create with StockEngine and OPENING_STOCK posting | 1 d | `./gradlew integrationTest --tests '*OpeningStockIT'` exits 0 |
| INV-4.2 | PurchaseOrderService create/list/get/status machine and controller | 1 d | `./gradlew integrationTest --tests '*PurchaseOrderIT'` exits 0 |
| INV-4.3 | GrnService.create with batches, movements, GRN posting, GrnReceived | 1 d | IT-INV-GRN-01..05 methods of `GrnIT` pass |
| INV-4.4 | GrnSummaryService, grns/with-po, GRN list/get, idempotency replay, API rows | 1 d | `./gradlew integrationTest --tests '*GrnIT'` and `./gradlew test --tests '*FakeConformanceTest'` exit 0 |
