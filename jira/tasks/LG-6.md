---
id: LG-6
summary: Ledger REST controllers (statement, agent ledger, periods, reversals), problem+json, OpenAPI
epic: SW-4
module: ledger
tier: 2
sprint: S10
due: 2027-01-21
estimate_days: 3
depends_on: [LG-4, LG-5, PI-07, PI-10, T0-SPIKE-C, TF-1]
blocks: [BILL-27B, LG-11, LG-14, TM-09, TM-11A]
labels: [v2-rewrite, ledger, rest]
spec: specs/02-ledger.md
spec_sections: ["4.2", "7", "8 L6", "12 LG-6"]
contracts: [com.softwater.platform.api.security.Permission, com.softwater.platform.api.security.RequiresPermission, com.softwater.platform.api.security.RequiresRole, com.softwater.platform.api.security.Authenticated, com.softwater.platform.api.security.Role, com.softwater.platform.api.idempotency.Idempotent, com.softwater.platform.api.paging.PageRequest, com.softwater.platform.api.paging.PageResponse, com.softwater.ledger.api.BalanceQuery, com.softwater.ledger.api.StatementQuery, com.softwater.ledger.api.PeriodApi, com.softwater.ledger.api.PostingApi, com.softwater.ledger.api.spi.LedgerDirectory]
schema_files: []
subtasks:
  - { id: LG-6.1, summary: "LedgerController and StatementRowDto for rows IT-SEC-LEDG-01..06", estimate_days: 1 }
  - { id: LG-6.2, summary: "AgentLedgerController, FiscalPeriodController, ReversalController (rows 07-09, 15, 19-21)", estimate_days: 1 }
  - { id: LG-6.3, summary: "LedgerApiIT, LedgerTenantApiIT, idempotency coverage and OpenAPI snapshot", estimate_days: 1 }
---

## Goal

The front end reaches the ledger over `/v1` exactly as rows IT-SEC-LEDG-01..09, 15, 19..21 of 02 s7 define: permissions, 1-based paging, money as strings, v1 `LedgerModel` property names, `@Idempotent(required=true)` on state-changing endpoints and problem+json errors.

## Read first

- `specs/00-ARCHITECTURE.md` s5 (API, errors, tenancy semantics, idempotency rule D-082)
- `specs/00-DECISIONS.md` D-014, D-016, D-017, D-018, D-020, D-022, D-082, D-090
- `specs/02-ledger.md` s4.2 (error table), s7 (common rules and rows IT-SEC-LEDG-01..09, 15, 19..21), s8 L6, s9.5 E2E-LEDG-04..06, s12 card LG-6, Deviations D-L2, D-L13, D-L15, Assumptions A-LED-12, A-LED-13, A-GLB-01, A-GLB-02, A-GLB-03
- `specs/06-contracts.md` s7 (error catalogue, row 30 `ALREADY_APPROVED`), s7a (cross-cutting rules)
- `contracts/src/main/java/com/softwater/platform/api/security/Permission.java`, `RequiresPermission.java`, `RequiresRole.java`, `Authenticated.java`, `Role.java` (same directory)
- `contracts/src/main/java/com/softwater/platform/api/idempotency/Idempotent.java`, `contracts/src/main/java/com/softwater/platform/api/paging/PageRequest.java`, `PageResponse.java`
- `contracts/src/main/java/com/softwater/ledger/api/StatementQuery.java`, `BalanceQuery.java`, `PeriodApi.java`, `PostingApi.java`
- `$V1_REPO/src/ledger-service/src/ledger/ledger.controller.ts`
- `$V1_REPO/src/ledger-service/src/agent-ledger/agent-ledger.controller.ts` (lines 32-67)
- `$V1_REPO/src/libs/common/src/constants/permission.const.ts`

## Preconditions

