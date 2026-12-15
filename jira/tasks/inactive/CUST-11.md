---
id: CUST-11
summary: ChargePlanQuery and ChargePlanPosting (loadScheduled, reconnect fees, markPosted, unpostByBills)
epic: SW-5
module: customers
tier: 2
sprint: S10
due: 2027-01-19
estimate_days: 3
depends_on: [CUST-10B, T0-SPIKE-E, TF-1]
blocks: [BILL-27A, CUST-13, CUST-16]
labels: [v2-rewrite, customers, plans]
spec: specs/03-customers.md
spec_sections: ["5.4", "6", "9.2", "CUST-11"]
contracts: [com.softwater.customers.api.ChargePlanQuery, com.softwater.customers.api.ChargePlanPosting, com.softwater.platform.api.installment.InstallmentSource, com.softwater.platform.api.installment.InstallmentLine, com.softwater.platform.api.installment.PostedInstallment, com.softwater.platform.api.installment.PostedStatus, com.softwater.platform.api.installment.InstallmentType, com.softwater.platform.api.installment.InstallmentKind, com.softwater.platform.api.money.Money]
schema_files: [schema/customers/V4__customers_plans.sql, schema/customers/V3__customers_metering.sql]
subtasks:
  - { id: CUST-11.1, summary: "loadScheduled and scheduledReconnectFees with ChargePlanQueryIT", estimate_days: 1 }
  - { id: CUST-11.2, summary: "markPosted and unpostByBills (MANDATORY) with ChargePlanPostingIT and IT-RECON-FEE-1", estimate_days: 1.5 }
  - { id: CUST-11.3, summary: "QueryCountIT rows for loadScheduled(2000) and markPosted(6,000 installments)", estimate_days: 0.5 }
---

## Goal

Billing can read every unsettled plan of a chunk of connections with all its installments, plus scheduled reconnect fees, and can mark installments, concessions and reconnect fees as posted (and undo that per bill) inside billing's transaction with a fixed number of statements. Installment due-selection stays in billing (D-003); customers only exposes data and state changes.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 1, s5 (money)
- `specs/00-DECISIONS.md` D-003 (installment posting owner), D-063 (`bill_run_id`), D-070 (reconnect fees)
- `specs/03-customers.md` s2.1 column decisions (`bill_run_id`, dropped `current_posted_installment`), s4.1 rows `ChargePlanQuery`, `ChargePlanPosting`, s5.4 paragraphs `loadScheduled`, `scheduledReconnectFees`, `markPosted` (steps 1-5), `unpostByBills` and "Selection is NOT here", s6 items 1, 4, 5, s9.2 bullets `QueryCountIT`, `ChargePlanPostingIT`, `IT-RECON-FEE-1`, s10 (`customers.installments.posted{kind}`, `customers.markposted.duration`, span `markPosted`), Assumptions A-CUS-03, A-CUS-05, A-CUS-08, Deviations D-CUST-08, card CUST-11
- `specs/06-contracts.md` s4 (billing calls these in its transaction), s10 last paragraph (CUST-11 needs only the event records)
- `contracts/src/main/java/com/softwater/customers/api/ChargePlanQuery.java` (`ReconnectFeeView`), `contracts/src/main/java/com/softwater/customers/api/ChargePlanPosting.java` (`MarkPostedCommand`, `ReconnectPosting`)
- `contracts/src/main/java/com/softwater/platform/api/installment/InstallmentSource.java`, `InstallmentLine.java`, `PostedInstallment.java`, `PostedStatus.java`, `InstallmentType.java`, `InstallmentKind.java` (same folder)
- `schema/customers/V4__customers_plans.sql` (headers, `plan_installment`, `ix_*_open`, `ix_pi_plan`, `ix_pi_bill`), `schema/customers/V3__customers_metering.sql` (`connection_reconnect`, `prior_status`, `ix_reconnect_bill`)
- `$V1_REPO/src/connection-service/src/loan/loan-bill.service.ts` (lines 67-110), `$V1_REPO/src/connection-service/src/connection/connection-payment/connection-payment-bill.service.ts`, `$V1_REPO/src/ledger-service/src/common/schema/bill-task.entity.ts` (line 13)

## Preconditions

- CUST-10B DONE (all five plan kinds and concessions exist): `./gradlew integrationTest --tests '*ConcessionApproveIT'` exits 0.
- TF-1 DONE.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `T0-SPIKE-E` provides `QueryCountAssert` (app/src/testFixtures/java/com/softwater/testsupport/QueryCountAssert.java).

