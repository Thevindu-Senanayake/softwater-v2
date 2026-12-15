---
id: NOT-3
summary: Delivery engine with dispatcher, backoff, dead-letter endpoints, metrics and retention
epic: SW-6
module: notifications
tier: 2
sprint: S12
due: 2027-02-01
estimate_days: 3
depends_on: [NOT-1, TF-1]
blocks: [NOT-4, NOT-5]
labels: [v2-rewrite, notifications]
spec: specs/05-inventory-and-notifications.md
spec_sections: ["B2", "B4", "B5 ports and fakes", "B6 deliveries rows", "B7 N4", "NOT-3"]
contracts: [com.softwater.platform.api.tenant.TenantContext, com.softwater.platform.api.crypto.SecretCipher, com.softwater.platform.api.security.Permission, com.softwater.platform.api.security.RequiresPermission, com.softwater.platform.api.error.ErrorCode, com.softwater.platform.api.idempotency.Idempotent]
schema_files: [schema/notifications/V1__notifications_schema.sql]
subtasks:
  - { id: NOT-3.1, summary: "Ports SmsSender/EmailSender, records, FakeSmsSender/FakeEmailSender, BackoffPolicy", estimate_days: 1 }
  - { id: NOT-3.2, summary: "DeliveryRepository, DeliveryDispatcher claim and outcome transactions", estimate_days: 1 }
  - { id: NOT-3.3, summary: "Deliveries endpoints, metrics, DeliveryRetentionJob, DeliveryIT complete", estimate_days: 1 }
---

## Goal

Outgoing SMS and email are delivered asynchronously from the `delivery` table: a dispatcher claims due rows without double sends across nodes, retries with capped exponential backoff, dead-letters after the maximum attempts, exposes dead rows for manual retry, and emits delivery metrics. The send ports and their test fakes are defined here.

## Read first

- `specs/00-ARCHITECTURE.md` s4, s9 DEV-B01 (`runAsPlatform` allow-list)
- `specs/00-DECISIONS.md` D-066 (`runAsPlatform` allow-list), D-079 (fakes), D-082
- `specs/05-inventory-and-notifications.md` s0.2 (`dispatch-interval`, `max-attempts`); B2 notes (`delivery.payload`, `runAsPlatform`); B4 (whole section); B5 (ports, records, fakes bullet); B6 rows `GET /deliveries`, `POST /deliveries/{id}/retry` (IT-API-NOT-05..06); B7 N4; C1 UT-NOT-BACKOFF-01..05; C2 IT-NOT-DLV-01..08; C6 PERF-NOT-01; Assumptions A-NOT-05, A-NOT-06, A-OPS-03; card NOT-3
- `specs/06-contracts.md` s8a (allow-list: `DeliveryDispatcher`, `DeliveryRetentionJob`), s10 (module-internal fakes row)
- `schema/notifications/V1__notifications_schema.sql` (`delivery`, index `ix_delivery_due`)
- `contracts/src/main/java/com/softwater/platform/api/tenant/TenantContext.java`, `contracts/src/main/java/com/softwater/platform/api/security/Permission.java`

## Preconditions

- NOT-1 DONE: `./gradlew integrationTest --tests '*NotificationsRlsIT'` exits 0.
- TF-1 DONE: `FakeSecretCipher` exists; `./gradlew test --tests '*FakeConformanceTest'` exits 0.

## Files to create or modify

