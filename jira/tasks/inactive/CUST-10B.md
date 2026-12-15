---
id: CUST-10B
summary: Concessions with approval rules, background plan jobs and TaskRetryHandler beans
epic: SW-5
module: customers
tier: 2
sprint: S9
due: 2027-01-13
estimate_days: 3
depends_on: [CUST-10A, PI-06, TF-1]
blocks: [CUST-11, CUST-13, CUST-14, CUST-15]
labels: [v2-rewrite, customers, plans]
spec: specs/03-customers.md
spec_sections: ["5.4", "5.9", "7", "9.2", "CUST-10B"]
contracts: [com.softwater.customers.api.event.ConcessionApproved, com.softwater.platform.api.event.BackgroundTaskStatusChanged, com.softwater.platform.api.task.TaskRetryHandler, com.softwater.platform.api.id.TaskIds, com.softwater.platform.api.tenant.TenantContext, com.softwater.platform.api.audit.AuditLog, com.softwater.platform.api.error.ErrorCode]
schema_files: [schema/customers/V4__customers_plans.sql, schema/customers/V1__customers_ids_people.sql]
subtasks:
  - { id: CUST-10B.1, summary: "ConcessionService create and approve (D-CUST-13, D-CUST-14), ConcessionController, ConcessionApproveIT", estimate_days: 1.5 }
  - { id: CUST-10B.2, summary: "PlanJobRunner bulk jobs, three TaskRetryHandler beans, PlanJobRetryIT", estimate_days: 1.5 }
---

## Goal

Concessions can be created (PENDING) and approved or rejected with the v2 re-approval guard and the kept v1 error-swallowing quirk behind a flag. Bulk loan, fund and recovery creation runs as one-transaction background jobs with `taskId`, status events and retry handlers, as v1's Bull queues did. Charge-plan querying and posting (CUST-11) builds on these plans.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rules 4 (SPI `TaskRetryHandler`), 6 (SYNC delivery), s5 (idempotency D-082)
- `specs/00-DECISIONS.md` D-019 (`TenantContext.runAs`), D-064 (async creation responses), D-088 (concession approve keeps the swallow quirk), D-090 (concession re-approval rejected)
- `specs/03-customers.md` s5.4 creation maths row CONCESSION (starts `PENDING`), s5.7 last sentence (bulk resolution, `customers.plans.max-connections-per-run`), s5.9 "Concession approval", s4.1 row `TaskRetryHandler`, s4.2 row `ConcessionApproved`, s7 rows `POST /concessions`, `POST /concessions/{id}/approve`, `GET /concessions` (`IT-API-CUST-34..36`), s7 paragraph "Background plan jobs", s9.2 bullets `ConcessionApproveIT`, `PlanAtomicityIT`, s10 (`concession_approve_swallowed_total`, audit of concession approval), Deviations D-CUST-13, D-CUST-14, Assumptions A-CUS-06, A-CUS-07, A-CUS-14, A-CUS-15, card CUST-10B
- `specs/06-contracts.md` s4.4, s5 rows `ConcessionApproved` and `BackgroundTaskStatusChanged`, s7 (`ALREADY_APPROVED` 400), s8 (`TenantContext.runAs`)
- `contracts/src/main/java/com/softwater/customers/api/event/ConcessionApproved.java`, `contracts/src/main/java/com/softwater/platform/api/event/BackgroundTaskStatusChanged.java`, `contracts/src/main/java/com/softwater/platform/api/task/TaskRetryHandler.java`, `contracts/src/main/java/com/softwater/platform/api/id/TaskIds.java`, `contracts/src/main/java/com/softwater/platform/api/tenant/TenantContext.java`
- `schema/customers/V4__customers_plans.sql` (`concession`, `connection_payment`, `plan_installment`), `schema/customers/V1__customers_ids_people.sql` (`common_id_store`)
- `$V1_REPO/src/connection-service/src/concession/concession.service.ts` (lines 50-70, 192-194), `$V1_REPO/src/connection-service/src/loan/loan-producer/loan-producer.service.ts` (lines 36-50), `$V1_REPO/src/connection-service/src/loan/loan-producer/loan-consumer.service.ts`

## Preconditions

- CUST-10A DONE (`PlanService`, `InstallmentSplitter` incl. CONCESSION): `./gradlew integrationTest --tests '*PlanServiceIT'` exits 0.
- TF-1 DONE (`FakeEventPublisher`, `FakeTenantContext`, `FakeAuditLog`).
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-06` provides the real `EventPublisher` and outbox used by integration tests.

## Files to create or modify

Paths: `C/` = `app/src/main/java/com/softwater/customers/internal/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `C/plans/ConcessionService.java` | create | create and approve |
| `C/plans/PlanJobRunner.java` | create | bulk jobs; three `TaskRetryHandler` beans (FUND, LOAN, RECOVERY) |
| `C/web/ConcessionController.java` | create | concession endpoints |
| `C/web/{LoanController,FundController,RecoveryController}.java` | modify (created by CUST-10A with GET routes only) | add the `POST /loans|funds|recoveries` handlers (`LOAN_FULL`, `FUND_FULL`, `RECOVERY_FULL`, `@Idempotent(required = true)`), answering `202 {taskId}` through `PlanJobRunner` (D-098) |
| `app/src/integrationTest/java/com/softwater/customers/{ConcessionApproveIT,PlanJobRetryIT}.java` | create | integration |
| `app/src/test/java/com/softwater/customers/A_CUS_07_maxConnectionsPerRun.java` | create | A-CUS-07 default |