## Files to create or modify

Paths: `C/` = `app/src/main/java/com/softwater/customers/internal/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `C/plans/ChargePlanService.java` | create | implements `ChargePlanQuery`, `ChargePlanPosting` |
| `C/plans/ChargePlanRepository.java` | create | set-based SQL |
| `app/src/integrationTest/java/com/softwater/customers/{ChargePlanQueryIT,ChargePlanPostingIT}.java` | create | integration |
| `app/src/integrationTest/java/com/softwater/customers/QueryCountIT.java` | modify | add `loadScheduled` and `markPosted` counts |
| `app/src/main/java/com/softwater/customers/internal/web/PlanInstallmentController.java` | create | add-to-bill for the five plan kinds and new-connection total lending (spec 03 s7, DEV-B20) |
| `app/src/integrationTest/java/com/softwater/customers/{PlanAddToBillApiIT,NewConnectionTotalLendingApiIT}.java` | create | `IT-API-CUST-49`, `IT-API-CUST-50` |

## Behaviour

1. `loadScheduled(orgId, connectionIds)`: for NEW_CONNECTION, LOAN, FUND, CONCESSION, RECOVERY one `InstallmentSource` per unsettled parent (`posted_amount < net_amount`; concessions also `status = 'APPROVED'`; soft-deleted excluded) with ALL its installments as `InstallmentLine(id, number, type, amount, status, addToBill)` ordered `installment_number asc, seq asc`. `parentCode` = loan_code / fund_code / code / recovery_code / connection_payment.code; `parentStatus` = `concession.posted_status` for CONCESSION, null otherwise; `parentAdjustmentAmount` = `concession_amount` for CONCESSION, `Money.ZERO` otherwise. One select per kind on `ix_*_open` plus one installment select `where plan_kind = ? and plan_id = any(?)` (<= 7 statements). Ids <= 2,000.
2. `scheduledReconnectFees(orgId, connectionIds)`: `connection_reconnect` rows with status SCHEDULE or CANCELED (CANCELED re-posted, QUIRK), grouped by connection id as `ReconnectFeeView`; one statement.
3. `markPosted(cmd)` requires an active transaction (MANDATORY; none -> `IllegalStateException`); `PostedInstallment.kind` MATERIAL_ISSUE -> `VALIDATION_ERROR`. Steps: (1) batch `update plan_installment set status='POSTED', posted_at=cmd.postedAt, bill_id=?, bill_run_id=cmd.runId, reposted_at = case when status='POSTED' then cmd.postedAt else reposted_at end, updated_at=now() where id = any(?)` with no status precondition (re-posting a POSTED row is allowed, D-CUST-08); (2) per parent `posted_amount += sum(amount)` with one `update <header> ... from (values ...)` per header table; (3) concessions in `concessionIdsPosted`: `posted_status` SCHEDULE -> POSTED; (4) reconnect fees in `reconnects`: `prior_status = case when status <> 'POSTED' then status else prior_status end`, `status = 'POSTED'`, `posted_at`, `bill_id`, `bill_run_id`; (5) <= 8 statements regardless of size. Counter `customers.installments.posted{kind}`.
4. `unpostByBills(orgId, billIds)`: installments with `bill_id in billIds` and `status = 'POSTED'` -> `SCHEDULE`, clear `posted_at/bill_id/bill_run_id`, parent `posted_amount -= sum(amount)`; concessions with `posted_status='POSTED'` and no remaining POSTED installment -> `SCHEDULE`; reconnect rows with `bill_id in billIds` -> `status = prior_status` (SCHEDULE when null), clear `posted_at/bill_id/bill_run_id/prior_status`. A second call changes nothing.
5. No `current_posted_installment` column is read or written (A-CUS-03); no selection algorithm exists in this module.
- Coverage endpoints (spec 03 s7, DEV-B20): `POST /plans/{kind}/installments/{installmentId}/add-to-bill` for `kind` in `new-connection`, `loan`, `fund`, `recovery`, `concession` (permissions `CONNECTION_FULL`, `LOAN_FULL`, `FUND_FULL`, `RECOVERY_FULL`, `CONCESSION_FULL`; `@Idempotent`) sets `add_to_bill = true`, `add_to_bill_by` = principal user id, `add_to_bill_at` = Clock now on the `customers.plan_installment` row of that kind and returns 204; 409 `INSTALLMENT_NOT_SCHEDULED` when status is not `SCHEDULE`, 409 `INSTALLMENT_ALREADY_ADDED` when `add_to_bill` is already true, 404 `NOT_FOUND` for an unknown id, an id of another kind or another tenant (v1 `$V1_REPO/src/libs/common/src/services/super-installment.service.ts` lines 13-31). `GET /connections/{id}/new-connection-payments/total-lending` returns `{amount}` = sum of `amount` of the connection's `NEW_CONNECTION` installments whose status is not `POSTED` (v1 `$V1_REPO/src/connection-service/src/connection/connection-payment-installment/connection-payment-installment.service.ts` lines 23-36). File: `internal/web/PlanInstallmentController.java`.

## Interfaces

- `ChargePlanQuery`, `ChargePlanPosting` implemented by `ChargePlanService` (paths in Read first); shared types of `platform.api.installment`.
- Tables `connection_payment`, `loan`, `fund`, `concession`, `recovery`, `plan_installment`, `connection_reconnect`.

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*ChargePlanQueryIT' --tests '*ChargePlanPostingIT'` exits 0 (all cases of s9.2).
- [ ] `./gradlew integrationTest --tests '*QueryCountIT'` exits 0 (`loadScheduled(2000)` <= 7, `markPosted` (6,000 installments) <= 8 statements).
- [ ] `./gradlew integrationTest --tests '*PlanAddToBillApiIT' --tests '*NewConnectionTotalLendingApiIT'` exits 0 (`IT-API-CUST-49`, `IT-API-CUST-50`).

