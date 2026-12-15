---
id: BILL-07
summary: Bill-run planner and run REST API with one active run per org and contiguous bill codes
epic: SW-7
module: billing
tier: 1
sprint: S5
due: 2026-12-18
estimate_days: 2
depends_on: [BILL-01, BILL-02, CUST-2, PI-07, TF-1, TF-2]
blocks: [BILL-08, BILL-27A]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["4.3 R1", "4.3 R12", "5.1", "5.2 step 1", "BILL-07"]
contracts: [com.softwater.customers.api.ConnectionQuery, com.softwater.customers.api.BillableFilter, com.softwater.customers.api.BillableConnection, com.softwater.customers.api.ActiveStatus, com.softwater.ledger.api.ReferenceSequenceApi, com.softwater.ledger.api.ReferenceType, com.softwater.billing.api.event.BillRunStarted, com.softwater.platform.api.event.BackgroundTaskStatusChanged, com.softwater.platform.api.id.TaskIds, com.softwater.platform.api.idempotency.Idempotent, com.softwater.platform.api.security.RequiresPermission]
schema_files: [schema/billing/V1__billing_schema.sql]
subtasks:
  - { id: BILL-07.1, summary: "RunPlanner, repositories, PlanIdempotencyIT and RunPlannerTest", estimate_days: 1 }
  - { id: BILL-07.2, summary: "BillRunController endpoints, status map, legacy aliases, BillRunControllerIT (I05)", estimate_days: 1 }
---

## Goal

`POST /v1/orgs/{orgId}/bill-runs` plans a bill run in one idempotent transaction (eligible connections, a contiguous block of bill codes, one `bill_run_item` per bill with pre-generated bill ids) and answers 202 `{runId, taskId}`; run list/detail/last-completed reads work. Processing items is BILL-08.

## Read first

- `specs/00-ARCHITECTURE.md` s4, s5 (idempotency rule D-082, paging, tenancy semantics), s8
- `specs/00-DECISIONS.md` D-016 (v1 status 400), D-023 (sequences in ledger), D-042 (one active run per org), D-063 (`bill_run.task_id`), D-064 (202 response), D-079 (fakes), D-081 (JdbcClient), D-082
- `specs/04-billing.md` s4.3 R1 and R12, s5.1 (API, status map, legacy aliases), s5.2 step 1, Deviations D-BIL-03, card BILL-07
- `specs/06-contracts.md` s5 (event catalogue rows `BillRunStarted`, `BackgroundTaskStatusChanged`)
- `schema/billing/V1__billing_schema.sql` (`bill_run`, `bill_run_item`, `ux_bill_run_one_active`, `ux_bill_one_open`)
- `contracts/src/main/java/com/softwater/customers/api/ConnectionQuery.java` (`pageBillable`), `contracts/src/main/java/com/softwater/customers/api/BillableFilter.java`
- `contracts/src/main/java/com/softwater/ledger/api/ReferenceSequenceApi.java` (`nextBlock`), `contracts/src/main/java/com/softwater/ledger/api/ReferenceType.java`
- `contracts/src/main/java/com/softwater/billing/api/event/BillRunStarted.java`, `contracts/src/main/java/com/softwater/platform/api/event/BackgroundTaskStatusChanged.java`
- `$V1_REPO/src/ledger-service/src/bill-task/bill-task.service.ts` (lines 109-115), `$V1_REPO/src/ledger-service/src/bill-task/bill-task.controller.ts`, `$V1_REPO/src/ledger-service/src/bill/bill.controller.ts` (lines 54-57)

## Preconditions

