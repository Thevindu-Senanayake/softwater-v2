---
id: CUST-4
summary: Customers with NIC conversion, image files, customer_log audit and search
epic: SW-5
module: customers
tier: 1
sprint: S5
due: 2026-12-18
estimate_days: 3
depends_on: [CUST-3, PI-06, TF-1]
blocks: [CUST-12, CUST-13, CUST-6]
labels: [v2-rewrite, customers]
spec: specs/03-customers.md
spec_sections: ["3.1", "3.3", "4.2", "5.8", "7", "CUST-4"]
contracts: [com.softwater.identity.api.UserApi, com.softwater.platform.api.files.FileStorage, com.softwater.platform.api.audit.AuditLog, com.softwater.platform.api.event.EventPublisher, com.softwater.platform.api.security.Role, com.softwater.customers.api.event.CustomerCreated, com.softwater.customers.api.event.CustomerUpdated, com.softwater.customers.api.event.PartyAccountChanged, com.softwater.customers.api.event.PartyAccountKind, com.softwater.platform.api.error.ErrorCode]
schema_files: [schema/customers/V1__customers_ids_people.sql, schema/customers/V2__customers_tariff_connection.sql]
subtasks:
  - { id: CUST-4.1, summary: "NicConverter with NicConverterTest and duplicate-NIC rule", estimate_days: 0.5 }
  - { id: CUST-4.2, summary: "CustomerService create/update with UserApi, FileStorage, customer_log and events", estimate_days: 1.5 }
  - { id: CUST-4.3, summary: "CustomerController endpoints, search and CustomerControllerIT", estimate_days: 1 }
---

## Goal

Customers (members) can be created, updated, listed, searched and given NIC/profile/signature images, with v1 NIC conversion, the duplicate-NIC rule, a `customer_log` audit trail and the customer events. Each customer gets an identity user with `Role.USER` and no role assignment (D-093). Connections (CUST-6) reference these customers.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rules 1, 6 (event delivery classes), s5 (errors, idempotency D-082, logging without PII)
- `specs/00-DECISIONS.md` D-035 (file storage, signed URLs), D-068 (`PartyAccountChanged` name rules), D-082, D-093 (customer users get `Role.USER`, no role)
- `specs/03-customers.md` s3.1 (customer `cus_id`), s3.3 (NIC conversion, examples, duplicate rule, signature quirk D-CUST-02), s4.2 (events table rows `CustomerCreated`, `CustomerUpdated`, `PartyAccountChanged`), s5.8 first three bullets, s7 rows `POST /customers` .. `GET /customers/search` (`IT-API-CUST-02..06`), s10 (logs without NIC/phone/name), card CUST-4
- `specs/06-contracts.md` s5 (event catalogue rows `CustomerCreated`, `CustomerUpdated`, `PartyAccountChanged`), s7 (`ALREADY_EXISTS_NIC`, `EMAIL_ALREADY_EXIST`, `CUSTOMER_ID_MUST_BE_SETUP_BY_ADMIN`)
- `contracts/src/main/java/com/softwater/identity/api/UserApi.java` (`CreateUser`, `create`), `contracts/src/main/java/com/softwater/platform/api/files/FileStorage.java`, `contracts/src/main/java/com/softwater/platform/api/event/EventPublisher.java`
- `contracts/src/main/java/com/softwater/customers/api/event/CustomerCreated.java`, `CustomerUpdated.java`, `PartyAccountChanged.java`, `PartyAccountKind.java` (same folder)
- `schema/customers/V1__customers_ids_people.sql` (`customer`, `customer_log`), `schema/customers/V2__customers_tariff_connection.sql` (`connection.cus_id` for the rename fan-out)
- `$V1_REPO/src/auth-user-service/src/customer/customer.service.ts` (`generateNewAndOldNIC`, create/update), `$V1_REPO/src/auth-user-service/src/customer/customer.controller.ts`, `$V1_REPO/src/auth-user-service/src/customer-log/customer-log.service.ts`

## Preconditions

- CUST-3 DONE: `./gradlew integrationTest --tests '*CodeAllocatorConcurrencyIT'` exits 0 (`EntityIdStore` allocates `cus_id`).
- TF-1 DONE: `FakeUserApi`, `FakeFileStorage`, `FakeAuditLog`, `FakeEventPublisher` exist.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-06` provides the real `EventPublisher` and outbox used by integration tests.

## Files to create or modify

Paths: `C/` = `app/src/main/java/com/softwater/customers/internal/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `C/people/NicConverter.java` | create | pure NIC conversion |
| `C/people/CustomerService.java` | create | create, update, images, search |
| `C/people/CustomerAuditService.java` | create | `customer_log` rows |
| `C/people/CustomerRepository.java` | create | SQL for `customer` |
| `C/web/CustomerController.java` | create | endpoints below |
| `app/src/test/java/com/softwater/customers/internal/people/NicConverterTest.java` | create | unit |
| `app/src/integrationTest/java/com/softwater/customers/CustomerServiceIT.java`, `CustomerControllerIT.java` | create | integration |

## Behaviour

