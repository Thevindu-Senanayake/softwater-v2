---
id: INV-1
summary: Inventory module skeleton, Flyway wiring, RLS proof and DocumentSequence
epic: SW-6
module: inventory
tier: 1
sprint: S3
due: 2026-12-04
estimate_days: 2.5
depends_on: [PI-02, T0-SPIKE-B]
blocks: [INV-2, INV-3, INV-9]
labels: [v2-rewrite, inventory]
spec: specs/05-inventory-and-notifications.md
spec_sections: ["A2 R-INV-01..04", "A3", "A8 I1-I2", "C1 UT-INV-SEQ", "C2 IT-INV-RLS-01, IT-INV-SEQ-01", "INV-1"]
contracts: [com.softwater.platform.api.tenant.TenantContext, com.softwater.platform.api.id.Ids, com.softwater.platform.api.error.BusinessException]
schema_files: [schema/inventory/V1__inventory_schema.sql, schema/inventory/V2__inventory_rls.sql, schema/inventory/V3__inventory_guards.sql]
subtasks:
  - { id: INV-1.1, summary: "Module package-info, Flyway V1..V3 on empty DB, AbstractInventoryIT, InventoryRlsIT", estimate_days: 1 }
  - { id: INV-1.2, summary: "DocumentSequence.reserve with atomic UPDATE RETURNING and DocumentSequenceIT", estimate_days: 1 }
  - { id: INV-1.3, summary: "DocType and format rule with DocumentSequenceFormatTest", estimate_days: 0.5 }
---

## Goal

The `com.softwater.inventory` module exists with its Modulith metadata, its three Flyway migrations apply to an empty Postgres 16, tenant isolation is proven, and the inventory-owned document numbering (`IIS-`, `MRN-`, `MIN-`, `PO-`, `DN-`, `MCN-`) is available race-free. Every later INV task builds on this skeleton.

## Read first

- `specs/00-ARCHITECTURE.md` s3 (modules and schemas), s4 (module rules), s6 (database and Flyway rule, D-007)
- `specs/00-DECISIONS.md` D-007 (one Flyway per module), D-023 (`document_sequence` separate from ledger sequences), D-059 (`forbid_change`, `restrict_app`), D-060 (`rls-exceptions.txt`)
- `specs/05-inventory-and-notifications.md` A1 (v1 mapping row `inventory-service-id-store`), A2 "Documents and numbering" R-INV-01..04, A3 (file table, column notes, trigger replacement table), A8 I1 and I2, C1 row UT-INV-SEQ-01..04, C2 IT-INV-RLS-01 and IT-INV-SEQ-01, Deviations D-INV-05, D-INV-06, card INV-1
- `specs/06-contracts.md` s6 (database migration contract), s8 (`TenantContext.runAs`)
- `schema/inventory/V1__inventory_schema.sql` (`document_sequence`: `org_id`, `type`, `prefix`, `next_no`), `schema/inventory/V2__inventory_rls.sql`, `schema/inventory/V3__inventory_guards.sql`, `schema/rls-exceptions.txt` (`inventory.unit`)
- `contracts/src/main/java/com/softwater/platform/api/tenant/TenantContext.java`, `contracts/src/main/java/com/softwater/platform/api/id/Ids.java`, `contracts/src/main/java/com/softwater/platform/api/error/BusinessException.java`
- `$V1_REPO/src/inventory-service/src/inventory-service-id-store/inventory-service-id-store.repo.ts`, `$V1_REPO/src/inventory-service/src/common/constants/Inventory-service-id-type.ts`

## Preconditions

- PI-02 DONE: `ModuleFlywayRunner` and `platform.enable_tenant_rls`, `platform.grant_app`, `platform.forbid_change`, `platform.restrict_app` exist; `bash tools/validate-schema.sh` prints `SCHEMA VALIDATION: PASS`.
- `schema/inventory/V1..V3` exist (they do).
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `T0-SPIKE-B` provides `ModularityTests` and `AllowedEdgesTest` (app/src/test/java/com/softwater/architecture/).

## Files to create or modify

