---
id: CUST-12
summary: Parties - agents, suppliers, employees, committee, serving logs, PartyQuery, PrincipalEnricher
epic: SW-5
module: customers
tier: 2
sprint: S9
due: 2027-01-11
estimate_days: 4
depends_on: [CUST-4, CUST-6, TF-1]
blocks: [CUST-13, CUST-18]
labels: [v2-rewrite, customers, parties]
spec: specs/03-customers.md
spec_sections: ["5.8", "4.1", "4.2", "7", "9.2", "CUST-12"]
contracts: [com.softwater.customers.api.PartyQuery, com.softwater.customers.api.CustomerView, com.softwater.customers.api.event.PartyAccountChanged, com.softwater.customers.api.event.PartyAccountKind, com.softwater.platform.api.security.PrincipalEnricher, com.softwater.platform.api.security.Role, com.softwater.platform.api.security.UserPrincipal, com.softwater.identity.api.UserApi, com.softwater.platform.api.paging.PageRequest, com.softwater.platform.api.paging.PageResponse, com.softwater.platform.api.error.ErrorCode]
schema_files: [schema/customers/V1__customers_ids_people.sql, schema/customers/V2__customers_tariff_connection.sql]
subtasks:
  - { id: CUST-12.1, summary: "AgentService and SupplierService with codes, users and PartyAccountChanged", estimate_days: 1.5 }
  - { id: CUST-12.2, summary: "EmployeeService, CommitteeMemberService, ServingLogService and their controllers", estimate_days: 1 }
  - { id: CUST-12.3, summary: "PartyQueryService (customers, agents, suppliers, paged lists) with PartyQueryIT", estimate_days: 1 }
  - { id: CUST-12.4, summary: "AgentPrincipalEnricher with PrincipalEnricherIT", estimate_days: 0.5 }
---

## Goal

Agents, suppliers, employees, committee members and customer-serving logs can be maintained; agents and suppliers get their ledger account codes and announce them through `PartyAccountChanged`; `PartyQuery` serves billing and inventory; an agent's login principal carries `agentCode`, `agentSubscriptionCode` and `serviceCharge`. **This task cannot start until A-CUS-02 is answered (STOP-AND-ASK).**

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 4 (SPI `PrincipalEnricher` implemented by customers), s5 (pagination, idempotency D-082)
- `specs/00-DECISIONS.md` D-017 (pagination), D-068 (`PartyAccountChanged` name rules), D-082
- `specs/03-customers.md` s4.1 rows `PartyQuery` and `PrincipalEnricher`, s4.2 row `PartyAccountChanged` (agent and supplier kinds), s5.8 bullets Agent create, Employee, Committee member and the A-CUS-02 note, s7 rows `/serving-logs`, `/committee-members`, `/agents`, `/suppliers`, `/employees` (`IT-API-CUST-40`, `-42`, `-43`, `-44`), s9.2 bullet `PrincipalEnricherIT`, Assumptions A-CUS-02, card CUST-12
- `specs/06-contracts.md` s4.5 (account setup), s5 row `PartyAccountChanged`, s7 (`COMMITTEE_MEMBER_ALREADY_EXISTS` 400, `EMAIL_ALREADY_EXIST` 400)
- `contracts/src/main/java/com/softwater/customers/api/PartyQuery.java` (`AgentView`, `SupplierView`, `FundCategoryView`), `contracts/src/main/java/com/softwater/customers/api/event/PartyAccountChanged.java`, `contracts/src/main/java/com/softwater/customers/api/event/PartyAccountKind.java`
- `contracts/src/main/java/com/softwater/platform/api/security/PrincipalEnricher.java`, `contracts/src/main/java/com/softwater/identity/api/UserApi.java`, `contracts/src/main/java/com/softwater/platform/api/paging/PageRequest.java`, `contracts/src/main/java/com/softwater/platform/api/paging/PageResponse.java`
- `schema/customers/V1__customers_ids_people.sql` (`agent`, `employee`, `supplier`, `committee_member`, `ix_committee_org_nic`), `schema/customers/V2__customers_tariff_connection.sql` (`customer_serving_log`)
- `$V1_REPO/src/auth-user-service/src/agent/agent.service.ts`, `$V1_REPO/src/auth-user-service/src/supplier/supplier.service.ts`, `$V1_REPO/src/auth-user-service/src/employee/employee.service.ts`, `$V1_REPO/src/auth-user-service/src/auth/auth.controller.ts` (lines 40-56), `$V1_REPO/src/connection-service/src/committee-member/committee-member.service.ts`, `$V1_REPO/src/connection-service/src/customer-serving-log/customer-serving-log.service.ts`

