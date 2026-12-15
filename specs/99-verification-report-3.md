VERDICT: PASS WITH FIXES

All four gates pass: `contracts/compile.sh` javac OK on 169 files, `check-diff-decisions.js` PASS with 69 registry entries, `validate-schema.sh` PASS on 128 tables, `validate-mapping.sh` PASS (1,321 rows, M1-M8 0 violations, v1 and v2 reconciliation queries parse). Regenerating `node specs/task-dag.js` in a scratch copy gives a byte-identical `task-dag.csv` (126 tasks, 338 d) and `fakes.csv` (42 fakes). Of the 34 round-2 findings, 25 are FIXED, 7 PARTIALLY, 2 NOT FIXED (both are the delivery plan and tier assignment, which round 3 hands to the planning step on purpose), and 0 REGRESSED. Task-card sync is close: 0 missing or extra tasks, 0 estimate differences, 0 earliest-finish differences. There are 8 prerequisite mismatches across 4 tasks (PI-16, PI-18, PI-19, CUST-17). In each case the CSV was updated after the specs and the spec text was not. Three MAJOR issues remain, none a blocker. (1) Nine billing cards, six of them in the tier-1 slice, list E2E scenarios as acceptance items. Those scenarios need real ledger and customers modules, and some need tier-2 tasks, but none of these is a prerequisite of the card. (2) Specs 01, 05 and 07 contradict each other on where module-internal port fakes live. (3) The lead requests G.4 and G.5 (lint-briefs checks against the CSV, `09` V1_REPO text, `09` s4 sprint purposes) are not applied, and planning needs them before the first brief. With these fixed, the specs are ready for planning.

## Findings

