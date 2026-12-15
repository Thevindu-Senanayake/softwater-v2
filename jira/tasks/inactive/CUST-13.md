---
id: CUST-13
summary: Customers REST completion - permissions, idempotency, 501 route, OpenAPI snapshot, API tests
epic: SW-5
module: customers
tier: 2
sprint: S11
due: 2027-01-25
estimate_days: 3
depends_on: [CUST-10A, CUST-10B, CUST-11, CUST-12, CUST-3, CUST-4, CUST-5, CUST-6, CUST-7, CUST-8, CUST-9, PI-10, TF-1]
blocks: [BILL-27B, CUST-17, TM-09, TM-11A]
labels: [v2-rewrite, customers, api]
spec: specs/03-customers.md
spec_sections: ["7", "9.2", "11", "CUST-13"]
contracts: [com.softwater.platform.api.idempotency.Idempotent, com.softwater.platform.api.security.RequiresPermission, com.softwater.platform.api.security.Permission, com.softwater.platform.api.error.ErrorCode]
schema_files: []
subtasks:
  - { id: CUST-13.1, summary: "Annotations on every handler, 501 DELETE route, error mapping, readonly-posts rows, OpenAPI snapshot", estimate_days: 1 }
  - { id: CUST-13.2, summary: "CustomersApiIT with one display name per s7 row (IT-API-CUST-01..44)", estimate_days: 1 }
  - { id: CUST-13.3, summary: "SecurityIT, ReadOnlyPostNoWriteIT rows and IdemCustIT (IT-IDEM-CUST-1..4)", estimate_days: 1 }
---

## Goal

Every customers REST endpoint of s7 has its permission, the D-082 idempotency rule, OpenAPI documentation, error mapping to RFC 7807 with the `ErrorCode` statuses, and one `IT-API-CUST-nn` test; `DELETE /connections/{id}` answers 501. Security and idempotency coverage tests prove the module meets `specs/00-ARCHITECTURE.md` s8 item 1.

## Read first

- `specs/00-ARCHITECTURE.md` s5 (API, errors, tenancy semantics, auth, idempotency rule D-082), s8 (definition of done item 1), s8a
- `specs/00-DECISIONS.md` D-016 (error statuses), D-018 (cross-tenant semantics), D-022 (permission annotations), D-040 (permissions for v1 endpoints without permissions), D-082
- `specs/03-customers.md` s7 complete (intro, table with permissions, idempotency and test ids, error statuses paragraph, background jobs paragraph), s9 intro (test id scheme), s9.2 bullets `IT-IDEM-CUST-1..4`, `SecurityIT`, s11 fifth item, Assumptions A-PRM-01, A-IDN-02, Deviations DEV-B17, card CUST-13
- `specs/06-contracts.md` s7 (error-code catalogue), s7a (cross-cutting rules)
- `contracts/src/main/java/com/softwater/platform/api/idempotency/Idempotent.java`, `contracts/src/main/java/com/softwater/platform/api/security/RequiresPermission.java`, `contracts/src/main/java/com/softwater/platform/api/security/Permission.java`, `contracts/src/main/java/com/softwater/platform/api/error/ErrorCode.java`

## Preconditions

