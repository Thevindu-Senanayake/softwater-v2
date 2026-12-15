# 08 - Delivery plan: release candidate 2026-12-31 and tier 2

Status: planner draft 2026-11-17. Owner: tech lead (D-038, D-075). Inputs: `specs/task-dag.csv` (127 tasks, 338 ideal
days; the single source of ids, estimates and prerequisites, D-091), `specs/00-DECISIONS.md`, `specs/09-task-brief-template.md`
(sprint windows S1..S7 are fixed), `99-verification-report-2b.md` s5 and `99-verification-report-3.md` s7.

Every table between `<!-- GENERATED:x -->` markers is written by `node specs/plan.js --write`, which also writes
`jira/plan.csv` and `jira/epics.yml`. Change an assumption in `specs/plan.js` (block `CAP`) and re-run; never edit the
generated tables by hand. The run is deterministic: the same inputs give byte-identical outputs.

## 1. Capacity assumptions (DEFAULT-NEEDS-HUMAN, owner: tech lead, decision PLAN-1)

<!-- GENERATED:capacity -->
| Parameter | Value |
|---|---|
| Simulation start (day 0.00) | 2026-11-17 (Tuesday) |
| Implementer streams | 6 Claude Code streams, named A, B, C, D, E, F; one task per stream at a time, no pre-emption |
| Human reviewers | 2 (review latency and rework are inside the factor) |
| Efficiency factor | 1.3 working days per ideal day (csv estimate) |
| Working days | Monday-Friday; holidays 2026-12-24, 2026-12-25, 2027-01-01 |
| Working days 2026-11-17..2026-12-31 | 31 (stream-days: 186) |
| Code freeze | end of 2026-12-29 (working day 29); release tasks use 2026-12-30 and 2026-12-31 |
| v1 stream | V1-01..V1-08 pinned to stream F from day 0 (8.45 working days, ends 2026-11-27) |
| Tier-2 projection | starts 2027-01-04 on all 6 streams; EXT inputs assumed present by then |
<!-- /GENERATED:capacity -->

Notes on the assumptions:
- A csv estimate is an ideal engineer-day for one implementer session including review (01 s6). Factor 1.3 covers review
  latency by 2 reviewers for about 3 pull requests per working day, rework after review and CI waits (2b s5.2 item 3).
- 2027-01-01 is added as a holiday for the tier-2 projection only; it does not affect tier 1.
- The code freeze is 2 working days before the RC so that the release tasks REL-02..REL-04 (RC cut, verification run,
  go/no-go) fit on 2026-12-30 and 2026-12-31. A tier-1 task therefore finishes by 2026-12-29, which satisfies the rule
  "simulated finish <= 2026-12-31" with 2 days to spare for the release itself.
- Reviewer holidays: 2026-12-24/25 are off for everyone. If a reviewer is away 2026-12-28..31, REL-03 fixes are
  reviewed by the tech lead alone (risk R10).

## 2. List-scheduling simulation and tier split

Method (`specs/plan.js`):
1. Read `specs/task-dag.csv`; add V1-01..V1-08 (section 8) and REL-01..REL-04 (section 9). Topological order is checked
   (a cycle aborts the run).
2. Priority of a ready task = longest remaining chain of ideal days through its dependants (the task included); ties by
   topological index. Times are in working days; a task's duration is `estimate x 1.3`; no task is interrupted; a task
   takes the first free stream in the order A..F at its earliest start.
3. Phase 0: V1-01..V1-08 run sequentially on stream F from day 0 (they use the v1 repository, section 8).
4. Phase 1 (tier-1 candidates): every csv task that is not gated is a candidate. Gated = needs an external input
   EXT-1..6 or a human gate HG-1..7 before the RC (D-092, D-083), TM-15 (cutover tier, D-046/D-075), and every
   descendant of those (a tier-1 task may not depend on a tier-2 task). The candidates are scheduled; any candidate
   finishing after the freeze is deferred together with its descendants; repeat until all candidates fit. Then a
   fill-up step re-admits deferred tasks one at a time (TM-00 and REL-01 first, then by priority) at the earliest
   release time at which the whole candidate set still finishes by the freeze.
5. REL-02..REL-04 are placed on fixed dates after the freeze (calendar-bound, not factored).
6. Phase 2 (tier-2 projection): all other tasks are scheduled from 2027-01-04 on the 6 streams, after their tier-1
   prerequisites.
7. Checks that abort the run: a tier-1 task with a tier-2 prerequisite, a task starting before a prerequisite ends,
   two tasks overlapping on one stream, a dependency due after its dependant.

Tier rule: tier 1 = simulated finish <= freeze (therefore <= 2026-12-31) AND no EXT input or human gate needed before
the RC AND all prerequisites tier 1. Everything else is tier 2; the reason column says which rule applies.

<!-- GENERATED:summary -->
| Set | Tasks | Ideal days |
|---|---|---|
| task-dag.csv | 127 | 338 |
| Tier 1 (csv tasks) | 51 | 113.5 |
| Tier 2 (csv tasks) | 76 | 224.5 |
| v1 stabilization V1-01..V1-08 (tier 1) | 8 | 6.5 |
| Release REL-01..REL-04 (tier 1) | 4 | 3 |

Simulation iterations until every tier-1 candidate finished by the freeze: 9. Last tier-1 v2 finish: PI-19 on 2026-12-29 (day 28.60). Projected tier-2 end: 2027-03-11; tier-2 target date (Friday on or after): 2027-03-12.
<!-- /GENERATED:summary -->

What the RC contains (tier 1): Boot 4 spikes, repository/CI skeleton, platform kernel (migrations, kernel types,
tenancy and RLS, security, events/outbox, idempotency/audit, SecretCipher), identity persistence, organisations, roles
and principal loading; all contract fakes (TF-1, TF-2, CUST-2, TF-4); ledger schema, account registry, posting core,
reversal and periods, reference sequences; customers skeleton, id stores, customers/NIC, tariff calculator, connection
aggregate, connection selection; billing schema, calculator (period, penalty, installment selector, bill aggregate),
run planner, Spring Batch pipeline, meter-reading use cases, receipts P1-P4, cash transfer P12-P13, fund voucher P21,
read/print APIs; inventory skeleton, products, stock engine, GRN, invoice calculator; notifications skeleton; test
infrastructure (TM-01) and CI mapping checks (TM-00); the v1 stabilization stream; the release tasks.

What the RC does not contain (tier 2): end-to-end runs against real neighbour modules (BILL-27A/B, CUST-17, TM-11A/B),
REST completion of ledger and customers (LG-6, CUST-13), balance queries (LG-5), metering lifecycle (CUST-7), charge
plans (CUST-10A..11), bill-run retry/cancel (BILL-09/10), the remaining posting recipes, users/auth/geography/print
configuration (PI-12..PI-18, PI-20), inventory beyond the invoice calculator, notifications beyond the skeleton,
golden master, migration, performance, security and resilience suites, shadow run and cutover. The RC is therefore a
component release verified against contract fakes, not a functionally complete replacement of v1 (risk R6, decision D-038).

### 2.1 Full schedule