| ID | Severity | Location | Finding | Exact fix |
|---|---|---|---|---|
| R3-001 | MAJOR | 04 cards BILL-10 (E2E-BILL-06), BILL-13 (E2E-BILL-13), BILL-14 (E2E-BILL-04), BILL-17 (E2E-BILL-11), BILL-18 (E2E-BILL-12), BILL-19 (E2E-BILL-16), BILL-21 (E2E-BILL-15), BILL-22 (E2E-BILL-14), BILL-23 (E2E-BILL-01, -08); 04 s10.3 l.488-506; BILL-27A l.911-916 | The acceptance items run `e2eTest` black-box against the packaged app (07 l.40). BILL-27A says these suites use "real ledger, customers and inventory implementations (no fakes in integrationTest/e2eTest)". The cards' CSV prerequisites contain only fakes (TF-1, TF-2, CUST-2, TF-4) and no LG-3, CUST-6/7 or PI-10. Some scenarios need tier-2 tasks: E2E-BILL-11 needs CUST-10/11 (EF 26/29) but BILL-17 has EF 12, and E2E-BILL-14 needs LG-8. These acceptance items cannot pass when the DAG says the task is complete. Spec 05 shows the right pattern: E2E-INV-01..04 sit only in INV-9, whose prerequisites are the real modules (05 l.926). | Remove the E2E items and `*E2E` classes from the acceptance and Create lists of BILL-10/13/14/17/18/19/21/22/23. Move E2E-BILL-04, -11..-16 and -08 to BILL-27B. E2E-BILL-01 and -06 are already in BILL-27A. Keep the IT and PC items against fakes in the original cards. Alternative: add the real prerequisites in `task-dag.js` (LG-3, LG-4, CUST-7, PI-10; CUST-11 for BILL-17; LG-8 for BILL-22). That moves BILL-17 and BILL-22 into tier 2. |
| R3-002 | MINOR | 01 card PI-16 l.953 and table l.1404 (missing TM-01); PI-18 l.972 and l.1406, PI-19 l.979 and l.1407 (missing TF-1); 03 card CUST-17 l.656 and table l.545 (missing T0-SPIKE-E); 01 Round 3 rows l.1505-1506; 03 l.717 and l.720 | The prerequisites in the cards and tables differ from `task-dag.csv`. The CSV already contains the extra edges, so the specs' observations that "the csv lacks ..." are stale. 01 l.1379 and 03 l.717 ("Differences from task-dag.csv: none") claim equality. The CSV wins (D-091), so nothing is ambiguous, but `lint-briefs` (G.4 1b) will flag the drift. | Copy the CSV prerequisites into the 4 cards and 4 table rows. Delete the two "Difference to csv" rows in 01 and the CUST-17 observation in 03 l.717 and l.720. |
| R3-003 | MAJOR | 07 l.135 vs 05 l.606 vs 01 l.805, l.914, A-PLT-08 l.1371; 06-contracts l.326; RA-05-2 (05 Requests, open) | There are three incompatible rules for module-internal port fakes. 07: they live in `testFixtures` and "no fake lives under src/test, and no source set depends on test.output", and TM-01 acceptance (2) proves it. 05: `FakeSmsSender` and `FakeEmailSender` live in `src/test` and integrationTest/e2eTest add `test.output`. 01: `FakeIdentityProvider` lives in `IT/identity/support`, the integrationTest source set, so it is not visible to e2eTest. TM-01 (tier 1) and PI-12 (tier 1) cannot both satisfy their cards. | Decide one rule in 06 s10. Recommended: `app/src/testFixtures/java/com/softwater/<m>/internal/testsupport/`, excluded from `FakeConformanceTest` by package. Rewrite 07 l.135, 05 l.606 and A-NOT-06, 01 PI-12 Create and A-PLT-08 to match. Close RA-05-2. |
| R3-004 | MINOR | LG-13 02 l.704, CUST-15 03 l.647, BILL-28, BILL-29 04 l.933; INV-9 05 l.928, NOT-6 05 l.987; BILL-08 04 l.759 | Some acceptance commands use artefacts that are not created by an ancestor task. `scripts/check-diff-decisions.js` is a wrapper created by TM-09 (tools/check-diff-decisions.js l.5), and TM-09 is not an ancestor of LG-13, CUST-15, BILL-28 or BILL-29. `tools/ci/check-perf-baseline.sh` (TM-01) is used by INV-9 and NOT-6 without a TM-01 edge, and their suites `inventory` and `notifications` are not defined (RA-05-1 open). `QueryCountAssert` (T0-SPIKE-E, 01 l.764) is used by BILL-08 (tier 1) without a T0-SPIKE-E edge. | Replace `node scripts/check-diff-decisions.js --spec NN` with `node tools/check-diff-decisions.js --spec NN` (it exists and supports `--spec`). In `task-dag.js`, add `addPre('INV-9',['TM-01'])`, `addPre('NOT-6',['TM-01'])` and `addPre('BILL-08',['T0-SPIKE-E'])`. Add the inventory and notifications suites to the TM-01 card and close RA-05-1. |
| R3-005 | MAJOR | 06-resolutions G.4 items 1 and 4, G.5; `tools/lint-briefs.js` (no reference to task-dag.csv or fakes.csv); `09-task-brief-template.md` s2 and s4 l.84-92; `jira/` | The lead requests from round 3 are not applied. `lint-briefs.js` does not check `depends_on` against `task-dag.csv`, fake owners against `fakes.csv`, or the presence of `$V1_REPO` paths. `09` s2 has no V1_REPO text. `09` s4 still says "ledger core" in S2, but TF-2 finishes on day 10 and LG-3 on day 18. `08-delivery-plan.md`, `jira/epics.yml` and the briefs do not exist (R2A-015, R2B-002). This is the planning step's input, so it does not block the specs, but briefs generated before lint enforces D-091 will drift. | First planning action: implement G.4 1(a)-(d) in `lint-briefs.js`, paste the G.5 text into `09` s2 item 2, and replace the `09` s4 Purpose column with the tier outline of this report's section 7. Then write `08-delivery-plan.md` and `jira/epics.yml`. |
| R3-006 | MINOR | 00-ARCHITECTURE l.68 vs 01 l.482, l.550, l.926 | 00 s5 allows "exactly one exception class" (read-only POSTs in `readonly-posts.txt`). 01 also exempts `/v1/auth/login*`. Login writes an audit row, so it cannot go on the read-only list without failing `ReadOnlyPostNoWriteIT`. As written, `IdempotencyCoverageTest` (PI-07) fails on the login handlers. | Add a second exception class to 00 s5: "`@PublicEndpoint` authentication handlers". Make `IdempotencyCoverageTest` accept handlers carrying it. Reference the class from 01 4.9. |
| R3-007 | MINOR | BILL-01 04 l.695, BILL-02 04 l.705, BILL-30 04 l.942, BILL-29 04 l.933 (3) | These acceptance items are not mechanical per D-083. BILL-01: "`select count(*) ... = 24`" has no command and no exit code. BILL-02: "all flags default `true`" names no test. BILL-30 (2): "grep -c ... is at least the number of ... columns (checked by ... rule M1)" has no exit semantics, and M1 checks that the target exists, not coverage (M3 does). BILL-29 (3) has a conditional fallback: "when TM-09 is not merged this item is listed in HG-3 instead". | BILL-01: `BillingFlywayIT.tableCountIs24`. BILL-02: `QuirkFlagsDefaultTest`. BILL-30: drop item 2, because M3 in `validate-mapping.sh` already covers it. BILL-29: use `node tools/check-diff-decisions.js --spec 04` and drop the fallback. |
| R3-008 | MINOR | 01 l.1327, l.1496 (PARTIAL); D-084; 02 Requests R-02-8, R-02-9 | R2A-007 residual. Spec 01's behavioural deviations D1..D13 have no D-084 namespace and are not covered by the checker. Ledger requests R-02-8 (kind of D-L1, D-L10..12) and R-02-9 (GM-D ids before TM-09) are open. | Amend D-084 with namespace `D-PI-nn`, seed it in `diff-decisions.yml`, and add 01 to the checker's spec list. Answer R-02-8 and R-02-9 in 00-DECISIONS. |
| R3-009 | MINOR | 03 l.64 | R2A-006 residual: the V4 schema row still says "(DEV-1)". | Replace with `DEV-B15`. |
| R3-010 | MINOR | 02 s9.5 (E2E-LEDG-01..08, l.467), 05 E2E-INV/E2E-NOTIF | R2B-016 residual: there is no OBSERVER case for ledger or inventory/notifications. Only E2E-CUST-13 and E2E-BILL-10 cover OBSERVER. | Add an OBSERVER step to E2E-LEDG-07 and E2E-INV-01 (GET 200, POST 403). |
| R3-011 | MINOR | `task-dag.csv` | R2B-006 residual: 13 tasks are 5 d or longer (CUST-10 6, TM-05 7, TM-15 6, LG-3, LG-12, CUST-15, TM-04, TM-06A, TM-07, TM-09, TM-11A, TM-12, TM-14). No card has subtasks. | Subtasks of 0.5-2 d in the briefs (09 s2 item 12) during planning. Split CUST-10 (6 d) in the CSV. |
| R3-012 | MINOR | 02 cards LG-3, LG-4, LG-5, LG-7, LG-9; 05 INV-4 l.875 (acceptance 2), INV-7 l.905 | 07 s9.2 says the owner task of a consumed fake "is in its prerequisites". The LG cards reach TF-2 only transitively, through LG-2. INV-4's acceptance checks `FakeGrnSummaryApi` and INV-7 modifies `FakeInvoiceBillingApi`, but TF-4 is not an ancestor of either. The G.4 1(c) lint will reject the briefs. | In `task-dag.js`, add TF-2 to LG-3/4/5/7/9 and TF-4 to INV-4 and INV-7. The finish days do not change. |
| R3-013 | MINOR | 04 l.693 | The critical-path sentence "BILL-02 → 04/05 → 06" omits BILL-03. The computed path is BILL-02 > 03 > 04 > 06 > 08 > 10 > 27A > 27B > 29 = 24 d. | Correct the sentence. |

