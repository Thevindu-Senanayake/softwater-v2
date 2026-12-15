---
id: CUST-8
summary: ConnectionSelectionApi resolve over the connection search spec, capped at 20,000
epic: SW-5
module: customers
tier: 2
sprint: S9
due: 2027-01-13
estimate_days: 1.5
depends_on: [CUST-6, T0-SPIKE-E, TF-1]
blocks: [CUST-13]
labels: [v2-rewrite, customers]
spec: specs/03-customers.md
spec_sections: ["5.7", "4.1", "CUST-8"]
contracts: [com.softwater.customers.api.ConnectionSelectionApi, com.softwater.platform.api.error.ErrorCode]
schema_files: [schema/customers/V2__customers_tariff_connection.sql]
subtasks:
  - { id: CUST-8.1, summary: "ConnectionSelectionService resolve as one statement with the 20,000 cap", estimate_days: 1 }
  - { id: CUST-8.2, summary: "ConnectionSelectionServiceIT six cases", estimate_days: 0.5 }
---

## Goal

`ConnectionSelectionApi.resolve` turns `ConnectionSearchOptions` into an ordered list of `ConnectionRef`s in one statement, with v1 search semantics and a hard cap of 20,000 (DEV-A07). Inventory uses it to select target connections (the bulk plan jobs of CUST-10B apply `ConnectionSearchSpec` directly inside customers).

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 1, s9 DEV-A07 (selection <= 20,000)
- `specs/00-DECISIONS.md` D-027 (bounded deviations)
- `specs/03-customers.md` s4.1 row `ConnectionSelectionApi`, s5.7 (fields, empty-list rule, order, cap, quirk D-CUST-11), s9.1 row `ConnectionSearchSpecTest`, card CUST-8
- `specs/06-contracts.md` s3 (provider/consumer matrix: `ConnectionSelectionApi` used by inventory)
- `contracts/src/main/java/com/softwater/customers/api/ConnectionSelectionApi.java` (`ConnectionSearchOptions`, `ConnectionRef`, `resolve`)
- `schema/customers/V2__customers_tariff_connection.sql` (`connection`: `tariff_id`, `active_status`, `is_default`)
- `$V1_REPO/src/connection-service/src/connection/connection.repo.ts` (lines 162-193)

## Preconditions

- CUST-6 DONE (`ConnectionSearchSpec`, `ConnectionSearchSpecTest`): `./gradlew test --tests '*ConnectionSearchSpecTest'` exits 0.
- TF-1 DONE.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `T0-SPIKE-E` provides `QueryCountAssert` (app/src/testFixtures/java/com/softwater/testsupport/QueryCountAssert.java).

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/main/java/com/softwater/customers/internal/connection/ConnectionSelectionService.java` | create | implements `ConnectionSelectionApi` |
| `app/src/integrationTest/java/com/softwater/customers/ConnectionSelectionServiceIT.java` | create | six cases |

## Behaviour

1. `resolve(orgId, options)` applies `ConnectionSearchSpec`: `specificConnections`, `exceptConnections`, `categories` (tariff ids, v1 `connection.repo.ts:188-193`), `includeDisconnectedConnection` (default false => `active_status` in ACTIVE, PENDING), `primaryConnectionsOnly` (=> `is_default`), `allConnection` (true => the three list filters are ignored).
2. An empty present list matches nothing (v1 pushes `''`).
3. Result ordered by connection id ascending; one SQL statement.
4. More than 20,000 matching connections -> `VALIDATION_ERROR`.
5. Runs in the caller's transaction under RLS (C-5).

## Interfaces

- `ConnectionSelectionApi.resolve(UUID orgId, ConnectionSearchOptions options) -> List<ConnectionRef>` (`contracts/src/main/java/com/softwater/customers/api/ConnectionSelectionApi.java`).
- Table `customers.connection` (read only).

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*ConnectionSelectionServiceIT'` exits 0 (six cases: empty present list matches nothing; `allConnection` ignores the three filters; disconnected excluded by default; `primaryConnectionsOnly` -> `is_default`; cap 20,000; 1 statement).
- [ ] `./gradlew test --tests '*ConnectionSearchSpecTest'` exits 0.

## Tests to write

- `ConnectionSelectionServiceIT` (integration): `emptyPresentListMatchesNothing`, `allConnectionIgnoresListFilters`, `disconnectedExcludedByDefault`, `primaryConnectionsOnlyUsesIsDefault`, `capAt20000GivesValidationError`, `oneStatement`.

## Out of scope

- REST search endpoints (CUST-6/CUST-13); bulk plan jobs (CUST-10B); changes to `ConnectionSearchSpec` semantics owned by CUST-6.

## Assumptions and open questions

- DEV-A07 / A-CUS-07: cap 20,000. Not STOP-AND-ASK.
- Resolved (D-098): the `oneStatement` case uses `QueryCountAssert` of T0-SPIKE-E, an ancestor of this task. STOP-AND-ASK: no.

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
| CUST-8.1 | ConnectionSelectionService resolve as one statement with the 20,000 cap | 1 d | class compiles and `./gradlew test --tests '*ConnectionSearchSpecTest'` exits 0 |
| CUST-8.2 | ConnectionSelectionServiceIT six cases | 0.5 d | `./gradlew integrationTest --tests '*ConnectionSelectionServiceIT'` exits 0 |
