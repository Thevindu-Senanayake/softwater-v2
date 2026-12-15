---
id: INV-9
summary: Inventory mapping rows, compat controllers, golden master, end-to-end tests and hardening
epic: SW-6
module: inventory
tier: 2
sprint: S13
due: 2027-02-10
estimate_days: 4
depends_on: [BILL-08, BILL-12, CUST-17, INV-1, INV-2, INV-3, INV-4, INV-5, INV-6, INV-7, INV-8, PI-10, TF-1, TM-01, TM-06A]
blocks: [NOT-6, TM-11B]
labels: [v2-rewrite, inventory, golden-master]
spec: specs/05-inventory-and-notifications.md
spec_sections: ["A8 I13-I14", "C3", "C4", "C5", "C6", "INV-9"]
contracts: [com.softwater.inventory.api.InvoiceBillingApi, com.softwater.inventory.api.GrnSummaryApi, com.softwater.inventory.api.event.GrnReceived, com.softwater.inventory.api.event.GrnReturnPosted, com.softwater.inventory.api.event.GinPosted, com.softwater.inventory.api.event.InvoiceIssued, com.softwater.inventory.api.event.ComplaintCreated]
schema_files: [schema/mapping/v1-to-v2.csv, schema/mapping/not-migrated.csv, schema/mapping/generated-columns.csv]
subtasks:
  - { id: INV-9.1, summary: "Inventory rows in mapping CSVs incl. R-INV-EMPTY, MappingCoversSchemaIT green", estimate_days: 1 }
  - { id: INV-9.2, summary: "Compat controllers behind softwater.compat.v1.http, metrics/traces/audit, README", estimate_days: 1 }
  - { id: INV-9.3, summary: "E2E-INV-01..04 in app/src/e2eTest", estimate_days: 1 }
  - { id: INV-9.4, summary: "GoldenMasterInventoryIT, coverage and mutation gates, perf baseline inventory", estimate_days: 1 }
---

## Goal

The inventory module is release-ready: its v1-to-v2 mapping rows validate, optional `/compat/v1/...` controllers exist behind a flag, the four end-to-end scenarios pass against real billing and ledger, golden-master fixtures replay with v1 flag values, and the coverage, mutation and performance gates are green.

## Read first

- `specs/00-ARCHITECTURE.md` s8 (definition of done), s8a (acceptance rule), s9 DEV-A02
- `specs/00-DECISIONS.md` D-029 (migration tool), D-039 (CI gates), D-073 (mapping CSV validation), D-084 (diff-decision registry), D-092 (external inputs, EXT-1)
- `specs/05-inventory-and-notifications.md` s0.2 (compat flags); A7 column "v1 path"; A8 I13, I14; C3 E2E-INV-01..04; C4 (golden-master fixtures 1-4); C5 (mapping table, R-INV-EMPTY, reconciliation queries); C6 (PERF-INV-02..05, gates); D1 checklist; Deviations D-INV-01..16; Assumptions A-EXT-01, A-PERF-05; card INV-9
- `specs/07-testing-and-migration.md` (golden-master framework, TM-01 perf baseline rule)
- `schema/mapping/v1-to-v2.csv`, `schema/mapping/not-migrated.csv`, `schema/mapping/generated-columns.csv`, `schema/inventory/V1__inventory_schema.sql`
- `tools/validate-mapping.sh`
- `contracts/src/main/java/com/softwater/inventory/api/InvoiceBillingApi.java`, `contracts/src/main/java/com/softwater/inventory/api/GrnSummaryApi.java`
- `$V1_REPO/src/inventory-service/src/invoice/invoice.service.ts`, `$V1_REPO/src/inventory-service/src/grn-return/grn-return.service.ts`

## Preconditions

- INV-1..INV-8 DONE (all their acceptance commands exit 0).
- BILL-08, BILL-12, CUST-17, PI-10 DONE (real bill runs, receipts and `TenantAccessFilter` for E2E-INV-02).
- TM-01 DONE: `tools/ci/check-perf-baseline.sh` exists with suite `inventory`.
- External input EXT-1 (D-092, owner ops): `docs/inputs/EXT-1.md` committed; until then the golden-master part (INV-9.4 first half) is tier 2 and the rest proceeds.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `TM-06A` provides the global `MappingCoversSchemaIT` and `tools/migrate`.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `schema/mapping/v1-to-v2.csv`, `not-migrated.csv`, `generated-columns.csv` | modify (inventory rows only) | C5 mapping |
| `app/src/main/java/com/softwater/inventory/internal/compat/*Controller.java` | create | v1 paths of A7, enabled by `softwater.compat.v1.http=true` |
| `golden-master/inventory/**` | create | C4 fixtures |
| `app/src/integrationTest/java/com/softwater/inventory/GoldenMasterInventoryIT.java` | create | replay |
| `app/src/e2eTest/java/com/softwater/inventory/{InventoryProcureToIssueE2E,InventoryInstallmentCycleE2E,InventoryComplaintInvoiceE2E,InventoryReturnReverseE2E}.java` | create | E2E-INV-01..04 |
| `inventory/README.md` | create | flags and perf numbers |