Counts: BLOCKER 0, MAJOR 3, MINOR 10.

## 1. Round-2 findings

| Finding | Status | Evidence |
|---|---|---|
| R2A-001 | FIXED | D-078 (00-DECISIONS l.358). 04 s8A rows 8-14 (l.421 utility-bill). Card BILL-31 04 l.945-952. Contract methods exist: `ConnectionQuery.pageReport` (l.33), `documentCounts` (l.36), `ReadingQuery.latestValuesAsOf` (l.23), `BalanceQuery.balancesIncludingLegacy` (l.91), `InvoiceBillingApi.invoiceCount` (l.37). DEV-B16 and DEV-B18 (00 l.144-146). |
| R2A-002 | FIXED | 07 l.672 R-RCPT-NULLDATES, l.713 R15, l.1072 `ReloadModeGuardIT`, l.1168 DEV-B14 (D-074), l.1263 "None open". `REQUEST R-07` has 0 hits in the mapping CSVs. R15.v1 parses in validate-mapping. |
| R2A-003 | FIXED | BILL-30 04 l.938-944, with the `validate-mapping.sh` acceptance and the D-072 note. |
| R2A-004 | FIXED | 06-contracts l.163 rule (4) is now the table-creating-file rule (D-077). validate-schema structural checks: none. |
| R2A-005 | FIXED | 03 l.281 and l.574 `Role.USER`; A-CUS-13 l.518; D-093. |
| R2A-006 | PARTIALLY | 03 l.480 maps DEV-1..6 to DEV-B15/B16/B04/B06/B17 (00 l.143-146). Stale "(DEV-1)" at 03 l.64 (R3-009). |
| R2A-007 | PARTIALLY | 07 l.494-517 registry rules; check-diff-decisions PASS (69 ids). Spec 01 D1..D13 are outside the namespace (01 l.1496), and R-02-8/9 are open (R3-008). |
| R2A-008 | FIXED | 03 l.671: 26.5 d, which equals my script (CUST-1>3>4>6>10>11>13>17). |
| R2A-009 | FIXED | 02 l.693 TM-06A; 01 l.1498 X2 -> TM-01. No other "X-tasks" in 01-07. |
| R2A-010 | FIXED | 05 l.475-481 EV-1..EV-7; 07 l.981-985 aliases are TMX-0..15. |
| R2A-011 | FIXED | 06-contracts l.4 "169 files" matches compile.sh output; l.254 DEV-A01..A12. |
| R2A-012 | FIXED | `BalanceQuery.java` l.58-62: `latestBalances` at most 2_000 keys. No 5_000 bound remains in ledger.api. |
| R2A-013 | FIXED | fakes.csv has 42 rows, including FakeProfitAndLossQuery, FakeChartOfAccountQuery, FakeStatementQuery, FakePeriodApi and FakeGeographyReferenceGuard. 01 l.798 retires `MutableClock`. |
| R2A-014 | PARTIALLY | 00 l.68 states one rule. 01 l.482 adds a login exemption that the rule does not allow (R3-006). |
| R2A-015 | NOT FIXED | No `specs/08-delivery-plan.md`; `jira/tasks/` is empty; `lint-briefs` reports "0 briefs checked". Handed to planning by G.4 item 4 (R3-005). |
| R2B-001 | FIXED | 42 fakes with exactly one owner each (TF-1, TF-2, CUST-2, TF-4; EF days 7/10/10/8). Owner task is an ancestor in 101 consumer pairs; the exceptions are R3-012 and two informational mentions (PI-01 "the clock fake is TF-1's", PI-15 test-local guard). |
| R2B-002 | NOT FIXED | No tier or sprint assignment. `09` s4 l.84-92 purposes unchanged (R3-005). |
| R2B-003 | PARTIALLY | `task-dag.js` applies the 44 edges and the over-constraint relief, with 0 cycles and 0 unknown ids. Residual hidden dependencies: R3-001, R3-004, R3-012. |
| R2B-004 | FIXED | 06-contracts l.288-308: S0-1..S0-21 assigned to spikes A-E (new S0-13..21 cover the Hibernate converter and ddl validate, JdbcClient, Batch JobOperator, datasource-proxy, test-stack Jackson 3 and plugin versions). 07 l.89-90 plugin versions are PROVISIONAL. |
| R2B-005 | FIXED | 00 l.17; 01 l.309, l.315, l.317; 02 l.234; 04 l.105: JdbcClient/NamedParameterJdbcTemplate; jOOQ and Spring Data JDBC excluded. |
| R2B-006 | PARTIALLY | BILL-27A/B, TM-06A/B and TM-11A/B are split in the CSV. 13 tasks of 5 d or more have no subtasks (R3-011). |
| R2B-007 | FIXED | D-087 (00-DECISIONS l.408) with v1 evidence; 04 l.301 P4 text; IT-P4-double l.482; D-BIL-10 l.588; registry entry present. |
| R2B-008 | FIXED | D-092 l.429 (EXT-1..6, owner roles, tier-2 gating); preconditions in cards (for example 02 l.701). The dates come with `docs/inputs/EXT-n.md` (human action). |
| R2B-009 | FIXED | Acceptance of LG-14, PI-16, BILL-29, TM-05, TM-13, LG-10 and CUST-16 rewritten. HG table in 06-resolutions l.265-271. Every HG-n used in specs exists (HG-1..7) and is used only on its owning card. New residuals: R3-007. |
| R2B-010 | FIXED | All 17 cards now name fakes from fakes.csv whose owner task is an ancestor. |
| R2B-011 | FIXED | 04 l.351 P21 "Errors propagate exactly as v1"; A-BIL-17 withdrawn l.631; D-088. |
| R2B-012 | FIXED | D-089; D-BIL-11 04 l.589. |
| R2B-013 | FIXED | D-090; D-CUST-13 03 l.290, l.497; A-CUS-14 l.519. |
| R2B-014 | FIXED | 02 l.597 26.5 d and 03 l.671 26.5 d both equal my recomputation from the CSV. |
| R2B-015 | FIXED | Every fakes.csv path is `app/src/testFixtures/java/com/softwater/<m>/testfixtures/`; no stray fake paths in 01-07 (for module-internal fakes see R3-003). |
| R2B-016 | PARTIALLY | 03 has 48 `IT-API-CUST-` ids; E2E-CUST-14 at 03 l.368 and l.431; 05 Test id columns at l.376 and l.613; ApiCoverageGateTest report-only job in TM-01 (07 l.153). No OBSERVER case for ledger or inventory (R3-010). |
| R2B-017 | FIXED | "not yet registered" has 0 hits in 07 outside the log row. |
| R2B-018 | PARTIALLY | D-086 and `$V1_REPO` are in every spec header. G.5 text is not in `09` s2 (R3-005). |
| R2B-019 | FIXED | A-BIL-03 04 l.617 narrowed to P6, P8, P9 and P11. |