- Tier 2: not in the 2026-12-31 release candidate.
- LG-4, LG-5 DONE: `./gradlew integrationTest --tests '*ReversalServiceIT' --tests '*BalanceQueryIT'` exits 0.
- PI-07 DONE (`IdempotencyCoverageTest`), PI-10 DONE (`TenantAccessFilter`): `./gradlew integrationTest --tests '*TenantAccessIT'` exits 0.
- T0-SPIKE-C DONE (row S0-10 in `docs/boot4-spike.md`).

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/main/java/com/softwater/ledger/internal/web/{LedgerController,AgentLedgerController,FiscalPeriodController,ReversalController}.java` | create | controllers |
| `app/src/main/java/com/softwater/ledger/internal/web/{StatementRowDto,PeriodDto,ReversalRequest}.java` | create | DTOs (`StatementRowDto` uses v1 property names) |
| `app/src/test/java/com/softwater/ledger/` | create | `LedgerControllerTest`, `OpenApiSnapshotTest` (package `com.softwater.ledger`, D-098) |
| `app/src/test/resources/openapi/ledger.json` | create | committed OpenAPI snapshot of the rows of Behaviour 1; `OpenApiSnapshotTest` is a subset check: every path in the snapshot file must equal the generated `/v3/api-docs` entry; generated paths absent from the file are ignored, so other tasks that add endpoints do not break it (D-098) |
| `app/src/integrationTest/java/com/softwater/ledger/{LedgerApiIT,LedgerTenantApiIT}.java` | create | permission and tenant tests |

## Behaviour

1. Endpoints and permissions exactly as 02 s7: 01 `GET /v1/orgs/{orgId}/ledger/entries` (`LEDGER_READ`), 02 `.../ledger/connections/{connectionCode}/balance`, 03 `.../ledger/last-entry` (authenticated now, D-L13; `isReverse` absent = no filter), 04 `.../ledger/financial-year-period`, 05 `.../ledger/by-agent-code` (`LEDGER_READ` or role AGENT with own id forced), 06 `GET /v1/ledger/balance/{accountCode}` (`@Authenticated`, org from token), 07 `GET /v1/orgs/{orgId}/agent-ledger` and 08 `.../agent-ledger/by-agent-code` (`AGENT_READ` or role AGENT), 09 `GET /v1/agent-ledger` (`@RequiresRole(AGENT)`), 15 `POST /v1/orgs/{orgId}/ledger/reversals` (`LEDGER_FULL`, service key `REVREST:{book}:{referenceId}`), 19 `GET .../fiscal-periods?year=` (`LEDGER_READ`), 20 `POST .../fiscal-periods/{year}/{month}/close` and 21 `.../reopen` with body `{reason}` (`LEDGER_FULL`).
2. Rows 15, 20, 21 carry `@Idempotent(required=true)`; a missing `Idempotency-Key` => 400 `VALIDATION_ERROR`; replay returns the first response.
3. `page` 1-based, `pageSize` default 20, max 200; `pageSize=201` => 400 `VALIDATION_ERROR`; response `{count, data}` (statement endpoints add `balance`).
4. Money as JSON strings with 2 decimals; timestamps ISO-8601 UTC.
5. Foreign `{orgId}` => 403 `FORBIDDEN_ORG` (PI-10 `TenantAccessFilter`); blank org => 400 `INVALID_ORG`.
6. Errors map per 02 s4.2 table (`LEDGER_*` 409/422, `NOT_FOUND` 404, `VALIDATION_ERROR` 400); no `@PreAuthorize`.

## Interfaces

- Endpoints of Behaviour 1 (definitions: `specs/02-ledger.md` s7).
- Services `StatementQuery`, `BalanceQuery`, `PeriodApi`, `PostingApi.reverse`; SPI `LedgerDirectory.agentAccountCode`.
- Events are published by the services; no table is touched directly.

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*LedgerApiIT'` exits 0 (`IT-SEC-LEDG-01..09,15,19,20,21`: 401 without token, 403 without permission, 2xx with it).
- [ ] `./gradlew integrationTest --tests '*LedgerTenantApiIT'` exits 0 (`pageSize=201` => 400 `VALIDATION_ERROR`; foreign `{orgId}` => 403 `FORBIDDEN_ORG`; E2E-LEDG-04, -05).
- [ ] `./gradlew test integrationTest --tests '*IdempotencyCoverageTest'` exits 0 for the ledger controllers.
- [ ] `./gradlew test --tests '*OpenApiSnapshotTest'` exits 0 (snapshot lists the rows of Behaviour 1).

## Tests to write

- `LedgerControllerTest` (MockMvc) and `LedgerApiIT`: one method per `IT-SEC-LEDG-01..09,15,19,20,21` with 401/403/2xx.
- `LedgerTenantApiIT`: E2E-LEDG-04 (403 `FORBIDDEN_ORG`, 400 `INVALID_ORG`), E2E-LEDG-05 (`pageSize=1000` and `page=0` => 400).
- `OpenApiSnapshotTest`: E2E-LEDG-06 part.
- The integration tests of this task declare `FakeLedgerDirectory` (TF-2) as `@Primary` beans in a nested `@TestConfiguration` and script or assert them there; the real implementations (BILL-22) are not prerequisites of this task, so the tests behave the same before and after those tasks merge (D-098).

## Out of scope

- Operator-entry endpoints (LG-8), chart and P&L endpoints (LG-9).
- Billing accounting endpoints (spec 04).

## Assumptions and open questions

- A-LED-12, A-LED-13 (02): reopen reason required; `LEDGER_READ` for the period list. STOP-AND-ASK: no.
- A-GLB-01, A-GLB-02 (02): money strings; `Idempotency-Key` required. STOP-AND-ASK: no.
- A-GLB-03 (02): Boot 4 web/retry details PROVISIONAL until S0-10 PASS. STOP-AND-ASK: yes.
- Resolved (D-098): each module owns its snapshot test `com.softwater.<module>.OpenApiSnapshotTest`; this task creates `com.softwater.ledger.OpenApiSnapshotTest` for the ledger paths. STOP-AND-ASK: no.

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
| LG-6.1 | LedgerController and StatementRowDto for rows IT-SEC-LEDG-01..06 | 1 d | `./gradlew test --tests '*LedgerControllerTest'` exits 0 for rows 01-06 |
| LG-6.2 | AgentLedgerController, FiscalPeriodController, ReversalController (rows 07-09, 15, 19-21) | 1 d | `./gradlew integrationTest --tests '*LedgerApiIT'` exits 0 |
| LG-6.3 | LedgerApiIT, LedgerTenantApiIT, idempotency coverage and OpenAPI snapshot | 1 d | `./gradlew integrationTest --tests '*LedgerTenantApiIT'` and `./gradlew test --tests '*OpenApiSnapshotTest' --tests '*IdempotencyCoverageTest'` exit 0 |

Sum of subtask estimates = 3 d.
