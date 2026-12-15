---
id: BILL-29
summary: Billing metrics, spans, audit entries, performance harness and acceptance sign-off HG-3
epic: SW-7
module: billing
tier: 2
sprint: S17
due: 2027-03-11
estimate_days: 3
depends_on: [BILL-27B, BILL-28, TM-01]
blocks: []
labels: [v2-rewrite, billing, observability]
spec: specs/04-billing.md
spec_sections: ["12", "13", "BILL-29"]
contracts: [com.softwater.platform.api.audit.AuditLog, com.softwater.platform.api.audit.AuditEntry]
schema_files: [schema/billing/V1__billing_schema.sql]
subtasks:
  - { id: BILL-29.1, summary: "Micrometer meters, spans and AuditLog calls with AuditAndMetricsIT", estimate_days: 1 }
  - { id: BILL-29.2, summary: "BillRunPerformanceIT, perf/receipts.js, results and baseline check", estimate_days: 1 }
  - { id: BILL-29.3, summary: "Coverage, log scan and gate commands green; HG-3 sign-off file", estimate_days: 1 }
---

## Goal

Billing emits the metrics, spans and audit entries of s12/s13, its performance is measured against a stored baseline, and the release acceptance of spec 04 is the numbered command list below, ending with human gate HG-3.

## Read first

- `specs/00-ARCHITECTURE.md` s5 (logging, no PII), s8 (definition of done items 4-7), s8a (acceptance rule, `check-perf-baseline.sh`)
- `specs/00-DECISIONS.md` D-043 (performance target), D-083 (acceptance items, HG gates), D-084
- `specs/04-billing.md` s12 (targets and meters), s13 (checklist mapping), s10 (ids C01-C46, PC-P01..PC-P24, P1-P4, I01-I16, IT-*, E2E-BILL-01..16), card BILL-29
- `specs/06-resolutions.md` Part G.3 (human gates table, HG-3)
- `tools/check-diff-decisions.js`, `tools/validate-schema.sh`
- `contracts/src/main/java/com/softwater/platform/api/audit/AuditLog.java`

## Preconditions

- BILL-27B DONE (`./gradlew integrationTest e2eTest` exits 0), BILL-28 DONE, TM-01 DONE (`tools/ci/check-perf-baseline.sh` exists).

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| billing services of `app/src/main/java/com/softwater/billing/` (run, chunk, receipt, settlement, plan handlers, reading reversal) | modify | meters, spans, `AuditLog.record` calls |
| `app/src/integrationTest/java/com/softwater/billing/BillRunPerformanceIT.java` | create | JUnit tag `perf`, writes `perf/results/<date>.json` |
| `perf/receipts.js` | create | k6 script on real receipt and bill-run endpoints |
| `perf/results/*` | create | measured results |
| `specs/perf-baseline-billing.json` | create (separate commit, first run) | stored baseline |
| `app/src/integrationTest/java/com/softwater/billing/AuditAndMetricsIT.java`, `app/src/test/java/com/softwater/billing/BillingLogScanTest.java`, `BillingSpecCoverageTest.java` | create | checks |
| `docs/signoff/HG-3.md` | create (by approvers) | human gate |
| `app/src/integrationTest/java/com/softwater/billing/bill/PrintPerformanceIT.java` | create | JUnit tag `perf`: 1,500-bill print chunk, writes p95 to `perf/results/<date>.json` for `tools/ci/check-perf-baseline.sh` (moved from BILL-23, D-098) |

## Behaviour

