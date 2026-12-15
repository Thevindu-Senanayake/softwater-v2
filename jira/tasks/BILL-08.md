---
id: BILL-08
summary: Spring Batch bill-run pipeline with zone partitions, chunk snapshot loading and posting
epic: SW-7
module: billing
tier: 1
sprint: S6
due: 2026-12-23
estimate_days: 4
depends_on: [BILL-06, BILL-07, CUST-2, PI-06, T0-SPIKE-C, T0-SPIKE-D, T0-SPIKE-E, TF-1, TF-2, TF-4]
blocks: [BILL-09, BILL-10, BILL-27A, INV-9, NOT-6, TM-02, TM-09]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["4.3", "5.2", "5.3", "BILL-08"]
contracts: [com.softwater.ledger.api.PostingApi, com.softwater.ledger.api.PostingCommand, com.softwater.ledger.api.PostedEntry, com.softwater.ledger.api.BalanceQuery, com.softwater.ledger.api.Book, com.softwater.customers.api.ConnectionQuery, com.softwater.customers.api.TariffQuery, com.softwater.customers.api.ChargePlanQuery, com.softwater.customers.api.ChargePlanPosting, com.softwater.inventory.api.InvoiceBillingApi, com.softwater.billing.api.event.BillIssued, com.softwater.billing.api.event.BillRunCompleted, com.softwater.billing.api.event.BillRunFailed, com.softwater.platform.api.tenant.TenantContext, com.softwater.platform.api.event.EventPublisher]
schema_files: [schema/billing/V1__billing_schema.sql]
subtasks:
  - { id: BILL-08.1, summary: "Job config, zone partitioner, tenant step listener, PendingItemReader (keyset)", estimate_days: 1 }
  - { id: BILL-08.2, summary: "ChunkSnapshotLoader with the bulk calls and BillChunkProcessor", estimate_days: 1 }
  - { id: BILL-08.3, summary: "BillChunkWriter (steps a-g), existing-bill detection, finish status", estimate_days: 1 }
  - { id: BILL-08.4, summary: "BillRunJobIT, IdempotentRerunIT, NPlusOneGuardIT, BillRunOutboxIT", estimate_days: 1 }
---

## Goal

A planned bill run is processed by a partitioned Spring Batch job: per zone partition, chunks of 200 pending items are loaded with a fixed number of bulk calls, calculated by `BillCalculator`, and written in one DB transaction per chunk (bills, one ledger command per bill, plan/invoice side effects, receipts and adjustments POSTED, `BillIssued`). The run ends `COMPLETED`, `COMPLETED_WITH_ERRORS` or `FAILED`.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 6 (event delivery), s5, s8
- `specs/00-DECISIONS.md` D-019 (`runAs`), D-043 (performance target), D-054 (`outstandingLegacyCompatBatch`), D-062 (`PostedEntry.empty()`), D-079, D-080 (spikes), D-081 (JdbcClient), D-BIL-04 in `specs/04-billing.md` Deviations
- `specs/04-billing.md` s4.3 (all rules), s5.2 steps 2-4, s5.3 first bullet, s10.2 I01, I03, I08, I12, s12, card BILL-08
- `specs/06-contracts.md` s4.1 (bill run chunk call order), s8 (`TenantContext.runAs`), s9 (spikes, provisional samples)
- `schema/billing/V1__billing_schema.sql` (`bill`, `bill_run_item`, `bill_run`, `connection_receipt`, `bill_adjustment`)
- `contracts/src/main/java/com/softwater/ledger/api/PostingApi.java`, `contracts/src/main/java/com/softwater/ledger/api/PostingCommand.java`, `contracts/src/main/java/com/softwater/ledger/api/BalanceQuery.java`
- `contracts/src/main/java/com/softwater/customers/api/ChargePlanQuery.java`, `contracts/src/main/java/com/softwater/customers/api/ChargePlanPosting.java`, `contracts/src/main/java/com/softwater/inventory/api/InvoiceBillingApi.java`
- `contracts/src/main/java/com/softwater/billing/api/event/BillIssued.java`, `BillRunCompleted.java`, `BillRunFailed.java` (same folder)
- `$V1_REPO/src/ledger-service/src/bill/bill.service.ts`, `$V1_REPO/src/ledger-service/src/bill/bill-producer/bill-producer.service.ts`