<!-- GENERATED:schedule -->
| Task | Epic | Tier | Sprint | Stream | Start | Finish | Due | Tier-2 reason |
|---|---|---|---|---|---|---|---|---|
| T0-SPIKE-A | SW-2 | 1 | S1 | A | 2026-11-17 (0.00) | 2026-11-18 (1.95) | 2026-11-20 |  |
| V1-01 | SW-1 | 1 | S1 | F | 2026-11-17 (0.00) | 2026-11-17 (0.65) | 2026-11-20 |  |
| V1-02 | SW-1 | 1 | S1 | F | 2026-11-17 (0.65) | 2026-11-18 (1.95) | 2026-11-20 |  |
| T0-SPIKE-B | SW-2 | 1 | S1 | A | 2026-11-18 (1.95) | 2026-11-20 (3.25) | 2026-11-20 |  |
| T0-SPIKE-C | SW-2 | 1 | S1 | B | 2026-11-18 (1.95) | 2026-11-20 (3.90) | 2026-11-20 |  |
| T0-SPIKE-D | SW-2 | 1 | S1 | C | 2026-11-18 (1.95) | 2026-11-20 (3.90) | 2026-11-20 |  |
| T0-SPIKE-E | SW-2 | 1 | S1 | D | 2026-11-18 (1.95) | 2026-11-20 (3.25) | 2026-11-20 |  |
| BILL-02 | SW-7 | 1 | S2 | E | 2026-11-18 (1.95) | 2026-11-23 (4.55) | 2026-11-27 |  |
| V1-03 | SW-1 | 1 | S1 | F | 2026-11-18 (1.95) | 2026-11-19 (2.60) | 2026-11-20 |  |
| V1-04 | SW-1 | 1 | S2 | F | 2026-11-19 (2.60) | 2026-11-24 (5.20) | 2026-11-27 |  |
| PI-01 | SW-2 | 1 | S2 | A | 2026-11-20 (3.25) | 2026-11-24 (5.85) | 2026-11-27 |  |
| BILL-03 | SW-7 | 1 | S2 | B | 2026-11-23 (4.55) | 2026-11-26 (7.15) | 2026-11-27 |  |
| BILL-05 | SW-7 | 1 | S2 | C | 2026-11-23 (4.55) | 2026-11-26 (7.15) | 2026-11-27 |  |
| V1-05 | SW-1 | 1 | S2 | F | 2026-11-24 (5.20) | 2026-11-24 (5.85) | 2026-11-27 |  |
| PI-02 | SW-2 | 1 | S2 | A | 2026-11-24 (5.85) | 2026-11-27 (8.45) | 2026-11-27 |  |
| PI-03 | SW-2 | 1 | S2 | D | 2026-11-24 (5.85) | 2026-11-27 (8.45) | 2026-11-27 |  |
| TF-1 | SW-2 | 1 | S3 | E | 2026-11-24 (5.85) | 2026-12-01 (10.40) | 2026-12-04 |  |
| V1-06 | SW-1 | 1 | S2 | F | 2026-11-24 (5.85) | 2026-11-26 (7.15) | 2026-11-27 |  |
| V1-07 | SW-1 | 1 | S2 | F | 2026-11-26 (7.15) | 2026-11-26 (7.80) | 2026-11-27 |  |
| BILL-04 | SW-7 | 1 | S3 | B | 2026-11-26 (7.15) | 2026-11-30 (9.75) | 2026-12-04 |  |
| V1-08 | SW-1 | 1 | S2 | F | 2026-11-26 (7.80) | 2026-11-27 (8.45) | 2026-11-27 |  |
| LG-1 | SW-4 | 1 | S3 | C | 2026-11-27 (8.45) | 2026-12-02 (11.05) | 2026-12-04 |  |
| BILL-01 | SW-7 | 1 | S3 | F | 2026-11-27 (8.45) | 2026-12-02 (11.05) | 2026-12-04 |  |
| INV-1 | SW-6 | 1 | S3 | D | 2026-11-27 (8.45) | 2026-12-02 (11.70) | 2026-12-04 |  |
| PI-04 | SW-2 | 1 | S3 | A | 2026-11-27 (8.45) | 2026-12-02 (11.05) | 2026-12-04 |  |
| PI-09 | SW-2 | 1 | S3 | B | 2026-11-30 (9.75) | 2026-12-02 (11.70) | 2026-12-04 |  |
| TF-2 | SW-4 | 1 | S4 | E | 2026-12-01 (10.40) | 2026-12-07 (14.30) | 2026-12-11 |  |
| PI-05 | SW-2 | 1 | S3 | A | 2026-12-02 (11.05) | 2026-12-04 (13.65) | 2026-12-04 |  |
| PI-06 | SW-2 | 1 | S3 | F | 2026-12-02 (11.05) | 2026-12-03 (13.00) | 2026-12-04 |  |
| CUST-1 | SW-5 | 1 | S3 | C | 2026-12-02 (11.05) | 2026-12-04 (13.65) | 2026-12-04 |  |
| CUST-2 | SW-5 | 1 | S4 | B | 2026-12-02 (11.70) | 2026-12-08 (15.60) | 2026-12-11 |  |
| TF-4 | SW-6 | 1 | S3 | D | 2026-12-02 (11.70) | 2026-12-03 (13.00) | 2026-12-04 |  |
| TM-01 | SW-3 | 1 | S4 | F | 2026-12-04 (13.00) | 2026-12-11 (18.85) | 2026-12-11 |  |
| BILL-06 | SW-7 | 1 | S4 | D | 2026-12-04 (13.00) | 2026-12-08 (15.60) | 2026-12-11 |  |
| TM-00 | SW-3 | 1 | S4 | C | 2026-12-04 (13.65) | 2026-12-07 (14.95) | 2026-12-11 |  |
| PI-07 | SW-2 | 1 | S4 | A | 2026-12-04 (13.65) | 2026-12-07 (14.95) | 2026-12-11 |  |
| LG-2 | SW-4 | 1 | S4 | E | 2026-12-07 (14.30) | 2026-12-11 (18.20) | 2026-12-11 |  |
| CUST-3 | SW-5 | 1 | S4 | A | 2026-12-07 (14.95) | 2026-12-10 (17.55) | 2026-12-11 |  |
| CUST-5 | SW-5 | 1 | S4 | C | 2026-12-07 (14.95) | 2026-12-11 (18.85) | 2026-12-11 |  |
| INV-2 | SW-6 | 1 | S4 | D | 2026-12-08 (15.60) | 2026-12-11 (18.20) | 2026-12-11 |  |
| INV-3 | SW-6 | 1 | S5 | B | 2026-12-08 (15.60) | 2026-12-14 (19.50) | 2026-12-18 |  |
| CUST-4 | SW-5 | 1 | S5 | A | 2026-12-10 (17.55) | 2026-12-16 (21.45) | 2026-12-18 |  |
| LG-3 | SW-4 | 1 | S6 | D | 2026-12-11 (18.20) | 2026-12-21 (24.70) | 2026-12-23 |  |
| PI-10 | SW-2 | 1 | S5 | E | 2026-12-11 (18.20) | 2026-12-15 (20.80) | 2026-12-18 |  |
| BILL-07 | SW-7 | 1 | S5 | C | 2026-12-11 (18.85) | 2026-12-16 (21.45) | 2026-12-18 |  |
| NOT-1 | SW-6 | 1 | S5 | F | 2026-12-11 (18.85) | 2026-12-17 (22.10) | 2026-12-18 |  |
| INV-4 | SW-6 | 1 | S6 | B | 2026-12-14 (19.50) | 2026-12-21 (24.70) | 2026-12-23 |  |
| PI-11 | SW-2 | 1 | S5 | E | 2026-12-15 (20.80) | 2026-12-17 (22.75) | 2026-12-18 |  |
| BILL-08 | SW-7 | 1 | S6 | C | 2026-12-16 (21.45) | 2026-12-23 (26.65) | 2026-12-23 |  |
| CUST-6 | SW-5 | 1 | S7 | A | 2026-12-16 (21.45) | 2026-12-28 (27.30) | 2026-12-31 |  |
| PI-15 | SW-2 | 1 | S6 | F | 2026-12-17 (22.10) | 2026-12-21 (24.70) | 2026-12-23 |  |
| PI-12 | SW-2 | 1 | S6 | E | 2026-12-17 (22.75) | 2026-12-22 (26.00) | 2026-12-23 |  |
| BILL-12 | SW-7 | 1 | S7 | D | 2026-12-21 (24.70) | 2026-12-29 (28.60) | 2026-12-31 |  |
| BILL-23 | SW-7 | 1 | S7 | F | 2026-12-21 (24.70) | 2026-12-29 (28.60) | 2026-12-31 |  |
| LG-7 | SW-4 | 1 | S7 | B | 2026-12-21 (24.70) | 2026-12-28 (27.30) | 2026-12-31 |  |
| BILL-11 | SW-7 | 1 | S7 | E | 2026-12-23 (26.00) | 2026-12-29 (28.60) | 2026-12-31 |  |
| PI-14 | SW-2 | 1 | S7 | C | 2026-12-23 (26.65) | 2026-12-28 (27.95) | 2026-12-31 |  |
| REL-01 | SW-10 | 1 | S7 | B | 2026-12-28 (27.30) | 2026-12-29 (28.60) | 2026-12-31 |  |
| PI-13 | SW-2 | 1 | S7 | A | 2026-12-28 (27.30) | 2026-12-29 (28.60) | 2026-12-31 |  |
| PI-19 | SW-2 | 1 | S7 | C | 2026-12-28 (27.95) | 2026-12-29 (28.60) | 2026-12-31 |  |
| REL-02 | SW-10 | 1 | S7 | A | 2026-12-30 (29.00) | 2026-12-30 (29.50) | 2026-12-31 |  |
| REL-03 | SW-10 | 1 | S7 | A | 2026-12-30 (29.50) | 2026-12-31 (30.50) | 2026-12-31 |  |
| REL-04 | SW-10 | 1 | S7 | A | 2026-12-31 (30.50) | 2026-12-31 (31.00) | 2026-12-31 |  |
| TM-03 | SW-3 | 2 | S9 | A | 2027-01-04 (31.00) | 2027-01-11 (36.20) | 2027-01-11 | needs EXT-1 before RC |
| LG-5 | SW-4 | 2 | S9 | E | 2027-01-04 (31.00) | 2027-01-11 (36.85) | 2027-01-11 | capacity: simulated finish 2026-12-31 is after the 2026-12-29 freeze |
| INV-6 | SW-6 | 2 | S9 | F | 2027-01-04 (31.00) | 2027-01-11 (36.20) | 2027-01-11 | capacity: simulated finish 2026-12-30 is after the 2026-12-29 freeze |
| CUST-7 | SW-5 | 2 | S9 | C | 2027-01-04 (31.00) | 2027-01-11 (36.85) | 2027-01-11 | capacity: simulated finish 2027-01-06 is after the 2026-12-29 freeze |
| CUST-10A | SW-5 | 2 | S8 | B | 2027-01-04 (31.00) | 2027-01-07 (34.90) | 2027-01-07 | capacity: simulated finish 2027-01-04 is after the 2026-12-29 freeze |
| CUST-12 | SW-5 | 2 | S9 | D | 2027-01-04 (31.00) | 2027-01-11 (36.20) | 2027-01-11 | capacity: simulated finish 2027-01-07 is after the 2026-12-29 freeze |
| CUST-10B | SW-5 | 2 | S9 | B | 2027-01-07 (34.90) | 2027-01-13 (38.80) | 2027-01-13 | depends on tier-2 CUST-10A |
| TM-04 | SW-3 | 2 | S10 | A | 2027-01-11 (36.20) | 2027-01-19 (42.70) | 2027-01-19 | needs EXT-1, EXT-2 before RC |
| TM-06A | SW-8 | 2 | S10 | D | 2027-01-11 (36.20) | 2027-01-19 (42.70) | 2027-01-19 | depends on tier-2 TM-03 |
| CUST-8 | SW-5 | 2 | S9 | F | 2027-01-11 (36.20) | 2027-01-13 (38.15) | 2027-01-13 | capacity: simulated finish 2027-01-04 is after the 2026-12-29 freeze |
| LG-4 | SW-4 | 2 | S9 | C | 2027-01-11 (36.85) | 2027-01-15 (40.75) | 2027-01-15 | capacity: simulated finish 2026-12-30 is after the 2026-12-29 freeze |
| CUST-9 | SW-5 | 2 | S9 | E | 2027-01-11 (36.85) | 2027-01-13 (38.15) | 2027-01-13 | depends on tier-2 CUST-7 |
| PI-20 | SW-2 | 2 | S9 | E | 2027-01-13 (38.15) | 2027-01-15 (40.75) | 2027-01-15 | capacity: simulated finish 2026-12-30 is after the 2026-12-29 freeze |
| BILL-10 | SW-7 | 2 | S10 | F | 2027-01-13 (38.15) | 2027-01-19 (42.05) | 2027-01-19 | capacity: simulated finish 2027-01-12 is after the 2026-12-29 freeze |
| CUST-11 | SW-5 | 2 | S10 | B | 2027-01-13 (38.80) | 2027-01-19 (42.70) | 2027-01-19 | depends on tier-2 CUST-10B |
| LG-6 | SW-4 | 2 | S10 | E | 2027-01-15 (40.75) | 2027-01-21 (44.65) | 2027-01-21 | depends on tier-2 LG-4, LG-5 |
| INV-7 | SW-6 | 2 | S10 | C | 2027-01-15 (40.75) | 2027-01-21 (44.65) | 2027-01-21 | depends on tier-2 INV-6 |
| LG-8 | SW-4 | 2 | S10 | F | 2027-01-19 (42.05) | 2027-01-22 (45.95) | 2027-01-22 | capacity: simulated finish 2027-01-13 is after the 2026-12-29 freeze |
| TM-05 | SW-3 | 2 | S12 | A | 2027-01-19 (42.70) | 2027-02-01 (51.80) | 2027-02-01 | needs EXT-1, EXT-2, EXT-6, HG-4 before RC |
| LG-12 | SW-4 | 2 | S11 | B | 2027-01-19 (42.70) | 2027-01-28 (49.20) | 2027-01-28 | depends on tier-2 TM-06A |
| CUST-13 | SW-5 | 2 | S11 | D | 2027-01-19 (42.70) | 2027-01-25 (46.60) | 2027-01-25 | depends on tier-2 CUST-7, CUST-8, CUST-9, CUST-10A, CUST-10B, CUST-11, CUST-12 |
| BILL-09 | SW-7 | 2 | S11 | E | 2027-01-21 (44.65) | 2027-01-26 (47.25) | 2027-01-26 | capacity: simulated finish 2027-01-14 is after the 2026-12-29 freeze |
| CUST-14 | SW-5 | 2 | S10 | C | 2027-01-21 (44.65) | 2027-01-22 (45.95) | 2027-01-22 | depends on tier-2 CUST-10B |
| INV-5 | SW-6 | 2 | S11 | C | 2027-01-22 (45.95) | 2027-01-29 (50.50) | 2027-01-29 | capacity: simulated finish 2027-01-19 is after the 2026-12-29 freeze |
| PI-16 | SW-2 | 2 | S11 | F | 2027-01-22 (45.95) | 2027-01-27 (48.55) | 2027-01-27 | needs HG-2 before RC |
| CUST-17 | SW-5 | 2 | S11 | D | 2027-01-25 (46.60) | 2027-01-29 (50.50) | 2027-01-29 | depends on tier-2 CUST-13, CUST-14 |
| NOT-3 | SW-6 | 2 | S12 | E | 2027-01-26 (47.25) | 2027-02-01 (51.15) | 2027-02-01 | capacity: simulated finish 2027-01-19 is after the 2026-12-29 freeze |
| INV-8 | SW-6 | 2 | S12 | F | 2027-01-27 (48.55) | 2027-02-01 (51.80) | 2027-02-01 | depends on tier-2 INV-6 |
| BILL-27A | SW-7 | 2 | S12 | B | 2027-01-28 (49.20) | 2027-02-02 (52.45) | 2027-02-02 | depends on tier-2 PI-16 |
| BILL-14 | SW-7 | 2 | S12 | D | 2027-01-29 (50.50) | 2027-02-03 (53.10) | 2027-02-03 | capacity: simulated finish 2027-01-19 is after the 2026-12-29 freeze |
| LG-11 | SW-4 | 2 | S12 | C | 2027-01-29 (50.50) | 2027-02-05 (55.70) | 2027-02-05 | depends on tier-2 LG-4, LG-5, LG-6, LG-8 |
| BILL-15 | SW-7 | 2 | S12 | E | 2027-02-01 (51.15) | 2027-02-03 (53.75) | 2027-02-03 | capacity: simulated finish 2027-01-21 is after the 2026-12-29 freeze |
| LG-9 | SW-4 | 2 | S12 | F | 2027-02-01 (51.80) | 2027-02-05 (55.70) | 2027-02-05 | depends on tier-2 LG-5 |
| TM-07 | SW-8 | 2 | S13 | A | 2027-02-01 (51.80) | 2027-02-10 (58.30) | 2027-02-10 | depends on tier-2 LG-12, TM-05, TM-06A |
| TM-09 | SW-3 | 2 | S13 | B | 2027-02-02 (52.45) | 2027-02-10 (58.95) | 2027-02-10 | needs EXT-1 before RC |
| INV-9 | SW-6 | 2 | S13 | D | 2027-02-03 (53.10) | 2027-02-10 (58.30) | 2027-02-10 | needs EXT-1 before RC |
| BILL-17 | SW-7 | 2 | S13 | E | 2027-02-03 (53.75) | 2027-02-08 (56.35) | 2027-02-08 | capacity: simulated finish 2027-01-21 is after the 2026-12-29 freeze |
| BILL-16 | SW-7 | 2 | S13 | C | 2027-02-05 (55.70) | 2027-02-08 (57.00) | 2027-02-08 | capacity: simulated finish 2027-01-21 is after the 2026-12-29 freeze |
| BILL-19 | SW-7 | 2 | S13 | F | 2027-02-05 (55.70) | 2027-02-08 (57.00) | 2027-02-08 | capacity: simulated finish 2027-01-22 is after the 2026-12-29 freeze |
| BILL-31 | SW-7 | 2 | S13 | E | 2027-02-08 (56.35) | 2027-02-12 (60.25) | 2027-02-12 | capacity: simulated finish 2027-01-27 is after the 2026-12-29 freeze |
| TM-08 | SW-8 | 2 | S14 | F | 2027-02-09 (57.00) | 2027-02-16 (62.20) | 2027-02-16 | depends on tier-2 TM-06A |
| NOT-4 | SW-6 | 2 | S14 | C | 2027-02-09 (57.00) | 2027-02-15 (61.55) | 2027-02-15 | depends on tier-2 NOT-3 |
| TM-06B | SW-8 | 2 | S14 | A | 2027-02-10 (58.30) | 2027-02-17 (63.50) | 2027-02-17 | depends on tier-2 TM-06A, TM-07 |
| TM-11A | SW-9 | 2 | S14 | D | 2027-02-10 (58.30) | 2027-02-18 (64.80) | 2027-02-18 | depends on tier-2 BILL-27A, PI-16 |
| BILL-22 | SW-7 | 2 | S14 | B | 2027-02-10 (58.95) | 2027-02-15 (61.55) | 2027-02-15 | capacity: simulated finish 2027-01-26 is after the 2026-12-29 freeze |
| BILL-25 | SW-7 | 2 | S14 | E | 2027-02-12 (60.25) | 2027-02-16 (62.85) | 2027-02-16 | depends on tier-2 BILL-14, BILL-15, BILL-16, BILL-19 |
| BILL-18 | SW-7 | 2 | S14 | C | 2027-02-15 (61.55) | 2027-02-16 (62.85) | 2027-02-16 | depends on tier-2 BILL-17 |
| NOT-2 | SW-6 | 2 | S14 | B | 2027-02-15 (61.55) | 2027-02-18 (64.15) | 2027-02-18 | capacity: simulated finish 2027-01-27 is after the 2026-12-29 freeze |
| BILL-20 | SW-7 | 2 | S14 | F | 2027-02-16 (62.20) | 2027-02-17 (63.50) | 2027-02-17 | capacity: simulated finish 2027-01-27 is after the 2026-12-29 freeze |
| BILL-21 | SW-7 | 2 | S14 | C | 2027-02-16 (62.85) | 2027-02-18 (64.15) | 2027-02-18 | capacity: simulated finish 2027-01-28 is after the 2026-12-29 freeze |
| BILL-24 | SW-7 | 2 | S14 | E | 2027-02-16 (62.85) | 2027-02-18 (64.15) | 2027-02-18 | capacity: simulated finish 2027-01-28 is after the 2026-12-29 freeze |
| BILL-13 | SW-7 | 2 | S14 | A | 2027-02-17 (63.50) | 2027-02-18 (64.80) | 2027-02-18 | capacity: simulated finish 2027-01-28 is after the 2026-12-29 freeze |
| BILL-26 | SW-7 | 2 | S14 | F | 2027-02-17 (63.50) | 2027-02-18 (64.80) | 2027-02-18 | capacity: simulated finish 2027-01-29 is after the 2026-12-29 freeze |
| BILL-28 | SW-7 | 2 | S15 | E | 2027-02-18 (64.15) | 2027-02-25 (69.35) | 2027-02-25 | needs EXT-1 before RC |
| NOT-5 | SW-6 | 2 | S14 | B | 2027-02-18 (64.15) | 2027-02-19 (65.45) | 2027-02-19 | depends on tier-2 NOT-3 |
| LG-14 | SW-4 | 2 | S15 | C | 2027-02-18 (64.15) | 2027-02-25 (69.35) | 2027-02-25 | needs HG-1 before RC |
| PI-17 | SW-2 | 2 | S15 | F | 2027-02-18 (64.80) | 2027-02-22 (66.10) | 2027-02-22 | needs EXT-1 before RC |
| BILL-27B | SW-7 | 2 | S15 | A | 2027-02-18 (64.80) | 2027-02-25 (69.35) | 2027-02-25 | depends on tier-2 BILL-27A, PI-16 |
| TM-15 | SW-10 | 2 | S16 | D | 2027-02-18 (64.80) | 2027-03-02 (72.60) | 2027-03-02 | cutover tier by D-046/D-075 (07 card says tier 2); needs HG-7 before RC |
| NOT-6 | SW-6 | 2 | S15 | B | 2027-02-19 (65.45) | 2027-02-25 (69.35) | 2027-02-25 | depends on tier-2 INV-9 |
| CUST-15 | SW-5 | 2 | S16 | F | 2027-02-22 (66.10) | 2027-03-02 (72.60) | 2027-03-02 | needs EXT-1 before RC |
| TM-10 | SW-3 | 2 | S16 | C | 2027-02-25 (69.35) | 2027-03-04 (74.55) | 2027-03-04 | needs EXT-3 before RC |
| LG-10 | SW-4 | 2 | S16 | E | 2027-02-25 (69.35) | 2027-03-04 (74.55) | 2027-03-04 | depends on tier-2 PI-16 |
| TM-12 | SW-9 | 2 | S16 | A | 2027-02-25 (69.35) | 2027-03-05 (75.85) | 2027-03-05 | needs EXT-4 before RC |
| TM-14 | SW-9 | 2 | S16 | B | 2027-02-25 (69.35) | 2027-03-05 (75.85) | 2027-03-05 | needs EXT-5, HG-6 before RC |
| LG-13 | SW-4 | 2 | S17 | D | 2027-03-02 (72.60) | 2027-03-09 (77.80) | 2027-03-09 | needs EXT-1 before RC |
| TM-13 | SW-9 | 2 | S17 | F | 2027-03-02 (72.60) | 2027-03-09 (77.80) | 2027-03-09 | needs HG-5 before RC |
| CUST-16 | SW-5 | 2 | S17 | E | 2027-03-04 (74.55) | 2027-03-10 (78.45) | 2027-03-10 | depends on tier-2 CUST-7, CUST-11 |
| TM-11B | SW-9 | 2 | S17 | C | 2027-03-04 (74.55) | 2027-03-11 (79.75) | 2027-03-11 | depends on tier-2 BILL-27B, INV-9, LG-14, NOT-6, PI-16, PI-17, TM-05, TM-07, TM-08, TM-11A |
| TM-02 | SW-3 | 2 | S17 | B | 2027-03-05 (75.85) | 2027-03-10 (78.45) | 2027-03-10 | capacity: simulated finish 2027-02-01 is after the 2026-12-29 freeze |
| BILL-29 | SW-7 | 2 | S17 | A | 2027-03-05 (75.85) | 2027-03-11 (79.75) | 2027-03-11 | needs HG-3 before RC |
| PI-18 | SW-2 | 2 | S17 | F | 2027-03-09 (77.80) | 2027-03-11 (79.10) | 2027-03-11 | capacity: simulated finish 2027-02-01 is after the 2026-12-29 freeze |
| BILL-30 | SW-7 | 2 | S17 | D | 2027-03-09 (77.80) | 2027-03-11 (79.75) | 2027-03-11 | capacity: simulated finish 2027-02-01 is after the 2026-12-29 freeze |
| PI-08 | SW-2 | 2 | S17 | B | 2027-03-10 (78.45) | 2027-03-11 (79.75) | 2027-03-11 | capacity: simulated finish 2027-02-01 is after the 2026-12-29 freeze |
| CUST-19 | SW-5 | 2 | S17 | E | 2027-03-10 (78.45) | 2027-03-11 (79.10) | 2027-03-11 | capacity: simulated finish 2027-02-01 is after the 2026-12-29 freeze |
| CUST-18 | SW-5 | 2 | S17 | E | 2027-03-11 (79.10) | 2027-03-11 (79.75) | 2027-03-11 | depends on tier-2 CUST-10A, CUST-12 |
<!-- /GENERATED:schedule -->

