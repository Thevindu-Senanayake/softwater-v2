---
id: BILL-30
summary: Verify and complete the billing rows of the v1-to-v2 mapping CSVs
epic: SW-7
module: billing
tier: 2
sprint: S17
due: 2027-03-11
estimate_days: 1.5
depends_on: [BILL-01, PI-02]
blocks: []
labels: [v2-rewrite, billing, migration]
spec: specs/04-billing.md
spec_sections: ["3", "4.3 R6", "7 P1", "BILL-30"]
contracts: []
schema_files: [schema/mapping/v1-to-v2.csv, schema/mapping/not-migrated.csv, schema/mapping/generated-columns.csv, schema/mapping/v1-entities.csv, schema/billing/V1__billing_schema.sql, schema/billing/V2__billing_plan_postings.sql, schema/billing/V3__billing_rls.sql]
subtasks:
  - { id: BILL-30.1, summary: "Verify V1 tables (bill run, bills, receipts, agent, payout) column by column", estimate_days: 1 }
  - { id: BILL-30.2, summary: "Verify V2 tables, receipt notes, not-migrated and generated rows; mapping PASS", estimate_days: 0.5 }
---

## Goal

The rows of `schema/mapping/*.csv` that target `billing.*` are verified column by column against the v1 entities and the billing DDL, missing or wrong rows are added or fixed, and `tools/validate-mapping.sh` passes. From then on any billing DDL change updates these rows in the same pull request.

## Read first

- `specs/00-ARCHITECTURE.md` s6 (CI job `mapping-validate`)
- `specs/00-DECISIONS.md` D-063 (`bill_task.id` to `bill_run.id`), D-072 (receipt timestamps dropped), D-073 (mapping CSVs), D-047 (no `receipt_unrecognized`)
- `specs/04-billing.md` s3, s4.3 R6, s7 row P1, Assumptions A-BIL-34, card BILL-30
- `schema/mapping/v1-to-v2.csv`, `schema/mapping/not-migrated.csv`, `schema/mapping/generated-columns.csv`, `schema/mapping/v1-entities.csv`
- `schema/billing/V1__billing_schema.sql`, `schema/billing/V2__billing_plan_postings.sql`, `schema/billing/V3__billing_rls.sql`
- `tools/validate-mapping.sh` (rule M3)
- v1 entities: `$V1_REPO/src/ledger-service/src/common/schema/bill.entity.ts`, `$V1_REPO/src/ledger-service/src/common/schema/bill-task.entity.ts`, `$V1_REPO/src/ledger-service/src/common/schema/bill-adjustment.entity.ts`, `$V1_REPO/src/ledger-service/src/common/schema/bill-discount.entity.ts`, `$V1_REPO/src/ledger-service/src/common/schema/bill-special-note.entity.ts`, `$V1_REPO/src/ledger-service/src/common/schema/connection-receipt.entity.ts`, `$V1_REPO/src/ledger-service/src/common/schema/receipt-unrecognized.entity.ts`, `$V1_REPO/src/ledger-service/src/common/schema/agent-deposit-receipt.entity.ts`, `$V1_REPO/src/ledger-service/src/common/schema/agent-deposit-refund.entity.ts`, `$V1_REPO/src/ledger-service/src/common/schema/subscription-receipt.entity.ts`, `$V1_REPO/src/ledger-service/src/common/schema/subscription-refund.entity.ts`, `$V1_REPO/src/ledger-service/src/common/schema/voucher.entity.ts`, `$V1_REPO/src/ledger-service/src/common/schema/expense.entity.ts`, `$V1_REPO/src/ledger-service/src/common/schema/supplier-refund.entity.ts`, `$V1_REPO/src/ledger-service/src/common/schema/supplier-refund-detail.entity.ts`, `$V1_REPO/src/ledger-service/src/common/schema/cash-transfer.entity.ts`, `$V1_REPO/src/ledger-service/src/common/schema/cash-interest.entity.ts`, `$V1_REPO/src/ledger-service/src/common/schema/income.entity.ts`
- `$V1_REPO/src/connection-service/src/common/schema/fund-voucher.entity.ts`, `$V1_REPO/src/connection-service/src/common/schema/credit-invoice/credit-invoice.entity.ts`, `$V1_REPO/src/connection-service/src/common/schema/credit-invoice/credit-invoice-detail.entity.ts`, `$V1_REPO/src/connection-service/src/common/schema/meter-reading-and-balance-migrator.entity.ts`

## Preconditions

- BILL-01 DONE, PI-02 DONE; `bash tools/validate-schema.sh` prints `SCHEMA VALIDATION: PASS`.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `schema/mapping/v1-to-v2.csv` | modify | billing rows only |
| `schema/mapping/not-migrated.csv` | modify | billing rows only |
| `schema/mapping/generated-columns.csv` | modify | billing rows only |

## Behaviour

1. For each of the 23 billing tables, every non-generated column of `schema/billing/V1..V2` has a row in `v1-to-v2.csv` or is listed in `generated-columns.csv`; v1 columns not carried over are in `not-migrated.csv`.
2. Receipt rows (R6, P1) carry the note `created_at is the receipt posting time; postedAt/rescheduledAt/repostedAt are dropped (D-072)`.
3. `bill_task.id` maps to `bill_run.id`; `bill_run.task_id` is new (D-063).
4. No row maps to a `receipt_unrecognized` table; the v1 table is listed as not migrated (D-047).
5. Rows of other modules are not touched.

## Interfaces

- CSV files under `schema/mapping/`; validator `tools/validate-mapping.sh`.

## Acceptance criteria

- [ ] `bash tools/validate-mapping.sh` prints `MAPPING VALIDATION: PASS` and exits 0 (rule M3 proves every non-generated billing column of `schema/billing/V1..V2` is covered).

## Tests to write

- No new test class: `tools/validate-mapping.sh` is the check of this task.

## Out of scope

- The migration engine (TM-06A/B); rows of other modules.

## Assumptions and open questions

- A-BIL-34: the existing 293 billing rows are assumed complete until verified here. Not STOP-AND-ASK.
- Note (this brief): the card cites a glob of entity files under connection-service/src/fund-category/fund-voucher/, where no entity file exists; the fund-voucher entity is `$V1_REPO/src/connection-service/src/common/schema/fund-voucher.entity.ts` (listed above). Not STOP-AND-ASK.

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
| BILL-30.1 | Verify V1 tables (bill run, bills, receipts, agent, payout) column by column | 1 d | `bash tools/validate-mapping.sh` reports no M3 gap for V1 tables |
| BILL-30.2 | Verify V2 tables, receipt notes, not-migrated and generated rows; mapping PASS | 0.5 d | `bash tools/validate-mapping.sh` prints `MAPPING VALIDATION: PASS` |

Zero overlap: each subtask starts after the one above passes its acceptance check.
