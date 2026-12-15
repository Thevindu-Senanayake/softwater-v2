---
id: CUST-3
summary: Customer and connection id stores and typed code allocation with legacy formatter
epic: SW-5
module: customers
tier: 1
sprint: S4
due: 2026-12-11
estimate_days: 2
depends_on: [CUST-1, PI-07, TF-1]
blocks: [CUST-10A, CUST-13, CUST-4, CUST-6]
labels: [v2-rewrite, customers]
spec: specs/03-customers.md
spec_sections: ["3", "3.1", "3.2", "7", "10", "CUST-3"]
contracts: [com.softwater.platform.api.error.ErrorCode, com.softwater.platform.api.error.BusinessException, com.softwater.platform.api.idempotency.Idempotent, com.softwater.platform.api.security.RequiresPermission, com.softwater.platform.api.security.Permission, com.softwater.platform.api.audit.AuditLog]
schema_files: [schema/customers/V1__customers_ids_people.sql]
subtasks:
  - { id: CUST-3.1, summary: "CodeType, CodeFormatPolicy and LegacyCodeFormatter with LegacyCodeFormatterTest", estimate_days: 0.5 }
  - { id: CUST-3.2, summary: "EntityIdStore and CodeAllocator atomic block allocation with concurrency IT", estimate_days: 1 }
  - { id: CUST-3.3, summary: "IdStoreController PUT and GET endpoints with IdStoreControllerIT and IdStoreReadApiIT", estimate_days: 0.5 }
---

## Goal

Customers and connections get per-org ids `<prefix><next_id>` and all typed codes (`LO-007`, `202005`, `RECON-001`) are allocated atomically inside the business transaction, removing the v1 read-then-increment race. Admins set id prefixes through two PUT endpoints. Every later create path (customers, connections, plans, agents) uses these allocators.

## Read first

- `specs/00-ARCHITECTURE.md` s4 (module rules), s5 (IDs, errors, idempotency D-082)
- `specs/00-DECISIONS.md` D-016 (error status policy), D-023 (reference sequences: customers keep their own stores), D-040 (permission mapping, `META_FULL`), D-082
- `specs/03-customers.md` s3.1 (entity ids, atomic `update ... returning`), s3.2 (CodeType table, legacy format, golden examples, `CodeFormatPolicy`, bulk allocation), s7 row `PUT /customer-id-store` (`IT-API-CUST-01`), s7 intro (base path, errors), s10 (metric `customers.ids.allocated{type}`, audit of id-store changes), Deviations D-CUST-01, card CUST-3
- `specs/06-contracts.md` s7 (codes `CUSTOMER_ID_MUST_BE_SETUP_BY_ADMIN`, `CONNECTION_ID_MUST_BE_SETUP_BY_ADMIN`, `ID_ALREADY_EXISTED`, all 400)
- `contracts/src/main/java/com/softwater/platform/api/error/ErrorCode.java`, `contracts/src/main/java/com/softwater/platform/api/idempotency/Idempotent.java`, `contracts/src/main/java/com/softwater/platform/api/security/RequiresPermission.java`, `contracts/src/main/java/com/softwater/platform/api/audit/AuditLog.java`
- `schema/customers/V1__customers_ids_people.sql` (`customer_id_store`, `connection_id_store`, `common_id_store`)
- `$V1_REPO/src/connection-service/src/connection-id-store/connection-id-store.service.ts`, `$V1_REPO/src/connection-service/src/connection-common-id-store/connection-common-id-store.repo.ts`, `$V1_REPO/src/auth-user-service/src/customer-id-store/customer-id-store.service.ts`

## Preconditions

- CUST-1 DONE: `./gradlew integrationTest --tests '*SchemaIT'` exits 0.
- PI-07 DONE (`@Idempotent` mechanism, `AuditLog`): `./gradlew integrationTest --tests '*IdempotencyIT'` exits 0.
- TF-1 DONE (`FakeAuditLog` for unit tests).

## Files to create or modify