## 3. Sprints S1..S7 (tier 1; a task is listed in the sprint in which it finishes)

<!-- GENERATED:sprints -->
| Sprint | Window | Tasks finishing | Task ids by stream | Stream utilisation (tier 1) |
|---|---|---|---|---|
| S1 | 2026-11-16..2026-11-22 (4 wd) | 8 | A: T0-SPIKE-A T0-SPIKE-B; B: T0-SPIKE-C; C: T0-SPIKE-D; D: T0-SPIKE-E; E: -; F: V1-01 V1-02 V1-03 | A 100%, B 49%, C 49%, D 33%, E 51%, F 100% |
| S2 | 2026-11-23..2026-11-29 (5 wd) | 11 | A: PI-01 PI-02; B: BILL-03; C: BILL-05; D: PI-03; E: BILL-02; F: V1-04 V1-05 V1-06 V1-07 V1-08 | A 100%, B 89%, C 63%, D 63%, E 74%, F 100% |
| S3 | 2026-11-30..2026-12-06 (5 wd) | 11 | A: PI-04 PI-05; B: BILL-04 PI-09; C: LG-1 CUST-1; D: INV-1 TF-4; E: TF-1; F: BILL-01 PI-06 | A 100%, B 100%, C 100%, D 100%, E 100%, F 100% |
| S4 | 2026-12-07..2026-12-13 (5 wd) | 10 | A: PI-07 CUST-3; B: CUST-2; C: TM-00 CUST-5; D: BILL-06 INV-2; E: TF-2 LG-2; F: TM-01 | A 100%, B 100%, C 100%, D 100%, E 100%, F 100% |
| S5 | 2026-12-14..2026-12-20 (5 wd) | 6 | A: CUST-4; B: INV-3; C: BILL-07; D: -; E: PI-10 PI-11; F: NOT-1 | A 100%, B 100%, C 100%, D 100%, E 100%, F 100% |
| S6 | 2026-12-21..2026-12-27 (3 wd) | 5 | A: -; B: INV-4; C: BILL-08; D: LG-3; E: PI-12; F: PI-15 | A 100%, B 100%, C 100%, D 100%, E 100%, F 100% |
| S7 | 2026-12-28..2026-12-31 (4 wd) | 12 | A: CUST-6 PI-13 REL-02 REL-03 REL-04; B: LG-7 REL-01; C: PI-14 PI-19; D: BILL-12; E: BILL-11; F: BILL-23 | A 90%, B 40%, C 40%, D 40%, E 40%, F 40% |
<!-- /GENERATED:sprints -->

