---
id: BILL-10
summary: Bill-run cancel with closed-bill pre-check and chunked compensation of postings and side effects
epic: SW-7
module: billing
tier: 2
sprint: S10
due: 2027-01-19
estimate_days: 3
depends_on: [BILL-08, CUST-2, T0-SPIKE-C, TF-1, TF-4]
blocks: [BILL-27A]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["5.1", "5.4", "BILL-10"]
contracts: [com.softwater.ledger.api.PostingApi, com.softwater.ledger.api.ReverseCommand, com.softwater.ledger.api.ReverseResult, com.softwater.ledger.api.Book, com.softwater.customers.api.ChargePlanPosting, com.softwater.inventory.api.InvoiceBillingApi, com.softwater.billing.api.event.BillRunCancelled, com.softwater.platform.api.event.BackgroundTaskStatusChanged]
schema_files: [schema/billing/V1__billing_schema.sql]
subtasks:
  - { id: BILL-10.1, summary: "CancelRunService: endpoint, pre-check RUN_HAS_CLOSED_BILLS, CANCELLING, JobOperator.stop", estimate_days: 1 }
  - { id: BILL-10.2, summary: "CompensationStep: chunked reverseBatch, unpostByBills, receipts and adjustments back", estimate_days: 1 }
  - { id: BILL-10.3, summary: "CancelRunServiceTest and CancelMidRunIT (I06), second cancel no-op", estimate_days: 1 }
---

## Goal

`POST /bill-runs/{id}/cancel` stops a running or finished run whose bills are all still OPEN and compensates every DONE bill: the ledger entry is reversed, plan and invoice installments are un-posted, receipts and adjustments return to SCHEDULE, bills and run end CANCELLED. The ledger net of the run's bill codes is 0.00 per account afterwards.

## Read first

- `specs/00-ARCHITECTURE.md` s4, s5 (idempotency), s8
- `specs/00-DECISIONS.md` D-055 (explicit reversal lines), D-BIL-04 in `specs/04-billing.md` Deviations, D-082
- `specs/04-billing.md` s5.1 (row cancel), s5.4 (cancel and compensation), s10.2 I06, card BILL-10
- `specs/06-contracts.md` s4.2 (run cancel compensation order), s9 (spikes)
- `schema/billing/V1__billing_schema.sql` (`bill`, `connection_receipt`, `bill_adjustment`, `bill_run.cancelled_by/at`)
- `contracts/src/main/java/com/softwater/ledger/api/ReverseCommand.java`, `contracts/src/main/java/com/softwater/ledger/api/PostingApi.java` (`reverseBatch`)
- `contracts/src/main/java/com/softwater/customers/api/ChargePlanPosting.java` (`unpostByBills`), `contracts/src/main/java/com/softwater/inventory/api/InvoiceBillingApi.java` (`unpostByBills`)
- `contracts/src/main/java/com/softwater/billing/api/event/BillRunCancelled.java`

## Preconditions

