VERDICT: PASS WITH FIXES

The reconciled spec set is executable at module level (contracts compile, DDL validates, the task cards have a fixed shape, `T0-SPIKE` is a real gate, 37 sampled v1 behaviours were checked and 34 are exact) but it cannot be handed to implementers as-is. Two blockers stop the hand-off: (1) the test doubles that rule P makes mandatory (`Fake*` for 13 platform/identity contracts plus `FakeProfitAndLossQuery`, `FakeGrnSummaryApi`) have no owning task, so 30 of 114 task cards are NOT READY for a start at their stated position (17 of them solely because of the fakes), and (2) no tier or calendar exists (`08-delivery-plan.md` is not written, `jira/tasks/` holds 0 briefs, and the sprint purposes in `09` contradict the dependency graph). The full v2.0 scope is 311 ideal days (317 with TM-15); six agent streams over the 34 working days to 2026-12-31 give at most 204 stream-days, and the critical path is 35 working days as written and about 59 once undeclared prerequisites are added. A tier-1 slice of 48 tasks / 112 ideal days is the most that fits, with no slack. Three v1 claims are wrong (receipt-reversal `REVERSED_ALREADY`, "fund voucher swallows errors", cash-transfer "missing balance = 0"). Do not issue briefs beyond `T0-SPIKE`, `PI-01`..`PI-03` until R2B-001, R2B-002 and R2B-003 are closed.