Paths: `C/` = `app/src/main/java/com/softwater/customers/internal/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `C/ids/CodeType.java` | create | enum of s3.2 table rows (prefix, digits) |
| `C/ids/CodeFormatPolicy.java` | create | `LEGACY`, `PAD3_NO_TRUNCATE` |
| `C/ids/LegacyCodeFormatter.java` | create | pure formatter |
| `C/ids/EntityIdStore.java` | create | customer and connection id blocks |
| `C/ids/CodeAllocator.java` | create | typed code blocks from `common_id_store` |
| `C/web/IdStoreController.java` | create | two PUT endpoints and the two GET coverage endpoints |
| `app/src/test/java/com/softwater/customers/internal/ids/LegacyCodeFormatterTest.java` | create | unit |
| `app/src/integrationTest/java/com/softwater/customers/CodeAllocatorConcurrencyIT.java`, `IdStoreControllerIT.java`, `IdStoreReadApiIT.java` | create | integration (`IdStoreReadApiIT` = IT-API-CUST-51) |

## Behaviour

1. Entity id = `prefix + next_id`, no padding. Allocation of `n` ids runs `update customers.connection_id_store set next_id = next_id + :n, updated_at = now() where org_id = :org returning next_id - :n` (same for `customer_id_store`) inside the caller's transaction, giving the block `[start, start+n)`; a rollback releases the numbers (no gaps allowed).
2. Missing customer store -> 400 `CUSTOMER_ID_MUST_BE_SETUP_BY_ADMIN`; missing connection store -> 400 `CONNECTION_ID_MUST_BE_SETUP_BY_ADMIN`.
3. `common_id_store` rows are created lazily with `next_id = 1`; `CodeAllocator` uses the same `update ... returning` for a block of `n`; the i-th item (callers order by `premises_number asc`) gets `start + i`.
4. CodeType prefixes/digits: LOAN_ID `LO-` `0000`; CONNECTION_PAYMENT_ID `CONC-` `0000`; CONNECTION_PAYMENT_CODE `CONC-` `000`; FUND_ID `FU-` `0000`; RECOVERY_CODE `RECV-` `0000`; FUND_CATEGORY_ID `202` `000`; RECONNECT_CONNECTION `RECON-` `000`; CONCESSION_ID `CON-` `000`; SUPPLIER_ID `201` `000`; AGENT_ID `203` `000`; AGENT_SUBSCRIPTION_CODE `101` `000`. FUND_VOUCHER, CREDIT_INVOICE_ID, METER_READING_AND_BALANCE_MIGRATOR are NOT in this enum (billing, D-049).
5. `LEGACY`: if `nextId < 10^len(digits) - 1` return `prefix + (digits + nextId).slice(-3)` (always last 3 chars) else `prefix + nextId`. Golden: `LOAN_ID,7 -> LO-007`; `LOAN_ID,123 -> LO-123`; `LOAN_ID,1234 -> LO-234`; `FUND_CATEGORY_ID,5 -> 202005`; `CONCESSION_ID,999 -> CON-999`; `CONCESSION_ID,1000 -> CON-1000`.
6. `PAD3_NO_TRUNCATE` (default, property `customers.ids.format-policy`, D-CUST-01) = `prefix + leftPad(nextId, 3, '0')`; identical to LEGACY below 1000.
7. `PUT /v1/orgs/{orgId}/customer-id-store` and `PUT /v1/orgs/{orgId}/connection-id-store`, body `{prefix, nextId}`, permission `META_FULL`, `@Idempotent(required = true)`, return the store; a prefix already used -> 400 `ID_ALREADY_EXISTED`. Each change writes `AuditLog.record(...)`.
8. Counter `customers.ids.allocated{type}` is incremented per allocation.
- Coverage endpoint (spec 03 s7): `GET /customer-id-store` and `GET /connection-id-store` (`META_READ`) return `{prefix, nextId}` of the tenant's store, 404 `NOT_FOUND` when not set up (v1 `getByOrgId`, `$V1_REPO/src/connection-service/src/connection-id-store/connection-id-store.service.ts` lines 28-30).

## Interfaces

- Endpoints of Behaviour 7 (test id `IT-API-CUST-01` is completed by CUST-13).
- Tables `customers.customer_id_store`, `customers.connection_id_store`, `customers.common_id_store` (`schema/customers/V1__customers_ids_people.sql`).
- `ErrorCode` values above (`contracts/src/main/java/com/softwater/platform/api/error/ErrorCode.java`).

## Acceptance criteria

- [ ] `./gradlew test --tests '*LegacyCodeFormatterTest'` exits 0 (all s3.2 examples, both policies).
- [ ] `./gradlew integrationTest --tests '*CodeAllocatorConcurrencyIT'` exits 0 (50 threads allocate 1,000 ids: no duplicate, no gap; rollback releases numbers).
- [ ] `./gradlew integrationTest --tests '*IdStoreControllerIT'` exits 0 (missing store -> 400 codes).
- [ ] `./gradlew integrationTest --tests '*IdStoreReadApiIT'` exits 0 (`IT-API-CUST-51`).

## Tests to write

- `LegacyCodeFormatterTest` (unit): every golden example of Behaviour 5, plus 998/999/1000 and 9998/9999/10000 for both digit lengths, under both policies.
- `CodeAllocatorConcurrencyIT` (concurrency): 50 threads x 20 allocations; ids unique and contiguous; a rolled-back transaction leaves `next_id` unchanged.
- `IdStoreControllerIT` (integration): PUT both stores; duplicate prefix -> 400 `ID_ALREADY_EXISTED`; allocation without a store -> 400 `CUSTOMER_ID_MUST_BE_SETUP_BY_ADMIN` / `CONNECTION_ID_MUST_BE_SETUP_BY_ADMIN`; missing `Idempotency-Key` -> 400 `VALIDATION_ERROR`.
- `IT-API-CUST-51` (`IdStoreReadApiIT`): returns the stored prefix and next id; 404 before setup; another tenant's store is never returned.

## Out of scope

- Customer creation (CUST-4); connection creation (CUST-6); billing document codes (`ReferenceSequenceApi`, D-049); golden-master G4 replay (CUST-15).

## Assumptions and open questions

- A-PRM-01 / D-040: id-store endpoints use `META_FULL` (v1 had an empty permission list). Not STOP-AND-ASK.
- D-CUST-01: default `PAD3_NO_TRUNCATE`; `LEGACY` stays selectable. Not STOP-AND-ASK.
- s3.1 says "Duplicate prefix -> `ID_ALREADY_EXISTED`"; the scope of "duplicate" (same org across the two stores, or across orgs) is not stated. Default: duplicate within the same store table and org. STOP-AND-ASK if the v1 files above show a different scope.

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
| CUST-3.1 | CodeType, CodeFormatPolicy and LegacyCodeFormatter with LegacyCodeFormatterTest | 0.5 d | `./gradlew test --tests '*LegacyCodeFormatterTest'` exits 0 |
| CUST-3.2 | EntityIdStore and CodeAllocator atomic block allocation with concurrency IT | 1 d | `./gradlew integrationTest --tests '*CodeAllocatorConcurrencyIT'` exits 0 |
| CUST-3.3 | IdStoreController PUT and GET endpoints with IdStoreControllerIT and IdStoreReadApiIT | 0.5 d | `./gradlew integrationTest --tests '*IdStoreControllerIT' --tests '*IdStoreReadApiIT'` exits 0 |