Totals: FIXED 25, PARTIALLY 7, NOT FIXED 2, REGRESSED 0.

## 2. Task-card sync (script `scratchpad/ver3/sync.js`)

Method: parse card headings in all four formats: 01, 02 and 07 `### ID - title (N d)`; 03 `**ID title (N d)**`; 04 `### ID — title (N d)`; 05 `### ID title - N d`. Read each card's `Prerequisites` line (parentheticals stripped, cut at the first sentence end). Also parse the summary tables of 01, 03, 04 and 07 (estimate, prerequisites, and earliest-finish where present). Compare all of this with `task-dag.csv`.

- CSV 126 tasks; cards found 126; missing cards 0; extra cards 0; spec mismatches 0; estimate mismatches 0 (cards and tables); earliest-finish mismatches 0 (03 and 07 tables).
- Prerequisite mismatches: 8 occurrences in 4 tasks (R3-002):
  - PI-16: card and table lack TM-01.
  - PI-18 and PI-19: card and table lack TF-1.
  - CUST-17: card and table lack T0-SPIKE-E.
- Equal sets in a different notation (not counted): the CUST-13 table row writes "CUST-3..CUST-12" (the card enumerates them), and LG-13 puts its prerequisites inside the `Preconditions` bullet. A lint that parses ids only will misread both.
- Module totals equal the CSV: 01 41.5, 02 52.5, 03 53.5, 04 66.5, 05 44.5, 07 79.5 (338). In-module critical paths recomputed: 02 26.5 and 03 26.5 (as stated), 05 23.5 (stated chain matches), 04 24 (sentence wrong, R3-013).
- Task-id references: every id-shaped token in 00, 01-07, 06-contracts, 06-resolutions and fakes.csv resolves to the CSV, except 8 false positives: the invoice numbers INV-0001, INV-0005, INV-9999, INV-10000 and INV-12345, and the historical names BILL-27, TM-06 and TM-11 in totals and log rows. Requirement ids (R-INV-nn, IT-API-CUST-nn, D-NOT-nn) were excluded by a negative lookbehind on `-`.
- Regeneration: `node specs/task-dag.js` run on a copy prints "tasks 126, total 338 d ... critical path 46 d ... fakes 42", and both outputs are identical to the committed files.

