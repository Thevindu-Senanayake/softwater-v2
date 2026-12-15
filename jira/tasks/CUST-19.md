---
id: CUST-19
summary: ConnectionQuery.contactDetails with one UserApi.findAll call per chunk
epic: SW-5
module: customers
tier: 2
sprint: S17
due: 2027-03-11
estimate_days: 0.5
depends_on: [CUST-6, T0-SPIKE-E, TF-1]
blocks: []
labels: [v2-rewrite, customers]
spec: specs/03-customers.md
spec_sections: ["4.1", "CUST-19"]
contracts: [com.softwater.customers.api.ConnectionQuery, com.softwater.customers.api.ConnectionContact, com.softwater.identity.api.UserApi]
schema_files: [schema/customers/V2__customers_tariff_connection.sql, schema/customers/V1__customers_ids_people.sql]
subtasks: []
---

## Goal

Billing and notifications can fetch the SMS contact data of up to 2,000 connections at once through `ConnectionQuery.contactDetails`, with the customer user's `mobileNumber1` as `contactNumber` (D-065), using one SQL statement plus one identity call per chunk.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 1 (api-only calls)
- `specs/00-DECISIONS.md` D-065 (connection contact details)
- `specs/03-customers.md` s4 intro (2,000-id chunks), s4.1 row `ConnectionQuery` (`contactDetails` semantics), s9.2 bullet `IT-CONTACT-1..2`, card CUST-19
- `contracts/src/main/java/com/softwater/customers/api/ConnectionQuery.java` (`contactDetails`), `contracts/src/main/java/com/softwater/customers/api/ConnectionContact.java`, `contracts/src/main/java/com/softwater/identity/api/UserApi.java` (`findAll`)
- `schema/customers/V2__customers_tariff_connection.sql` (`connection` phone columns), `schema/customers/V1__customers_ids_people.sql` (`customer.user_id`)

## Preconditions

- CUST-6 DONE (`ConnectionQueryService`): `./gradlew integrationTest --tests '*ConnectionReportIT'` exits 0.
- TF-1 DONE (`FakeUserApi` counts `findAll` calls).
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `T0-SPIKE-E` provides `QueryCountAssert` (app/src/testFixtures/java/com/softwater/testsupport/QueryCountAssert.java).

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/main/java/com/softwater/customers/internal/connection/ConnectionQueryService.java` | modify | add `contactDetails` |
| `app/src/integrationTest/java/com/softwater/customers/ContactDetailsIT.java` | create | `IT-CONTACT-1`, `IT-CONTACT-2` |

## Behaviour

1. `contactDetails(orgId, connectionIds)` returns `Map<String, ConnectionContact>`: one connection + customer statement, then ONE `UserApi.findAll` call with the customers' `user_id`s per chunk (<= 2,000 ids).
2. `contactNumber` = the customer user's `mobileNumber1`; the other numbers come from the connection row; `customerName` = `formatMemberName(customer)`.
3. Missing connection ids are omitted from the map; more than 2,000 ids -> `IllegalArgumentException("chunk too large")`.

## Interfaces

- `ConnectionQuery.contactDetails` -> `ConnectionContact` (contract paths in Read first); `UserApi.findAll`.
- Tables `customers.connection`, `customers.customer` (read only).

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*ContactDetailsIT'` exits 0 with `IT-CONTACT-1` (values correct, missing ids omitted) and `IT-CONTACT-2` (one `UserApi.findAll` call and <= 2 statements for 2,000 ids).

## Tests to write

- `ContactDetailsIT` `IT-CONTACT-1` (integration): fields of `ConnectionContact` correct; unknown ids omitted.
- `ContactDetailsIT` `IT-CONTACT-2` (integration): 2,000 ids -> one `findAll` call, <= 2 statements.
- The integration tests of this task declare `FakeUserApi` (TF-1) as `@Primary` beans in a nested `@TestConfiguration` and script or assert them there; the real implementations (PI-12) are not prerequisites of this task, so the tests behave the same before and after those tasks merge (D-098).

## Out of scope

- SMS sending (notifications); report contact fallback `mobileNumber1/2/3` of `pageReport` (CUST-6).

## Assumptions and open questions

- CUST-6 cannot compile `ConnectionQueryService` without a body for `contactDetails` (see the STOP-AND-ASK item in CUST-6); this task replaces whatever the tech lead decided there. Not STOP-AND-ASK here.
- Resolved (D-098): the statement count uses `QueryCountAssert` of T0-SPIKE-E, an ancestor of this task. STOP-AND-ASK: no.
- Tier 2: capacity (planned after the RC).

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

None: estimate 0.5 d (< 2 d); checked by `./gradlew integrationTest --tests '*ContactDetailsIT'`.