## Behaviour

1. C5: inventory mapping rows per the C5 table (v1 `stock` -> `stock_batch`, `stock_ledger` -> `stock_movement` with `movement_type` from reference prefix, derived `product_stock`, `inventory_service_id_store` -> `document_sequence`); rule R-INV-EMPTY asserts `complaint_installment` and `complaint_invoice_detail` empty.
2. I14: `/compat/v1/...` controllers map the A7 "v1 path" column onto the v2 services only when `softwater.compat.v1.http=true` (default `false`).
3. Metrics, traces and audit entries on GRN, GIN and invoice run; README documents the three compat flags and perf numbers.
4. C3 E2E-INV-01 procure-to-issue incl. OBSERVER `GET /products` 200 and `POST /purchase-orders` 403 `FORBIDDEN`; E2E-INV-02 invoice (down payment 1,000; 3 installments) through two bill runs, then cancel of the second run restores SCHEDULE and `posted_amount`; E2E-INV-03 complaint to invoice; E2E-INV-04 return and reverse nets the ledger to zero.
5. C4: `GoldenMasterInventoryIT` replays `invoice-calc`, `stock`, `grn`, `grn-return`, `gin` fixtures with v1 flag values (`grn-return-amount=true`) and fails on any diff without a `D-INV-xx`/`D-NOT-xx` registry entry.

## Interfaces

- All of A4 (`InvoiceBillingApi`, `GrnSummaryApi`, inventory events) exercised end to end; property `softwater.compat.v1.http`; perf suite `inventory`, baseline `specs/perf-baseline-inventory.json`.

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*MappingCoversSchemaIT'` exits 0 (inventory rows) and `bash tools/validate-mapping.sh` prints `MAPPING VALIDATION: PASS`.
- [ ] `./gradlew integrationTest --tests '*GoldenMasterInventoryIT'` exits 0.
- [ ] `./gradlew e2eTest --tests '*InventoryProcureToIssueE2E' --tests '*InventoryInstallmentCycleE2E' --tests '*InventoryComplaintInvoiceE2E' --tests '*InventoryReturnReverseE2E'` exits 0 (E2E-INV-01..04).
- [ ] `./gradlew jacocoTestCoverageVerification` exits 0 (85 % line, 75 % branch on `inventory.internal.*`, 95 % on `InvoiceCalculator`) and `./gradlew pitest -Pmutation.targetClasses='com.softwater.inventory.internal.invoice.InvoiceCalculator'` exits 0 with mutationThreshold 70.
- [ ] `bash tools/ci/check-schema.sh` exits 0.
- [ ] `bash tools/ci/check-perf-baseline.sh inventory` exits 0 (PERF-INV-02..05 p95 within target and within 120 % of `specs/perf-baseline-inventory.json`; the first accepted run is committed alone as "perf-baseline-inventory").

## Tests to write

- E2E (`app/src/e2eTest`): the four classes above, E2E-INV-01..04.
- Integration: `GoldenMasterInventoryIT`; inventory rows covered by `MappingCoversSchemaIT`.
- Performance: PERF-INV-02 (500 connections x 5 details < 20 s), -03, -04 (CSV 50,000 batches first byte < 1 s), -05 (page of 50 < 60 ms with 100,000 products).

## Out of scope

- v1-side capture scripts (07); billing bill-run logic (04); notifications hardening (NOT-6).

## Assumptions and open questions

- A-EXT-01 (STOP-AND-ASK, golden-master part only): no anonymised v1 snapshot provider yet; acceptance item 2 waits for `docs/inputs/EXT-1.md`. STOP-AND-ASK: yes.
- A-INV-07 (ASSUMED-DEFAULT): finance accepts D-INV-03, D-INV-10, D-INV-12, D-INV-14, logged in the diff-decision log. STOP-AND-ASK: no.
- Resolved (D-098): `MappingCoversSchemaIT` is created by TM-06A and the PIT configuration with `-Pmutation.targetClasses` by TM-01; both are ancestors of INV-9. STOP-AND-ASK: no.
- OQ-2 (this brief): the card says "Modify: nothing outside the module" but creates rows in `schema/mapping/*.csv`. Default: edit inventory rows only. STOP-AND-ASK: no.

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
| INV-9.1 | Inventory rows in mapping CSVs incl. R-INV-EMPTY, MappingCoversSchemaIT green | 1 d | `bash tools/validate-mapping.sh` prints `MAPPING VALIDATION: PASS` and `MappingCoversSchemaIT` exits 0 |
| INV-9.2 | Compat controllers behind softwater.compat.v1.http, metrics/traces/audit, README | 1 d | `test -f inventory/README.md` and `bash tools/ci/check-schema.sh` exit 0 |
| INV-9.3 | E2E-INV-01..04 in app/src/e2eTest | 1 d | the `./gradlew e2eTest` command of acceptance item 3 exits 0 |
| INV-9.4 | GoldenMasterInventoryIT, coverage and mutation gates, perf baseline inventory | 1 d | acceptance items 2, 4 and 6 exit 0 |