## 3. Fakes (script `scratchpad/ver3/fakes.js`)

- fakes.csv has 42 rows, 0 duplicate names, and every owner task is in the CSV. 53 distinct `Fake*`/clock tokens appear in the specs. The 11 not in fakes.csv are: test classes (`FakeConformanceTest`, `Fake*Test`), the placeholder `FakeXxx`, the retired `MutableClock`, and the module-internal port fakes `FakeIdentityProvider`, `FakeSmsSender` and `FakeEmailSender`. The last three are excluded from the CSV on purpose (06-contracts l.326), but their location is contradictory (R3-003).
- Consumers: in 101 card-fake pairs the owner task is an ancestor of the consumer. Exceptions:
  - INV-4 and INV-7 touch TF-4 fakes without TF-4 as an ancestor (R3-012).
  - PI-01 and PI-15 only mention TF-1 fakes as information; they do not use them.
  - LG-3, LG-4, LG-5, LG-7 and LG-9 reach TF-2 transitively only (R3-012).

## 4. Symbols and tables for round-3 additions (script `scratchpad/ver3/symbols.js`)

- `Type.member` references in 00, 01-07, 06-contracts and 06-resolutions against `contracts/src` (169 files): 656 resolved, 6 unresolved, all false positives. `ErrorCode.valueOf/values` and `Permission.values` are JDK enum built-ins, `FixedAccount.X` and `ReferenceType.X` are placeholders, and `Role.CUSTOMER` appears only in the 06-resolutions instruction "-> Role.USER".
- Round-3 names verified in the contracts: `balancesIncludingLegacy` (BalanceQuery l.91, 2,000 bound), `latestBalances` (l.62, 2,000), `pageReport` (ConnectionQuery l.33, with `ConnectionReportFilter` and `ConnectionReportRow`), `documentCounts` (l.36, `ConnectionDocCounts`), `latestValuesAsOf` (ReadingQuery l.23), `invoiceCount` (InvoiceBillingApi l.37), and `GeographyQuery.postOffices|areas|states|streets` (l.31-37).
- JdbcClient: 01 4.1 capability row and S0-17 (`JdbcClientSpikeIT`, 01 l.751; 06-contracts l.304); 02, 04 and BILL-31 cite D-081.
- Task ids T0-SPIKE-A..E, TF-1, TF-2, TF-4, BILL-27A, BILL-27B, BILL-30, BILL-31, TM-06A/B and TM-11A/B are all CSV rows with cards. EV-1..7 are in 05 B3 and do not collide with the 07 E01..E42 ids.
- Decision ids: D-001..D-094 contiguous; no spec cites an id above D-094. The DEV-A and DEV-B ids cited in specs are all in the 00 s9 register (30 rows). D-L, D-CUST, D-BIL, D-INV, D-NOT and D-TM ids all have registry entries (check-diff PASS).
- Tables: 323 qualified `schema.table` references resolve to the 128 DDL tables. The other tokens are functions, metrics, file names or negated statements (spot-checked: `platform.document_sequence` and `billing.id_sequence` appear only as "does not exist"). BILL-31 touches `bill`, `bill_run` and `connection_receipt`, which exist in `schema/billing/V1`.

