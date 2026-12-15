---
id: BILL-09
summary: Bill-run chunk retry, poisoned-item isolation, retry-failed endpoint and WATER_BILL retry handler
epic: SW-7
module: billing
tier: 2
sprint: S11
due: 2027-01-26
estimate_days: 2
depends_on: [BILL-08, T0-SPIKE-C, TF-1]
blocks: [BILL-27A]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["5.1", "5.3", "5.5", "BILL-09"]
contracts: [com.softwater.platform.api.task.TaskRetryHandler, com.softwater.platform.api.event.BackgroundTaskStatusChanged, com.softwater.platform.api.error.BusinessException, com.softwater.platform.api.error.ErrorCode, com.softwater.billing.api.event.BillRunStarted, com.softwater.billing.api.event.BillRunCompleted, com.softwater.billing.api.event.BillRunFailed]
schema_files: [schema/billing/V1__billing_schema.sql]
subtasks:
  - { id: BILL-09.1, summary: "ChunkRetryPolicy, IsolatingChunkExecutor (isolate mode), RestartAfterFailureIT", estimate_days: 1 }
  - { id: BILL-09.2, summary: "RetryFailedService, endpoint, WaterBillRetryHandler, RunNotifier", estimate_days: 1 }
---

## Goal

Transient failures of a bill-run chunk are retried, a non-transient failure isolates the poisoned items (each marked FAILED with its error) while the run continues, `POST /bill-runs/{id}/retry-failed` re-launches failed items, and the notifications retry button reaches billing through `WaterBillRetryHandler` (task type `WATER_BILL`).

## Read first

- `specs/00-ARCHITECTURE.md` s4 (SPIs: `TaskRetryHandler` implemented by billing), s5 (idempotency)
- `specs/00-DECISIONS.md` D-080 (spikes), D-082, D-BIL-04 in `specs/04-billing.md` Deviations
- `specs/04-billing.md` s5.1 (row `POST /bill-runs/{id}/retry-failed`), s5.3 (retry, isolate, `failure-mode`, retry-failed, restart), s5.5 (events, task notifications, retry handler), s10.2 I02, I03, card BILL-09
- `specs/06-contracts.md` s5 (event catalogue), s9 (spike S0-10 retry API)
- `schema/billing/V1__billing_schema.sql` (`bill_run`, `bill_run_item.error`, `failed_items`)
- `contracts/src/main/java/com/softwater/platform/api/task/TaskRetryHandler.java`, `contracts/src/main/java/com/softwater/platform/api/event/BackgroundTaskStatusChanged.java`, `contracts/src/main/java/com/softwater/platform/api/error/BusinessException.java`
- `$V1_REPO/src/ledger-service/src/bill-task/bill-task.service.ts`

## Preconditions