Exit criteria are the acceptance commands of the cards (specs 01-05, 07) and of the V1/REL briefs; the lines below are
the sprint-level gate a reviewer runs on `main` at the end of the sprint. Every sprint additionally requires
`bash contracts/compile.sh` exit 0, `bash tools/validate-schema.sh` printing `SCHEMA VALIDATION: PASS`,
`node tools/check-diff-decisions.js` exit 0 and `node tools/lint-briefs.js` printing `BRIEF LINT: PASS` for the briefs of
the next sprint.

### S1 (2026-11-16..22)
- Goal: prove the Spring Boot 4 stack with spikes T0-SPIKE-A..E and contain the v1 credential and schema-sync exposure
  (V1-01..V1-03).
- Tasks: T0-SPIKE-A, T0-SPIKE-B, T0-SPIKE-C, T0-SPIKE-D, T0-SPIKE-E; V1-01, V1-02, V1-03. Streams: A (spikes A, B),
  B (spike C), C (spike D), D (spike E), E (starts BILL-02), F (v1).
- Exit criteria: `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=A` (and `-Dspike=B`, `C`, `D`, `E`) exit 0;
  `./gradlew build` exit 0; `./gradlew test --tests '*ModularityTests' --tests '*AllowedEdgesTest' --tests '*ModularityNegativeTest'`
  exit 0; `./gradlew integrationTest --tests '*SpikeIT'` exit 0; `./gradlew pitest` exit 0 on the spike sample class;
  `docs/boot4-spike.md` committed. In `$V1_REPO`: `node scripts/check-no-env.js` exit 0,
  `grep -rn "synchronize: true" src` prints nothing (exit 1), `npx jest src/libs/common/src/db/typeorm-options.spec.ts`
  exit 0 and `test -f docs/runbooks/mysql-slow-query-log.md`; HG-8 rotation ticket opened by the ops lead.
