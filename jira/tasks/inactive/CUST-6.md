---
id: CUST-6
summary: Connection aggregate, ConnectionQuery (incl. pageReport, documentCounts) and GeographyReferenceGuard
epic: SW-5
module: customers
tier: 1
sprint: S7
due: 2026-12-31
estimate_days: 4.5
depends_on: [CUST-3, CUST-4, CUST-5, PI-06, T0-SPIKE-E, TF-1]
blocks: [CUST-10A, CUST-12, CUST-13, CUST-19, CUST-7, CUST-8]
labels: [v2-rewrite, customers]
spec: specs/03-customers.md
spec_sections: ["2.2", "4.1", "5.3", "5.4", "5.6", "5.7", "5.9", "6", "7", "CUST-6"]
contracts: [com.softwater.customers.api.ConnectionQuery, com.softwater.customers.api.ConnectionView, com.softwater.customers.api.ConnectionDetail, com.softwater.customers.api.BillableConnection, com.softwater.customers.api.BillableFilter, com.softwater.customers.api.ConnectionCounts, com.softwater.customers.api.ConnectionReportFilter, com.softwater.customers.api.ConnectionReportRow, com.softwater.customers.api.ConnectionDocCounts, com.softwater.platform.api.paging.KeysetPage, com.softwater.identity.api.GeographyReferenceGuard, com.softwater.identity.api.OrgQuery, com.softwater.identity.api.UserApi, com.softwater.customers.api.event.ConnectionCreated, com.softwater.customers.api.event.ConnectionUpdated, com.softwater.customers.api.event.ConnectionStatusChanged, com.softwater.customers.api.event.NewConnectionPaymentCreated, com.softwater.customers.api.event.PartyAccountChanged, com.softwater.platform.api.error.ErrorCode]
schema_files: [schema/customers/V1__customers_ids_people.sql, schema/customers/V2__customers_tariff_connection.sql, schema/customers/V4__customers_plans.sql]
subtasks:
  - { id: CUST-6.1, summary: "ConnectionService create/update, PremisesNumberShifter, connection payment with InstallmentSplitter", estimate_days: 1.5 }
  - { id: CUST-6.2, summary: "Transfer, beneficiaries, documents and ConnectionAuditListener with ConnectionAuditIT", estimate_days: 1 }
  - { id: CUST-6.3, summary: "ConnectionQueryService core methods, ConnectionSearchSpec, pageBillable walk, QueryCountIT", estimate_days: 1 }
  - { id: CUST-6.4, summary: "pageReport, documentCounts, GeographyGuardImpl and ConnectionController endpoints", estimate_days: 1 }
---

## Goal