1. NIC (`NicConverter`) only when `salutation != 'none'`, else `nic = newNic = input`. After `trim`: length 10 -> `newNic = "19" + nic[0..5) + "0" + nic[5..9)`, `nic` unchanged; length 12 -> `newNic = nic`, `nic = newNic[0]=='1' ? newNic[2..7) + newNic[8..12) + "V" : null`; other -> `newNic = ""`, `nic` unchanged. Examples: `"853261234V" -> "853261234V" / "198532601234"`; `"198532601234" -> "853261234V" / "198532601234"`; `"200512345678" -> null / "200512345678"`; `"12345" -> "12345" / ""`.
2. Duplicate NIC: another `customer.nic` equal in the org (same customer ignored on update, check skipped when empty) -> 400 `ALREADY_EXISTS_NIC`.
3. Create (multipart JSON + optional files `nicFront`, `nicRear`, `profilePicture`, `signatures`): allocate `cus_id` (s3.1; missing store -> 400 `CUSTOMER_ID_MUST_BE_SETUP_BY_ADMIN`); `UserApi.create(new CreateUser(orgId, Role.USER, name, email, mobileNumber1, ..., roleId = null, sendInvite = false))` -> `user_id` (`EMAIL_ALREADY_EXIST` 400 propagates); NIC conversion and duplicate check; files via `FileStorage.put` with key `<field>_<cusId>_<uuid>`; insert; `customer_log {created, image statuses ADDED}`; `EventPublisher.publish(CustomerCreated)` (ASYNC outbox).
4. The signature image status is taken from `references.signature` (D-CUST-02; v1 used `profilePicture`).
5. Update: `customer_log {edited}`; image replace -> `UPDATED`, delete -> `REMOVED`; `publish(CustomerUpdated)`; if the display name changed -> one `publishLocal(PartyAccountChanged(kind CONNECTION, action RENAMED, name = formatMemberName))` per connection of the customer (set-based select of `connection.id` by `cus_id`).
6. Images are returned as signed URLs, TTL from property `softwater.storage.signed-url-ttl` (default PT15M).
7. Search `GET /customers/search?keyword=`: case-insensitive contains on `cus_id`, name, surname, nic, new_nic; at most 50 rows; each row `{id, cusId, value}` with `value = cusId | name(+surname) | nic | newNic` skipping empty parts.
8. Endpoints (base `/v1/orgs/{orgId}`): `POST /customers` `CUSTOMER_FULL` -> 201 `CustomerResponse`; `GET /customers?keyword&page&pageSize` and `GET /customers/{cusId}` `CUSTOMER_READ` (`NOT_FOUND` 404); `PATCH /customers/{cusId}`, `PUT|DELETE /customers/{cusId}/images/{kind}` (kind = nicFront, nicRear, profilePicture, signature) `CUSTOMER_FULL`; `GET /customers/search` `CUSTOMER_READ`. Every POST/PUT/PATCH/DELETE is `@Idempotent(required = true)`; lists `page`/`pageSize` <= 200, `{count,data}`.
9. Logs never contain NIC, phone or name.

## Interfaces

- `UserApi.create`, `FileStorage.put` / `signedUrl`, `EventPublisher.publish` / `publishLocal`, `AuditLog` (contract paths in Read first).
- Events `CustomerCreated` (ASYNC), `CustomerUpdated` (ASYNC), `PartyAccountChanged` (SYNC, `publishLocal`).
- Tables `customers.customer`, `customers.customer_log`, `customers.customer_id_store`; read `customers.connection` (`cus_id`).

## Acceptance criteria

- [ ] `./gradlew test --tests '*NicConverterTest'` exits 0.
- [ ] `./gradlew integrationTest --tests '*CustomerServiceIT'` exits 0 and the class asserts: duplicate NIC -> 400 `ALREADY_EXISTS_NIC`; image add/update/remove writes `customer_log` ADDED/UPDATED/REMOVED (signature uses its own status); search limit 50; `CustomerCreated` outbox row count 1; `PartyAccountChanged(RENAMED)` once per connection on name change; `UserApi.create` called with `Role.USER`, `roleId = null`, `sendInvite = false` (`CustomerServiceIT.createsUserWithRoleUserNoRole`).
- [ ] `./gradlew integrationTest --tests '*CustomerControllerIT'` exits 0.

## Tests to write

- `NicConverterTest` (unit): the four examples, `salutation=none`, surrounding whitespace, null input.
- `CustomerServiceIT` (integration): every assertion of acceptance item 2, incl. `createsUserWithRoleUserNoRole`. It declares `FakeUserApi` and `FakeFileStorage` (TF-1) as `@Primary` beans in a nested `@TestConfiguration`, so the call assertions hold whether or not the real `UserApi` (PI-12) and `FileStorage` (PI-18) are merged (D-098).
- `CustomerControllerIT` (integration): the endpoints of Behaviour 8 with permissions, 404 `NOT_FOUND`, missing `Idempotency-Key` -> 400 `VALIDATION_ERROR`.

## Out of scope

- Agents, suppliers, employees, committee (CUST-12); connections (CUST-6); `E2E-CUST-06` (CUST-17); full `IT-API-CUST-02..06` rows (CUST-13).

## Assumptions and open questions

- A-CUS-13 / D-093: customer users get `Role.USER`, no `user_role`. Not STOP-AND-ASK.
- A-OPS-01: signed-URL TTL PT15M. Not STOP-AND-ASK.
- Connection rows for the rename fan-out (Behaviour 5) are created by CUST-6, which runs after this task; `CustomerServiceIT` inserts `customers.connection` rows with plain SQL. Not STOP-AND-ASK.
- Resolved (D-098): the outbox assertion (`CustomerCreated` outbox row count 1) uses the real `EventPublisher` with outbox of PI-06, an ancestor of this task. STOP-AND-ASK: no.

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
| CUST-4.1 | NicConverter with NicConverterTest and duplicate-NIC rule | 0.5 d | `./gradlew test --tests '*NicConverterTest'` exits 0 |
| CUST-4.2 | CustomerService create/update with UserApi, FileStorage, customer_log and events | 1.5 d | `./gradlew integrationTest --tests '*CustomerServiceIT'` exits 0 |
| CUST-4.3 | CustomerController endpoints, search and CustomerControllerIT | 1 d | `./gradlew integrationTest --tests '*CustomerControllerIT'` exits 0 |