- BILL-01 and BILL-02 DONE; PI-07 DONE (`@Idempotent` interceptor, `IdempotencyCoverageTest`); TF-1 DONE (`FakeEventPublisher`, `FakeTenantContext`, `MutableBusinessClock`); TF-2 DONE (`FakeReferenceSequenceApi`); CUST-2 DONE (`FakeConnectionQuery`).
- The fakes above pass their conformance test (TF-1, TF-2 and CUST-2 acceptance).

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/run/BillRunController.java` | create | s5.1 endpoints except retry-failed/cancel bodies (BILL-09/10) |
| `B/run/RunPlanner.java` | create | s5.2 step 1 |
| `B/run/BillRunRepository.java`, `B/run/BillRunItemRepository.java` | create | JdbcClient SQL text blocks |
| `B/run/RunStatusMapper.java` | create | v1 `BillTaskStatus` map |
| `app/src/test/java/com/softwater/billing/run/RunPlannerTest.java` | create | planner unit tests on fakes |
| `app/src/integrationTest/java/com/softwater/billing/run/BillRunControllerIT.java`, `PlanIdempotencyIT.java` | create | I05, idempotent planning |

## Behaviour

1. `POST /bill-runs` (`BILL_FULL`, `@Idempotent(required = true)`), body `{operationMonth, operationYear?, dateToPrint, billingZoneId?}` answers `202 {runId, taskId}`.
2. Plan in one transaction: `taskId = TaskIds.next()` (retry on unique `(org_id, task_id)` collision); page `ConnectionQuery.pageBillable(orgId, new BillableFilter(zoneId, ActiveStatus.ACTIVE, Set.of()), cursor, 2000)`; subtract in memory connection ids that have an OPEN, non-old `billing.bill` row (`excludeConnectionIds` is not used); order `(billing_zone_id, premises_number)`.
3. No eligible connection: 400 `NO_CONNECTION_WITH_CLOSED_BILLS`. A second active run of the org (unique index `ux_bill_run_one_active`): 400 `BILL_IS_ALREADY_PROCESSING`. Invalid body: 400 `VALIDATION_ERROR`.
4. Codes from ONE call `ReferenceSequenceApi.nextBlock(orgId, ReferenceType.BILL_CODE, n)`; the returned strings are the bill codes (`INV-0001`, `INV-10000`).
5. Insert `bill_run_item` rows with `Ids.newId()` bill ids and codes; set `bill_run.total_items`, `code_first/last`, `request` (jsonb of the original request), status `PROCESSING`.
6. Publish `BillRunStarted` (`publish`, outbox) and `BackgroundTaskStatusChanged(taskId, WATER_BILL, PROCESSING, createdBy, payload=request, null)` (`publishLocal`).
7. Planning twice with the same run id inserts nothing.
8. `GET /bill-runs` (`BILL_READ`, `page/pageSize`, `{count,data}`), `GET /bill-runs/{id}` (progress `total/done/failed`, status; 404 `NOT_FOUND`), `GET /bill-runs/last-completed` (latest `COMPLETED` or `COMPLETED_WITH_ERRORS`; 404). Legacy aliases `GET /bill-task`, `/bill-task/last`, `/bill-task/{id}` map to the same handlers.
9. Legacy `status` field: `PLANNED|PROCESSING|CANCELLING` to `PROCESSING`, `COMPLETED` to `COMPLETE`, `COMPLETED_WITH_ERRORS|FAILED|CANCELLED` to `ERROR`.

## Interfaces

- Endpoints under `/v1/orgs/{orgId}`: `POST /bill-runs`, `GET /bill-runs`, `GET /bill-runs/{id}`, `GET /bill-runs/last-completed`, aliases `/bill-task*`.
- Tables `billing.bill_run`, `billing.bill_run_item`, `billing.bill` (read) in `schema/billing/V1__billing_schema.sql`.
- Events `BillRunStarted` (outbox), `BackgroundTaskStatusChanged` (local).

## Acceptance criteria

- [ ] `./gradlew test integrationTest --tests '*RunPlannerTest' --tests '*BillRunControllerIT' --tests '*PlanIdempotencyIT'` exits 0; the tests assert I05, no insert on a second plan with the same run id, codes contiguous and equal to the `nextBlock` strings, items ordered by zone then premises number, a connection with an OPEN bill not planned.
- [ ] `./gradlew test --tests '*IdempotencyCoverageTest'` exits 0.

## Tests to write

- `RunPlannerTest` (unit, `FakeConnectionQuery`, `FakeReferenceSequenceApi`, `FakeEventPublisher`): ordering, open-bill exclusion, contiguous codes, events published.
- `BillRunControllerIT` (integration): I05 second `POST /bill-runs` gives 400 `BILL_IS_ALREADY_PROCESSING`; 400 `NO_CONNECTION_WITH_CLOSED_BILLS`; legacy status mapping; 404 on unknown id.
- `PlanIdempotencyIT` (integration): same run id planned twice inserts nothing.
- Both integration classes declare `FakeConnectionQuery` (CUST-2) and `FakeReferenceSequenceApi` (TF-2) as `@Primary` beans in a nested `@TestConfiguration` and script connections and code blocks there; the real implementations (customers, ledger) are not prerequisites of this task (D-098).

## Out of scope

- Processing items, batch job (BILL-08); retry-failed (BILL-09); cancel (BILL-10).

## Assumptions and open questions

- A-BIL-04: `BILL_FULL`/`BILL_READ` for run endpoints (A-PRM-01). Not STOP-AND-ASK.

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
| BILL-07.1 | RunPlanner, repositories, PlanIdempotencyIT and RunPlannerTest | 1 d | `./gradlew test integrationTest --tests '*RunPlannerTest' --tests '*PlanIdempotencyIT'` exits 0 |
| BILL-07.2 | BillRunController endpoints, status map, legacy aliases, BillRunControllerIT (I05) | 1 d | `./gradlew integrationTest --tests '*BillRunControllerIT'` exits 0 |

Zero overlap: each subtask starts after the one above passes its acceptance check.