- Demo: spike report (pass/fail per criterion S0-1..S0-21), Modulith negative test failing as designed; v1 repository
  without tracked `.env` files and the slow-query log line for a forced 2 s query.

### S2 (2026-11-23..29)
- Goal: repository skeleton with CI, platform migrations and shared kernel, billing calculator foundations, and the
  rest of the v1 hardening (V1-04..V1-08).
- Tasks: PI-01, PI-02, PI-03, BILL-02, BILL-03, BILL-05; V1-04, V1-05, V1-06, V1-07, V1-08. Streams: A (PI-01, PI-02),
  B (BILL-03), C (BILL-05), D (PI-03), E (BILL-02), F (v1).
- Exit criteria: `./gradlew build` and `./gradlew integrationTest --tests '*ContextStartsIT' --tests '*DatabaseBaselineIT' --tests '*PermissionSyncTest'`
  exit 0; `bash tools/ci/check-schema.sh` exit 0; `./gradlew test --tests '*CiWorkflowTest' --tests '*ModuleCatalogTest' --tests '*ErrorCodeTest' --tests '*QuirkFlagsDefaultTest' --tests '*LedgerRemarksTest' --tests '*PostingKeysTest' --tests '*PeriodResolverTest' --tests '*LegacyEndDateTest' --tests '*InstallmentSelectorTest'`
  exit 0; `./gradlew test --tests '*ArchitectureTests.calcIsPure'` exit 0. In `$V1_REPO`:
  `npx jest --config test/jest-e2e.json ledger-trigger`, `npx jest --config test/jest-e2e.json ledger-saveall`,
  `npx jest --config test/jest-e2e.json bill-create`, `npx jest src/ledger-service/src/bill/bill-producer/bill-consumer.spec.ts`
  and `npx jest src/http-config.spec.ts` exit 0.
- Demo: CI pipeline green on a pull request; 20 parallel writers in v1 produce unique contiguous transaction ids and the
  correct running balance.

### S3 (2026-11-30..12-06)
- Goal: tenancy, security, outbox and identity persistence in the platform; platform and inventory fakes; ledger,
  customers, billing and inventory schemas; bill calculator rules.
- Tasks: PI-04, PI-05, PI-06, PI-09, TF-1, TF-4, LG-1, CUST-1, BILL-01, BILL-04, INV-1. Streams: A (PI-04, PI-05),
  B (BILL-04, PI-09), C (LG-1, CUST-1), D (INV-1, TF-4), E (TF-1), F (BILL-01, PI-06).
- Exit criteria: `./gradlew integrationTest --tests '*RlsIT' --tests '*RunAsIT' --tests '*SecurityIT' --tests '*OutboxIT' --tests '*EntityMappingIT' --tests '*LedgerSchemaIT' --tests '*SchemaIT' --tests '*RlsCoverageIT' --tests '*BillingFlywayIT' --tests '*BillingRlsIT' --tests '*InventoryRlsIT' --tests '*DocumentSequenceIT' --tests '*AbstractIntegrationTestSmokeIT'`
  exit 0; `./gradlew test --tests '*FakeConformanceTest' --tests '*MutableBusinessClockTest' --tests '*FakeContractsAutoConfigurationTest' --tests '*InventoryFakesTest' --tests '*PenaltyRulesTest' --tests '*DocumentSequenceFormatTest' --tests '*ArchitectureTests'`
  exit 0; `bash tools/ci/check-schema.sh` exit 0.
- Demo: a request for a foreign `{orgId}` answers 403 `FORBIDDEN_ORG`, another tenant's id answers 404; a committed
  event lands in `outbox.event` and a rolled-back one does not; penalty oracles E2-E4 computed by `PenaltyRules`.

### S4 (2026-12-07..13)
- Goal: idempotency, ledger account registry and ledger fakes, customers fakes, id stores and tariffs, bill-run
  planner, products, and the shared test infrastructure (TM-00, TM-01).
- Tasks: PI-07, LG-2, TF-2, CUST-2, CUST-3, CUST-5, BILL-06, INV-2, TM-00, TM-01. Streams: A (PI-07, CUST-3),
  B (CUST-2), C (TM-00, CUST-5), D (BILL-06, INV-2), E (TF-2, LG-2), F (TM-01).
- Exit criteria: `./gradlew integrationTest --tests '*IdempotencyIT' --tests '*AuditIT' --tests '*AccountRegistryServiceIT' --tests '*CodeAllocatorConcurrencyIT' --tests '*IdStoreControllerIT' --tests '*TariffServiceIT' --tests '*TariffQueryCountIT' --tests '*ProductApiIT' --tests '*InventoryApiIT' --tests '*AppRoleSecurityIT'`
  exit 0; `./gradlew test --tests '*FakeConformanceTest' --tests '*FakePostingApiTest' --tests '*CustomersFakesTest' --tests '*FixedAccountCatalogTest' --tests '*ChartSeederTest' --tests '*LegacyCodeFormatterTest' --tests '*TariffCalculatorTest' --tests '*BillCalculatorTest' --tests '*BillCalculatorPropertiesTest' --tests '*IdempotencyCoverageTest'`
  exit 0; `./gradlew jacocoTestCoverageVerification` exit 0 for `billing.calc` (90 % line / 85 % branch);
  `bash tools/validate-mapping.sh` prints `MAPPING VALIDATION: PASS` and `bash tools/test/mapping-negative.sh` exit 0;
  `./gradlew tasks --all` lists `contractTest goldenMasterTest securityTest resilienceTest perfTest` and
  `bash tools/test/check-perf-baseline-test.sh` exit 0.
- Demo: a replayed `Idempotency-Key` returns the stored response; a bill computed from oracle fixtures E1/E7/E8 equal to
  v1 to the cent; a broken mapping CSV fails `mapping-validate`.

### S5 (2026-12-14..20)
- Goal: organisation management and roles, customers with NIC and files, the bill-run pipeline, the stock engine and
  the notifications skeleton.
- Tasks: PI-10, PI-11, CUST-4, BILL-07, INV-3, NOT-1. Streams: A (CUST-4), B (INV-3), C (BILL-07), E (PI-10, PI-11),
  F (NOT-1); D finishes LG-3 in S6.
- Exit criteria: `./gradlew integrationTest --tests '*OrgIT' --tests '*TenantAccessIT' --tests '*IdentityApiIT' --tests '*RoleIT' --tests '*PrincipalIT' --tests '*CustomerServiceIT' --tests '*CustomerControllerIT' --tests '*BillRunControllerIT' --tests '*PlanIdempotencyIT' --tests '*StockEngineIT' --tests '*StockConcurrencyIT' --tests '*StockReconciliationIT' --tests '*NotificationsRlsIT' --tests '*SmsSettingsIT'`
  exit 0; `./gradlew test --tests '*NicConverterTest' --tests '*RunPlannerTest' --tests '*StockEnginePropertyTest'` exit 0;
  `./gradlew e2eTest --tests '*IdentityE2E*'` exit 0.
- Demo: an organisation created with its `OrgCreated` outbox row; a role permission change visible on the next
  request; a bill run planned twice with one run id inserts nothing the second time.

### S6 (2026-12-21..27, 3 working days)
- Goal: users and geography, the ledger posting core, the Spring Batch bill run and GRN (3 working days: Dec 24-25 are
  holidays).
- Tasks: PI-12, PI-15, LG-3, BILL-08, INV-4. Streams: B (INV-4), C (BILL-08), D (LG-3), E (PI-12), F (PI-15); A starts
  CUST-6.
- Exit criteria: `./gradlew integrationTest --tests '*UserIT' --tests '*IdpIT' --tests '*GeographyIT' --tests '*ComplaintIT' --tests '*IdentityApiIT' --tests '*PostingServiceIT' --tests '*LedgerConcurrencyIT' --tests '*BillRunJobIT' --tests '*IdempotentRerunIT' --tests '*NPlusOneGuardIT' --tests '*BillRunOutboxIT' --tests '*GrnIT' --tests '*PurchaseOrderIT' --tests '*OpeningStockIT'`
  exit 0; `./gradlew test --tests '*PostingServiceTest' --tests '*PayloadHasherTest' --tests '*PeriodRuleTest' --tests '*BalanceMathTest' --tests '*BillChunkProcessorTest' --tests '*LedgerArchitectureTest'`
  exit 0; `./gradlew e2eTest --tests '*UserE2E' --tests '*GeographyE2E'` exit 0.