## Preconditions

- BILL-06 and BILL-07 DONE; T0-SPIKE-C (Batch 6 names S0-9, retry S0-10), T0-SPIKE-D (JDBC), T0-SPIKE-E (`QueryCountAssert`) DONE: `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=C` (and `D`, `E`) exit 0.
- Fakes: `FakePostingApi`, `FakeBalanceQuery` (TF-2), `FakeChargePlanQuery`, `FakeChargePlanPosting`, `FakeConnectionQuery`, `FakeTariffQuery` (CUST-2), `FakeInvoiceBillingApi` (TF-4), `FakeEventPublisher` (TF-1).
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-06` provides the real `EventPublisher` and outbox used by integration tests.

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/run/batch/BillRunJobConfig.java` | create | job, partitioned step, grid size; attaches the platform bean `tenantStepListener` (PI-04, by bean name, no import of `platform.internal`) to the worker step; no new listener class |
| `B/run/batch/ZonePartitioner.java` | create | one partition per zone with PENDING items |
| `B/run/batch/PendingItemReader.java` | create | keyset reader |
| `B/run/batch/ChunkSnapshotLoader.java` | create | bulk calls of s5.2 step 3 |
| `B/run/batch/BillChunkProcessor.java`, `B/run/batch/BillChunkWriter.java` | create | processor and writer |
| `app/src/test/java/com/softwater/billing/run/batch/BillChunkProcessorTest.java` | create | unit |
| `app/src/integrationTest/java/com/softwater/billing/run/BillRunJobIT.java`, `IdempotentRerunIT.java`, `NPlusOneGuardIT.java`, `BillRunOutboxIT.java` | create | I01, I03, I08, I12 (`BillRunOutboxIT`, not `OutboxIT`, which is PI-06's platform test) |

## Behaviour

1. Partitioner: one partition per `billing_zone_id` with PENDING items; grid size `min(zones, billing.run.max-parallel=4)`; each worker runs inside `TenantContext.runAs(orgId, ...)`; batch metadata in `platform.batch_*`.
2. Reader: `where run_id=? and billing_zone_id=? and status='PENDING' and (premises_number,id) > (?,?) order by premises_number,id limit 200` (chunk size `billing.run.chunk-size`).
3. Before processing, existing `bill` rows for the chunk's bill ids are loaded; those items are marked DONE without recomputation.
4. Processor per chunk, each call ONCE: `ConnectionQuery.getDetails`, `TariffQuery.findAll` (distinct tariff ids), `ChargePlanQuery.loadScheduled`, `ChargePlanQuery.scheduledReconnectFees`, `InvoiceBillingApi.loadScheduled`, `BalanceQuery.latestBalances`, `BalanceQuery.migratedBalance` (only connections without a previous CLOSED bill), `BalanceQuery.outstandingLegacyCompatBatch` (one statement), previous-bill query, receipts, adjustments, discounts; builds one `BillingSnapshot` per item and calls `BillCalculator.calculate`.
5. Writer, one DB transaction per chunk: (a) `bill` batch insert (`on conflict (id) do nothing`); (b) `PostingApi.postBatch` with one `PostingCommand(orgId, Book.GENERAL, "BILL:"+billId, null, createdBy, "BILL", billCode, pairs)` per bill (`PostedEntry.empty()` accepted); (c) `ChargePlanPosting.markPosted(MarkPostedCommand)` and `InvoiceBillingApi.markPosted(orgId, runId, postedAt, materialIssueInstallments)`; (d) receipts to POSTED (`update ... where id = any(?)`), adjustments to POSTED with `bill_id`; (e) `bill_run_item.status='DONE'`; (f) `EventPublisher.publish(BillIssued)` per bill; (g) `bill_run.done_items += n`.
6. Finish: all DONE: `COMPLETED`; any FAILED: `COMPLETED_WITH_ERRORS`; step failure after infrastructure retries: `FAILED`. Publish `BillRunCompleted` or `BillRunFailed` (outbox) and `BackgroundTaskStatusChanged(SUCCESS|ERROR)`.
7. A re-executed chunk adds no rows (posting key replay, existing bills detected).

## Interfaces

- Contracts listed in front matter; events `BillIssued`, `BillRunCompleted`, `BillRunFailed` (outbox), `BackgroundTaskStatusChanged` (local).
- Tables `bill`, `bill_run_item`, `bill_run`, `connection_receipt`, `bill_adjustment` (`schema/billing/V1__billing_schema.sql`).

## Acceptance criteria

- [ ] `./gradlew test integrationTest --tests '*BillChunkProcessorTest' --tests '*BillRunJobIT' --tests '*IdempotentRerunIT' --tests '*NPlusOneGuardIT' --tests '*BillRunOutboxIT'` exits 0 (I01, I03, I08 with `QueryCountAssert` at most 30 statements per chunk, I12; re-executed chunk adds no rows).

## Tests to write

- `BillChunkProcessorTest` (unit, fakes): one snapshot per item, each bulk call made once per chunk.
- `BillRunJobIT` (I01): bill count, unique contiguous codes by premises order, Σ debit = Σ credit over the commands recorded by `FakePostingApi`, sources POSTED, run `COMPLETED`.
- `IdempotentRerunIT` (I03): same chunk twice; distinct `idempotencyKey`s recorded by `FakePostingApi` equal the bills and the second write is a replay; no extra billing rows.
- `NPlusOneGuardIT` (I08): at most 30 statements per 200-bill chunk.
- `BillRunOutboxIT` (I12): exactly one `BillIssued` per bill and one `BillRunCompleted`, even after retries.
- All four integration classes declare `FakePostingApi`, `FakeBalanceQuery` (TF-2), `FakeConnectionQuery`, `FakeTariffQuery`, `FakeChargePlanQuery`, `FakeChargePlanPosting` (CUST-2) and `FakeInvoiceBillingApi` (TF-4) as `@Primary` beans in a nested `@TestConfiguration` and script the data there; the real ledger, customers and inventory implementations are not prerequisites of this task, so `NPlusOneGuardIT` counts billing's own statements (D-098).

## Out of scope

- Retry, isolate, retry-failed (BILL-09); cancel (BILL-10); report endpoints (BILL-23).

## Assumptions and open questions

- A-GLB-03: Spring Batch 6 class names, retry API and JDBC samples are PROVISIONAL until T0-SPIKE-C/D. STOP-AND-ASK if the spike result contradicts s5.2/s5.3.
- A-BIL-22: CONFIRMED (D-054). A-BIL-06: no lower bound on adjustments without previous bill or migrated balance (default).
- Resolved (D-098): this task has no wall-clock acceptance item. `BillRunPerformanceIT` and its threshold belong to BILL-29, which compares against a stored baseline with `tools/ci/check-perf-baseline.sh` (TM-01, D-083).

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
| BILL-08.1 | Job config, zone partitioner, tenant step listener, PendingItemReader (keyset) | 1 d | partition and reader cases of `BillRunJobIT` exit 0 |
| BILL-08.2 | ChunkSnapshotLoader with the bulk calls and BillChunkProcessor | 1 d | `./gradlew test --tests '*BillChunkProcessorTest'` exits 0 |
| BILL-08.3 | BillChunkWriter (steps a-g), existing-bill detection, finish status | 1 d | `./gradlew integrationTest --tests '*BillRunJobIT' --tests '*IdempotentRerunIT'` exits 0 |
| BILL-08.4 | BillRunJobIT, IdempotentRerunIT, NPlusOneGuardIT, BillRunOutboxIT | 1 d | `./gradlew integrationTest --tests '*NPlusOneGuardIT' --tests '*BillRunOutboxIT'` exits 0 |

Zero overlap: each subtask starts after the one above passes its acceptance check.