Connections (premises) can be created with beneficiaries, documents and an optional new-connection payment, updated, transferred and searched; premises numbers shift as in v1 and every change is logged in `connection_log`. `ConnectionQuery` serves billing (details, keyset billable paging, counts, report paging, document counts) and `GeographyGuardImpl` answers identity's geography-in-use check. Metering, plans, parties and billing all build on this aggregate.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rules 1, 4 (SPI implementation), 6 (SYNC vs ASYNC), 7, s5 (keyset pagination, idempotency D-082, tenancy semantics)
- `specs/00-DECISIONS.md` D-017 (pagination), D-027 (bounded lists), D-065 (contact details), D-068 (`PartyAccountChanged` names), D-078 (report-facade queries), D-082
- `specs/03-customers.md` s2.2 (triggers -> `ConnectionAuditListener`), s4 intro (2,000-id chunks), s4.1 rows `ConnectionQuery` and `GeographyReferenceGuard`, s4.2 rows `NewConnectionPaymentCreated`, `PartyAccountChanged`, `ConnectionCreated..`, s5.3 bullets Create, transfer, new-connection payment, s5.4 creation maths row NEW_CONNECTION and rules Q5/Q6, s5.6, s5.7, s5.9 "Report-facade queries" (`pageReport`, `documentCounts`), s6 items 1, 2, 7, s7 rows `/connections*` (`IT-API-CUST-07..15`), s9.1 rows `PremisesNumberShifterTest`, `ConnectionSearchSpecTest`, s9.2 bullets `ConnectionPageBillableIT`, `QueryCountIT`, `ConnectionAuditIT`, `IT-CONN-RPT-1..3`, `IT-DOC-CNT-1`, `GeographyGuardIT`, Deviations D-CUST-06, D-CUST-11, D-CUST-12, card CUST-6
- `specs/06-contracts.md` s4.4, s4.5 (plan creation and account setup flows), s5 (customers event rows), s7 (`TARIFF_NOT_FOUND` 404, `SAME_CUSTOMER` 409, `CUSTOMER_NOT_FOUND` 404, `CONNECTION_NOT_ACTIVE` 409)
- `contracts/src/main/java/com/softwater/customers/api/ConnectionQuery.java` and the record files named in the front matter (same folder), `contracts/src/main/java/com/softwater/identity/api/GeographyReferenceGuard.java`, `contracts/src/main/java/com/softwater/identity/api/OrgQuery.java` (`getSettings`), `contracts/src/main/java/com/softwater/identity/api/UserApi.java` (`findAll`)
- `schema/customers/V2__customers_tariff_connection.sql` (`connection`, `connection_log`, `beneficiary`, `connection_document`, `connection_document_log`, `ix_connection_billable`, geography indexes), `schema/customers/V4__customers_plans.sql` (`connection_payment`, `plan_installment`), `schema/customers/V1__customers_ids_people.sql` (`customer`)
- `$V1_REPO/src/connection-service/src/connection/connection.service.ts` (lines 141-167 document counts), `$V1_REPO/src/connection-service/src/connection/connection.repo.ts` (lines 162-193 search), `$V1_REPO/src/connection-service/src/connection/connection-payment/connection-payment.service.ts`, `$V1_REPO/src/connection-service/src/beneficiaries/beneficiaries.service.ts`, `$V1_REPO/src/connection-service/src/connection/connection-documents/connection-documents.service.ts`

## Preconditions

- CUST-3, CUST-4, CUST-5 DONE: `./gradlew integrationTest --tests '*CodeAllocatorConcurrencyIT' --tests '*CustomerServiceIT' --tests '*TariffServiceIT'` exits 0.
- TF-1 DONE: `FakeOrgQuery`, `FakeUserApi`, `FakeFileStorage`, `FakeEventPublisher` exist.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-06` provides the real `EventPublisher` and outbox used by integration tests; `T0-SPIKE-E` provides `QueryCountAssert` (app/src/testFixtures/java/com/softwater/testsupport/QueryCountAssert.java).

## Files to create or modify

Paths: `C/` = `app/src/main/java/com/softwater/customers/internal/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `C/connection/{ConnectionService,ConnectionRepository,PremisesNumberShifter,ConnectionSearchSpec}.java` | create | aggregate, SQL, shifting, search spec |
| `C/connection/{BeneficiaryService,DocumentService,ConnectionAuditListener}.java` | create | satellites and `connection_log` |
| `C/connection/{ConnectionQueryService,GeographyGuardImpl}.java` | create | `ConnectionQuery`, `GeographyReferenceGuard` |
| `C/plans/InstallmentSplitter.java` | create | NEW_CONNECTION maths (other kinds in CUST-10A) |
| `C/web/ConnectionController.java` | create | `/connections*` endpoints |
| `app/src/test/java/com/softwater/customers/internal/connection/{PremisesNumberShifterTest,ConnectionSearchSpecTest}.java` | create | unit |
| `app/src/integrationTest/java/com/softwater/customers/{ConnectionAuditIT,ConnectionPageBillableIT,GeographyGuardIT,QueryCountIT,ConnectionReportIT,DocCountIT,ConnectionServiceIT,ConnectionIdsApiIT,ConnectionContactNumbersApiIT}.java` | create | integration (`ConnectionIdsApiIT` = IT-API-CUST-47, `ConnectionContactNumbersApiIT` = IT-API-CUST-48) |

## Behaviour