Paths: `N/` = `app/src/main/java/com/softwater/notifications/`, `IT/` = `app/src/integrationTest/java/com/softwater/`, `UT/` = `app/src/test/java/com/softwater/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `N/internal/port/{SmsSender,EmailSender,SmsMessage,EmailMessage,SendResult}.java` | create | ports per B5 |
| `N/internal/delivery/{DeliveryRepository,DeliveryDispatcher,BackoffPolicy,DeliveryService,DeliveryController,DeliveryRetentionJob}.java` | create | engine |
| `app/src/testFixtures/java/com/softwater/notifications/testfixtures/FakeSmsSender.java` | create | module-internal fake (not in `specs/fakes.csv`, accepted by `MODULE_INTERNAL_FAKES`) |
| `app/src/testFixtures/java/com/softwater/notifications/testfixtures/FakeEmailSender.java` | create | module-internal fake |
| `UT/notifications/BackoffPolicyTest.java` | create | UT-NOT-BACKOFF-01..05 |
| `IT/notifications/DeliveryIT.java` | create | IT-NOT-DLV-01..08 |
| `IT/notifications/NotificationsApiIT.java` | modify | rows IT-API-NOT-05..06 |

## Behaviour

1. Ports exactly as B5: `SmsSender.send(SmsMessage(apiKey, senderMask, toNumber, text))`, `EmailSender.send(EmailMessage(to, from, templateId, category, data))`, `SendResult(ok, providerMessageId, retryable, error)`.
2. `FakeSmsSender`/`FakeEmailSender` record messages in memory, support `failNext(n, retryable)` and `delay(Duration)`, exposed via `@TestConfiguration`, Spring profile `test`.
3. `DeliveryDispatcher` (`@Scheduled(fixedDelayString = "${softwater.notifications.dispatch-interval:PT2S}")`) claims under `runAsPlatform`: `status IN ('PENDING','FAILED') AND next_attempt_at <= now() ORDER BY next_attempt_at LIMIT 100 FOR UPDATE SKIP LOCKED`; each row processed in `runAs(row.orgId)`; outcome recorded in a separate short transaction.
4. Success: `status=SENT`, `sent_at`, `provider_message_id`. Failure: `attempts += 1`, `last_error` truncated to 2,000 chars, no API key and phone numbers masked to the last 3 digits; `attempts >= max-attempts` (default 6) -> `DEAD`, else `FAILED` with `next_attempt_at = now() + min(30 min, 30 s x 2^(attempts-1)) +/- 20 %`. Non-retryable answers -> `DEAD` immediately. Provider 429 stops the batch and honours `Retry-After` in `next_attempt_at`.
5. `GET /deliveries?status&channel&page&pageSize` (`META_READ`) returns `{count, data:[{id,channel,template,recipientMasked,status,attempts,lastError,sentAt,createdAt}]}`, recipient masked to the last 3 digits. `POST /deliveries/{id}/retry` (`META_FULL`, `@Idempotent`, 204) sets `PENDING`, `attempts=0`, `next_attempt_at=now()`; non-DEAD -> 409 `DELIVERY_NOT_DEAD`; unknown 404 `NOT_FOUND`.
6. Metrics `notifications_delivery_total{channel,status}`, `notifications_delivery_lag_seconds`, `notifications_dead_total`. `DeliveryRetentionJob` (daily, `runAsPlatform`) deletes `SENT` rows older than 90 days; `DEAD` rows are kept.

## Interfaces

- Table `notifications.delivery`. Endpoints `GET /deliveries`, `POST /deliveries/{id}/retry`. Properties `softwater.notifications.dispatch-interval`, `softwater.notifications.max-attempts`. No events.

## Acceptance criteria

- [ ] `./gradlew test --tests '*BackoffPolicyTest'` exits 0 (UT-NOT-BACKOFF-01..05).
- [ ] `./gradlew integrationTest --tests '*DeliveryIT'` exits 0 (IT-NOT-DLV-01..08: two dispatchers, one row -> exactly one send; sixth failure -> DEAD; `last_error` never contains the API key or more than the last 3 digits of a number; retry of a non-DEAD row -> 409 `DELIVERY_NOT_DEAD`).
- [ ] `./gradlew test --tests '*FakeConformanceTest'` exits 0 with both module-internal fakes present.

## Tests to write

- `BackoffPolicyTest` (unit): attempt 1 = 30 s +/- 20 %; doubling; cap 30 min; `attempts >= 6` -> DEAD; non-retryable -> DEAD.
- `DeliveryIT`: IT-NOT-DLV-01..08 (single send with two dispatchers, transient then success, six failures, non-retryable, retry endpoint, crash between send and write, retention, 429 `Retry-After`).
- `NotificationsApiIT`: IT-API-NOT-05..06. PERF-NOT-01 is measured in NOT-6.

## Out of scope

- Creating deliveries from events (NOT-4, NOT-5); real providers `DialogEsmsSender` (NOT-4), `SendGridEmailSender` (NOT-5).

## Assumptions and open questions

- A-NOT-05 (ASSUMED-DEFAULT): raw recipient stored in `delivery.recipient`, masked in API and logs, SENT retention 90 days. STOP-AND-ASK: no.
- A-NOT-06 (resolved): fakes live in `testFixtures` package `com.softwater.notifications.testfixtures`. STOP-AND-ASK: no.
- Resolved (D-098): the ArchUnit `runAsPlatform` allow-list (`runAsPlatformAllowList`, rule 9 of `ArchitectureTests`) is created by PI-04, an ancestor of this task, and already names `notifications.internal.delivery.{DeliveryDispatcher, DeliveryRetentionJob}` (06 s8a). Never create a second rule. STOP-AND-ASK: no.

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
| NOT-3.1 | Ports SmsSender/EmailSender, records, FakeSmsSender/FakeEmailSender, BackoffPolicy | 1 d | `./gradlew test --tests '*BackoffPolicyTest' --tests '*FakeConformanceTest'` exits 0 |
| NOT-3.2 | DeliveryRepository, DeliveryDispatcher claim and outcome transactions | 1 d | IT-NOT-DLV-01..04 methods of `DeliveryIT` pass |
| NOT-3.3 | Deliveries endpoints, metrics, DeliveryRetentionJob, DeliveryIT complete | 1 d | `./gradlew integrationTest --tests '*DeliveryIT'` exits 0 |