## Preconditions

- **A-CUS-02 answered** (agent/supplier/employee rules beyond s5.8 recorded by the human); until then this task stays tier 2 and must not start.
- CUST-4 DONE (`CustomerService`), CUST-6 DONE (connections for serving logs): `./gradlew integrationTest --tests '*CustomerServiceIT' --tests '*ConnectionServiceIT'` exits 0.
- TF-1 DONE (`FakeUserApi`, `FakeEventPublisher`, `TestPrincipals`).

## Files to create or modify

Paths: `C/` = `app/src/main/java/com/softwater/customers/internal/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `C/people/{AgentService,SupplierService,EmployeeService,CommitteeMemberService}.java` | create | party CRUD |
| `C/people/PartyQueryService.java` | create | implements `PartyQuery` |
| `C/people/AgentPrincipalEnricher.java` | create | implements `PrincipalEnricher` |
| `C/connection/ServingLogService.java` | create | `customer_serving_log` CRUD |
| `C/web/{AgentController,SupplierController,EmployeeController,CommitteeMemberController,ServingLogController}.java` | create | endpoints |
| `app/src/integrationTest/java/com/softwater/customers/{PartyServiceIT,PartyQueryIT,PrincipalEnricherIT,CommitteeMemberIT,PartyByIdApiIT,PartySoftDeleteApiIT}.java` | create | integration (`PartyByIdApiIT` = IT-API-CUST-53, `PartySoftDeleteApiIT` = IT-API-CUST-54) |

## Behaviour

1. Agent create: allocate `agentCode` (AGENT_ID, `203nnn`) and `agentSubscriptionCode` (AGENT_SUBSCRIPTION_CODE, `101nnn`); user via `UserApi.create`; `agent.status` default `ACTIVE`; balances are not stored; publish `PartyAccountChanged` twice (`AGENT_LIABILITY` code `agentCode`, `AGENT_SUBSCRIPTION` code `agentSubscriptionCode`, action DEFINED) via `publishLocal`; agent renamed -> RENAMED, deactivated -> DEACTIVATED.
2. Supplier create: `accountCode` (SUPPLIER_ID, `201nnn`), user via `UserApi.create`; `PartyAccountChanged(SUPPLIER, DEFINED, code account_code)`; renamed -> RENAMED.
3. Employee CRUD with the `job_title` enum of the schema file.
4. Committee member CRUD; same org + nic + position -> 400 `COMMITTEE_MEMBER_ALREADY_EXISTS`.
5. Serving logs: CRUD from entity fields of `customer_serving_log`.
6. `PartyQuery`: `customer`, `customers`, `agentByCode`, `agentByUserId`, `supplier`, `suppliers` set-based (ids <= 2,000, missing ids omitted); paged `agents(orgId, PageRequest)` and `suppliers(orgId, PageRequest)` return `PageResponse` `{count, data}`.
7. `AgentPrincipalEnricher.supports(Role.AGENT)` is true only for AGENT; `enrich` returns keys `agentCode`, `agentSubscriptionCode`, `serviceCharge` (money as a string with 2 decimals).
8. Endpoints (base `/v1/orgs/{orgId}`): `POST/PATCH /agents` (`AGENT_FULL`; GET `AGENT_READ`), `/suppliers` (`SUPPLIER_FULL`/`SUPPLIER_READ`), `/employees` (`EMPLOYEE_FULL`/`EMPLOYEE_READ`), `POST/PATCH/DELETE /committee-members` (`COMMITTEE_MEMBER_FULL`; GET `COMMITTEE_MEMBER_READ`), `POST/PATCH/DELETE /serving-logs` (`CUSTOMER_FULL`; GET `CUSTOMER_READ`, paged). Every POST/PATCH/DELETE is `@Idempotent(required = true)`. `?withBalance=true` is not served here (billing facade).
- Coverage endpoints (spec 03 s7): `GET /agents/{id}`, `GET /suppliers/{id}`, `GET /employees/{id}` (`AGENT_READ`, `SUPPLIER_READ`, `EMPLOYEE_READ`) return one party of the tenant, 404 otherwise; `DELETE /agents/{id}` and `DELETE /suppliers/{id}` (`AGENT_FULL`, `SUPPLIER_FULL`, `@Idempotent`) soft-delete (`deleted_at = now`) and return 204 (v1 `$V1_REPO/src/auth-user-service/src/agent/agent.service.ts` lines 225-227, `$V1_REPO/src/auth-user-service/src/supplier/supplier.service.ts` lines 165-167). No `DELETE /employees/{id}`: the v1 handler is a scaffold stub.

## Interfaces

- Implements `PartyQuery` (see Assumptions for `fundCategory*`) and SPI `PrincipalEnricher`; calls `UserApi.create`; publishes `PartyAccountChanged` (SYNC).
- Tables `agent`, `supplier`, `employee`, `committee_member`, `customer_serving_log`, `common_id_store`.

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*PartyServiceIT' --tests '*PartyQueryIT' --tests '*PrincipalEnricherIT' --tests '*CommitteeMemberIT'` exits 0, asserting codes `203nnn`, `101nnn`, `201nnn`; duplicate committee member 400; paged `PartyQuery.agents/suppliers` return `{count,data}`; agent principal carries the three enricher keys.
- [ ] `./gradlew integrationTest --tests '*PartyByIdApiIT' --tests '*PartySoftDeleteApiIT'` exits 0 (`IT-API-CUST-53`, `IT-API-CUST-54`).