## Behaviour

1. `POST /concessions` (`CONCESSION_FULL`, `@Idempotent`), single connection `{connectionId, concessionAmount, noOfInstallments, downPaymentAmount, serviceCharge, documentCharge, description}` -> 201; code `CON-xxx` (CONCESSION_ID); `net = concessionAmount + doc + service`, `a = (concessionAmount - down) / n`; status `PENDING`.
2. `POST /concessions/{id}/approve` (`CONCESSION_APPROVE`, `@Idempotent`) body `{status}` = APPROVED or REJECTED. Current status `APPROVED` -> 400 `ALREADY_APPROVED` for both values, checked before and outside the swallowing region (D-CUST-13). `REJECTED` and `PENDING` may be approved. On APPROVED: `publishLocal(ConcessionApproved)` in the same transaction; `AuditLog.record(...)`.
3. While `softwater.customers.concession.approve-swallows-errors=true` (default): any failure in the approve transaction rolls it back (status unchanged, SYNC posting undone), logs ERROR, increments `concession_approve_swallowed_total`, answers 200 with an empty body. With `false` the error propagates (5xx) (D-CUST-14).
4. `GET /concessions`, `GET /concessions/{id}` (`CONCESSION_READ`, paged).
5. Background jobs: `POST /loans|funds|recoveries` allocate `taskId = TaskIds.next()`, publish `BackgroundTaskStatusChanged(PROCESSING, taskType LOAN|FUND|RECOVERY, payload = request)`, answer `202 {taskId}`, and run the job in an in-process executor under `TenantContext.runAs(orgId)`. Target connections come from `ConnectionSearchSpec` over `connectionSearchOptions`, at most `customers.plans.max-connections-per-run` = 20,000 (A-CUS-07). The whole job is ONE transaction (one plan per matched connection, codes in `premises_number` order); success -> `SUCCESS`; failure (incl. `INVALID_INSTALLMENT_COUNT` or a throwing SYNC listener) -> rollback, then `ERROR` with the message, published in a new transaction.
6. `PlanJobRunner` registers three `TaskRetryHandler` beans (`taskType()` FUND, LOAN, RECOVERY); `retry(orgId, taskId, storedPayload, actor)` re-submits the stored payload with the SAME `taskId` and publishes `BackgroundTaskStatusChanged(PROCESSING)`.

## Interfaces

- Endpoints of Behaviour 1, 2, 4, 5; SPI `TaskRetryHandler`; events `ConcessionApproved` (SYNC), `BackgroundTaskStatusChanged` (ASYNC, no outbox).
- Tables `concession`, `plan_installment`, `common_id_store`, `loan`, `fund`, `recovery`.

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*PlanJobRetryIT'` exits 0 (a throwing listener ends the task ERROR and leaves no plan rows; `TaskRetryHandler` beans for FUND, LOAN, RECOVERY re-run with the same taskId; the PENDING-concession case of `loadScheduled` is CUST-11's).
- [ ] `./gradlew integrationTest --tests '*ConcessionApproveIT'` exits 0 with `reapproveRejected` (APPROVED -> approve or reject gives 400 `ALREADY_APPROVED`, D-CUST-13), `rejectedMayBeApproved`, `swallowedFailureReturns200EmptyBody` (flag true: forced posting failure rolls back, status unchanged, `concession_approve_swallowed_total` = 1, ERROR log, 200 empty body, D-CUST-14), `flagFalseRethrows` (5xx).

## Tests to write

- `ConcessionApproveIT` (integration): the four methods of acceptance item 2.
- `PlanJobRetryIT` (integration): job ERROR on throwing listener with no plan rows; retry with same `taskId` for each of FUND, LOAN, RECOVERY; SUCCESS path publishes PROCESSING then SUCCESS (`loadScheduled` does not exist yet; its PENDING-concession case is in CUST-11, see Assumptions).
- `A_CUS_07_maxConnectionsPerRun` (unit): default property value 20,000.

## Out of scope

- Loan, fund and recovery maths (CUST-10A); `loadScheduled`, `markPosted` (CUST-11); due-selection and ledger posting (billing); `IT-IDEM-CUST-4` (CUST-13); `E2E-CUST-05` (CUST-17).

## Assumptions and open questions

- Resolved (D-098): the assertion "a PENDING concession never appears in `loadScheduled`" belongs to CUST-11's `ChargePlanQueryIT` (concession only when APPROVED); `PlanJobRetryIT` here does not assert it.
- Card CUST-10B lists `connection_payment` among its tables but no behaviour touches it; this task does not write `connection_payment`. Not STOP-AND-ASK.
- A-CUS-14 (re-approval rejected) and A-CUS-15 (swallow flag default true) are DEFAULT-NEEDS-HUMAN (finance); implement the defaults. A-CUS-06: async jobs kept. None STOP-AND-ASK.
- Resolved (D-098): SYNC rollback and ASYNC status events use the real `EventPublisher` of PI-06, an ancestor of this task. STOP-AND-ASK: no.
- Tier 2: depends on tier-2 CUST-10A.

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
| CUST-10B.1 | ConcessionService create and approve (D-CUST-13, D-CUST-14), ConcessionController, ConcessionApproveIT | 1.5 d | `./gradlew integrationTest --tests '*ConcessionApproveIT'` exits 0 |
| CUST-10B.2 | PlanJobRunner bulk jobs, three TaskRetryHandler beans, PlanJobRetryIT | 1.5 d | `./gradlew integrationTest --tests '*PlanJobRetryIT'` exits 0 |