Method note: every number below comes from scripts in `C:\Users\Mobius_N\AppData\Local\Temp\claude\b38b66a9d48e3fc1\30de9a2a-08a4-47e4-a03f-4e72937314c8\scratchpad\ver2b\` (`dag.py`, `cards.py`, `cp.py`, `sched.py`, `tier1*.py`, `final.py`, `lanes.py`, `e2e.py`). No spec, contract, schema or v1 file was modified.

---

## 0. Findings table

Counts: BLOCKER 2, MAJOR 8, MINOR 9 (19 findings).

| ID | Sev | Location | Finding | Required fix |
|---|---|---|---|---|
| R2B-001 | BLOCKER | `06-contracts.md` s10 (fake list) vs task cards of 01..05 | Rule P says a task may call another module only through its merged code "or the owner's `Fake<Interface>`". The list names 32 fakes. No card creates `FakeEventPublisher`, `FakeTenantContext`, `MutableBusinessClock`, `FakeAuditLog` (platform) nor `FakeOrgQuery`, `FakeUserApi`, `FakeRoleQuery`, `FakeGeographyQuery`, `FakeBillPrintQuery`, `FakeCashAccountQuery`, `FakeExpenseCategoryQuery`, `FakeIncomeAccountQuery`, `FakeComplaintMetadataQuery` (identity; `grep Fake` over 01 finds only FileStorage, SecretCipher, GeographyReferenceGuard). `FakeProfitAndLossQuery` (04 BILL-25) is in no list at all; `FakeGrnSummaryApi` is in the list but in no INV card. The fakes that do have an owner are produced late (`FakePostingApi` LG-3 EF 20 d, `FakeBalanceQuery` LG-5, `FakeInvoiceBillingApi` INV-7 EF 26 d) while 06 s10 claims "billing B7+ needs FakePostingApi..." and "billing starts right after T0". Cards also forbid creating another module's fake. Result: 17 cards cannot start (section 1). | Add task `TF-1` "Contract fakes" (3-4 d, prerequisite PI-01 only; owner: platform stream) that ships every fake of 06 s10 plus `FakeProfitAndLossQuery`, `FakeStatementQuery`, `FakePeriodApi`; amend D-061 ("defining module ships its fake" becomes "TF-1 ships all; owner tasks keep them in sync"); add TF-1 to the prerequisites of every task that names a fake. |
| R2B-002 | BLOCKER | `00-ARCHITECTURE.md` s1, D-038, `09` s4, `jira/tasks/` | No tier assignment exists: `08-delivery-plan.md` is "to be written", `jira/tasks/` has 0 briefs (`node tools/lint-briefs.js` prints "0 briefs checked"), `jira/epics.yml` (referenced by the template, key `SW-4`) does not exist. The brief front matter makes `tier` and `sprint` mandatory. The sprint purposes in `09` s4 contradict the DAG: platform skeleton PI-01..PI-06 cannot finish before working day 9.5 (S2, not S1); "ledger core" (LG-3) cannot finish before day 20 (end of S4, not S2); identity PI-10..PI-12 day 17 (S4, not S3); test infra TM-01 day 10. Total ideal days 311 (v2.0) vs <= 204 stream-days available. | Write the tier split of section 5 into `08-delivery-plan.md` (or into 00 s1) and set `tier`/`sprint` per task; replace the `09` s4 purpose column with the outline of section 5.3; create `jira/epics.yml`. |
| R2B-003 | MAJOR | prerequisites of LG-*, CUST-*, BILL-*, INV-*, NOT-*, TM-* | The cross-spec DAG is incomplete and partly over-constrained. 44 tasks have undeclared prerequisites (list in section 1.4). Examples: `05` header says the platform skeleton "PI-01..PI-06" contains the "`Idempotent` interceptor", but idempotency is PI-07; `TenantAccessFilter` (the only source of 403 `FORBIDDEN_ORG`) is created in PI-10, yet LG-6, CUST-13, INV-2.. test it with prerequisites of only PI-01..06; LG-12 needs `tools/migrate` (TM-06) and TM-07 needs LG-12's SQL (TM-07 does not list LG-12); LG-9 acceptance (1) compares with `golden-master/ledger/chart-*.json` that only LG-13 creates; TM-11/TM-09/BILL-27/INV-9/NOT-6 need "modules merged" expressed as prose, not ids. Over-constraint: LG-1, BILL-01, INV-1, NOT-1 require PI-01..PI-06 (security, outbox) though they need only the Flyway runner (PI-02) and RLS helpers. Prerequisites are written as `T0`, `T0-SPIKE`, "platform skeleton", "fakes" - `lint-briefs` needs ids. | Replace prose with task ids; apply the edge list of section 1.4; relax LG-1/BILL-01/INV-1/NOT-1/CUST-1 to {T0-SPIKE, PI-02, PI-04}; declare PI-07 and PI-10 where `@Idempotent`/`FORBIDDEN_ORG` tests exist. |
| R2B-004 | MAJOR | `06-contracts.md` s9, `01` T0-SPIKE | One 2.0-day task gates everything and holds 12 integration criteria across Boot 4, Modulith 2, Batch 6, Security 7, Jackson 3, Hibernate 7, springdoc 3, Testcontainers 2 (S0-1..S0-12). Missing criteria for claims the specs rely on: Hibernate 7 `AttributeConverter<Money>` and `ddl-auto=validate` over the committed DDL (PI-09 first tests it), Micrometer/OTLP/structured-log property names (4.11, I-OBS-001), `JobOperator.stop`/restart and `JobLauncherTestUtils` (BILL-10, 07 s1.4), datasource-proxy on Boot 4 (CUST-16, BILL I08), Jackson-3 compatibility of REST Assured/WireMock/jqwik/pitest, Gradle plugin versions (07 s1.3: pitest 1.15.0, test-retry 1.5.10 not marked PROVISIONAL). `07` s1.5 shows Testcontainers 1.x style `new PostgreSQLContainer<>("postgres:16")` as final code although S0-12 only "records module names". | Split into `T0a` (S0-1, 2, 4, 5: build + modules, 2 d, gates all) and `T0b` (S0-3, 6..12 + the missing criteria, 3 d, gates only affected tasks); re-estimate to 5 d total; mark 07 s1.3/1.5 snippets PROVISIONAL. |
| R2B-005 | MAJOR | `02` s4/s5, `00-ARCHITECTURE` s2, `01` s4.1 | Ledger data access is undecided: "Spring Data JDBC or jOOQ" (00 s2), "`NamedParameterJdbcTemplate` / jOOQ batch" (02 s5.1), "repositories (jOOQ or JDBC)" (LG-3). jOOQ needs code generation and is not in the capability table of 01 s4.1 (only Spring Data JPA is). LG-3/5/7 (11 d) and the billing batch code cannot be started without guessing. | Decide: `NamedParameterJdbcTemplate`/`JdbcClient` with plain SQL (recommended, no codegen); add it to 01 s4.1; delete the jOOQ alternative from 00 s2. |
| R2B-006 | MAJOR | task cards (all), `09` s2 item 12 | 88 of 114 tasks are >= 2 d; the template requires subtasks (0.5-2 d, with acceptance check) for each, plus `Read first`, `Preconditions` commands and front matter fields. No card carries subtasks. 14 tasks are >= 5 d (LG-3, LG-12, CUST-10, CUST-15, BILL-27 6 d, TM-04, TM-05 7, TM-06 9, TM-07, TM-09, TM-11 9, TM-12, TM-14, TM-15). BILL-27 (6 d) bundles >= 16 E2E classes, the full `IT-SEC-BILL` generator and every remaining IT. | Authoring of 114 briefs is itself a work item (assume 0.25 d each by the architect with an agent); split BILL-27 (27a smoke E2E-BILL-01/03/06 + I01-I05, 27b rest), TM-06, TM-11. |
| R2B-007 | MAJOR | `04` s7 row P4 | Claim "already reversed => 400 `REVERSED_ALREADY`" for connection receipts is WRONG for v1: the check is commented out (`connection-receipt.service.ts:476-478`); v1 lets a second reversal run (agent-book pair posted again, a second `bill_adjustment` for POSTED receipts, ledger reversal skipped only via the `reversedAt` guard at `:534`). The same is true for deposits (`agent-deposit-receipt.service.ts:231-232`). Golden master GM-S16/E17 would be classified wrongly and the behaviour change is not in the diff-decision log. | Register D-BIL-nn "second reversal of a receipt is rejected (v1 repeated it)" as INTENTIONAL, or keep v1 behaviour behind a flag; fix the P4 row text. |
| R2B-008 | MAJOR | `07` TM-03/04/05/10/12/14, LG-13, CUST-15, BILL-28, INV-9, PI-17 | 12 tasks need external inputs that no task or owner provides: an anonymised v1 MySQL snapshot (A-IDN-04 "none present"), a runnable v1 sandbox with `libfaketime` (A-MIG-12), recorded v1 traffic (TM-10), a v1 performance baseline on dataset M (TM-12), a staging environment for the restore drill (TM-14), finance sign-off for S03..S05, S12, S18, S31, S36 (TM-05). `09` puts golden master in S6. | Name an ops/finance owner and a date for each input (section 6, Q13/Q35/N5); until then these tasks are tier 2. |
| R2B-009 | MAJOR | acceptance lines of LG-14, PI-16, BILL-29, TM-05, TM-13, LG-10, CUST-16 | Acceptance criteria that cannot fail or are not mechanical: LG-14 "PF targets met or baseline file records the measured value" (always true); PI-16 "no open finding of `99-verification-report.md` for this spec" (no machine check); BILL-29 "section 13 checklist fully ticked"; TM-05 "finance sign-off recorded in the PR"; TM-13 "scanners green or listed in accepted-risks.yml"; LG-10/PI-16 `SpecCoverageTest` proves that IDs exist, not that behaviour is asserted; CUST-16 JMH "5 microseconds" gate on a shared CI runner is not deterministic. | Rewrite each as a command with an exit code (for example `check-perf-baseline.sh` fails when the p95 exceeds 120 % of the stored baseline) or mark the item "human gate" with a named approver. |
| R2B-010 | MAJOR | cards CUST-4, 6, 10, 12, 19; BILL-12, 14, 15, 17, 19, 22, 23, 25, 26; INV-3, 5, 8 | 17 cards name an identity/platform fake that does not exist (R2B-001) and a "use the identity fake until merged" fallback; the implementer may not create it (rule P: "a task never edits another module's code"). | Closed by R2B-001; until then these are NOT READY (section 1). |
| R2B-011 | MINOR | `04` s7B row P21, `03` s7 | Claim "v1's `catch` swallowed every error and returned an empty 200" (fund voucher) is WRONG: `fund-voucher.service.ts:40` does `return this.connection.transaction(...)` inside `try` without `await`, so a rejected transaction bypasses the `catch` (`:125-127`) and the caller gets the error. Success returns an empty body. The "v1 defect not ported / diff decision A-BIL-17" is therefore a non-difference. (The same pattern in concession approval IS swallowing: `concession.service.ts:56` awaits, `:192-194` catches without rethrow.) | Correct P21 text and A-BIL-17: v2 propagates errors like v1; keep the swallow quirk only for concession approve. |
| R2B-012 | MINOR | `04` s7 row P12 | "missing = 0" for the source cash account's balance: v1 `cash-transfer.service.ts:49-53` reads `latest.balance` on a possibly undefined row (TypeError, 500 `UNEXPECTED_ERROR`). v2 answering 400 `NOT_ENOUGH_CASH_TO_TRANSFER` is a behaviour change without a log entry. | Log as INTENTIONAL diff. |
| R2B-013 | MINOR | `03` s7 / CUST-10 / E2E-CUST-05 | Re-approving a concession returns `ALREADY_APPROVED`; v1 has no such check (`concession.service.ts:50-70`, a second approval posts the ledger again and APPROVED can be flipped to REJECTED). Only the error swallowing is labelled QUIRK. Same for complaint state resolution: v1 throws a plain `Error` (`complaint.service.ts:182`, HTTP 500), v2 answers 422 `COMPLAINT_STATE_UNDETERMINED` (documented as new in R-INV-31, fine). | Add D-CUST-nn for the concession change. |
| R2B-014 | MINOR | `03` task list footer, `02` s12 header | Stated critical paths are wrong: 03 says 21 d (CUST-1 -> 5 -> 6 -> 10 -> 11 -> 16); computed 26 d (CUST-1 -> 3 -> 4 -> 6 -> 10 -> 11 -> 13 -> 17) because CUST-6 also needs CUST-3/CUST-4. 02 says LG-6 -> LG-14; LG-14 also needs LG-11, giving 25 d inside ledger (35 d with T0/PI). | Recompute (section 5.1). |
| R2B-015 | MINOR | fakes package names | `06-contracts` s10/D-061: `com.softwater.<m>.testfixtures`; 02 LG-5: `com.softwater.ledger.testfixtures` but LG-2 "`app/src/test/.../ledger/FakeAccountRegistryApi` in testFixtures"; 03 CUST-2: `.../customers/fakes/`; 05 INV-7: `.../inventory/FakeInvoiceBillingApi.java`; 01: `FIX/identity/...`. Consumers cannot import a consistent package. | One rule: `app/src/testFixtures/java/com/softwater/<m>/testfixtures/`. |
| R2B-016 | MINOR | test completeness | Endpoint rows without an individual test id: 03 s7 (all rows; only `SecurityIT` and `IT-IDEM-CUST-1..4`), 05 A7/B6 (no row-to-test map), 01 s5 partly. `DELETE /connections/{id}` -> 501 has a behaviour line (CUST-13) but no test. OBSERVER is tested only in E2E-CUST-13 (not ledger operator entries, billing, inventory). `E2E-CUST-08` relies on a `X-Query-Count` header that no card builds. The gates that would catch missing coverage (`ApiCoverageGateTest`, `AuthzMatrixSecurityTest`) are TM-11/TM-13 (tier 2). | Add a column "Test id" to 03 s7 and 05 A7/B6; add `E2E-CUST-14` (501) and an OBSERVER case to E2E-LEDG-07/E2E-BILL; move `ApiCoverageGateTest` into TM-01 as a report-only job. |
| R2B-017 | MINOR | `07` Deviations D6 | Text says reload mode is "not yet registered in 00 s9 (request R-07-3)"; `DEV-B14` and D-074 now register it. Stale. | Delete the sentence. |
| R2B-018 | MINOR | all cards citing v1 | Cards and the template tell the implementer to read v1 files (for example CUST-12 "implementer reads those v1 files", A-CUS-02) but nothing says the v1 repo is mounted for implementers or where. | State the read-only path in `09` s2 "Read first". |
| R2B-019 | MINOR | `04` assumption A-BIL-03 | "P5-P13 recipes not compared": this round compared P5, P7, P12, P13 and the P10 discount account with v1 and found them exact (section 3); P6, P8, P9 (line level), P11 remain unverified. | Update A-BIL-03: narrow the STOP-AND-ASK to P6, P8, P9, P11. |

---

## 1. Executability

### 1.1 Scoring rule
READY = an implementer can start now and finish from the card, contracts and schema. READY-WITH-NOTES (RWN) = starts, but a declared note must be applied (PROVISIONAL snippet, undeclared prerequisite, assumption default, size). NOT READY = a missing input, owner or decision blocks the start or the acceptance criteria.

### 1.2 Count table

| Spec | Tasks | Days (script) | Claimed | READY | RWN | NOT READY |
|---|---|---|---|---|---|---|
| 01 platform+identity | 21 | 33.5 | 33.5 | 7 | 14 | 0 |
| 02 ledger | 14 | 49 | 49 | 3 | 9 | 2 |
| 03 customers | 19 | 50.5 | 50.5 | 7 | 6 | 6 |
| 04 billing | 29 | 62 | 62 | 6 | 12 | 11 |
| 05 inventory+notifications | 15 | 43 | 43 | 5 | 5 | 5 |
| 07 testing+migration | 16 | 79 (73 + TM-15 6) | 79 / 73 | 2 | 8 | 6 |
| Total | 114 | 317 (311 without TM-15) | | 30 | 54 | 30 |

All sums equal the specs' own totals. If R2B-001 is fixed, 17 of the 30 NOT READY cards become RWN; 13 stay NOT READY.

### 1.3 Per spec detail

**01 (no NOT READY).** READY: PI-01, PI-03, PI-07, PI-09, PI-11, PI-13, PI-19. RWN (reason): T0-SPIKE (R2B-004), PI-02 (10 negative-fixture tests in 2 d), PI-04/05/06/08 (PROVISIONAL snippets, S0-7/11/8/12), PI-10 (A-IDN-01, A-IDN-13), PI-12 (A-IDN-03 emulator, A-IDN-11, Firebase credentials), PI-14 (A-IDN-13), PI-15 (A-IDN-13; `FakeGeographyQuery` missing), PI-16 (non-mechanical clause), PI-17 (snapshot A-IDN-04; TM-06 undeclared), PI-18 (storage emulator A-OPS-01), PI-20 (A-IDN-06/07/09; `account_code` uniqueness STOP-AND-ASK only if duplicates).

**02 ledger.** READY: LG-1, LG-2, LG-7. RWN: LG-3 (5 d, data access undecided R2B-005; `FakeEventPublisher` missing), LG-4 (`FakeAuditLog`), LG-5 (data access; `EXPLAIN` at 1M rows needs a data generator not specified), LG-6 (PI-07/PI-10 undeclared, retry API S0-10), LG-8 (S0-10), LG-10 (test ownership overlaps LG-3..LG-5), LG-11, LG-13 (v1 DB, README schema from TM-03), LG-14 (R2B-009).
NOT READY: **LG-9** - acceptance (1) compares with `golden-master/ledger/chart-*.json`, produced by LG-13 which is not a prerequisite (and needs a v1 database); **LG-12** - consumes `tools/migrate` (TM-06) and prose "X-tasks"; TM-07 in turn needs LG-12's SQL.

**03 customers.** READY: CUST-2, 3, 5, 8, 9, 14, 18. RWN: CUST-1 (needs `ModuleFlywayRunner` = PI-02, not declared), CUST-7, CUST-11, CUST-13 (needs PI-10), CUST-16 (datasource-proxy, perf-50k generator unspecified), CUST-17 (stub listener and `TestHooksController` unspecified).
NOT READY: **CUST-4** (`FakeUserApi` has no owner, `FileStorage` fake only in PI-18), **CUST-6** (`FakeOrgQuery`), **CUST-10** (`FakeIncomeAccountQuery`, `FakeCashAccountQuery`), **CUST-12** (`FakeUserApi` + A-CUS-02 STOP-AND-ASK: agent/supplier/employee rules "read at outline level only"), **CUST-15** (anonymised snapshot, TM-03/TM-04 harness not declared; card contains forbidden wording "etc."), **CUST-19** (`FakeUserApi.findAll`).

**04 billing.** READY: BILL-01..06 (pure Java, `T0` only; BILL-01 needs PI-02). RWN: BILL-07 (CUST-2, LG-7, PI-07 undeclared), BILL-08 (Batch 6 S0-9; `FakePostingApi`/`FakeBalanceQuery`/`FakeInvoiceBillingApi` owners LG-3/LG-5/INV-7 are late), BILL-09 (S0-10), BILL-10 (`JobOperator.stop` unspecified in S0), BILL-11, BILL-13, BILL-16, BILL-18, BILL-20, BILL-21, BILL-24, BILL-29.
NOT READY: **BILL-12, 14, 15, 17, 19** (`FakeCashAccountQuery`/`FakeExpenseCategoryQuery` unowned), **BILL-22** (`FakeUserApi`), **BILL-23** (`FakeBillPrintQuery`), **BILL-25** (`FakeProfitAndLossQuery` exists in no list; `FakeGrnSummaryApi` unowned), **BILL-26** (`CashAccountQuery.list` fake), **BILL-27** (6 d; E2E needs real ledger, customers HTTP and inventory; prerequisites "BILL-07..26" omit LG/CUST/INV/PI-10), **BILL-28** (restored v1 copy and 07 harness TM-04/05 not declared).

**05 inventory+notifications.** READY: INV-1, INV-7, NOT-2, NOT-3, NOT-5. RWN: INV-2 (PI-07), INV-4 and INV-6 (`FakePostingApi` LG-3, `FakePartyQuery`/`FakeConnectionSelectionApi` CUST-2 undeclared), NOT-1 (`FakeSecretCipher` = PI-19 undeclared), NOT-4 (A-NOT-03).
NOT READY: **INV-3** (`FakeUserApi.displayNames`), **INV-5** (`FakeExpenseCategoryQuery`), **INV-8** (`FakeComplaintMetadataQuery`, `FakeOrgQuery`, `FakeUserApi`; `contactDetails` from CUST-19), **INV-9** (4 d for mapping + compat controllers + golden master + 4 E2E classes; E2E-INV-02 needs real bill runs; prerequisite "billing and customers merged or faked" is not an id), **NOT-6** (needs real billing and customers merged; prerequisites do not name BILL/CUST tasks).

**07.** READY: TM-00, TM-02. RWN: TM-01 (`FakeTenantContext` unowned, plugin versions), TM-03 (v1 database access; A-MIG-14), TM-04 (sandbox, A-MIG-12), TM-06 (9 d), TM-08, TM-10 (recorded v1 traffic), TM-12 (v1 baseline run), TM-13.
NOT READY: **TM-05** (7 d; v1 snapshot + finance sign-off), **TM-07** (needs LG-12 SQL; undeclared), **TM-09** ("04 billing endpoints merged or Fake*" is not testable: the replay drives HTTP), **TM-11** (prerequisites "modules 01..05 merged"), **TM-14** (drill "executed once in staging" - no staging exists), **TM-15** (`08-delivery-plan.md` does not exist; tier 2).

### 1.4 Prerequisite DAG (script `dag.py`; 114 tasks, 0 cycles, 0 unknown ids, explicit edges only)

Declared edges are acyclic and in topological order; "task depends on a task scheduled later" cannot be tested against a schedule because none exists (R2B-002), but the earliest-finish times (EF, working days, unlimited workers) contradict `09` s4 (see R2B-002). Prerequisites written as `T0` are mapped to `T0-SPIKE`; "platform skeleton" to PI-01..PI-06.

| Task | Spec | Days | Declared prerequisites | EF (d) |
|---|---|---|---|---|
| T0-SPIKE | 01 | 2 | - | 2 |
| PI-01 | 01 | 2 | T0-SPIKE | 4 |
| PI-02 | 01 | 2 | PI-01 | 6 |
| PI-03 | 01 | 2 | PI-01 | 6 |
| PI-04 | 01 | 2 | PI-02, PI-03 | 8 |
| PI-05 | 01 | 2 | PI-03, PI-04 | 10 |
| PI-06 | 01 | 1.5 | PI-02, PI-04 | 9.5 |
| PI-07 | 01 | 1 | PI-04, PI-05 | 11 |
| PI-08 | 01 | 1 | PI-05 | 11 |
| PI-09 | 01 | 1.5 | PI-02 | 7.5 |
| PI-10 | 01 | 2 | PI-05, PI-06, PI-07, PI-09 | 13 |
| PI-11 | 01 | 1.5 | PI-10 | 14.5 |
| PI-12 | 01 | 2.5 | PI-11 | 17 |
| PI-13 | 01 | 1 | PI-12 | 18 |
| PI-14 | 01 | 1 | PI-10 | 14 |
| PI-15 | 01 | 2 | PI-10 | 15 |
| PI-16 | 01 | 2 | PI-12, PI-13, PI-14, PI-15, PI-20 | 20 |
| PI-17 | 01 | 1 | PI-09, PI-16 | 21 |
| PI-18 | 01 | 1 | PI-03 | 7 |
| PI-19 | 01 | 0.5 | PI-03 | 6.5 |
| PI-20 | 01 | 2 | PI-06, PI-07, PI-09, PI-10 | 15 |
| LG-1 | 02 | 2 | PI-01, PI-02, PI-03, PI-04, PI-05, PI-06, T0-SPIKE | 12 |
| LG-2 | 02 | 3 | LG-1 | 15 |
| LG-3 | 02 | 5 | LG-2 | 20 |
| LG-4 | 02 | 3 | LG-3 | 23 |
| LG-5 | 02 | 4 | LG-3 | 24 |
| LG-6 | 02 | 3 | LG-4, LG-5 | 27 |
| LG-7 | 02 | 2 | LG-3 | 22 |
| LG-8 | 02 | 3 | LG-3, LG-7 | 25 |
| LG-9 | 02 | 3 | LG-2, LG-5 | 27 |
| LG-10 | 02 | 4 | LG-3, LG-4, LG-5 | 28 |
| LG-11 | 02 | 4 | LG-3, LG-4, LG-5, LG-6, LG-7, LG-8 | 31 |
| LG-12 | 02 | 5 | LG-3, LG-7 | 27 |
| LG-13 | 02 | 4 | - | 4 |
| LG-14 | 02 | 4 | LG-11, LG-6, LG-9 | 35 |
| CUST-1 | 03 | 2 | T0-SPIKE | 4 |
| CUST-2 | 03 | 1 | T0-SPIKE | 3 |
| CUST-3 | 03 | 2 | CUST-1 | 6 |
| CUST-4 | 03 | 3 | CUST-3 | 9 |
| CUST-5 | 03 | 3 | CUST-1 | 7 |
| CUST-6 | 03 | 4 | CUST-3, CUST-4, CUST-5 | 13 |
| CUST-7 | 03 | 4 | CUST-5, CUST-6 | 17 |
| CUST-8 | 03 | 1.5 | CUST-6 | 14.5 |
| CUST-9 | 03 | 1 | CUST-7 | 18 |
| CUST-10 | 03 | 6 | CUST-3, CUST-6 | 19 |
| CUST-11 | 03 | 3 | CUST-10 | 22 |
| CUST-12 | 03 | 4 | CUST-4, CUST-6 | 17 |
| CUST-18 | 03 | 0.5 | CUST-10 | 19.5 |
| CUST-19 | 03 | 0.5 | CUST-6 | 13.5 |
| CUST-13 | 03 | 3 | CUST-10, CUST-11, CUST-12, CUST-3, CUST-4, CUST-5, CUST-6, CUST-7, CUST-8, CUST-9 | 25 |
| CUST-14 | 03 | 1 | CUST-10 | 20 |
| CUST-15 | 03 | 5 | CUST-10, CUST-5 | 24 |
| CUST-16 | 03 | 3 | CUST-11, CUST-7 | 25 |
| CUST-17 | 03 | 3 | CUST-13, CUST-14 | 28 |
| BILL-01 | 04 | 2 | PI-01, PI-02, PI-03, PI-04, PI-05, PI-06, T0-SPIKE | 12 |
| BILL-02 | 04 | 2 | T0-SPIKE | 4 |
| BILL-03 | 04 | 2 | BILL-02 | 6 |
| BILL-04 | 04 | 2 | BILL-02, BILL-03 | 8 |
| BILL-05 | 04 | 2 | BILL-02 | 6 |
| BILL-06 | 04 | 2 | BILL-04, BILL-05 | 10 |
| BILL-07 | 04 | 2 | BILL-01, BILL-02 | 14 |
| BILL-08 | 04 | 4 | BILL-06, BILL-07 | 18 |
| BILL-09 | 04 | 2 | BILL-08 | 20 |
| BILL-10 | 04 | 3 | BILL-08 | 21 |
| BILL-11 | 04 | 2 | BILL-01, BILL-02 | 14 |
| BILL-12 | 04 | 3 | BILL-01, BILL-02 | 15 |
| BILL-13 | 04 | 1 | BILL-12 | 16 |
| BILL-14 | 04 | 2 | BILL-01, BILL-02 | 14 |
| BILL-15 | 04 | 2 | BILL-01, BILL-02 | 14 |
| BILL-16 | 04 | 1 | BILL-01, BILL-02 | 13 |
| BILL-17 | 04 | 2 | BILL-02 | 6 |
| BILL-18 | 04 | 1 | BILL-17 | 7 |
| BILL-19 | 04 | 1 | BILL-01, BILL-02 | 13 |
| BILL-20 | 04 | 1 | BILL-01, BILL-02 | 13 |
| BILL-21 | 04 | 1 | BILL-01, BILL-02 | 13 |
| BILL-22 | 04 | 2 | BILL-01, BILL-02 | 14 |
| BILL-23 | 04 | 3 | BILL-01, BILL-06 | 15 |
| BILL-24 | 04 | 1 | BILL-01, BILL-05 | 13 |
| BILL-25 | 04 | 2 | BILL-12, BILL-14, BILL-15, BILL-16, BILL-19 | 17 |
| BILL-26 | 04 | 1 | BILL-23 | 16 |
| BILL-27 | 04 | 6 | BILL-07, BILL-08, BILL-09, BILL-10, BILL-11, BILL-12, BILL-13, BILL-14, BILL-15, BILL-16, BILL-17, BILL-18, BILL-19, BILL-20, BILL-21, BILL-22, BILL-23, BILL-24, BILL-25, BILL-26 | 27 |
| BILL-28 | 04 | 4 | BILL-06 | 14 |
| BILL-29 | 04 | 3 | BILL-27, BILL-28 | 30 |
| INV-1 | 05 | 2.5 | PI-01, PI-02, PI-03, PI-04, PI-05, PI-06, T0-SPIKE | 12.5 |
| INV-2 | 05 | 2 | INV-1 | 14.5 |
| INV-3 | 05 | 3 | INV-1 | 15.5 |
| INV-4 | 05 | 4 | INV-2, INV-3 | 19.5 |
| INV-5 | 05 | 3.5 | INV-4 | 23 |
| INV-6 | 05 | 4 | INV-3, INV-4 | 23.5 |
| INV-7 | 05 | 2.5 | INV-6 | 26 |
| INV-8 | 05 | 2.5 | INV-6 | 26 |
| INV-9 | 05 | 4 | INV-1, INV-2, INV-3, INV-4, INV-5, INV-6, INV-7, INV-8 | 30 |
| NOT-1 | 05 | 2.5 | PI-01, PI-02, PI-03, PI-04, PI-05, PI-06, T0-SPIKE | 12.5 |
| NOT-2 | 05 | 2 | NOT-1 | 14.5 |
| NOT-3 | 05 | 3 | NOT-1 | 15.5 |
| NOT-4 | 05 | 3.5 | NOT-3 | 19 |
| NOT-5 | 05 | 1 | NOT-3 | 16.5 |
| NOT-6 | 05 | 3 | INV-9, NOT-2, NOT-4, NOT-5 | 33 |
| TM-00 | 07 | 1 | PI-01, PI-02 | 7 |
| TM-01 | 07 | 4 | PI-01, PI-03 | 10 |
| TM-02 | 07 | 2 | TM-01 | 12 |
| TM-03 | 07 | 4 | - | 4 |
| TM-04 | 07 | 5 | TM-03 | 9 |
| TM-05 | 07 | 7 | TM-04 | 16 |
| TM-06 | 07 | 9 | TM-03 | 13 |
| TM-07 | 07 | 5 | TM-06 | 18 |
| TM-08 | 07 | 4 | TM-06 | 17 |
| TM-09 | 07 | 5 | TM-05, TM-06 | 21 |
| TM-10 | 07 | 4 | TM-03 | 8 |
| TM-11 | 07 | 9 | TM-01 | 19 |
| TM-12 | 07 | 5 | TM-06, TM-11 | 24 |
| TM-13 | 07 | 4 | TM-01, TM-11 | 23 |
| TM-14 | 07 | 5 | TM-11 | 24 |
| TM-15 | 07 | 6 | TM-07, TM-08, TM-09 | 27 |

Undeclared prerequisites found by reading the cards (44 tasks; "upper bound" - a few are conservative):
```
PI-17: +TM-06
LG-4: +PI-07
LG-6: +PI-07, PI-10
LG-8: +PI-07
LG-9: +PI-07
LG-12: +TM-06
LG-13: +TM-03, TM-04
LG-14: +PI-07
CUST-3: +PI-07
CUST-13: +PI-10
CUST-15: +TM-03, TM-04, TM-06
BILL-07: +CUST-2, LG-7, PI-07
BILL-08: +CUST-2, INV-7, LG-3, LG-5
BILL-10: +CUST-2, INV-7
BILL-11: +CUST-2, LG-3
BILL-12: +CUST-2, LG-3, LG-5, LG-7, PI-20
BILL-14: +CUST-2, LG-3, LG-5, LG-7, PI-20
BILL-15: +CUST-2, LG-3, LG-5, LG-7, PI-20
BILL-16: +CUST-2, LG-3, LG-5, LG-7, PI-20
BILL-17: +CUST-2, LG-3, PI-20
BILL-18: +CUST-2, LG-5
BILL-19: +CUST-2, LG-3, LG-5, LG-7, PI-20
BILL-20: +CUST-2, LG-3, LG-5, LG-7, PI-20
BILL-21: +CUST-2, LG-3, LG-5, LG-7, PI-20
BILL-22: +CUST-2, LG-2, PI-12, PI-20
BILL-23: +CUST-2, PI-14
BILL-24: +CUST-2, INV-7
BILL-25: +INV-4, LG-9
BILL-26: +CUST-12, PI-20
BILL-27: +CUST-17, INV-9, LG-14, PI-10
BILL-28: +TM-04, TM-05
INV-2: +PI-07
INV-4: +CUST-2, LG-3
INV-5: +LG-3
INV-6: +CUST-2, LG-3
INV-8: +CUST-19, CUST-9
INV-9: +BILL-08, BILL-12, CUST-17, PI-10
NOT-1: +PI-07
NOT-6: +BILL-08, BILL-11, BILL-12, PI-10
TM-02: +PI-02
TM-06: +PI-02
TM-07: +LG-12
TM-09: +BILL-08, BILL-23, CUST-13, LG-6
TM-11: +BILL-27, CUST-17, INV-9, LG-14, NOT-6, PI-16
```
With these edges the critical path grows from 35 d (LG-14) to 59 d (TM-12) with unlimited workers.

---

## 2. Test completeness

### 2.1 Matrix (confirmed present in the specs; id examples)

| Layer | 01 | 02 | 03 | 04 | 05 | 07 |
|---|---|---|---|---|---|---|
| Unit | U-ERR/U-MONEY/U-PER-001..006 | U-POST/U-REV/U-REM/U-STM | T1..T9, L1/F1/R1, NIC, shifter | C01..C46 oracles E1..E10 | UT-INV-CALC-01..12, UT-NOT-TPL | tool unit tests |
| Integration (Testcontainers) | I-DB, I-RLS, I-OUT, I-IDEM, I-USER.. | I-POST, I-REV, I-QRY, I-PLAN | RlsCoverageIT, QueryCountIT, ChargePlanPostingIT | I01..I16 | IT-INV-*, IT-NOT-* | MappingCoversSchemaIT |
| E2E | E2E-PLAT-01..04, E2E-IDEN-01..12 | E2E-LEDG-01..08 | E2E-CUST-01..13 | E2E-BILL-01..16 | E2E-INV-01..04, E2E-NOTIF-01..03 | E01..E42 |
| Property / concurrency | PermissionMatrixPropertyTest, P-003/008 | P-1..P-8 (jqwik), T-CON-1..5 | jqwik on calculator, CodeAllocatorConcurrencyIT | P1..P4, ConcurrentReceiptsIT, I02/I03 | StockEnginePropertyTest, IT-INV-STOCK-03/04 | CH1..CH7, TenantPropertyTest |
| Tenancy / RLS | I-RLS-001..006, I-RLS-RUNAS-1..5, I-TEN | LedgerSchemaIT.rlsFailsClosed, E2E-LEDG-04 | RlsCoverageIT, E2E-CUST-07 | BillingRlsIT (I07) | IT-INV-RLS-01, IT-NOT-RLS-01 | TenantIsolationSuite (TM-02) |
| Security / authz | I-SEC-001..012, ARCH 11/12 | IT-SEC-LEDG-01..21 | SecurityIT (generic) | EndpointPermissionMatrixIT | ArchUnit rule 11 | AuthzMatrixSecurityTest (TM-13) |
| Idempotency | I-IDEM-001..008 | LG-6 acceptance (3), E2E-LEDG-07 | IT-IDEM-CUST-1..4 | IT-IDEM-BILL-1..3, I03 | IT-INV-IDEM-1..3 | E37 |
| Performance | P-001..P-008 | PF-1..6 | s9.5 budgets | s12 / I08 / 10k gate | PERF-INV-01..05, PERF-NOT-01/02 | TM-12 |
| Golden-master hook | E2E-IDEN-10 | s10.2 G-* | G1..G9 | s11 GM-S* | C4, GM-NOT-1..5 | s2 framework |

Cross-check (script `e2e.py`): the 49 module E2E ids named in the "Composes module tests" column of `07` s8 all exist in modules 01..05 (0 missing, including E2E-LEDG-01/03/04/07/08, E2E-INV-01..04, E2E-NOTIF-01..03, which are written as bullets rather than table rows).

### 2.2 Untested or weakly tested behaviours
1. `DELETE /connections/{id}` -> 501 `NOT_IMPLEMENTED` (CUST-13): no test id.
2. `PATCH /connections/{id}/mobile-number`, `GET /connections/{id}/doc-counts`, beneficiary/serving-log/committee CRUD: only the generic `SecurityIT` (no functional test, no id).
3. 05 A7 / B6: no endpoint-to-test map (for example `GET /grns/with-po`, R-INV-13b; `GET /stock-batches`).
4. OBSERVER write-denial and the cross-org operator-entry privilege (A-IDN-02) are tested only for customers (E2E-CUST-13).
5. `E2E-CUST-08` depends on an `X-Query-Count` test header no task builds.
6. Concurrent bill run vs receipt posting on the same connection is covered only by `ConcurrentReceiptsIT` (BILL-12) and CH7 (TM-14, tier 2); no test combines a running chunk with `reverse` of a receipt consumed by that chunk.
7. Replay of ASYNC handlers by `eventId` is tested for notifications (IT-NOT-TASK-02) but not for the two other ASYNC consumers (billing `OrgCreatedListener` BILL-22, identity cache eviction PI-11).
8. Two second-reversal cases differ between v1 and v2 (R2B-007) and no test names the v1 behaviour.

### 2.3 Tests that assert nothing concrete
- LG-14 "PF targets met or baseline file records the measured value" (always passes).
- `SpecCoverageTest` (PI-16, LG-10, BILL-27): proves ids appear in display names.
- PI-16 "no open finding of the verification report"; BILL-29 "checklist fully ticked"; TM-13 "green or documented".
- `E2E-LEDG-06` / `OpenApiSnapshotTest`: asserts equality with a committed snapshot generated by the same code (detects drift only).
- CUST-16 `TariffCalculatorBench` (5 microseconds, JMH on a shared runner).

---

## 3. v1 fidelity spot checks (37 new behaviours; v1 root `softwater-backend/src`)

WRONG 3 (one sub-claim each), CONFIRMED 34, UNVERIFIABLE 0. The four round-1 items (tariff off-by-one, `slice(-3)`, 5-minute window, penalty NONE) were not repeated.

| # | Spec claim | v1 evidence | Verdict |
|---|---|---|---|
| 1 | Pair with all four amounts 0 is skipped (02 s2.4) | `ledger-service/src/ledger/ledger.repo.ts:114-128` | CONFIRMED |
| 2 | Supplied period used only if all four year/period values truthy, else now (02 s2.6) | `ledger.repo.ts:129-154` (`hasFinancialPeriod`) | CONFIRMED |
| 3 | `isFixedAccount` recomputed from the code (02 s2.7) | `ledger.repo.ts:156-164` | CONFIRMED |
| 4 | Reversal swaps amounts, `REV/` reference, `sourceTransactionId`, one shared temp id, period now, no double-reversal guard (02 s2.8) | `ledger-service/src/ledger/ledger.service.ts:430-505` (`REV/` at `:470`, `:495`; `saveAll(..., false)` at `:503`) | CONFIRMED |
| 5 | `migratedBalance`: `MI_BAL-%` or `CMIG-%`, `createdAt < date`, `id DESC`, no lending/old filter (02 s2.17) | `ledger.repo.ts:46-72` | CONFIRMED |
| 6 | `outstandingLegacyCompat`: `isLending=false` only, `createdAt DESC` (02 s2.17) | `ledger.repo.ts:192-201` | CONFIRMED |
| 7 | Ledger document codes REC-/IAT-/INT_IN-/VOU-/INC-/OLE-/` UN/REC-`/SUP_REF-/REF_AGT_SUB, digits 4/3/0, no truncation (ReferenceType) | `ledger-service/src/common/constants/ledger-service-id-type.ts:25-70`; `ledger-service-id-store/*.repo.ts:31-40` (`slice(-numOfDigits)`) | CONFIRMED (note: 16 v1 types; ReferenceType's 19 = 16 + FNVOU/CRINV/MI_BAL from `connection-service-id-type.ts`, so the 02 s2.16 sentence "19 ... verified against ledger-service-id-type.ts" is imprecise) |
| 8 | Cash transfer: Dr `to` / Cr `from`, code IAT-, error when `amount > balance` (P12) | `ledger-service/src/cash-transfer/cash-transfer.service.ts:49-58` | CONFIRMED |
| 9 | ... "missing balance = 0" | same `:49-53` reads `latest.balance` on undefined (TypeError) | WRONG (R2B-012) |
| 10 | Cash interest: Dr account / Cr `450000`, typed ASSETS, INT_IN- (P13, Q8) | `cash-interest/cash-interest.service.ts:75-93`; `fixed-account-type.ts:69` | CONFIRMED |
| 11 | Receipt reversal: status assignment bug => CANCELED (Q7); POSTED => `bill_adjustment` debit; AGENT cannot reverse POSTED | `connection-receipt/connection-receipt.service.ts:480-486,550-563` | CONFIRMED |
| 12 | ... "already reversed => 400 `REVERSED_ALREADY`" | `:476-478` commented out; also `agent-deposit-receipt.service.ts:231-232` | WRONG (R2B-007) |
| 13 | Agent receipt requires `abs(balance) >= amount` else `NO_SUFFICIENT_CREDIT_AMOUNT`; subscription check `balance < 0 && balance > creditLimit`; `199000` | `connection-receipt.service.ts:122-140,196-231` | CONFIRMED |
| 14 | Unrecognized-receipt settlement: ` UN/REC-` code, remark template with en dash and literal line breaks, Dr `200000` / Cr connection NORMAL, second settlement allowed | `connection-receipt/receipt-unrecognized.service.ts:52-138` | CONFIRMED |
| 15 | Agent deposit Dr cash / Cr agent liability (P5); subscription receipt Dr `102001` / Cr subscription code (P7) | `agent-deposit-receipt.service.ts:125-140`; `subscription-receipt/subscription-receipt.service.ts:85-100` | CONFIRMED |
| 16 | Operator entry: `ALREADY_APPROVED` only when APPROVED, REJECTED re-approvable, connection sides create adjustments | `ledger/operator-ledger-entry/operator-ledger-entry.service.ts:48-100` | CONFIRMED |
| 17 | Loan: `recovered = loanAmount - discount`, `interest = n * (recovered * pct / 100)`, pair order service, document, interest, discount, principal (P15, L1) | `connection-service/src/loan/loan.repo.ts:16-29`; `loan.service.ts:102-103,195-345` | CONFIRMED |
| 18 | Fund installment `fundAmount / n` (down payment not subtracted, Q4); recovery and concession subtract it | `fund/fund.service.ts:191-192`; `recovery/recovery.service.ts:200-202`; `concession/concession.service.ts:305-307` | CONFIRMED |
| 19 | Concession approve swallows errors | `concession/concession.service.ts:56,192-194` | CONFIRMED (re-approve guard is new, R2B-013) |
| 20 | Fund voucher: "catch swallowed every error" | `fund-category/fund-voucher/fund-voucher.service.ts:40` (`return this.connection.transaction`, no `await`), `:125-127` | WRONG (R2B-011); remark join and pair itself CONFIRMED (`:78-86,99-116`) |
| 21 | Reconnect: balance check first, then status; fee pair Dr connection normal / Cr `403000`; disconnect of DEACTIVATED => `CONNECTION_ALREADY_DISCONNECTED` | `connection/connection-disconnect-reconnect/connection-disconnect-reconnect.service.ts:86-91,117-131,153-185` | CONFIRMED |
| 22 | Balance migrator error strings `Connection ID not found!`, `Account Balance is <n>!` | `meter-reading-and-balance-migrator/*.service.ts:84,99` | CONFIRMED |
| 23 | Income posting legs both typed ASSETS (Q18) | `ledger-service/src/income/income.service.ts:82,95` | CONFIRMED |
| 24 | Voucher reversal `REVERSED_ALREADY`; supplier voucher discount to `413000` | `voucher/voucher.service.ts:278`; `voucher/supplier-voucher/supplier-voucher.service.ts:243` | CONFIRMED |
| 25 | Special note: five text boxes + enabled, one row per org; discount POST with empty permissions | `common/schema/bill-special-note.entity.ts:8-21`; `bill-discount/bill-discount.controller.ts:24-27` | CONFIRMED (v2 PUT + permission is a registered change, D-040) |
| 26 | Inventory prefixes IIS-/MRN-/MIN-/PO-/DN-/MCN-; IIS counter never incremented | `inventory-service/src/common/constants/Inventory-service-id-type.ts:15-28`; `product/product.service.ts:122` (no `increaseNextId`) | CONFIRMED |
| 27 | PO status: PENDING any, APPROVED -> CANCELED, others ignored | `purchase-order/purchase-order.service.ts:44-56` | CONFIRMED (v1 also lets PENDING go to SWITCHED/PENDING; spec lists 3 targets) |
| 28 | GRN: no PO status check (TODO), PO set SWITCHED, GRN id = PO id | `grn/grn.service.ts:84-86,122` | CONFIRMED |
| 29 | GRN return amount = old net - sum(cost * current qty of all stocks); unknown stock ids ignored; `INSUFFICIENT_QTY_TO_RETURN` 400 | `grn-return/grn-return.service.ts:96-134` | CONFIRMED |
| 30 | Invoice maths and installment creation order service, document, down payment, installments; `gross / n` unrounded | `invoice/invoice.service.ts:176-206,262-312` | CONFIRMED (v2 rounds HALF_UP, documented) |
| 31 | Complaint state derivation order; invalid state throws | `complaint/complaint.service.ts:172-183` (plain `Error`) | CONFIRMED (422 is new) |
| 32 | Complaint SMS switches declared, never sent | `org-service/src/common/schema/sms-api.entity.ts:34-44`; no reader in `sms-sender.service.ts` | CONFIRMED |
| 33 | `fromOperationMonth` rule (current month, January => previous year) and U-PER-001..006 | `util/financial-year-util.ts:15-34` | CONFIRMED (all six cases recomputed) |
| 34 | Stock ledger running balance = previous + quantity, order `createdAt DESC LIMIT 1` | `inventory-service/src/common/sql/migrations/trigger.migration.ts:101-126` | CONFIRMED |
| 35 | OBSERVER = every key ending `READ` (28) + `OPERATOR_LEDGER_ENTRY_FULL` = 29; ADMIN = all 65; roles USER/ADMIN/AGENT/OBSERVER | `auth-user-service/src/common/strategies/firebase_auth.strategy.ts:42-55`; `libs/common/src/constants/permission.const.ts` (65 members, 28 `_READ`); `role.const.ts:6-11` | CONFIRMED |
| 36 | 31 v1 error codes, default status 400, `NOT_FOUND` 404 only at `connection.service.ts:805`, `grn-return` explicit 400 | `libs/common/src/exceptions/error-with-code.exception.ts:20`; `Error-code.enum.ts` | CONFIRMED |
| 37 | Agent book never skips zero pairs; transaction id from `AGENT_TRANSACTION_ID` | `agent-ledger/agent-ledger.repo.ts` (no skip branch; id at `:57-64`) | CONFIRMED |

---

## 4. Unverified-technology risk list

Offline, none of these can be confirmed. Column "Marked" = the spec marks the statement PROVISIONAL at the point of use; "Gate" = a T0-SPIKE criterion verifies it.

| # | Statement relying on Boot 4 / Framework 7 / Jackson 3 / Hibernate 7 / Modulith 2 / Batch 6 / Flyway behaviour | Where | Marked | Gate | Verdict |
|---|---|---|---|---|---|
| 1 | Boot 4.0.x GA, starters, BOM versions | 01 s4.1 | yes (blanket + 4.1) | S0-1 | OK |
| 2 | `@ApplicationModule(allowedDependencies="m::api")`, `@NamedInterface` merging across `platform.api.*` and a jar split | 00 s4 rule 4 (stated as fact), 01 s2.1 | 01 yes; 00 only by the s2 blanket | S0-4, S0-5 | OK, but 00 s4 text is fact-form |
| 3 | `platform.event_publication` columns and schema relocation for Modulith 2 JDBC registry (`schema/platform/V2` written "from memory") | A-PLT-01, 05 B3 | yes (STOP-AND-ASK) | S0-8 | OK |
| 4 | Batch 6 DDL with prefix `platform.batch_` (`V3`) | A-PLT-02, 04 s5.2 | yes | S0-9 | OK |
| 5 | `TaskExecutorPartitionHandler` (or successor), `JobLauncherTestUtils` | 04 s5.2, 07 s1.4 | yes (04) | S0-9 covers partition only | GAP: `JobOperator.stop`/restart (BILL-10) and `JobLauncherTestUtils` have no criterion (R2B-004) |
| 6 | Jackson 3 `MoneyModule` (`tools.jackson`), reject "abc" as 400 `VALIDATION_ERROR` | 01 s4.7 | yes | S0-6 | OK |
| 7 | Hibernate 7 `AttributeConverter<Money,BigDecimal>`; `ddl-auto=validate` accepts the committed DDL (uuid, numeric(20,2), timestamptz, identity) | 01 s4.7, s3.3, PI-09 | converter yes; validate no | none | GAP (R2B-004) |
| 8 | Security 7 resource server, issuer + audience validator, `AuthorizationManager` advisor for custom annotations, problem+json 401/403 | 01 s4.4 | yes | S0-11 | OK |
| 9 | Retry API (`@Retryable`/`RetryTemplate`) | 02 s5.1, 04 s5.3 | yes | S0-10 | OK |
| 10 | springdoc 3.x, `@MockBean` replacement | 01 s4.12, S0-12 | yes | S0-12 | OK |
| 11 | Micrometer/OTLP/structured JSON log property names (`management.otlp.tracing.endpoint`, ECS logs) | 01 s4.11, I-OBS-001 | blanket only ("sections 4.2-4.14") | none | GAP |
| 12 | Testcontainers 2.x API: `new PostgreSQLContainer<>("postgres:16")`, `KafkaContainer` | 07 s1.5 | no | S0-12 "module names" | FACT-FORM claim (R2B-004) |
| 13 | Gradle plugins `info.solidsoft.pitest 1.15.0`, `org.gradle.test-retry 1.5.10`, pitest JUnit5 plugin 1.2.1 | 07 s1.3 | only the JUnit5 plugin | S0-1 ("pin latest") | PARTIAL |
| 14 | Compatibility of jqwik, REST Assured, WireMock, ArchUnit, datasource-proxy with the Boot 4 test/Jackson 3 stack | 01 s4.1, 03 s9.2, 04 I08 | no (06 s9 lists datasource-proxy; 03/04 do not) | S0-1 lists jqwik, ArchUnit in the build only | GAP |
| 15 | Per-module Flyway instances, custom history table per schema, `flyway-database-postgresql`, order and validate-on-migrate with later platform versions | 00 s6, 01 s3.0 | yes (06 s9 "Flyway") | S0-3 | OK |
| 16 | `spring.jpa.open-in-view`, `hibernate.jdbc.time_zone`, second-level cache properties | 01 s3.3 line 279 | no inline | none | covered only by the blanket |
| 17 | DelegatingDataSource wrapper setting session `app.org_id` with Hikari | 01 s4.3 | yes | S0-7 | OK |

Spec statements presented as fact that depend on the above: items 2 (00 s4), 12 (07 s1.5), 11 and 16 (blanket only). Recommendation: tag them and add the criteria to the split spike.

---

## 5. Schedule realism

### 5.1 Recomputed estimates (script `dag.py`)
01 33.5 d (21 tasks); 02 49.0 (14); 03 50.5 (19); 04 62.0 (29); 05 43.0 (15); 07 79.0 (16, of which TM-15 6 d tier 2). Total 317.0; v2.0 scope 311.0. Each equals the spec's own figure.
Critical path inside each spec (declared edges): 01 21 d (as claimed); 02 25 d (LG-1 -> 2 -> 3 -> 5 -> 6 -> 11 -> 14; spec text omits LG-11); 03 26 d (spec says 21); 04 24 d; 05 23 d (as claimed); 07 27 d (TM-03 -> 04 -> 05 -> 09 -> 15). Across specs, declared edges only: 35 d (T0-SPIKE -> PI-01 -> 02 -> 04 -> 05 -> LG-1 -> 2 -> 3 -> 5 -> 6 -> 11 -> 14). With the undeclared edges of 1.4: 59 d (ends at TM-12).

### 5.2 Assumptions (all stated; change them and the result moves)
1. Calendar: 2026-11-16 to 2026-12-31 = 34 working days (S1-S6 5 each, S7 4). 2026-12-25 is a holiday for the two human reviewers (agents are not affected).
2. Capacity: 6 parallel Claude Code agent workstreams, each doing one task at a time; 2 human reviewers.
3. A spec "day" is an ideal engineer-day for one agent session plus review (01 s6). Realistic duration = 1.3 x the estimate (rework after review, CI waits, 2 reviewers for about 3 PRs per day: each reviewer is busy about 80 % of the time). 1.0 and 1.5 are shown as sensitivity.
4. `T0-SPIKE` takes 4 working days (spec: 2) and nothing except TM-03/LG-13 (v1-side) starts before it ends.
5. `TF-1` (contract fakes, 3 d) is added after PI-01 and removes the fake-driven edges; LG-1, BILL-01, INV-1, NOT-1, CUST-1 need only PI-02 (+PI-04); HTTP tasks need PI-07/PI-10 as listed in 1.4.
6. No v1 snapshot is available before 2027 (R2B-008): golden master, migration and cutover are tier 2.
7. Greedy list scheduling on the critical-path priority (script `tier1*.py`); no task is interrupted; review latency is inside the 1.3 factor.

### 5.3 Result
- Full v2.0 scope (311 d): impossible. Unlimited workers need 35 working days even with zero rework; 6 workers need 53.5 days at factor 1.0 and 69.6 days at 1.3 (declared edges), 61 and 78 days with the undeclared edges. Upper bound of work that can be completed by 2026-12-31 at factor 1.3 with the declared edges and a free choice of tasks: 140.5 ideal days (48 tasks), i.e. at most 45 % of the scope.
- No module reaches the Definition of Done (`00` s8) by 2026-12-31: golden master (item 5), full E2E and performance gates are tier 2 for every module. Cutover (one clean shadow cycle) is out of 2026.
- Recommended tier 1: 47 existing tasks + `TF-1` = 48 tasks, 112 ideal days (01 24, 02 22, 03 19, 04 37, 07 7, TF-1 3). Planned finish: working day 32.6 at factor 1.3 (leaves 1.4 days), day 24 at 1.0, day 38 at 1.5 (then LG-6, CUST-7, TM-02 slip). Treat LG-6, CUST-7, TM-02 as tier-1 stretch; the other 45 as the commitment. Average busy streams per sprint: S1 1.4, S2 4.3, S3 5.9, S4 6.0, S5 6.0, S6 5.1, S7 1.0.

### 5.4 Tier 1 sprint outline (factor 1.3; lanes A-F are the 6 agent streams; a task is listed in the sprint in which it ends)

| Sprint | Window | Task ids (lane) | Parallel streams used |
|---|---|---|---|
| S1 | 11-16..11-22 | T0-SPIKE (A, split T0a/T0b). Humans: close R2B-001..005, decide Q1/Q3/Q5; write briefs for PI-01..03, TF-1, BILL-02..05. Filler if ops provides a snapshot by 11-18: TM-03 (not counted) | 1 (+human) |
| S2 | 11-23..11-29 | PI-01 (A), PI-02 (D), PI-03 (E), BILL-02 (B), BILL-03 (B), BILL-05 (C), CUST-2 (C) | 4-5 |
| S3 | 11-30..12-06 | TF-1 (A), PI-04 (D), PI-05 (D), PI-09 (E), LG-1 (C), BILL-04 (B), BILL-06 (C), BILL-17 (F), CUST-1 (E), TM-00 (F) | 5-6 |
| S4 | 12-07..12-13 | PI-06 (D), PI-07 (E), PI-10 (D), LG-2 (B), CUST-3 (E), CUST-5 (C), BILL-01 (F), BILL-07 (F), BILL-12 (B), TM-01 (A) | 6 |
| S5 | 12-14..12-20 | LG-3 (A), PI-11 (D), PI-12 (D), CUST-4 (F), BILL-08 (E), BILL-11 (B), BILL-22 (A), BILL-23 (C) | 6 |
| S6 | 12-21..12-27 | LG-4 (F), LG-5 (B), LG-7 (A), CUST-6 (C), BILL-09 (D), BILL-10 (E), BILL-13 (B), BILL-18 (C), PI-20 (F), TM-02 (D) | 5-6 |
| S7 | 12-28..12-31 | RC verification and fixes (humans + agents); stretch: LG-6 (A), CUST-7 (E) | 1-2 |

Tier-1 content: platform skeleton, org/role/user/account masters (PI-20), ledger posting, reversal, periods, balances and sequences, customers/tariff/connection/meter/reading core, billing calculator, bill run with retry/isolate/cancel, meter-reading use cases, receipts P1-P4 and unrecognized settlement, plan-posting handlers P15-P19 (driven by `FakeChargePlan*`/event records), reconnect, account listeners, read/print APIs, plus the test infrastructure and tenancy suites.

Tier 2 (moves out, with reason): 01 PI-08, PI-13, PI-14, PI-15, PI-16, PI-17, PI-18, PI-19 (OpenAPI drift, login endpoints, print config, geography, hardening, mapping, file/secret ports); 02 LG-6* (stretch), LG-8, LG-9, LG-10, LG-11, LG-12, LG-13, LG-14 (operator entries, chart/P&L, test completion, migration, golden master, perf); 03 CUST-7* (stretch), CUST-8..CUST-19 (selection, charge plans CUST-10/11 - needs a replacement test via `FakeChargePlanQuery`, parties, REST completion, GM, perf, E2E); 04 BILL-14, 15, 16, 19, 20, 21, 24, 25, 26, 27, 28, 29; 05 all 15 tasks (INV-1..9, NOT-1..6); 07 TM-03..TM-15. Consequence: no loans, funds, recoveries, concessions or new-connection payments are created in the RC build, no inventory, no SMS/e-mail, no migration.

---

## 6. Consolidated open questions (deduplicated; DEFAULT-NEEDS-HUMAN, STOP-AND-ASK, and new)

"By" = sprint in which the answer must exist for the tier-1 plan of 5.4; "T2" = needed only for tier-2 work.

| ID | Question | Default | Blocks | Who | By |
|---|---|---|---|---|---|
| Q1 | A-GLB-01 / D-014: front end consumes money as strings with 2 decimals | strings; input string or number | PI-03, all REST DTOs | front-end | S2 |
| Q2 | A-GLB-02 / D-020: front end can send `Idempotency-Key` on every POST/PUT/PATCH/DELETE | required, 400 if missing | PI-07, every controller test, E37 | front-end | S3 |
| Q3 | A-GLB-03, A-PLT-01/02/04: Boot 4 / Modulith 2 / Batch 6 / Jackson 3 details (STOP-AND-ASK until spike) | spike result | T0-SPIKE and all PROVISIONAL items | tech lead | S1 |
| Q4 | D-004 rows 16-18, D-005: account model (masters in identity, registry fed by billing, `LedgerDirectory` in billing) | as decided | PI-20, BILL-22, LG-2 | finance | S2 |
| Q5 | D-038 / D-046 / D-075: tier split, calendar, owner of `08-delivery-plan.md`, cutover tooling | section 5 plan | all briefs (`tier`, `sprint`), TM-15 | tech lead + product owner | S1 |
| Q6 | D-040 / A-PRM-01: permission grants for v1 endpoints with empty `@RequirePermissions()` | grant to every role that uses the screen | PI-20, PI-17, BILL-24 and all billing/inventory controllers | product + customer admins | S4 |
| Q7 | A-IDN-02: OBSERVER semantics (READ + `OPERATOR_LEDGER_ENTRY_FULL`, every org) | v1 behaviour | PI-05, PI-10, PI-11, E2E-CUST-13 | product | S3 |
| Q8 | A-IDN-01: org columns `registrationNumberOfDepartmentBR`, `divisionalSecretariat`, `accountId` | `''`, optional | PI-10 | product | S4 |
| Q9 | A-IDN-06 / A-IDN-07: cash-account `openingBalance` PATCH stored but never posted; income-account `type` immutable | as stated | PI-20 | finance | S5 |
| Q10 | A-IDN-09: duplicate account codes per org in production (STOP-AND-ASK if found) | unique index, anomaly report | PI-17, PI-20, migration | finance + engineering | T2 |
| Q11 | A-IDN-11: same e-mail in two orgs | rejected `EMAIL_ALREADY_EXIST` | PI-12 | product | S5 |
| Q12 | A-IDN-13: unreviewed endpoint details of 01 s5 (STOP-AND-ASK on mismatch) | implement as written | PI-10..PI-15 | engineering | S4 |
| Q13 | A-IDN-04 + new: who provides the anonymised v1 MySQL snapshot and by when | none | TM-03/04/05/09, LG-13, CUST-15, BILL-28, INV-9 GM, PI-17 | ops | S2 if golden master is wanted in 2026; else T2 |
| Q14 | A-LED-03: `isOld` rows exist in production (STOP-AND-ASK before any migration) | legacy stream kept | LG-12, TM-07, any migration run | finance | T2 |
| Q15 | A-LED-01 / D-026: unequal pairs in production | `REJECT`; `ACCEPT_AND_LOG` for migration | LG-3, LG-12 | finance | S3 (default is safe), T2 for data |
| Q16 | A-LED-02: no caller relies on cross-request `tempTransactionId` grouping | explicit `txnGroupKey` | LG-3 | engineering | S3 |
| Q17 | A-CUS-01: tariff quirks Q1/Q2 are wanted | legacy (`strictLegacy=true`) | CUST-5, BILL-04 | finance | S3 |
| Q18 | A-CUS-02: agent/supplier/employee rules beyond 03 s5.8 (STOP-AND-ASK) | implementer reads v1 services first | CUST-12 | engineering | T2 (CUST-12 is tier 2) |
| Q19 | A-CUS-03: `current_posted_installment` unused | dropped | CUST-11 | engineering | T2 |
| Q20 | A-BIL-01 / D-044 / A-MIG-16: penalty type NONE stores 0.00 | 0.00; GM-S31 decides | BILL-04 | finance | S3 |
| Q21 | A-BIL-05: v1 bugs Q4, Q5, Q6, Q7, Q10, Q11 are intended | all flags true (v1) | BILL-05, 06, 12 | finance | S3 |
| Q22 | A-BIL-02 / D-047: second settlement of an unrecognized receipt rejected (409) | 409 `CONFLICT` | BILL-13 | finance | S5 |
| Q23 | A-BIL-03 (narrowed by this report to P6, P8, P9, P11): recipes match v1 | spec | BILL-14, 15, 16 | engineering | T2 |
| Q24 | New (R2B-007/011/012/013): approve as INTENTIONAL: second receipt reversal rejected, cash-transfer missing balance -> 400, concession re-approve rejected | INTENTIONAL | BILL-12, BILL-16, CUST-10 | finance | S4 |
| Q25 | D-053: caps DEV-A09 (20,000 rows), DEV-A10 (200 items), DEV-A11 (1,000 rows) acceptable | as registered | BILL-11, 21, 25 | product + front-end | S5 |
| Q26 | D-065: which number is the complaint contact number (`mobileNumber1`) | `mobileNumber1` | CUST-19, INV-8 | product | T2 |
| Q27 | A-INV-01 (05 OQ-5..8): product code uniqueness, PO PENDING -> GRN allowed, complaint SMS off | as stated | INV-2, INV-4, NOT-4 | product | T2 |
| Q28 | A-NOT-03: complaint SMS texts (none in v1) | consumer disabled | NOT-4 | product | T2 |
| Q29 | D-031: reading preview parity only; D-032: no tariff versioning | parity | CUST-5, CUST-7 | product | S3 |
| Q30 | D-035 / A-OPS-01: signed-URL TTL PT15M, Firebase Storage | as stated | PI-18, CUST-4 | ops | T2 |
| Q31 | D-043 / A-OPS-02: bill-run SLO (50,000 in 6 min; CI gate 10,000 in 2 min), volumes, RPO 5 min / RTO 60 min | hypotheses | BILL-29, TM-12, TM-14 | ops | T2 |
| Q32 | D-074: migration reload mode may rewrite ledger rows of not-yet-cutover tenants | accepted | TM-06, TM-07 | tech lead + finance | T2 |
| Q33 | A-MIG-02/09/14/15/17/20: v1 TZ, empty complaint money columns, table names, dropped receipt columns, empty `receipt_unrecognized`, missing `cusId` | defaults of 07 | TM-03, TM-06, TM-07 | ops / product / finance | T2 |
| Q34 | A-MIG-11: finance approves rounding differences <= 0.01 as ROUNDING | HALF_UP | TM-05, TM-09 | finance | T2 |
| Q35 | A-PLT-03 / A-PLT-06 / A-OPS-03: production DB roles and secrets, one `SOFTWATER_SECRET_KEY`, gateway rate limiting | as stated | PI-02, PI-19, NOT-1 | ops | S4 for roles, T2 otherwise |
| N1 | New (R2B-005): ledger data-access technology | `JdbcClient`/`NamedParameterJdbcTemplate` | LG-3, LG-5, LG-7 | tech lead | S1 |
| N2 | New (R2B-018): path of the read-only v1 repo for implementers | none | all cards citing v1 | tech lead | S1 |
| N3 | New: reviewer ownership and review SLA (2 reviewers for 6 streams; Dec 25 holiday) | 1 working day | the 1.3 factor | tech lead | S1 |
| N4 | New (R2B-002/006): Jira project key and epics (`SW-4`, `jira/epics.yml`) | none | brief front matter | product | S1 |
| N5 | New (R2B-008): staging environment, v1 sandbox with `libfaketime`, v1 baseline run | none | TM-04, TM-10, TM-12, TM-14 | ops | T2 |

---

## What was not verified
- Anything that depends on the real Spring Boot 4 / Framework 7 / Jackson 3 / Hibernate 7 / Modulith 2 / Batch 6 / Flyway artifacts (section 4); the spike result is unknown.
- That `schema/**` applies on Postgres 16 and that `contracts/` compiles: I did not run `tools/validate-schema.sh` or `contracts/compile.sh` (another verifier covers cross-spec symbols and tables); the only tool run was `node tools/lint-briefs.js` (0 briefs).
- Symbol-level consistency of contract types with every card (other verifier). I only checked that every `ErrorCode.X` named in a card exists in `ErrorCode.java` (0 missing of 78 codes).
- v1 behaviours outside the 37 listed, in particular 04 P6, P8, P9, P11, the bill calculator R5-R11, budget/dashboard/agent report, customer NIC conversion, geography and organisation CRUD, SMS template strings (05 B3), `trigger.migration.ts` for connection and ledger, and the 141 bill-print fields. Production data (isOld rows, unequal pairs, duplicate codes) is not available.
- The sprint simulation is a greedy list schedule with a flat 1.3 factor; it models neither reviewer queueing in detail nor task interruptions, so real finish times can be later.
- Task counts of READY / RWN / NOT READY are judgement calls from reading cards and the generic rules above; only the DAG, the totals, the critical paths and the E2E id cross-check are machine-derived.