- Demo: a balanced entry posted through `PostingApi` with its outbox row; a bill-run job over generated connections
  against fakes with at most 30 statements per chunk; a GRN producing exactly one posting command.

### S7 (2026-12-28..31, 4 working days)
- Goal: login, bill-print configuration, connections, meter-reading entry, connection receipts and bill print; cut the
  release candidate, verify every gate and take the go/no-go decision (REL-01..REL-04).
- Tasks: PI-13, PI-14, PI-19, LG-7, CUST-6, BILL-11, BILL-12, BILL-23, REL-01 (by the freeze 2026-12-29); REL-02,
  REL-03, REL-04 (2026-12-30..31). Streams: A (CUST-6, PI-13, then release), B (LG-7, REL-01), C (PI-14, PI-19),
  D (BILL-12), E (BILL-11), F (BILL-23).
- Exit criteria: `./gradlew integrationTest --tests '*AuthIT' --tests '*BillPrintIT' --tests '*ReferenceSequenceIT' --tests '*AgentBookIT' --tests '*ConnectionAuditIT' --tests '*ConnectionPageBillableIT' --tests '*GeographyGuardIT' --tests '*ConnectionServiceIT' --tests '*ReadingUseCasesIT' --tests '*ConcurrentReceiptsIT' --tests '*ReceiptReversalIT' --tests '*BillingReadsApiIT'`
  exit 0; `./gradlew test --tests '*AesGcmSecretCipherTest' --tests '*ReferenceSequenceTest' --tests '*BillPrintServiceTest' --tests '*IdempotencyCoverageTest'`
  exit 0; `./gradlew e2eTest --tests '*AuthE2E' --tests '*BillPrintE2E'` exit 0; `bash scripts/rc-verify-test.sh`
  exit 0 (REL-01). Release: `bash scripts/rc-verify.sh` on tag `v2.0.0-rc1` prints `RC VERIFY: PASS` (REL-03);
  `docs/release/rc1-verification.md` lists every gate with exit code 0; `docs/signoff/HG-9.md` holds the HG-9 line
  (REL-04). The E2E items of BILL-12/BILL-23 are acceptance of BILL-27A/B (R3-001), not of this sprint.
- Demo: a reading entered, a connection receipt posted and reversed (second reversal answers 400 `REVERSED_ALREADY`),
  a bill printed from stored data equal to the golden print sample; then the go/no-go meeting itself: RC verification
  report, tier-1 scope list, open decisions, risks, tier-2 plan.

## 4. Critical path and slack

<!-- GENERATED:critical -->
Full scope (precedence only, unlimited streams, ideal days): T0-SPIKE-A > T0-SPIKE-B > PI-01 > PI-02 > PI-04 > PI-05 > PI-07 > CUST-3 > CUST-4 > CUST-6 > CUST-10A > CUST-10B > CUST-11 > CUST-13 > CUST-17 > INV-9 > NOT-6 > TM-11B = 47 ideal days = 61.10 working days at 1.3, against 31 working days to 2026-12-31. The full scope cannot reach the RC even with unlimited streams.

Tier-1 resource-constrained critical chain (each task starts when its predecessor - a prerequisite or the previous task on the same stream - ends): T0-SPIKE-A > T0-SPIKE-B > PI-01 > PI-02 > PI-04 > PI-05 > PI-07 > CUST-5 > BILL-07 > BILL-08 > PI-14 > PI-19; ends 2026-12-29, 0.40 working days before the freeze.

Slack of tier-1 csv tasks = latest finish allowed by the freeze and the tier-1 dependants (precedence only) minus simulated finish, in working days:

| Slack band | Tasks |
|---|---|
| 0 to < 1 wd | PI-13 (0.40), PI-19 (0.40), BILL-11 (0.40), BILL-12 (0.40), BILL-23 (0.40), REL-01 (0.40) |
| 1 to < 3 wd | PI-14 (1.05), PI-01 (1.70), PI-02 (1.70), PI-03 (1.70), PI-04 (1.70), PI-05 (1.70), PI-07 (1.70), PI-10 (1.70), PI-11 (1.70), PI-12 (1.70), T0-SPIKE-A (1.70), T0-SPIKE-B (1.70), TF-1 (1.70), LG-2 (1.70), LG-3 (1.70), LG-7 (1.70), TF-2 (1.70), CUST-3 (1.70), CUST-4 (1.70), CUST-6 (1.70), BILL-07 (2.35), BILL-08 (2.35) |
| 3 to < 6 wd | CUST-1 (3.00), T0-SPIKE-C (3.65), T0-SPIKE-D (3.65), PI-15 (4.30), CUST-5 (4.30), INV-3 (4.30), INV-4 (4.30), LG-1 (4.95), CUST-2 (5.60), INV-2 (5.60) |
| 6 to < max wd | PI-06 (6.25), NOT-1 (6.90), PI-09 (8.20), BILL-06 (8.20), INV-1 (8.20), BILL-01 (10.15), TM-01 (10.15), TF-4 (10.80), BILL-02 (11.45), BILL-03 (11.45), BILL-04 (11.45), TM-00 (12.75), BILL-05 (14.05), T0-SPIKE-E (16.00) |
<!-- /GENERATED:critical -->

Reading: the full scope is bounded by the chain T0-SPIKE-A ... TM-11B (47 ideal days), so 2026-12-31 can never hold
all of v2.0. Tier 1 ends 0.4 working days before the freeze: a slip of one working day on the critical chain moves the
last task past the freeze. The cut order when that happens is the reverse of the fill-up order: first the S7 tasks outside
the value slice, lowest priority (shortest tail in `specs/plan.js`) first: PI-19, then PI-13 and PI-14, LG-7, CUST-6;
then the value slice in reverse (BILL-23, BILL-12, BILL-11). No S7 task depends on another S7 task, so each can be cut
alone. REL-01 and TM-00 are never cut. A cut task goes to tier 2 by re-running `node specs/plan.js --write` with it listed in `HARD_T2`.

### 4.1 What the RC is and is not (D-098)

Fill-up order puts the billing value slice first (`FIRST` in `specs/plan.js`): readings entry BILL-11, connection receipts
BILL-12 and bill print/read APIs BILL-23 are re-admitted before pure critical-path fillers. The RC on 2026-12-31 is
"every tier-1 task merged, its own unit and integration tests green, all repository gates green (REL-02)". It is NOT yet a
fully wired end-to-end system: these tier-1 tasks are built and tested against fakes of tier-2 work (computed from the
`undeclared` and `FAKE_MAP` tables of `specs/task-dag.js`):

| Tier-1 task | Uses the fake of (tier 2) | Effect in the RC | First post-RC task to close it |
|---|---|---|---|
| BILL-08 bill run | LG-5 `BalanceQuery`, INV-7 `InvoiceBillingApi` | a real bill run reads balances and invoice installments through code that is not merged yet | LG-5, INV-7 |
| BILL-12 connection receipts | LG-5 `BalanceQuery`, PI-20 account masters; receipt reversal needs LG-4 `reverse` | receipts and their reversal work in tests, not against the real ledger reversal and cash accounts | LG-5, PI-20, LG-4 |

End-to-end scenarios (BILL-27A/27B, TM-11A/11B) are tier 2 for the same reason. Closing the table above is the first
work after the RC; until then the RC is a release candidate of modules, not of the running system (decision D-038 owner
decides whether to accept this or trade other tier-1 tasks for LG-5, LG-4, INV-7, PI-20).

## 5. Risks and mitigations