1. Create: status `PENDING`; tariff must exist else 404 `TARIFF_NOT_FOUND`; id from `EntityIdStore` (s3.1); premises shifting (item 4) runs first in the same transaction; beneficiaries (real JSON array; a legacy JSON string accepted for one release) and documents stored; events `publish(ConnectionCreated)` and `publishLocal(PartyAccountChanged(CONNECTION, DEFINED, code = connection id, name = formatMemberName(customer)))`.
2. New-connection payment inside create only when `tariff.connection_payment > 0` and `OrgQuery.getSettings(orgId).mustChargeForNewConnections()`: code `CONC-xxx` (CONNECTION_PAYMENT_ID), `net_amount = connection_payment + service_charge + document_charge` via `BigDecimal.add` (D-CUST-12); installments by `InstallmentSplitter`: rows SERVICE_CHARGE #0 (if > 0), DOCUMENT_CHARGE #0 (if > 0), DOWN_PAYMENT #0 (if > 0), INSTALLMENT #1..#n with `a = HALF_UP((amount - down) / n, 2)` (`RemainderPolicy.LEGACY_ROUND_EACH`); `n = 0` allowed only when `amount == down`, else 422 `INVALID_INSTALLMENT_COUNT`; then `publishLocal(NewConnectionPaymentCreated)`; a listener failure rolls the whole create back. Example: payment 5000, n 5, down 1000 -> DOWN 1000 + 5 x 800.
3. Transfer `POST /connections/{id}/transfer/{cusId}`: same customer -> 409 `SAME_CUSTOMER`; customer not visible -> 404 `CUSTOMER_NOT_FOUND`; connection not `ACTIVE` -> 409 `CONNECTION_NOT_ACTIVE`; sets `cus_id`, `updated_by`; publishes `ConnectionUpdated` and `PartyAccountChanged(RENAMED)`.
4. `PremisesNumberShifter` (s5.6): select rows with `premises_number >= N` order asc `for update`; push the row equal to N (not the current id) and each following row equal to the previous (incremented) value; stop at the first gap; one `update ... set premises_number = premises_number + 1, updated_by = ? where id = any(list)`; one `ConnectionUpdated` per shifted id. Example 5,6,7,9 + new at 6 -> 5, 6(new), 7, 8, 9.
5. `ConnectionAuditListener`: `@EventListener` + `@Transactional(MANDATORY)` on `ConnectionCreated` (row `created`) and `ConnectionUpdated` (row `edited`), batch insert into `connection_log`.
6. `ConnectionSearchSpec` (s5.7): `specificConnections`, `exceptConnections`, `categories` (tariff ids), `includeDisconnectedConnection` (default false => ACTIVE, PENDING), `primaryConnectionsOnly` (=> `is_default`), `allConnection` (ignores the three lists); an empty present list matches nothing; REST order `premises_number asc, id asc`; `page`, `pageSize` <= 200, no `all` (D-CUST-11).
7. `ConnectionQuery`: `getDetails` <= 4 statements; `displayNames` = `formatMemberName(customer)`; `pageBillable` keyset `(premises_number, id)` on `ix_connection_billable`, opaque base64 cursor, limit 1..2,000, never OFFSET, honours `excludeConnectionIds`, bad cursor -> `VALIDATION_ERROR`; `counts` one grouped query; collections > 2,000 ids -> `IllegalArgumentException("chunk too large")`.
8. `pageReport(orgId, ConnectionReportFilter, cursor, limit)`: keyset `(premises_number asc, id asc)`, limit 1..2,000, 1 statement plus one `UserApi.findAll` per page; filters `valveIds`, `tariffIds`, `billingZoneIds`, `gnDivisionIds`, `statuses`, `createdFrom`+`createdTo` (only when both non-null); empty set = no restriction; `onlyConnectionIds` (<= 20,000) null = no restriction, non-null empty = no row; `customerName` = `formatMemberName`, `contactNumber` = user `mobileNumber1` else `2` else `3`, `nicNumber` = `new_nic` else `nic`, soft-deleted excluded.
9. `documentCounts(orgId, connectionId)`: `loanCount`, `fundCount`, `recoveryCount`, `concessionCount` plain counts; `newConnectionsCount` 1 if a `connection_payment` row exists else 0; unknown id -> zeros; 1 statement.
10. `GeographyGuardImpl.isReferenced(orgId, kind, id)`: `exists (select 1 from customers.connection where org_id=? and <col>=? and deleted_at is null)` with column POST_OFFICE post_office_id, AREA area_id, STATE state_id, STREET street_id, GN_DIVISION gn_division_id, BILLING_ZONE billing_zone_id, VALVE valve_id.
11. Endpoints (base `/v1/orgs/{orgId}`, s7): `POST /connections` (multipart: part `connection` + `documents[]`, `CUSTOMER_FULL`, 201 `{id}`), `GET /connections` and `GET /connections/{id}` (`?withInstallments=true`, `CONNECTION_READ`), `PATCH /connections/{id}`, `PATCH /connections/{id}/mobile-number`, `POST /connections/{id}/transfer/{cusId}` (`CUSTOMER_FULL`), `GET /connections/counts`, `POST /connections/search/count`, `POST /connections/search/data` (`CONNECTION_READ`, read-only POST, no `@Idempotent`), `POST|DELETE /connections/{id}/documents` (`CUSTOMER_FULL`, writes `connection_document_log` CREATED/DELETED). Every other POST/PATCH/DELETE carries `@Idempotent(required = true)`.
- Coverage endpoints (spec 03 s7, DEV-B19, `specs/10-v1-coverage.md`): `GET /connections/ids?cursor&limit` returns `{data:[connectionId], nextCursor}` ordered by `id asc`, `limit` 1..2,000 (default 2,000), 400 `VALIDATION_ERROR` outside that range or for a malformed cursor (v1 `GET connection/all/only-id`, `$V1_REPO/src/connection-service/src/connection/connection.service.ts` lines 199-205). `PATCH /connections/{id}/contact-numbers` with `{mobileNumber}` (`CONNECTION_FULL`, `@Idempotent`) sets `customers.connection.mobile_number1` only, returns 204, publishes no event, rejects unknown properties such as `fixedLine` with 400, 404 `NOT_FOUND` for an unknown id (v1 `ConnectionService.updatePhoneNumber`, same file lines 1211-1224).