- BILL-08 DONE: `./gradlew integrationTest --tests '*BillRunJobIT'` exits 0.
- T0-SPIKE-C DONE (retry API chosen by S0-10); TF-1 DONE (`FakeTaskRetryHandler`, `FakeEventPublisher`).

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/run/ChunkRetryPolicy.java` | create | 3 attempts, 500 ms x2 |
| `B/run/IsolatingChunkExecutor.java` | create | item-by-item re-processing |
| `B/run/RetryFailedService.java` | create | reset FAILED to PENDING, re-launch |
| `B/run/WaterBillRetryHandler.java` | create | `implements TaskRetryHandler` |
| `B/run/RunNotifier.java` | create | `BillRun*` events and `BackgroundTaskStatusChanged` |
| `B/run/BillRunController.java` | modify | `POST /bill-runs/{id}/retry-failed` |
| `app/src/test/java/com/softwater/billing/run/{IsolatingChunkExecutorTest,WaterBillRetryHandlerTest}.java` | create | unit |
| `app/src/integrationTest/java/com/softwater/billing/run/RestartAfterFailureIT.java` | create | I02 |

## Behaviour

1. Retry: 3 attempts, exponential backoff 500 ms x2, on `TransientDataAccessException`, `CannotAcquireLockException`, SQLState `40001`/`40P01`; no retry on `BusinessException`.
2. Non-transient chunk failure: the chunk transaction rolls back, the items are processed one by one in separate transactions; an item that still fails gets `bill_run_item.status='FAILED'`, `error` truncated to 2,000 chars, `failed_items++`; the run continues.
3. `billing.run.failure-mode=ALL_OR_NOTHING` (fail the run and compensate, emulating v1) is implemented by BILL-10, which owns compensation (D-098); this task implements the default isolate mode only.
4. `POST /bill-runs/{id}/retry-failed` (`BILL_FULL`, `@Idempotent(required = true)`) answers 202 for status `COMPLETED_WITH_ERRORS|FAILED`; it resets FAILED items to PENDING and re-launches the job with the same run id (planner skipped); any other status: 400 `VALIDATION_ERROR`.
5. Crash/restart: the job repository (`platform.batch_*`) resumes the partition; PENDING items continue.
6. `WaterBillRetryHandler.taskType() = WATER_BILL`; `retry(orgId, taskId, storedPayload, actor)` finds the run by `(org_id, task_id)`; for `COMPLETED_WITH_ERRORS|FAILED` it behaves as retry-failed and publishes `BackgroundTaskStatusChanged(PROCESSING)` with the SAME task id; for `CANCELLED` or any other status it throws `BusinessException(CONFLICT)`.
7. `RunNotifier` publishes `BillRunStarted|Completed|Failed|Cancelled` (`publish`, outbox) and `BackgroundTaskStatusChanged` (`publishLocal`, `PROCESSING` at start, `SUCCESS`/`ERROR` at finish).

## Interfaces

- Endpoint `POST /v1/orgs/{orgId}/bill-runs/{id}/retry-failed` (`BILL_FULL`, idempotent).
- SPI `platform.api.task.TaskRetryHandler`; events of front matter.
- Columns `bill_run_item.status`, `bill_run_item.error`, `bill_run.failed_items`, `bill_run.status`.

## Acceptance criteria

- [ ] `./gradlew test integrationTest --tests '*IsolatingChunkExecutorTest' --tests '*RestartAfterFailureIT' --tests '*WaterBillRetryHandlerTest'` exits 0 (I02, I03; poisoned item FAILED with `error` at most 2,000 chars; `retry-failed` completes the run; the retry handler reuses the task id).

## Tests to write

- `IsolatingChunkExecutorTest` (unit): poisoned item FAILED, others DONE; error truncated at 2,000 chars.
- `RestartAfterFailureIT` (integration, I02): `FailingPostingApi` throws at chunk 3 (non-transient) gives 1 FAILED item; job stopped mid-chunk then restarted resumes; final state equals a clean run (normalised snapshots); `retry-failed` completes.
- `WaterBillRetryHandlerTest` (unit): same task id reused; `CANCELLED` throws `CONFLICT`.

## Out of scope

- Cancel and compensation (BILL-10).
- Notifications `task_notification` handling (spec 05).

## Assumptions and open questions

- A-BIL-11: retry only for `COMPLETED_WITH_ERRORS|FAILED`, otherwise `CONFLICT`. Default as stated; not STOP-AND-ASK.
- A-GLB-03: retry API (Framework 7 core retry or Spring Retry) is chosen by spike S0-10; the sample `RetryTemplate` is PROVISIONAL. STOP-AND-ASK if the spike result is absent.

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
| BILL-09.1 | ChunkRetryPolicy, IsolatingChunkExecutor (isolate mode), RestartAfterFailureIT | 1 d | `./gradlew test integrationTest --tests '*IsolatingChunkExecutorTest' --tests '*RestartAfterFailureIT'` exits 0 |
| BILL-09.2 | RetryFailedService, endpoint, WaterBillRetryHandler, RunNotifier | 1 d | `./gradlew test --tests '*WaterBillRetryHandlerTest'` exits 0 |

Zero overlap: each subtask starts after the one above passes its acceptance check.