| Id | Risk | Effect | Mitigation | Owner |
|---|---|---|---|---|
| R1 | A Boot 4 / Modulith 2 / Batch 6 / Hibernate 7 spike criterion fails (06 s9, D-080) | every v2 task after the spikes slips | spikes run first in parallel on 4 streams; a failed criterion is a STOP-AND-ASK for the tech lead within 1 working day (pin a patch version or fall back per D-008); the schedule is re-run the same day | tech lead |
| R2 | Zero slack: tier 1 ends 2026-12-29 at factor 1.3 | RC scope shrinks in S7 | daily burn-up against `jira/plan.csv`; cut order of section 4; at a measured factor above 1.4 at the end of S3, re-run the plan with the measured factor and cut early | tech lead |
| R3 | 2 reviewers for 6 streams (about 3-4 pull requests per working day) | review queue grows, factor rises | review SLA 1 working day; each brief subtask is one pull request (0.5-2 d); merge rights for the spike and fake tasks on green CI plus one review; reviewer rota published in S1 | tech lead |
| R4 | E2E items in BILL-10/12/13/17/18/22/23 cannot pass with fakes only (R3-001) | BILL-12 and BILL-23 (tier 1) never close | CLOSED 2026-11-17: the E2E items are acceptance of BILL-27A/B; BILL-12 and BILL-23 briefs say so | tech lead |
| R5 | Three rules for module-internal port fakes (R3-003) | TM-01 (tier 1) contradicts 01/05 | CLOSED 2026-11-17: 06 s10 states ONE rule (R3-003: fakes in `testFixtures`, accepted through `MODULE_INTERNAL_FAKES`), equal to 07 s1.3; TM-01 brief updated | tech lead |
| R6 | The RC is verified against contract fakes; no end-to-end bill run on real modules (BILL-27A, TM-11A are tier 2) | stakeholders expect a usable v2 in January | decision D-038 states the RC is a component release; demos show module behaviour, not v1 replacement; tier-2 target communicated with the RC | product owner |
| R7 | The deterministic priority puts INV-1..INV-4, INV-6 and NOT-1 (19 ideal days) in tier 1 while LG-5 and CUST-7 (9 ideal days) are tier 2 | inventory partially done, ledger balances missing in the RC | the tech lead may swap: move the INV/NOT tasks to `HARD_T2` and re-run; the simulation then shows whether LG-5, CUST-7 and their dependants fit (decision D-038) | tech lead + product owner |
| R8 | EXT-1..EXT-6 not provided by 2027-01-04 | golden master, migration, performance, resilience and cutover slip one for one | owner roles named in section 6; dates are the first-task starts of the tier-2 projection; ops lead confirms in S2 | ops lead, finance lead |
| R9 | Production v1 incident during the v2 build (duplicate transaction ids, columns dropped by `synchronize`, leaked credentials) | data repair, credibility | V1-01..V1-08 in S1-S2 with HG-8 rotation; each v1 change is deployed alone with the rollback step of its brief; ops watches the slow-query log after each deploy | ops lead |
| R10 | Reviewer availability 2026-12-21..31 (holiday season) | S6/S7 reviews stall, REL-03 fixes unreviewed | reviewer rota fixed by 2026-12-11; S6 has only 3 working days in the schedule; REL-03 fixes need the tech lead's review only | tech lead |
| R11 | A DEFAULT-NEEDS-HUMAN decision is overruled after its answer-by date | rework of merged tasks | section 7 answer-by dates; after the date the default is binding for tier 1 and an overrule becomes a tier-2 task | tech lead |
| R12 | Low-priority fill-up tasks (TM-00, REL-01, PI-19, BILL-16, BILL-19) start late in December | CI mapping checks only in S7 | stream F may pull TM-00 forward into any idle half-day without delaying a critical task (it has no tier-1 dependant except REL-01) | tech lead |

## 6. External inputs and human gates

External inputs (D-092, D-097): an input exists when its owner role commits `docs/inputs/EXT-n.md` (what, where, date).
None is needed for tier 1. The latest date needed is the start of the first dependent task in the tier-2 projection.

<!-- GENERATED:ext -->
| Input | What | Owner role | Tasks | First task start (latest date needed) |
|---|---|---|---|---|
| EXT-1 | anonymised v1 MySQL snapshot | ops lead | TM-03, TM-04, TM-05, TM-09, LG-13, CUST-15, BILL-28, INV-9, PI-17 | 2027-01-04 (TM-03) |
| EXT-2 | runnable v1 sandbox with libfaketime | ops lead | TM-04, TM-05 | 2027-01-11 (TM-04) |
| EXT-3 | recorded v1 HTTP traffic | ops lead | TM-10 | 2027-02-25 (TM-10) |
| EXT-4 | v1 performance baseline on dataset M | ops lead | TM-12 | 2027-02-25 (TM-12) |
| EXT-5 | staging environment | ops lead | TM-14 | 2027-02-25 (TM-14) |
| EXT-6 | finance sign-off of GM-S03, GM-S04, GM-S05, GM-S12, GM-S18, GM-S31, GM-S36 | finance lead | TM-05 | 2027-01-19 (TM-05) |
<!-- /GENERATED:ext -->

Human gates (D-083; HG-1..HG-7 from `06-resolutions.md` G.3; HG-8 and HG-9 are new in this plan and need a decision
entry, PLAN-2). A gate is passed when `docs/signoff/HG-n.md` exists with the approver role and an ISO date.

<!-- GENERATED:hg -->
| Gate | Task | Approver role | What is approved | Needed by (task finish) | Tier |
|---|---|---|---|---|---|
| HG-1 | LG-14 | tech lead | first ledger perf baseline is representative | 2027-02-25 | 2 |
| HG-2 | PI-16 | tech lead | every spec-01 verification finding closed or deferred | 2027-01-27 | 2 |
| HG-3 | BILL-29 | tech lead and finance lead | spec-04 STOP-AND-ASK rows answered; billing perf baseline | 2027-03-11 | 2 |
| HG-4 | TM-05 | finance lead | sign-off of seven GM scenarios (EXT-6) | 2027-02-01 | 2 |
| HG-5 | TM-13 | tech lead | accepted security risks of the release | 2027-03-09 | 2 |
| HG-6 | TM-14 | ops lead | restore drill executed in staging (EXT-5) | 2027-03-05 | 2 |
| HG-7 | TM-15 | product owner and tech lead | cutover go/no-go checklist of 07 s5.4 | 2027-03-02 | 2 |
| HG-8 | V1-01 | ops lead | production and dev credentials found in git are rotated (new, this plan) | 2026-11-17 | 1 |
| HG-9 | REL-04 | product owner and tech lead | RC go/no-go decision (new, this plan) | 2026-12-31 | 1 |
<!-- /GENERATED:hg -->

## 7. Decisions needed

Every DEFAULT-NEEDS-HUMAN decision of `00-DECISIONS.md` (D-004 rows 16-18, D-005, D-014, D-020, D-026, D-028, D-031,
D-032, D-035, D-038, D-040, D-043, D-044, D-046, D-047, D-048, D-053, D-065, D-074, D-075, D-078 a-d, D-080, D-081,
D-082, D-083 gates, D-086, D-087, D-088 b, D-089, D-090, D-092, D-097 item 3) plus the two plan decisions. Decisions
with the same question are one row. Answer by = start date of the first affected task in the simulation; until then the
default is in force, after it the default is binding for tier 1 (R11).

