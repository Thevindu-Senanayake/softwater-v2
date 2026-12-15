---
id: NOT-2
summary: Task notifications from BackgroundTaskStatusChanged with list and retry via TaskRetryHandler
epic: SW-6
module: notifications
tier: 2
sprint: S14
due: 2027-02-18
estimate_days: 2
depends_on: [NOT-1, TF-1]
blocks: [NOT-6]
labels: [v2-rewrite, notifications]
spec: specs/05-inventory-and-notifications.md
spec_sections: ["B3 EV-1", "B6 notifications rows", "B7 N2", "NOT-2"]
contracts: [com.softwater.platform.api.event.BackgroundTaskStatusChanged, com.softwater.platform.api.task.TaskRetryHandler, com.softwater.platform.api.error.ErrorCode, com.softwater.platform.api.security.Authenticated, com.softwater.platform.api.security.RequiresPermission, com.softwater.platform.api.security.Permission, com.softwater.platform.api.idempotency.Idempotent, com.softwater.platform.api.tenant.TenantContext]
schema_files: [schema/notifications/V1__notifications_schema.sql]
subtasks:
  - { id: NOT-2.1, summary: "TaskNotificationEventHandler with processed_event check and upsert by (org_id, task_id)", estimate_days: 1 }
  - { id: NOT-2.2, summary: "List endpoint, TaskRetryRegistry, retry endpoint with per-type permission", estimate_days: 1 }
---

## Goal

Every background task (bill run, invoice run, fund, loan, recovery) appears as an in-app task notification whose status follows `BackgroundTaskStatusChanged`, and a failed task can be retried through the producer's `TaskRetryHandler` with the same task id. Notifications depends only on the platform SPI, not on any producer module.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 6 (ASYNC delivery), s5
- `specs/00-DECISIONS.md` D-006, D-010 (event catalogue rules), D-082
- `specs/05-inventory-and-notifications.md` B1 row `org-notification`; B2 notes (`task_notification` unique `(org_id, task_id)`); B3 intro (`@ApplicationModuleListener`, `processed_event`, `runAs`) and row EV-1; B6 rows `GET /notifications`, `POST /notifications/{id}/retry` and the task-retry paragraph; B7 N2; C2 IT-NOT-TASK-01..06; Deviations D-NOT-04, D-NOT-05; card NOT-2
- `schema/notifications/V1__notifications_schema.sql` (`task_notification`, `processed_event`)
- `contracts/src/main/java/com/softwater/platform/api/event/BackgroundTaskStatusChanged.java` (`TaskType`, `Status`), `contracts/src/main/java/com/softwater/platform/api/task/TaskRetryHandler.java`
- `$V1_REPO/src/org-service/src/org-notification/org-notification.service.ts`

## Preconditions

- NOT-1 DONE: `./gradlew integrationTest --tests '*NotificationsRlsIT'` exits 0.
- TF-1 DONE: `FakeTaskRetryHandler` exists (owner TF-1, not defined here).

## Files to create or modify

Paths: `N/` = `app/src/main/java/com/softwater/notifications/`, `IT/` = `app/src/integrationTest/java/com/softwater/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `N/internal/task/{TaskNotificationService,TaskNotificationEventHandler,TaskRetryRegistry,TaskNotificationController}.java` | create | EV-1, list, retry |
| `IT/notifications/TaskNotificationIT.java` | create | IT-NOT-TASK-01..06 |
| `IT/notifications/NotificationsApiIT.java` | modify | rows IT-API-NOT-01..02 |

## Behaviour

1. EV-1 handler (`@ApplicationModuleListener`): `INSERT INTO notifications.processed_event(consumer, event_id) ... ON CONFLICT DO NOTHING`; no row inserted -> return. Then inside `TenantContext.runAs(event.orgId(), ...)` upsert `task_notification` by `(org_id, task_id)` with `task_type`, `status`, `payload`, `error`, `created_by`.
2. `GET /notifications?page&pageSize&taskId` (`@Authenticated`) returns `{count, data:[{id,taskId,taskType,status,error,createdBy,createdAt,updatedAt,payload}]}` newest first.
3. `POST /notifications/{id}/retry` (`@RequiresPermission(any={BILL_FULL, INVOICE_FULL, FUND_FULL, LOAN_FULL, RECOVERY_FULL})`, `@Idempotent(required=true)`) plus a service check: `WATER_BILL`->`BILL_FULL`, `INVOICE`->`INVOICE_FULL`, `FUND`->`FUND_FULL`, `LOAN`->`LOAN_FULL`, `RECOVERY`->`RECOVERY_FULL`, else 403 `FORBIDDEN`.
4. Retry outcomes: unknown id 404 `NOT_FOUND`; `SUCCESS` -> 400 `TASK_IS_ALREADY_FINISHED`; `PROCESSING` -> `200 {status:"PROCESSING"}` unchanged; `ERROR` -> `TaskRetryRegistry` finds the handler by `taskType()` and calls `handler.retry(orgId, taskId, storedPayload, actor)` with the same `taskId`; no handler -> 501 `NOT_IMPLEMENTED`.

## Interfaces

- Event consumed `BackgroundTaskStatusChanged` (ASYNC). SPI consumed `TaskRetryHandler` (list of beans).
- Endpoints `GET /notifications`, `POST /notifications/{id}/retry`. Tables `task_notification`, `processed_event`.

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*TaskNotificationIT'` exits 0 (IT-NOT-TASK-01..06: same `taskId` in two orgs coexists; duplicate event id changes nothing; missing handler -> 501 `NOT_IMPLEMENTED`; caller without the task type's permission -> 403).
- [ ] IT-API-NOT-01..02 methods of `NotificationsApiIT` pass.

## Tests to write

- `TaskNotificationIT`: IT-NOT-TASK-01..06 (upsert, unique per org, duplicate event, retry matrix SUCCESS/PROCESSING/ERROR with `FakeTaskRetryHandler`, 501, 403).
- `NotificationsApiIT`: IT-API-NOT-01..02.

## Out of scope

- Producers of the events and their retry handlers (billing, inventory INV-6, customers).

## Assumptions and open questions

- None - all facts are fixed by the sources above.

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
| NOT-2.1 | TaskNotificationEventHandler with processed_event check and upsert by (org_id, task_id) | 1 d | IT-NOT-TASK-01..02 methods of `TaskNotificationIT` pass |
| NOT-2.2 | List endpoint, TaskRetryRegistry, retry endpoint with per-type permission | 1 d | `./gradlew integrationTest --tests '*TaskNotificationIT'` exits 0 |