## Tests to write

- `PartyServiceIT` (integration): agent and supplier codes, user creation, `PartyAccountChanged` kinds and actions, employee CRUD.
- `PartyQueryIT` (integration): set-based lookups and paged lists of Behaviour 6.
- `PrincipalEnricherIT` (integration): calls the `AgentPrincipalEnricher` bean directly (`/auth/user/me` is PI-13, not a prerequisite): an agent principal gets `agentCode`, `agentSubscriptionCode`, `serviceCharge`; non-agent roles unsupported.
- `CommitteeMemberIT` (integration): CRUD and `COMMITTEE_MEMBER_ALREADY_EXISTS`.
- `IT-API-CUST-53` (`PartyByIdApiIT`): each of the three GET by id routes, 404 for unknown and foreign ids.
- `IT-API-CUST-54` (`PartySoftDeleteApiIT`): DELETE sets `deleted_at`, the party disappears from lists and GET by id gives 404 afterwards.
- `PartyServiceIT` declares `FakeUserApi` (TF-1) as a `@Primary` bean in a nested `@TestConfiguration` and asserts the `UserApi.create` calls there; the real `UserApi` (PI-12) is not a prerequisite of this task (D-098).

## Out of scope

- Balances and `withBalance=true` listings (billing); customers (CUST-4); `PartyQuery.fundCategory`/`fundCategories` behaviour (CUST-18); full `IT-API-CUST-*` rows (CUST-13).

## Assumptions and open questions

- **A-CUS-02 STOP-AND-ASK**: agent/supplier/employee rules in v1 `agent.service.ts`, `supplier.service.ts`, `employee.service.ts` beyond s5.8 were read at outline level only. Read those files, record the findings in the Jira issue and wait for the human answer before writing code.
- Resolved (D-098): this task creates `PartyQueryService` and implements every `PartyQuery` method except `fundCategory` and `fundCategories`, which throw `UnsupportedOperationException` until CUST-18 (which depends on this task) replaces them; callers in other modules keep using the `PartyQuery` contract fake until then. STOP-AND-ASK: no.
- The `PartyAccountChanged` action for agent/supplier creation is not named in s5.8; Behaviour 1 and 2 use `DEFINED` of `PartyAccountChanged.Action { DEFINED, RENAMED, DEACTIVATED }`. Not STOP-AND-ASK.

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
| CUST-12.1 | AgentService and SupplierService with codes, users and PartyAccountChanged | 1.5 d | `./gradlew integrationTest --tests '*PartyServiceIT'` exits 0 |
| CUST-12.2 | EmployeeService, CommitteeMemberService, ServingLogService and their controllers | 1 d | `./gradlew integrationTest --tests '*CommitteeMemberIT' --tests '*PartyByIdApiIT' --tests '*PartySoftDeleteApiIT'` exits 0 |
| CUST-12.3 | PartyQueryService (customers, agents, suppliers, paged lists) with PartyQueryIT | 1 d | `./gradlew integrationTest --tests '*PartyQueryIT'` exits 0 |
| CUST-12.4 | AgentPrincipalEnricher with PrincipalEnricherIT | 0.5 d | `./gradlew integrationTest --tests '*PrincipalEnricherIT'` exits 0 |