## Tests to write

- `ChargePlanQueryIT` (integration): Behaviour 1 for each kind (unsettled only, concession only when APPROVED, ordering, `parentCode`, `parentStatus`, `parentAdjustmentAmount`); Behaviour 2 incl. CANCELED fees.
- `ChargePlanPostingIT` (integration, s9.2): `markPosted` without precondition (already POSTED row re-posted, `reposted_at` set, header amount counted again), concession SCHEDULE -> POSTED, reconnect SCHEDULE/CANCELED -> POSTED with `prior_status`; `unpostByBills` restores installments, header `posted_amount`, concession status and reconnect prior status; second `unpostByBills` is a no-op; without a transaction -> exception; MATERIAL_ISSUE -> `VALIDATION_ERROR`.
- `IT-RECON-FEE-1` (method in `ChargePlanPostingIT`): `markPosted` with `ReconnectPosting` moves SCHEDULE/CANCELED fees to POSTED; `unpostByBills` restores `prior_status`.
- `QueryCountIT` rows of acceptance item 2.
- `IT-API-CUST-49` (`PlanAddToBillApiIT`): each of the five kinds sets the three columns; non-SCHEDULE gives 409 `INSTALLMENT_NOT_SCHEDULED`; repeat gives 409 `INSTALLMENT_ALREADY_ADDED`; a loan installment id under `kind=fund` gives 404; missing permission gives 403.
- `IT-API-CUST-50` (`NewConnectionTotalLendingApiIT`): POSTED installments are excluded; money string with 2 decimals; unknown connection gives 404.

## Out of scope

- Due-installment selection (`billing.calc.InstallmentSelector`, 04 R9, tests C31-C39); ledger postings (billing); `E2E-CUST-09` (CUST-17); performance budgets `PerfLoadScheduledIT`, `PerfMarkPostedIT` (CUST-16).

## Assumptions and open questions

- A-CUS-03 (columns dropped), A-CUS-05 (Q7 re-post handled by billing), A-CUS-08 (`bill_run_id` = `runId`, CONFIRMED), A-CUS-12 (rounding remainder stays unsettled). None STOP-AND-ASK.
- Resolved (D-098): statement counts use `QueryCountAssert` of T0-SPIKE-E, an ancestor of this task. STOP-AND-ASK: no.
- Tier 2: depends on tier-2 CUST-10B.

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
| CUST-11.1 | loadScheduled and scheduledReconnectFees with ChargePlanQueryIT | 1 d | `./gradlew integrationTest --tests '*ChargePlanQueryIT'` exits 0 |
| CUST-11.2 | markPosted and unpostByBills (MANDATORY) with ChargePlanPostingIT and IT-RECON-FEE-1 | 1.5 d | `./gradlew integrationTest --tests '*ChargePlanPostingIT'` exits 0 |
| CUST-11.3 | QueryCountIT rows for loadScheduled(2000) and markPosted(6,000 installments) | 0.5 d | `./gradlew integrationTest --tests '*QueryCountIT'` exits 0 |