## Interfaces

- Implements `ConnectionQuery` (all methods except `contactDetails`, see Assumptions) and SPI `GeographyReferenceGuard`.
- Calls `OrgQuery.getSettings`, `UserApi.findAll`, `FileStorage`, `EventPublisher`.
- Tables `connection`, `connection_log`, `beneficiary`, `connection_document`, `connection_document_log`, `connection_payment`, `plan_installment`.

## Acceptance criteria

- [ ] `./gradlew test --tests '*PremisesNumberShifterTest' --tests '*ConnectionSearchSpecTest'` exits 0.
- [ ] `./gradlew integrationTest --tests '*ConnectionAuditIT' --tests '*ConnectionPageBillableIT' --tests '*GeographyGuardIT'` exits 0 (one `edited` log row per shifted id; 5,000-row walk; `isReferenced` true when a live connection uses the id).
- [ ] `./gradlew integrationTest --tests '*QueryCountIT'` exits 0 for `getDetails(2000)` <= 4 statements and `pageReport` = 1 statement per page.
- [ ] `./gradlew integrationTest --tests '*ConnectionReportIT' --tests '*DocCountIT'` exits 0: `IT-CONN-RPT-1` (every filter dimension), `IT-CONN-RPT-2` (an empty filter set means no restriction on that dimension, see the resolved item; non-null empty `onlyConnectionIds` returns no row), `IT-CONN-RPT-3` (keyset paging, 2,000 limit, bad cursor -> `VALIDATION_ERROR`), `IT-DOC-CNT-1` (five counts; `newConnectionsCount` 0 and 1).
- [ ] `./gradlew integrationTest --tests '*ConnectionServiceIT'` exits 0 (`NewConnectionPaymentCreated` is published via `publishLocal`; `paymentEventFailureRollsBack`).
- [ ] `./gradlew integrationTest --tests '*ConnectionIdsApiIT' --tests '*ConnectionContactNumbersApiIT'` exits 0 (`IT-API-CUST-47`, `IT-API-CUST-48`).

## Tests to write