<!-- GENERATED:decisions -->
| Decision | Question | Default in force | Owner role | Tasks affected | Answer by (first task start) | Sprint |
|---|---|---|---|---|---|---|
| D-038 | Accept this tier split, the RC scope and the calendar? | this plan | tech lead + product owner | T0-SPIKE-A | 2026-11-17 | S1 |
| D-080 | Accept five spike tasks (6.5 d) as the Boot 4 gate? | five spikes | tech lead | T0-SPIKE-A | 2026-11-17 | S1 |
| D-086 | v1 repository at $V1_REPO, default ../softwater-backend? | sibling folder | tech lead | V1-01, T0-SPIKE-A | 2026-11-17 | S1 |
| PLAN-1 (this plan) | Capacity: 6 streams, 2 reviewers, factor 1.3, holidays 12-24/25 and 2027-01-01, freeze 12-29? | as in section 1 | tech lead | T0-SPIKE-A | 2026-11-17 | S1 |
| PLAN-2 (this plan) | Register gates HG-8 (v1 credential rotation) and HG-9 (RC go/no-go)? | register both | tech lead | V1-01, REL-04 | 2026-11-17 | S1 |
| D-028 | Is rate limiting provided by the gateway (no Redis, no app rate limiting in v2.0)? | no Redis; gateway concern | ops/security lead | PI-01, TM-13 | 2026-11-20 | S1 |
| D-014 | Does the front end accept money as JSON strings with 2 decimals? | strings out; string or number in | front-end owner | PI-03 | 2026-11-24 | S2 |
| D-044 | Penalty type NONE stores 0.00? | 0.00 (GM-S31 decides later) | finance lead | BILL-04 | 2026-11-26 | S2 |
| D-040 | Grant each new permission to every v1 role that reaches the screen today? | grant per 07 s3.4 row 2 | product owner + customer admins | PI-09, PI-20, BILL-24, PI-17 | 2026-11-30 | S3 |
| D-020, D-082 | Can the front end send Idempotency-Key on every POST/PUT/PATCH/DELETE? | required; 400 VALIDATION_ERROR when missing | front-end owner | PI-07 | 2026-12-04 | S3 |
| D-004 rows 16-18, D-005, D-048 | Account masters in identity, ledger registry fed by billing, opening-balance posting by billing? | as decided (identity masters, billing listeners) | finance lead | LG-2, PI-20, BILL-22, BILL-26 | 2026-12-07 | S4 |
| D-032 | No tariff versioning in v2.0? | no versions; edits in place | product owner | CUST-5 | 2026-12-07 | S4 |
| D-081 | Ledger and billing data access is JdbcClient with plain SQL? | JdbcClient / NamedParameterJdbcTemplate | tech lead | LG-2, LG-3, BILL-07 | 2026-12-07 | S4 |
| D-035 | Firebase Storage adapter with signed-URL TTL PT15M? | Firebase, PT15M | ops lead | CUST-4, PI-18 | 2026-12-10 | S4 |
| D-026 | Keep the unbalanced-pairs switch (REJECT default, ACCEPT_AND_LOG for replay/migration) until the audit is clean? | REJECT; ACCEPT_AND_LOG in replay and migration | finance lead + tech lead | LG-3, LG-12 | 2026-12-11 | S4 |
| DEV-B19, DEV-B20 (D-098) | Front end accepts the reshaped v1 routes: paged GET /meters, keyset GET /connections/ids, one add-to-bill and one next-installments route instead of per-kind routes? | as registered in 00 s9 | front-end owner | CUST-6, CUST-7, CUST-11, BILL-23 | 2026-12-16 | S5 |
| D-098 (contactDetails) | ConnectionQuery.contactDetails throws UnsupportedOperationException until CUST-19 merges? | yes; callers are tier 2 and use the CUST-2 test double | tech lead | CUST-6 | 2026-12-16 | S5 |
| D-087 | Second reversal of a receipt answers 400 REVERSED_ALREADY? | rejected (flag off) | finance lead | BILL-12 | 2026-12-21 | S6 |
| D-053 | Caps DEV-A09 20,000 rows, DEV-A10 200 items, DEV-A11 1,000 rows acceptable? | as registered | ops lead + front-end owner | BILL-11, BILL-21, BILL-25, PI-20 | 2026-12-23 | S6 |
| D-031 | Reading preview keeps v1 parity only? | v1 parity | product owner | CUST-7 | 2027-01-04 | S8 |
| D-092, D-097 (3) | Who provides EXT-1..EXT-6 and by when? | none; dependent tasks tier 2 | ops lead, finance lead | PI-17, TM-03, TM-04, TM-05, TM-09, TM-10, TM-12, TM-14, LG-13, CUST-15, BILL-28, INV-9 | 2027-01-04 | S8 |
| D-088 (b) | Concession approve keeps the v1 error-swallowing quirk? | quirk kept (flag true) | finance lead | CUST-10B | 2027-01-07 | S8 |
| D-090 | Concession re-approval answers 400 ALREADY_APPROVED? | 400 | finance lead | CUST-10B | 2027-01-07 | S8 |
| D-078 (a)-(d) | DEV-A12 20,000-row cap; DEV-B18 balances move; facade permissions; directory contact number fallback? | as registered | product owner + ops lead + front-end owner | BILL-31, CUST-13 | 2027-01-19 | S10 |
| D-083 | Approver roles of human gates HG-1..HG-7? | roles of the HG table | tech lead, finance lead, ops lead, product owner | PI-16, LG-14, BILL-29, TM-05, TM-13, TM-14, TM-15 | 2027-01-19 | S10 |
| D-065 | Complaint contact number = customer mobileNumber1? | mobileNumber1 | product owner | CUST-19, INV-8 | 2027-01-27 | S11 |
| D-074 | Migration reload mode may rewrite ledger rows of NOT_CUTOVER tenants? | accepted with six guards | tech lead + finance lead | TM-06B, TM-07 | 2027-02-01 | S12 |
| D-089 | Cash transfer from an account without lines answers 400 NOT_ENOUGH_CASH_TO_TRANSFER? | 400 | finance lead | BILL-16 | 2027-02-05 | S12 |
| D-046 | Shadow/test-only endpoints stay out of module scope; E06/E20/E24/E25 rewritten? | out of module scope | tech lead + ops lead | TM-11A, TM-15 | 2027-02-10 | S13 |
| D-047 | Reject a second unrecognized-receipt settlement with 409 CONFLICT? | 409 CONFLICT | finance lead | BILL-13 | 2027-02-17 | S14 |
| D-075 | Shadow sync, write filter, backsync and TM-15 owned by 08 and tier 2? | yes | tech lead | TM-15 | 2027-02-18 | S14 |
| D-043 | Bill-run SLO 50,000 bills <= 6 min; CI gate 10,000 <= 2 min? | hypotheses until EXT-4 | ops lead | BILL-29, TM-12 | 2027-02-25 | S15 |
| D-098 (A-CUS-17) | Which JMH Gradle plugin and version for TariffCalculatorBench? | none; STOP-AND-ASK in CUST-16 | tech lead | CUST-16 | 2027-03-04 | S16 |
<!-- /GENERATED:decisions -->

## 8. v1 stabilization stream (epic SW-1, tier 1, stream F, S1-S2)

Runs on the v1 repository `$V1_REPO` (D-086); production v1 stays the system of record until cutover (tier 2). Each
fact below was re-checked in v1 on 2026-11-17 before the task was defined.

| Task | Est. | Verified v1 fact | Protection delivered | Depends on |
|---|---|---|---|---|
| V1-01 | 0.5 | `git ls-files` lists `.env.prod`, `.env.dev`, `env/auth-user-service/.env`, `env/org-meta-service/.env`, `env/org-service/.env`; `.gitignore` has `.env` commented out; `app.module.ts:18` loads `.env.<NODE_ENV>`; deploy is `git push heroku` | files removed from the index, ignore rules, `.env.example`, `scripts/check-no-env.js` CI check; credential rotation is human gate HG-8 (ops lead) | - |
| V1-02 | 1.0 | `synchronize: true` in the six module connections (`auth-user-service.module.ts:85`, `connection-service.module.ts:55`, `inventory-service.module.ts:39`, `ledger-service.module.ts:58`, `org-meta-service.module.ts:36`, `org-service.module.ts:45`) | one shared options builder, `synchronize` false unless `DB_SYNCHRONIZE=true` outside prod | - |
| V1-03 | 0.5 | no `maxQueryExecutionTime` and no slow-query setting anywhere; logging is `['error','migration']` | `maxQueryExecutionTime` from `DB_SLOW_QUERY_MS` (default 1000), `warn` logging, ops runbook for the MySQL slow query log | V1-02 |
| V1-04 | 2.0 | `ledger_trigger` (`trigger.migration.ts:23-93`) sets `transactionId` = last row's id + 1 (`ORDER BY id DESC LIMIT 1`) and reads `ledger_balance` with a plain `SELECT` (no lock) | per-org counter row and `SELECT ... FOR UPDATE` on the balance row in a new migration; concurrency test | V1-02 |
| V1-05 | 0.5 | `LedgerRepository.saveAll` (`ledger.repo.ts:114-185`) does `save([one,two])` then one `UPDATE ... otherId` per pair in a loop | one `otherId` UPDATE per 500 pairs | V1-04 |
| V1-06 | 1.0 | `BillService.create` (`bill.service.ts:207-740`) runs `Promise.all` over all connections inside one transaction; `connect()`/`startTransaction()` of two query runners are not awaited (`:224-227`); the transaction's runners, then the connection and inventory runners commit one after another (`:727-735`) | bounded concurrency, awaited runner start, commit-step logging and a recovery runbook | V1-05 |
| V1-07 | 0.5 | `BillConsumer` is `@Processor({ name: WATER_BILL_QUEUE_NAME, scope: Scope.REQUEST })` (`bill-consumer.service.ts:19`) | singleton consumer | - |
| V1-08 | 0.5 | `main.ts:16` `timeout('360s')` for every route; `main.ts:26-30` CORS `origin: '*'` | `CORS_ORIGINS` allow-list and `REQUEST_TIMEOUT_S` / `LONG_ROUTES` configuration with unchanged defaults until ops sets them | - |

Total 6.5 ideal days = 8.45 working days on stream F (2026-11-17..27). Human gate HG-8: the ops lead rotates every
credential that appears in the tracked files (database, Firebase, SendGrid, SMS, JWT keys) and commits
`docs/signoff/HG-8.md` in the v2 repository; the implementer never sees or rotates a secret. History rewriting of the
v1 repository is not part of V1-01 (the leaked values are treated as compromised and rotated instead).

## 9. Release tasks (epic SW-10)

| Task | Est. | When | What |
|---|---|---|---|
| REL-01 | 1.0 | by the freeze (simulated) | `scripts/rc-verify.sh` running every gate in order, `docs/release/rc-checklist.md`, `docs/release/tier1-scope.md` from `jira/plan.csv` |
| REL-02 | 0.5 | 2026-12-30 AM | code freeze, branch `release/2.0.0-rc1`, tag `v2.0.0-rc1`, boot jar with SHA-256, `docs/release/rc1-freeze.md` |
| REL-03 | 1.0 | 2026-12-30 PM - 2026-12-31 AM | `bash scripts/rc-verify.sh` on a clean checkout of the tag; fixes by cherry-pick to the release branch only; `docs/release/rc1-verification.md` |
| REL-04 | 0.5 | 2026-12-31 PM | go/no-go meeting, human gate HG-9 (product owner and tech lead), `docs/signoff/HG-9.md` |

## 10. Tier 2 (post-RC)

Tier-2 work starts 2027-01-04 in the projection and is tracked in weekly post-RC sprints S8 (2027-01-04..01-10) to S17 (2027-03-08..03-14): each tier-2 task sits in the sprint of its projected finish, and that finish is its Jira due date (label `projected`). These sprints and dates are a projection, not a commitment; they are re-planned at the RC go/no-go (REL-04) with the measured factor and the confirmed EXT dates (decision PLAN-3). its target date is in section 2 and in `jira/epics.yml` for the
post-RC epics. Shadow sync, the shadow bill run, write filter, backsync and TM-15 belong to this plan (D-075); they need
TM-06B, TM-07, TM-08 and TM-09 and therefore EXT-1, EXT-2 and EXT-6. The go/no-go checklist of 07 s5.4 is HG-7.
Rate limiting is a gateway concern (D-028) and has no task here. Re-plan tier 2 at the RC go/no-go with the measured
factor of S1-S6.