- BILL-08 DONE: `./gradlew integrationTest --tests '*BillRunJobIT'` exits 0.
- T0-SPIKE-C DONE (`JobOperator` API); fakes `FakeChargePlanPosting` (CUST-2), `FakeInvoiceBillingApi` (TF-4), `FakePostingApi` via TF-2 through BILL-08, `FakeEventPublisher` (TF-1).

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/run/CancelRunService.java` | create | pre-check, status, stop, finish |
| `B/run/CompensationStep.java` | create | chunked compensation (200, own transactions) |
| `B/run/BillRunController.java` | modify | `POST /bill-runs/{id}/cancel` |
| `app/src/test/java/com/softwater/billing/run/CancelRunServiceTest.java` | create | unit |
| `app/src/integrationTest/java/com/softwater/billing/run/CancelMidRunIT.java` | create | I06 |

## Behaviour

0. `billing.run.failure-mode=ALL_OR_NOTHING` (s5.3, D-BIL-04): when a run ends FAILED under this mode (BILL-09 sets the status and stops further chunks; BILL-09 is not a prerequisite of this task), the same compensation as a cancel runs for the DONE bills of that run (s5.4; compensation owned here, D-098). This task listens for the run reaching FAILED with the mode set and calls `CompensationStep`; it does not change how a run fails.
1. `POST /bill-runs/{id}/cancel` (`BILL_FULL`, `@Idempotent(required = true)`) answers 202.
2. Pre-check before stopping: every DONE bill of the run must still be OPEN, else 409 `RUN_HAS_CLOSED_BILLS` and nothing changes.
3. Status `CANCELLING`, then `JobOperator.stop`; after the current chunk finishes, a compensation step runs per DONE item, chunked by 200, each chunk in its own transaction.
4. Per chunk: `PostingApi.reverseBatch(List.of(new ReverseCommand(orgId, Book.GENERAL, billCode, "BILL", "Run cancelled", by, "REVBILL:" + billId)))`; `ChargePlanPosting.unpostByBills(orgId, billIds)` and `InvoiceBillingApi.unpostByBills(orgId, billIds)` (owners also restore reconnect fees and first-posted concessions); receipts and adjustments back to `SCHEDULE` and unlinked from the bill; bill `status='CANCELLED'`.
5. End: run `CANCELLED`, `cancelled_by/at` set; publish `BillRunCancelled` (outbox) and `BackgroundTaskStatusChanged(ERROR)`. Bill codes are not reused.
6. A second cancel of a CANCELLED run is a no-op.

## Interfaces

- Endpoint `POST /v1/orgs/{orgId}/bill-runs/{id}/cancel` (`BILL_FULL`, idempotent, 409 `RUN_HAS_CLOSED_BILLS`).
- Tables `bill`, `connection_receipt`, `bill_adjustment`, `bill_run`; events `BillRunCancelled`, `BackgroundTaskStatusChanged`.

## Acceptance criteria

- [ ] `./gradlew test integrationTest --tests '*CancelRunServiceTest' --tests '*CancelMidRunIT'` exits 0 (I06; a second cancel is a no-op; `CancelMidRunIT` asserts one `ReverseCommand` with key `REVBILL:{billId}` per DONE bill on `FakePostingApi`; the ledger net of 0.00 per account against the real ledger is asserted by `E2E-BILL-06` in BILL-27A, D-098).
- [ ] `E2E-BILL-06` is acceptance of BILL-27A (R3-001), not of this task.

## Tests to write

- `CancelRunServiceTest` (unit, fakes): a run reaching FAILED with `ALL_OR_NOTHING` triggers the cancel compensation (Behaviour 0; the test sets the FAILED status itself); pre-check rejects a CLOSED bill with 409; commands carry `REVBILL:{billId}`; second cancel no-op; events published.
- `CancelMidRunIT` (integration, I06): cancel after 2 chunks gives one reverse command per DONE bill, sources back to SCHEDULE (`unpostByBills` recorded), bills CANCELLED, run CANCELLED; cancel with a CLOSED bill gives 409 `RUN_HAS_CLOSED_BILLS`. It declares `FakePostingApi`, `FakeBalanceQuery` (TF-2), `FakeConnectionQuery`, `FakeTariffQuery`, `FakeChargePlanQuery`, `FakeChargePlanPosting` (CUST-2) and `FakeInvoiceBillingApi` (TF-4) as `@Primary` beans, as BILL-08's tests do; the real ledger, customers and inventory implementations are not prerequisites of this task (D-098).

## Out of scope

- Per-bill reversal (no such v1 endpoint).
- Retry and isolation (BILL-09); `E2E-BILL-06` (BILL-27A).

## Assumptions and open questions

- A-GLB-03: `JobOperator.stop` and Batch 6 names are PROVISIONAL until T0-SPIKE-C. STOP-AND-ASK if the spike result contradicts s5.4.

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
| BILL-10.1 | CancelRunService: endpoint, pre-check RUN_HAS_CLOSED_BILLS, CANCELLING, JobOperator.stop | 1 d | pre-check cases of `CancelRunServiceTest` exit 0 |
| BILL-10.2 | CompensationStep: chunked reverseBatch, unpostByBills, receipts and adjustments back | 1 d | compensation cases of `CancelRunServiceTest` exit 0 |
| BILL-10.3 | CancelRunServiceTest and CancelMidRunIT (I06), second cancel no-op | 1 d | `./gradlew test integrationTest --tests '*CancelRunServiceTest' --tests '*CancelMidRunIT'` exits 0 |

Zero overlap: each subtask starts after the one above passes its acceptance check.