- `PremisesNumberShifterTest` (unit): s5.6 example; free number; update to a nearby number; run ends at a gap.
- `ConnectionSearchSpecTest` (unit): empty list matches nothing; `allConnection`; default excludes DEACTIVATED; categories are tariff ids.
- `ConnectionAuditIT.createWritesCreatedRow`, `ConnectionAuditIT.shiftWritesOneEditedRowPerShiftedConnection` (integration).
- `ConnectionPageBillableIT` (integration): 5,000 connections in 3 zones with duplicate premises numbers, walk with limit 700, no gaps or duplicates, stable order, `excludeConnectionIds` honoured, bad cursor -> `VALIDATION_ERROR`.
- `GeographyGuardIT` (integration): true/false for all seven kinds; soft-deleted connections ignored.
- `QueryCountIT` (integration): the two counts of acceptance item 3 (CUST-7 and CUST-11 add their rows to this class).
- `ConnectionReportIT` (`IT-CONN-RPT-1..3`), `DocCountIT` (`IT-DOC-CNT-1`), `ConnectionServiceIT` (`paymentEventFailureRollsBack`, transfer errors of Behaviour 3, `TARIFF_NOT_FOUND`).
- `IT-API-CUST-47` (`ConnectionIdsApiIT`): 2,500 connections walked with `limit=1000` return every id exactly once in `id` order; `limit=0` and `limit=2001` give 400 `VALIDATION_ERROR`.
- `IT-API-CUST-48` (`ConnectionContactNumbersApiIT`): PATCH updates `mobile_number1` only; body with `fixedLine` gives 400; unknown id gives 404; a second tenant cannot update it (404).
- `ConnectionServiceIT`, `ConnectionReportIT` and `QueryCountIT` declare `FakeOrgQuery` (scripted `mustChargeForNewConnections`), `FakeUserApi` (scripted mobile numbers) and `FakeFileStorage` (TF-1) as `@Primary` beans in a nested `@TestConfiguration`; the real implementations (PI-10, PI-12, PI-18) are not prerequisites of this task, so statement counts cover customers' own SQL (D-098).

## Out of scope

- Meters, readings, disconnect/reconnect (CUST-7); plans other than the connection payment (CUST-10A/10B); `ConnectionSelectionApi` (CUST-8); `contactDetails` (CUST-19); `DELETE /connections/{id}` 501, `/beneficiaries` REST rows and full `IT-API-CUST-*` coverage (CUST-13); billing-served routes (`/balances`, `/transaction-doc-count`, `/connection-report/*`); `E2E-CUST-01`, `-11`, `-12` (CUST-17).

## Assumptions and open questions

- Resolved (D-098): until CUST-19 merges, `ConnectionQueryService.contactDetails` throws `UnsupportedOperationException("ConnectionQuery.contactDetails is delivered by CUST-19")`; its only callers (INV-8, NOT-4, both tier 2) use the customers test double owned by CUST-2 until then, and CUST-19 replaces the body and its `IT-CONTACT-1..2` prove it.
- Resolved (D-098): `POST /connections/with-latest-readings` (`IT-API-CUST-15`) moves to CUST-7, which delivers `ReadingQuery.latestByConnection`; this task does not implement or test it.
- Resolved (D-098): T0-SPIKE-E (`QueryCountAssert`) and PI-06 (real `EventPublisher`) are prerequisites now.
- Resolved (D-098, v1 evidence `$V1_REPO/src/connection-service/src/connection/connection-report/connection-report.service.ts` lines 69-79 and 175-181): an empty list for tariff, GN division, valve, billing zone or status means no restriction on that dimension; only a non-null empty `onlyConnectionIds` returns no rows. `IT-CONN-RPT-2` asserts exactly that.
- A-CUS-09 / D-CUST-11: REST search paginates and ignores `all`. A-CUS-16: report fallbacks as Behaviour 8. A-CUS-10 / D-068: connection account name = `formatMemberName`. None STOP-AND-ASK.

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
| CUST-6.1 | ConnectionService create/update, PremisesNumberShifter, connection payment with InstallmentSplitter | 1.5 d | `./gradlew test --tests '*PremisesNumberShifterTest'` and `./gradlew integrationTest --tests '*ConnectionServiceIT'` exit 0 |
| CUST-6.2 | Transfer, beneficiaries, documents and ConnectionAuditListener with ConnectionAuditIT | 1 d | `./gradlew integrationTest --tests '*ConnectionAuditIT'` exits 0 |
| CUST-6.3 | ConnectionQueryService core methods, ConnectionSearchSpec, pageBillable walk, QueryCountIT | 1 d | `./gradlew integrationTest --tests '*ConnectionPageBillableIT' --tests '*QueryCountIT'` exits 0 |
| CUST-6.4 | pageReport, documentCounts, GeographyGuardImpl and ConnectionController endpoints | 1 d | `./gradlew integrationTest --tests '*ConnectionReportIT' --tests '*DocCountIT' --tests '*GeographyGuardIT' --tests '*ConnectionIdsApiIT' --tests '*ConnectionContactNumbersApiIT'` exits 0 |