- CUST-3..CUST-12 DONE (all customers controllers exist): `./gradlew integrationTest --tests 'com.softwater.customers.*'` exits 0.
- PI-10 DONE (org management; real tenants for `FORBIDDEN_ORG` / cross-tenant tests).
- PI-07 (ancestor) delivered `IdempotencyCoverageTest`, `ReadOnlyPostNoWriteIT` and `app/src/test/resources/readonly-posts.txt`.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/main/java/com/softwater/customers/internal/web/*` | modify | `@RequiresPermission`, `@Idempotent(required = true)` on every POST/PUT/PATCH/DELETE except read-only POSTs; OpenAPI annotations; `DELETE /connections/{id}` -> 501 |
| `app/src/main/java/com/softwater/customers/internal/web/ProblemMapper` registrations | modify | customers error codes -> RFC 7807 with `ErrorCode` status |
| `app/src/test/resources/openapi/customers.json` | create | OpenAPI snapshot |
| `app/src/test/resources/readonly-posts.txt` | modify | rows `POST /connections/search/count`, `POST /connections/search/data`, `POST /connections/with-latest-readings` |
| `app/src/test/java/com/softwater/customers/OpenApiSnapshotTest.java` | create | snapshot comparison |
| `app/src/integrationTest/java/com/softwater/customers/{CustomersApiIT,SecurityIT,IdemCustIT}.java` | create | integration |

## Behaviour

1. Every row of the s7 table exists with the listed permission (R = `*_READ`, F = `*_FULL`, default-deny mapping A-PRM-01); base `/v1/orgs/{orgId}`; path org different from the JWT tenant -> 403 `FORBIDDEN_ORG`; resource of another tenant -> 404 `NOT_FOUND` (transfer customer: `CUSTOMER_NOT_FOUND`).
2. Every POST/PUT/PATCH/DELETE handler carries `@Idempotent(required = true)` (missing header -> 400 `VALIDATION_ERROR`; same key with another body -> 409 `IDEMPOTENCY_KEY_REUSED`) except the three read-only POSTs listed in `readonly-posts.txt`, which carry no annotation and write no row.
3. `DELETE /connections/{id}` is annotated `@Idempotent` and answers `501 NOT_IMPLEMENTED`.
4. Errors are RFC 7807 with `code`, `known`, `params`, `timestamp`; statuses from `ErrorCode` (v1 codes 400, `NOT_FOUND` 404, `INVALID_READING_DIFFERENCE` 422, `TARIFF_NOT_FOUND` 404, `SAME_CUSTOMER` 409, `CUSTOMER_NOT_FOUND` 404, `CONNECTION_NOT_ACTIVE` 409, `INVALID_INSTALLMENT_COUNT` 422, `NO_TARIFF_RATES` 422, `NOT_IMPLEMENTED` 501).
5. Money in JSON is a string with 2 decimals (input accepts string or number); lists `page` (1-based), `pageSize` default 20, max 200, response `{count, data}`.
6. Billing-served rows (`/reconnect`, `/meter-readings*`, `/balances`, `/connections/agent/{id}`, `/connection-report/*`, `/bill-report/utility-bill`, `/transaction-doc-count`) are NOT implemented by customers; their `IT-API-CUST-16`, `-23`, `-24`, `-25` display names assert that customers exposes no such route.

## Interfaces

- All endpoints of `specs/03-customers.md` s7; annotations `@RequiresPermission`, `@Idempotent`; `ErrorCode`.
- `app/src/test/resources/readonly-posts.txt` (platform-owned file, customers rows only).

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*CustomersApiIT' --tests '*SecurityIT'` exits 0 (`IT-API-CUST-01..` one display name per s7 row; `SecurityIT`: 401 without token, 403 wrong permission, 403 `FORBIDDEN_ORG`, 404 other tenant).
- [ ] `./gradlew test --tests '*OpenApiSnapshotTest' --tests '*IdempotencyCoverageTest'` exits 0 (includes ArchUnit `customersMutationsAreIdempotent`).
- [ ] `./gradlew integrationTest --tests '*ReadOnlyPostNoWriteIT' --tests '*IdemCustIT'` exits 0 (`IT-IDEM-CUST-1..4`).

## Tests to write

- `CustomersApiIT` (integration): one display name `IT-API-CUST-nn` per s7 row (01..44), asserting status, body shape and listed errors.
- `SecurityIT` (integration, package `com.softwater.customers`): every s7 endpoint incl. read-only POSTs without token -> 401; wrong permission -> 403; path org mismatch -> 403 `FORBIDDEN_ORG`; other tenant's id -> 404.
- `IdemCustIT` (integration): `IT-IDEM-CUST-1` `POST /connections` replay returns stored response, one `ConnectionCreated` outbox row; `-2` `POST /loans` replay -> same `taskId`, one `LoanCreated`; `-3` `POST /connections/{id}/disconnect` replay -> single transition; `-4` `POST /concessions/{id}/approve` replay -> one `ConcessionApproved`, a different key afterwards -> `ALREADY_APPROVED`; missing key -> 400 `VALIDATION_ERROR`; same key different body -> 409 `IDEMPOTENCY_KEY_REUSED`.
- ArchUnit rule `customersMutationsAreIdempotent` inside `IdempotencyCoverageTest`; `OpenApiSnapshotTest` is a subset check against `customers.json`: every path in the snapshot file must equal the generated `/v3/api-docs` entry; generated paths absent from the file are ignored, so other tasks that add endpoints do not break it (D-098).

## Out of scope

- Billing-served routes (spec 04); business behaviour of the endpoints (CUST-3..CUST-12); E2E scenarios `E2E-CUST-07`, `-10`, `-13`, `-14` (CUST-17).

## Assumptions and open questions

- A-PRM-01 / D-040: default-deny permission mapping for v1 empty permission lists. A-IDN-02: OBSERVER = all READ permissions. Neither STOP-AND-ASK.
- `ProblemMapper` is named by the card as `internal/web/ProblemMapper` registrations, but no spec section defines whether it is a platform class with per-module registration or a customers class. STOP-AND-ASK if no platform `ProblemMapper` exists when this task starts.
- Behaviour 6 (billing-served rows assert absence) is this brief's reading of "one display name per s7 row" for rows marked **served by billing**. STOP-AND-ASK if the spec owner expects those rows to be skipped instead.
- Tier 2: depends on tier-2 CUST-7, CUST-9..CUST-12.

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
| CUST-13.1 | Annotations on every handler, 501 DELETE route, error mapping, readonly-posts rows, OpenAPI snapshot | 1 d | `./gradlew test --tests '*OpenApiSnapshotTest' --tests '*IdempotencyCoverageTest'` exits 0 |
| CUST-13.2 | CustomersApiIT with one display name per s7 row (IT-API-CUST-01..44) | 1 d | `./gradlew integrationTest --tests '*CustomersApiIT'` exits 0 |
| CUST-13.3 | SecurityIT, ReadOnlyPostNoWriteIT rows and IdemCustIT (IT-IDEM-CUST-1..4) | 1 d | `./gradlew integrationTest --tests '*SecurityIT' --tests '*ReadOnlyPostNoWriteIT' --tests '*IdemCustIT'` exits 0 |