1. Micrometer: timers `billing.run.duration`, `billing.chunk.duration`, `billing.receipt.post`, `billing.plan.posting{kind}`; `billing.chunk.statements`.
2. Spans on run, chunk, receipt and settlement.
3. `AuditLog.record` for run start/finish/cancel, receipt post/reverse, settlement, plan postings, reading reversal.
4. Targets (hypotheses until the v1 baseline exists): 50,000 bills at most 6 min on the reference runner; CI gate 10,000 bills at most 2 min; 200-bill chunk p95 at most 2.5 s and at most 30 statements; receipt P1 p95 at most 150 ms at 100 req/s with 0 deadlocks; `GET /bills` page of 200 on 500k rows p95 at most 200 ms; print chunk 1,500 p95 at most 5 s; `GET /dashboard` cold/cached p95 at most 1 s / 50 ms.
5. The nightly job fails on a regression above 20 % against the stored baseline.
6. No PII in logs captured during E2E-BILL-01..16.

## Interfaces

- Meter names above; `platform.api.audit.AuditLog`; script `tools/ci/check-perf-baseline.sh billing`.

## Acceptance criteria

- [ ] (1) `./gradlew test integrationTest e2eTest` exits 0 including `BillingSpecCoverageTest` (every id C01-C46, PC-P01..PC-P24, P1-P4, I01-I16, IT-*, E2E-BILL-01..16 exists and the tagged method contains an assertion call).
- [ ] (2) `./gradlew test --tests '*ModularityTests' --tests '*AllowedEdgesTest' --tests '*ArchitectureTests'` exits 0.
- [ ] (3) `node tools/check-diff-decisions.js --spec 04` exits 0.
- [ ] (4) `IdempotencyCoverageTest`, `EndpointPermissionMatrixIT` and `UnboundedListArchTest` exit 0.
- [ ] (5) `bash tools/ci/check-schema.sh` exits 0, `grep -rn "ddl-auto" app/src/main/resources` prints only `validate` or `none`, and `BillingRlsIT` (I07) exits 0.
- [ ] (6) `./gradlew integrationTest --tests '*AuditAndMetricsIT'` exits 0 (meters of s12, spans, AuditLog actions of Behaviour 3).
- [ ] (7) `bash tools/ci/check-perf-baseline.sh billing` exits 0 (p95 within the s12 targets and within 120 % of `specs/perf-baseline-billing.json`).
- [ ] (8) `./gradlew test --tests '*BillingLogScanTest'` exits 0.
- [ ] (10) `./gradlew pitest -Pmutation.targetClasses='com.softwater.billing.calc.*' && bash scripts/check-mutation.sh` exits 0 (`billing.calc` mutation score >= 80 %; moved from BILL-06, D-098; PIT configuration and script from TM-01).
- [ ] (9) `test -f docs/signoff/HG-3.md` exits 0 (HG-3: STOP-AND-ASK rows answered or deferred; perf baseline; tech lead and finance lead).

## Tests to write

- `AuditAndMetricsIT` (integration): each meter recorded, spans present, audit actions written.
- `BillRunPerformanceIT` (perf tag): 10,000 bills, writes results JSON.
- `BillingLogScanTest` (unit over captured logs): no PII patterns.
- `BillingSpecCoverageTest` (unit): every id of s10 bound to an asserting method.

## Out of scope

- Feature work; fixes found here go back to the owning feature task.

## Assumptions and open questions

- Open (this brief): `specs/perf-baseline-billing.json` does not exist yet; per s8a the first run writes it in a separate commit. Not STOP-AND-ASK.
- HG-3 is a human gate (tech lead, finance lead). STOP-AND-ASK: the task is DONE only after the approvers commit `docs/signoff/HG-3.md`.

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
| BILL-29.1 | Micrometer meters, spans and AuditLog calls with AuditAndMetricsIT | 1 d | `./gradlew integrationTest --tests '*AuditAndMetricsIT'` exits 0 |
| BILL-29.2 | BillRunPerformanceIT, perf/receipts.js, results and baseline check | 1 d | `bash tools/ci/check-perf-baseline.sh billing` exits 0 |
| BILL-29.3 | Coverage, log scan and gate commands green; HG-3 sign-off file | 1 d | acceptance items (1)-(5), (8), (9) pass |

Zero overlap: each subtask starts after the one above passes its acceptance check.
