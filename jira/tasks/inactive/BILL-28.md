---
id: BILL-28
summary: Billing golden-master capture from v1 and replay diff in v2 with decision registry
epic: SW-7
module: billing
tier: 2
sprint: S15
due: 2027-02-25
estimate_days: 4
depends_on: [BILL-06, BILL-23, TM-04, TM-05]
blocks: [BILL-29]
labels: [v2-rewrite, billing, golden-master]
spec: specs/04-billing.md
spec_sections: ["11", "Deviations", "BILL-28"]
contracts: []
schema_files: []
subtasks:
  - { id: BILL-28.1, summary: "v1 capture scripts for the bill-run scenarios of s11", estimate_days: 1 }
  - { id: BILL-28.2, summary: "v1 capture scripts for the use-case and diff-decision scenarios", estimate_days: 1 }
  - { id: BILL-28.3, summary: "v2 replay harness and BillingReplayDiffTest", estimate_days: 1.5 }
  - { id: BILL-28.4, summary: "Expected-diff decisions file and registry check for D-BIL-02..12", estimate_days: 0.5 }
---

## Goal

Billing behaviour is captured from v1 on an isolated restored production copy for every mandatory scenario of s11 and replayed in v2; every difference is 0.00 or carries a `GM-D-nnnn` decision, and the D-BIL-02..12 registry entries are present.

## Read first

- `specs/00-ARCHITECTURE.md` s8 (definition of done item 5), s8a
- `specs/00-DECISIONS.md` D-044 (GM-S31), D-046 (cutover tooling), D-084 (deviation ids vs diff-decision log), D-092 (external inputs), D-096, D-097
- `specs/04-billing.md` s11 (capture SQL, derived fields, mandatory, additional and diff-decision scenarios), Deviations (D-BIL-02..12 and registry seeds), Assumptions A-BIL-33, card BILL-28
- `specs/07-testing-and-migration.md` (golden-master framework of TM-04, TM-05; "Diff decisions")
- `tools/check-diff-decisions.js`
- `$V1_REPO/src/ledger-service/src/bill/bill.service.ts`, `$V1_REPO/src/ledger-service/src/common/schema/bill.entity.ts` (entity methods `getDueAmount`, `getTotalLendingAmount`, `getTotalPenalty`)

## Preconditions

- External input EXT-1 (anonymised v1 MySQL snapshot, 06 s11 A-EXT-01) is available; without it the task cannot start (A-BIL-33).
- BILL-06 DONE; TM-04 and TM-05 DONE: `node golden-master/tools/validate-scenarios.js` runs.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `BILL-23`.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `golden-master/billing/capture-*.ts` | create | v1 side: SQL of s11 plus the additional scenarios |
| `golden-master/billing/replay/*` | create | v2 side replay |
| `golden-master/billing/expected/*.json` | create | captured expectations |
| expected-diff decisions file in `golden-master/decisions/` | create or modify | `GM-D-nnnn` entries for billing diffs |
| `app/src/test/java/com/softwater/billing/BillingReplayDiffTest.java` | create | replay diff |
| `app/src/integrationTest/java/com/softwater/billing/bill/PrintParityIT.java` | create | I13: print output of 50 sampled golden bills equals the v1 capture, tolerance 0.00 (moved from BILL-23, D-098) |

## Behaviour

1. Per scenario (org, zone, operation month) on an isolated restored copy: record `maxLedgerId`, run v1 `POST :orgId/bill`, then capture bills, ledger lines created by the run (normalised, ignoring id, transactionId, createdAt, balance, other, tempTransactionId), final balance per connection and side effects with the s11 SQL; derived fields via v1 entity methods `getDueAmount()`, `getTotalLendingAmount()`, `getTotalPenalty()`, `balanceAmountAt`.
2. Replay in v2 with the same inputs and diff to 0.00; bill codes compared by pattern `^INV-\d{4,}$` and set equality.
3. Mandatory bill-run scenarios: red bill with each condition, `NOT_PAID_IN_3_MONTHS` months 2 and 3, penalty percentage and fixed, no ledger history, migrated balance only (`MI_BAL-`, `CMIG-`), loan with installment 0 + down payment, concession first/second posting, `addToBill`, multiple new-connection payments, CANCELED reconnect, receipt reversal then next bill, discount enabled, special notes enabled, run on a Sunday and on the 31st (Q2), January run for December period (Q3).
4. Additional scenarios: GM-S31, GM-S23, GM-S05, unrecognized settlement, plan creation postings, reconnect with fee and fee 0, migrator positive and negative, income, fund voucher, reading reversal.
5. Diff-decision scenarios: D-BIL-10, D-BIL-11, D-BIL-12; fund voucher failure is not a difference (D-088).

## Interfaces

- `golden-master/` framework (TM-04, TM-05); registry `golden-master/decisions/diff-decisions.yml` (owner TM-09).

## Acceptance criteria

- [ ] `node golden-master/tools/validate-scenarios.js` exits 0 with the billing scenarios of s11 present.
- [ ] `./gradlew test --tests '*BillingReplayDiffTest'` exits 0: each captured scenario differs from its `expected/*.json` by 0.00 or every difference carries a `GM-D-nnnn` id (incl. GM-S31).
- [ ] `node tools/check-diff-decisions.js --spec 04` exits 0 (D-BIL-02..12 registry entries present).
- [ ] `./gradlew integrationTest --tests '*PrintParityIT'` exits 0 (I13 on 50 sampled golden bills, tolerance 0.00).

## Tests to write

- `BillingReplayDiffTest` (golden master): one parameterised case per captured scenario.

## Out of scope

- Cutover tooling (D-046); migration engine (TM-06A/B).

## Assumptions and open questions

- A-BIL-33: the task needs EXT-1; tier 2 until it exists. STOP-AND-ASK: do not start without EXT-1 delivered by ops.
- A-BIL-01 (GM-S31): if v1 stored anything other than 0 for penalty type NONE, D-044 is revisited. STOP-AND-ASK when the capture shows a non-zero value.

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
| BILL-28.1 | v1 capture scripts for the bill-run scenarios of s11 | 1 d | `node golden-master/tools/validate-scenarios.js` lists the bill-run scenarios |
| BILL-28.2 | v1 capture scripts for the use-case and diff-decision scenarios | 1 d | `node golden-master/tools/validate-scenarios.js` exits 0 |
| BILL-28.3 | v2 replay harness and BillingReplayDiffTest | 1.5 d | `./gradlew test --tests '*BillingReplayDiffTest'` exits 0 |
| BILL-28.4 | Expected-diff decisions file and registry check for D-BIL-02..12 | 0.5 d | `node tools/check-diff-decisions.js --spec 04` exits 0 |

Zero overlap: each subtask starts after the one above passes its acceptance check.