Paths: `I/` = `app/src/main/java/com/softwater/inventory/`, `IT/` = `app/src/integrationTest/java/com/softwater/`, `UT/` = `app/src/test/java/com/softwater/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `I/package-info.java` | modify (stub created by T0-SPIKE-A, `@ApplicationModule` set by PI-01; content must equal this cell) | `@ApplicationModule(allowedDependencies={"platform::api","identity::api","ledger::api","customers::api"})` |
| `I/internal/sequence/DocumentSequence.java` | create | `reserve(UUID orgId, DocType type, int n)`, `format(DocType, long)` |
| `I/internal/sequence/DocType.java` | create | the six `document_sequence.type` values with their prefixes |
| `IT/inventory/AbstractInventoryIT.java` | create | base class for inventory integration tests on `PostgresTestContainer` (PI-01) |
| `IT/inventory/InventoryRlsIT.java` | create | IT-INV-RLS-01 and Flyway history check |
| `IT/inventory/DocumentSequenceIT.java` | create | IT-INV-SEQ-01 |
| `UT/inventory/sequence/DocumentSequenceFormatTest.java` | create | UT-INV-SEQ-01..04 |
| `app/src/test/resources/allowed-edges.csv` | modify only if the inventory row differs (it must not) | edge list |

## Behaviour

1. Flyway applies `inventory` V1, V2, V3 on an empty database; history table `inventory.flyway_schema_history` holds versions 1, 2, 3 with success.
2. R-INV-01: codes come from `document_sequence(org_id, type)`; types `INVENTORY_INITIAL_STOCK` (`IIS-`), `GRN_ID` (`MRN-`), `INVOICE_ID` (`MIN-`), `PURCHASE_ORDER_ID` (`PO-`), `DEBIT_NOTE_ID` (`DN-`), `GIN_ID` (`MCN-`); numbers start at 1 per org per type.
3. I2 / R-INV-04: `reserve(orgId, type, n)` runs `INSERT ... ON CONFLICT DO NOTHING` then `UPDATE document_sequence SET next_no = next_no + :n WHERE org_id = :org AND type = :t RETURNING next_no - :n` and returns the first number of a contiguous block of `n`.
4. R-INV-02 / D-INV-05: `format(type, no)` = `prefix + zeroPad3(no)` for `no <= 999`, else `prefix + no` (`format(GRN_ID, 1000)` = `MRN-1000`).
5. IT-INV-RLS-01: a second tenant sees zero rows of every tenant table; writing with a foreign `org_id` fails; an empty tenant context returns zero rows and no error.

## Interfaces

- Table `inventory.document_sequence` (`schema/inventory/V1__inventory_schema.sql`); all A3 tables are created by V1..V3.
- No endpoint, no event, no contract symbol implemented.

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*InventoryRlsIT' --tests '*DocumentSequenceIT'` exits 0 (`inventory.flyway_schema_history` has versions 1,2,3 with success; IT-INV-RLS-01; IT-INV-SEQ-01).
- [ ] `./gradlew test --tests '*DocumentSequenceFormatTest' --tests '*ModularityTests' --tests '*AllowedEdgesTest'` exits 0 (UT-INV-SEQ-01..04; `format(GRN_ID, 1000)` equals `MRN-1000`).

## Tests to write

- `DocumentSequenceFormatTest` (unit) UT-INV-SEQ-01..04: n=1 -> `MRN-001`; 999 -> `MRN-999`; 1000 -> `MRN-1000`; 123456 -> `MRN-123456`; each prefix of R-INV-01.
- `DocumentSequenceIT` (integration) IT-INV-SEQ-01: 200 parallel `reserve(INVOICE_ID, 1)` give 200 distinct consecutive numbers; `reserve(..., 50)` returns a contiguous block.
- `InventoryRlsIT` (integration) IT-INV-RLS-01 plus the Flyway history assertion.

## Out of scope

- Any REST controller (INV-2 onward), stock logic (INV-3), ledger calls (INV-4, INV-5, INV-6).

## Assumptions and open questions

- Resolved (D-098): `ModularityTests` and `AllowedEdgesTest` are created by T0-SPIKE-B, a prerequisite of this task (`specs/task-dag.csv`). STOP-AND-ASK: no.
- Resolved (D-098): `AbstractInventoryIT` is a module-local base built on `PostgresTestContainer` (PI-01, an ancestor) with the `asOrg` helper of spec 05 Part C; it does not extend TF-1's `AbstractIntegrationTest`, because TF-1 is not an ancestor of INV-1. The name `AbstractPostgresIT` in spec 05 Part C means `AbstractIntegrationTest` for tasks that depend on TF-1. STOP-AND-ASK: no.
- Resolved (D-098): T0-SPIKE-A creates every module root `package-info.java` stub, PI-01 sets its `@ApplicationModule`, and T0-SPIKE-B the `api`/`api.event` named interfaces; this task only makes the root file equal the cell above. STOP-AND-ASK: no.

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
| INV-1.1 | Module package-info, Flyway V1..V3 on empty DB, AbstractInventoryIT, InventoryRlsIT | 1 d | `./gradlew integrationTest --tests '*InventoryRlsIT'` exits 0 |
| INV-1.2 | DocumentSequence.reserve with atomic UPDATE RETURNING and DocumentSequenceIT | 1 d | `./gradlew integrationTest --tests '*DocumentSequenceIT'` exits 0 |
| INV-1.3 | DocType and format rule with DocumentSequenceFormatTest | 0.5 d | `./gradlew test --tests '*DocumentSequenceFormatTest'` exits 0 |
