---
id: NOT-6
summary: Notifications end-to-end tests, performance baseline and alert documentation
epic: SW-6
module: notifications
tier: 2
sprint: S15
due: 2027-02-25
estimate_days: 3
depends_on: [BILL-08, BILL-11, BILL-12, INV-9, NOT-2, NOT-4, NOT-5, PI-10, TF-1, TM-01]
blocks: [TM-11B]
labels: [v2-rewrite, notifications]
spec: specs/05-inventory-and-notifications.md
spec_sections: ["C3 E2E-NOTIF-01..03", "C6", "B4 metrics", "B7 N8", "NOT-6"]
contracts: [com.softwater.billing.api.event.ReceiptPosted, com.softwater.billing.api.event.MeterReadingBilled, com.softwater.platform.api.event.BackgroundTaskStatusChanged]
schema_files: [schema/notifications/V1__notifications_schema.sql]
subtasks:
  - { id: NOT-6.1, summary: "ReceiptSmsE2E (flag on, flag off, rollback) with golden text", estimate_days: 1 }
  - { id: NOT-6.2, summary: "MeterReadingSmsE2E and TaskNotificationE2E with retry of an ERROR task", estimate_days: 1 }
  - { id: NOT-6.3, summary: "PERF-NOT-01/02 baseline via check-perf-baseline.sh and notifications README", estimate_days: 1 }
---

## Goal

Notifications is proven end to end against the real ledger and billing: a committed receipt or meter reading yields exactly one SMS with the golden text, rolled-back work yields none, task notifications appear for bill and invoice runs and can be retried, and the dispatcher meets its throughput target with alerts documented.

## Read first

- `specs/00-ARCHITECTURE.md` s8 (definition of done), s8a (acceptance rule)
- `specs/00-DECISIONS.md` D-030 and D-071 (test id prefix `E2E-NOTIF-nn`), D-039 (CI gates)
- `specs/05-inventory-and-notifications.md` B3 (GM-NOT-1, GM-NOT-3), B4 (metrics and alert thresholds), B7 N8; C3 E2E-NOTIF-01..03; C6 PERF-NOT-01, PERF-NOT-02 and gates; D1 checklist; Assumptions A-PERF-05; card NOT-6
- `specs/07-testing-and-migration.md` (TM-01 perf baseline rule, `check-perf-baseline.sh` suites)
- `schema/notifications/V1__notifications_schema.sql`
- `contracts/src/main/java/com/softwater/billing/api/event/ReceiptPosted.java`, `contracts/src/main/java/com/softwater/billing/api/event/MeterReadingBilled.java`, `contracts/src/main/java/com/softwater/platform/api/event/BackgroundTaskStatusChanged.java`

## Preconditions

- NOT-2, NOT-4, NOT-5 DONE (their acceptance commands exit 0); INV-9 DONE.
- BILL-08, BILL-11, BILL-12 DONE (real bill runs, readings and receipts); PI-10 DONE (`TenantAccessFilter`).
- TM-01 DONE: `tools/ci/check-perf-baseline.sh` exists with suite `notifications`.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/e2eTest/java/com/softwater/notifications/ReceiptSmsE2E.java` | create | E2E-NOTIF-01 |
| `app/src/e2eTest/java/com/softwater/notifications/MeterReadingSmsE2E.java` | create | E2E-NOTIF-02 |
| `app/src/e2eTest/java/com/softwater/notifications/TaskNotificationE2E.java` | create | E2E-NOTIF-03 |
| `notifications/README.md` | create | metrics and alerts: lag > 120 s for 5 min, dead > 0 |
| `app/src/testFixtures/java/com/softwater/notifications/testfixtures/FakeSmsSender.java` | read only (owner NOT-3) | SMS capture in the e2e tests |

## Behaviour

1. E2E-NOTIF-01: posting a cash receipt through billing with `cashReceipt=true` produces exactly one SMS on `FakeSmsSender` with the `RECEIPT_PAYMENT` golden text and the correct balance; with the flag off none; when the receipt transaction rolls back none (D-NOT-02).
2. E2E-NOTIF-02: a committed meter reading produces the `METER_READING_BILL` text (GM-NOT-1 form).
3. E2E-NOTIF-03: a bill run and an invoice run each appear in `GET /notifications`; `POST /notifications/{id}/retry` works for an ERROR task.
4. Performance: PERF-NOT-01 dispatcher with fake provider >= 200 deliveries/s, zero double sends over 100,000 deliveries and 4 dispatcher instances; PERF-NOT-02 event to delivery created < 500 ms at 100 events/s.
5. `notifications/README.md` documents metrics `notifications_delivery_total`, `notifications_delivery_lag_seconds`, `notifications_dead_total` and the alert rules `lag > 120` s for 5 min and dead > 0.

## Interfaces

- Endpoints exercised: `GET /notifications`, `POST /notifications/{id}/retry`; billing receipt and reading endpoints (BILL-11, BILL-12).
- Perf suite `notifications`, baseline `specs/perf-baseline-notifications.json`.

## Acceptance criteria

- [ ] `./gradlew e2eTest --tests '*ReceiptSmsE2E' --tests '*MeterReadingSmsE2E' --tests '*TaskNotificationE2E'` exits 0 (E2E-NOTIF-01: exactly one SMS with the golden text with the flag on, none with the flag off, none after rollback; E2E-NOTIF-03: bill-run and invoice-run tasks in `GET /notifications`, retry works for an ERROR task).
- [ ] `bash tools/ci/check-perf-baseline.sh notifications` exits 0 (PERF-NOT-01/02 within target and within 120 % of `specs/perf-baseline-notifications.json`; first accepted run committed alone as "perf-baseline-notifications").
- [ ] `grep -q 'lag > 120' notifications/README.md` exits 0.

## Tests to write

- `ReceiptSmsE2E` (e2e): E2E-NOTIF-01, three cases.
- `MeterReadingSmsE2E` (e2e): E2E-NOTIF-02.
- `TaskNotificationE2E` (e2e): E2E-NOTIF-03.
- Performance: PERF-NOT-01, PERF-NOT-02 in the `notifications` suite.

## Out of scope

- New templates; complaint SMS (A-NOT-03); inventory e2e (INV-9).

## Assumptions and open questions

- A-PERF-05 (confirmed): suites and baseline files defined in 07 TM-01. STOP-AND-ASK: no.
- OQ-1 (this brief): the e2e tests need `FakeSmsSender` wired in place of `DialogEsmsSender`; B5 says it is selected by Spring profile `test`. Default: e2e runs with profile `test`. STOP-AND-ASK: no.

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
| NOT-6.1 | ReceiptSmsE2E (flag on, flag off, rollback) with golden text | 1 d | `./gradlew e2eTest --tests '*ReceiptSmsE2E'` exits 0 |
| NOT-6.2 | MeterReadingSmsE2E and TaskNotificationE2E with retry of an ERROR task | 1 d | `./gradlew e2eTest --tests '*MeterReadingSmsE2E' --tests '*TaskNotificationE2E'` exits 0 |
| NOT-6.3 | PERF-NOT-01/02 baseline via check-perf-baseline.sh and notifications README | 1 d | `bash tools/ci/check-perf-baseline.sh notifications` and `grep -q 'lag > 120' notifications/README.md` exit 0 |