## 5. Mechanical acceptance (D-083) (script `scratchpad/ver3/accept.js`)

Coverage: all 126 cards rather than a sample of 30 (01: 26, 02: 15, 03: 19, 04: 32, 05: 16, 07: 18), split into 316 items.

- The classifier flagged 21 items. After manual review, 17 are acceptable: sub-clauses of a named gradlew test run (BILL-07, CUST-12), and `grep`, `npm test`, `reconcile run` and `shadow-compare` commands with an exit code (NOT-6, TM-00, TM-03, TM-04, TM-05, TM-15, PI-17, PI-04).
- Real violations (R3-007):
  - BILL-01: SQL count item.
  - BILL-02: "all flags default true".
  - BILL-30 (2): vague comparison.
  - BILL-29 (3): conditional HG fallback.
- Acceptance commands whose tool or class comes from a non-ancestor task (R3-004): LG-13, CUST-15, BILL-28, BILL-29, INV-9, NOT-6, BILL-08.
- E2E acceptance that cannot pass at DAG completion: R3-001.
- HG usage: HG-1..7 are each used only on the task named in the human-gates table (06-resolutions l.265-271). No unknown HG id.

## 6. Gates (run one at a time; Docker running)

```
$ bash contracts/compile.sh
contracts: javac OK (169 files)                      exit 0
$ node tools/check-diff-decisions.js
decisions: 0, registry entries: 69, spec ids found: 69
DIFF DECISIONS: PASS                                 exit 0
$ bash tools/validate-schema.sh
... 25 migration files ok ...
== structural checks
none
== table counts
billing|23 customers|29 identity|23 inventory|19 ledger|11 notifications|4 outbox|1 platform|12
SCHEMA VALIDATION: PASS                              exit 0
$ bash tools/validate-mapping.sh
M1..M8 0 violations each
mapping rows: 1321, v1 tables: 105, v2 target tables: 102, not-migrated rows: 124, generated rows: 119
V01.v2..R09.v2 ok; R01.v1..R15.v1, R09.v1 ok
RECON VALIDATION: PASS
MAPPING VALIDATION: PASS                             exit 0
(extra) $ node tools/lint-briefs.js  ->  0 briefs checked, BRIEF LINT: PASS
```

## 7. Readiness re-score of the tier-1 slice

Slice adjustment: the 2b slice was 47 existing tasks plus TF-1. With current ids, T0-SPIKE becomes T0-SPIKE-A..E. Closing the slice under CSV prerequisites adds TF-2 (17 consumers in the slice) and TF-4 (BILL-08/09/10). The result is 54 tasks and 125 ideal days. Greedy 6-lane schedule on the closed slice: about 33.2 working days at factor 1.3 and 25.5 at 1.0, against 34 working days to 2026-12-31. That leaves almost no slack. The approximate scheduler does not use 2b's 4-day spike assumption.

Scoring rule:
- READY: prerequisites closed in the slice, card equals the CSV, acceptance is mechanical, fake owners are ancestors, and no STOP-AND-ASK or EXT gate.
- READY-WITH-NOTES: a MINOR defect that does not stop the task.
- NOT READY: the acceptance cannot pass at DAG completion, or a contradiction blocks the card.

| Score | Count | Tasks |
|---|---|---|
| READY | 41 | T0-SPIKE-A..E, PI-01..PI-06, PI-09, PI-10, PI-11, PI-20, TF-1, CUST-1..CUST-7, LG-1..LG-7, BILL-03..BILL-07, BILL-09, BILL-11, BILL-12, TM-00, TM-02 |
| READY-WITH-NOTES | 7 | BILL-01, BILL-02 (R3-007); BILL-08 (missing T0-SPIKE-E edge, R3-004); PI-07 (login exemption vs IdempotencyCoverageTest, R3-006); PI-12 (FakeIdentityProvider location, R3-003); TM-01 (fake-visibility rule contradicts 05/01, R3-003); TF-2 (card is 3 lines and defers the full text to 06-resolutions G.2.3; acceptable, but the brief must inline it) |
| NOT READY | 6 | BILL-10 (E2E-BILL-06 needs real ledger and bill-run data); BILL-13 (E2E-BILL-13 needs LG-3, CUST-6, PI-10); BILL-17 (E2E-BILL-11 needs CUST-10/11, which are tier 2); BILL-18 (E2E-BILL-12 needs CUST-7 and LG-3); BILL-22 (E2E-BILL-14 needs LG-8, which is tier 2); BILL-23 (E2E-BILL-01 needs the whole cycle). All are R3-001; the fix moves the E2E items to BILL-27A/27B and makes all six READY. |

No tier-1 card depends on an open STOP-AND-ASK or an EXT input. The assumptions the tier-1 cards cite are all ASSUMED-DEFAULT and not STOP: A-BIL-02/09/10/12/20/21/23/28/29, A-LED-14, A-IDN-11 and A-OPS-05.

## What was not verified

- v1 fidelity of the round-3 behaviour text: the D-087..D-090 evidence and the BILL-31 facade semantics against `connection-report.service.ts` and `bill-report.service.ts`. Line citations were not re-opened in v1 this round.
- Whether `ConnectionReportFilter`/`ConnectionReportRow` fields cover every column of the v1 report outputs.
- The 06-resolutions G.3.2 acceptance texts were checked only against the classifier, not for whether each named test would really fail on wrong behaviour.
- The E2E analysis (R3-001) covered cards whose acceptance names `e2eTest` or E2E ids. Integration tests that boot a full context with real neighbour modules were not traced.
- The schedule figure in section 7 comes from a simple greedy scheduler. It is not a plan.
- `tools/ci/check-schema.sh`, `check-perf-baseline.sh` and `scripts/check-diff-decisions.js` do not exist yet, so they were not run.
