VERDICT: PASS WITH FIXES

All three mechanical gates pass (contracts javac clean on 166 files; `validate-schema.sh` PASS on 128 tables; `validate-mapping.sh` PASS with 1,321 mapping rows, M1-M8 zero violations, v1 and v2 reconciliation queries parse). The round-1 findings are resolved in substance: 48 of 50 are FIXED (V-043 only in text, not re-checked against v1, which is outside my scope), 2 are PARTIALLY fixed (V-030 by design until the Boot 4 spike passes; V-040 because one critical-path figure is still wrong), none are NOT FIXED or REGRESSED. The module graph implied by specs 01-05 and 07 is a subset of the allowed-edges table in `00-ARCHITECTURE.md` s4, is acyclic, and the contracts source imports only `platform::api`. Every error code, permission, event payload, FQN and `Type.method` reference in the specs resolves against `contracts/` and `schema/`. What stops this being a clean PASS: (1) six v1 behaviours that read the ledger (connection-report x3, bill-report utility-bill, connection detail with balances, agent-app connection view) have no owning spec section although 03 claims billing has them; (2) the architect's Part F follow-up edits to spec 07 (D-072..D-075) were not applied; (3) spec 04 has no task that owns billing's 293 rows of `schema/mapping`; (4) the normative `schema-check` rule 4 ("the LAST migration contains grant_app") is violated by the architect's own DDL in four modules, so the CI job would fail on its first run. No BLOCKER; four MAJOR; eleven MINOR.

## Findings

| ID | Severity | Location | Finding | Required fix |
|---|---|---|---|---|
| R2A-001 | MAJOR | 03 s1.2 table l.27 ("connection reports -> billing facades, 04 s8A"); 03 l.319, l.326; 04 s8A (l.403-419); v1 `connection-service/src/connection/connection-report/connection-report.controller.ts:68-98`, `ledger-service/src/bill/bill-report/bill-report.controller.ts:28-35`, `connection-service/src/connection/connection.controller.ts:125-149`, `connection.service.ts:896-910,960` | Orphan behaviours that read ledger data. (a) `POST :orgId/connection-report/{connection-directory,connection-balance,connection-lending-balance}` (service calls `ledgerProxy.getBalances`): zero hits for `connection-balance`, `connection-lending-balance`, `connection-directory` in any spec or mapping; 03 says billing hosts them, 04 s8A does not. (b) `POST :orgId/bill-report/utility-bill` (v1 `bill-report.service.ts` uses `LedgerService`/`LedgerRepository`): zero hits for `utility-bill`/`bill-report`. (c) `GET /connections/{id}?withLendingAndNormalBalance=true` (ledger lending + normal balance): the param appears nowhere; 03 l.319 lists only `withInstallments`. (d) `GET /connections/agent/{id}` (`findByIdToAgentApp`, latest ledger record): no hit for `agent-app`/`ToAgentApp`. (e) `GET /connections/{id}/doc-counts`: 03 l.326 says "billing adds receipts/invoices", 04 has no doc-counts. 03 cannot call ledger, so only billing can own these. | Add rows to 04 s8A (billing facade over `ConnectionQuery` + `BalanceQuery`/`StatementQuery`) with permission, tests and a task (or an explicit `Deviations` entry dropping them); extend 03 l.319/326 and the 03 row of s1.2 to point at the new rows. |
| R2A-002 | MAJOR | 07 `## Requests to architect` (l.1160-1167), s3.7, D6 (l.1098), `schema/mapping/not-migrated.csv` rows 44-46; `06-resolutions.md` Part F.1/F.2 | The Part F follow-up edits for D-072..D-075 were not applied to 07: R-07-1..R-07-4 are still listed as open requests (F.1 item 5 says replace by "none open"); rule `R-RCPT-NULLDATES`/anomaly `RECEIPT_DATE_NOT_NULL` appears in no spec or CSV (`grep` hits only 00-DECISIONS and 06-resolutions); `ReloadModeGuardIT` and ArchUnit rule `noDisableTriggerOutsideMigrate` appear nowhere; 07 D6 does not cite DEV-B14 or the six guards of D-074; `not-migrated.csv` still says "REQUEST R-07-1" for `postedAt/rescheduledAt/repostedAt`. | Apply 06-resolutions F.1 items 1-5 (3 spec edits, 1 CSV edit, 2 tests added to TM-02/TM-06). |
| R2A-003 | MAJOR | 04 (no migration task; `grep -ci migrat` finds only balance-migrator/migrated-balance text); `schema/mapping/v1-to-v2.csv` (293 rows target `billing.*`); `06-resolutions.md` F.2 item 2; D-073 | Spec 04 has no section or task that owns the billing rows of `v1-to-v2.csv`/`not-migrated.csv`/`generated-columns.csv`. 01 (PI-17), 02 (LG-12), 03 (CUST-15), 05 (INV-9) each have one. Billing is the largest module (23 tables) and `MappingCoversSchemaIT` will fail on any billing DDL change with no owner. The F.2 note "receipt dates dropped (D-072), `created_at` is posting time" is also absent from 04 R6/P1. | Add a billing mapping task (or extend BILL-28) with acceptance `bash tools/validate-mapping.sh` and the D-072 note. |
| R2A-004 | MAJOR | `06-contracts.md` s6.5 rule 4; `00-ARCHITECTURE.md` s6; `schema/ledger/V4__ledger_rls.sql`, `schema/inventory/V3__inventory_guards.sql`, `schema/billing/V3__billing_rls.sql`, `schema/notifications/V2__notifications_rls.sql`, `schema/platform/V4__platform_tooling_schemas.sql` | Rule 4 says "the LAST migration of each module contains `call platform.grant_app('<schema>')`". My implementation of rules 1-6 over the real files reports 5 violations: the last migration of ledger, inventory, billing, notifications has no `grant_app` (they only enable RLS / add guards, no tables), platform V4 calls `grant_app('ops')` only. 00 s6 states the weaker rule "every table-creating migration ends with grant_app" which the DDL satisfies. The script `tools/ci/check-schema.sh` (task PI-02) written from 06 s6.5 verbatim fails on day one. (Rules 1,2,3,5,6 are clean.) | Reword 06 s6.5(4) to the 00 s6 form: "every migration that creates a table ends with grant_app and no table is created after the last grant_app of the module". |
| R2A-005 | MINOR | 03 l.279 | `UserApi.create(new CreateUser(orgId, Role.CUSTOMER, ...))`: `platform.api.security.Role` has USER, ADMIN, AGENT, OBSERVER only (also v1 `role.const.ts`). Does not compile. | Name the intended role (`Role.USER`) or state that customers get no login role. |
| R2A-006 | MINOR | 03 `## Deviations` (l.457-467) vs `00-ARCHITECTURE.md` s9 | 03 uses local ids `DEV-1,2,3,5,6` in the same namespace as the register (`DEV-A..`, `DEV-B..`). DEV-3 duplicates DEV-B04 and DEV-5 duplicates DEV-B06; DEV-1 (single `plan_installment` table), DEV-2 (reconnect, fund voucher, credit invoice, migrator, reading entry, `withBalance` moved to billing) and DEV-6 (default-deny where v1 had empty permission lists) are not in the register. Architecture rule: "unregistered deviations fail review". | Rename to `D-CUST-DEV-n` or register DEV-1/2/6 as DEV-B15..B17 and cite the existing ids for 3 and 5. |
| R2A-007 | MINOR | `00-ARCHITECTURE.md` s9 last paragraph; 07 s2.8; 02 D-L2..D-L15; 05 D-INV-01..16, D-NOT-01..06; 03 D-CUST-01..12 | 00 says behavioural deviations "are tracked in the diff-decision log of 07", but 07 contains zero references to `D-L`, `D-INV`, `D-NOT`, `D-CUST` and its log (`golden-master/decisions/diff-decisions.yml`) has no seed or import rule. D-CUST-09 is a numbering gap (01-08, 10-12). | Add a 07 rule: every `D-*` id in specs 02-05 has a `GM-D-` entry (or `n/a`), checked by `check-diff-decisions.js`. |
| R2A-008 | MINOR | 03 l.612 | Stated critical path 21 days (CUST-1 -> 5 -> 6 -> 10 -> 11 -> 16). From the Prereq lines the longest chain is 26 days: CUST-1(2) > 3(2) > 4(3) > 6(4) > 10(6) > 11(3) > 13(3) > 17(3); CUST-13 requires CUST-3..12 and CUST-17 requires CUST-13, 14. All totals (01 33.5, 02 49, 03 50.5, 04 62, 05 43, 07 79) recompute exactly; this is the only wrong derived figure. | Correct to 26 days or change the Prereq lines. |
| R2A-009 | MINOR | 02 LG-12 l.668 ("`tools/migrate` skeleton from spec 07 (X-tasks)"); `06-contracts.md` s10 ("07 tooling follows its own X-tasks"); 01 l.296, l.331 ("07 X2") | 07's tasks are `TM-00..TM-15`; `X1..X16` are work-steps in 07 s9.1, not tasks. LG-12 cannot link to a task id. | Replace by `TM-06` (and `TM-01` for X2). |
| R2A-010 | MINOR | 07 s9.2 alias column ("`T1..T15` ... collide with 01's `T1..T19`"); 01 "Old id" column (T1..T17); 05 B3 event ids `E1..E7`; 07 `E01..E42` | Primary task ids are globally unique (114 tasks, 0 duplicates, 0 cycles) but the alias namespaces `T1..T15` (07) and `T1..T17` (01) overlap by design, and 05's event ids `E1..E7` read as 07 scenario ids `E01..E07`. A tool keyed on aliases (Jira import, `SpecCoverageTest`) collides. | Prefix 07 aliases (`TMX-1`) or drop them; rename 05 B3 rows `EV-1..EV-7`. |
| R2A-011 | MINOR | `06-contracts.md` l.4 ("165 files"), s7a l.253 ("DEV-A01..A08") | Stale numbers: `contracts/` has 166 files (compile.sh output; 06-resolutions says 166); the register has DEV-A01..A11 (00 s5 and 07 D4 already say A11). | Fix both. |
| R2A-012 | MINOR | `contracts/.../ledger/api/BalanceQuery.java:60` ("At most 5_000 keys per call"); C-6; DEV-A04; DEV-A08 | `BalanceQuery.balances` accepts 5,000 keys, above the 2,000 bulk bound of C-6/DEV-A04; DEV-A08 covers only `BillableFilter.excludeConnectionIds`. C-6 permits a javadoc bound, but the register is meant to list every exception to the 2,000 rule. | Lower to 2,000 or add a DEV-A12. |
| R2A-013 | MINOR | `06-contracts.md` s10 fake list; 04 BILL-25/26 l.853; 01 l.836, l.447; 07 l.189 | Fakes used but not in the required list: `FakeProfitAndLossQuery` (04, and no `FakeChartOfAccountQuery`, `FakeStatementQuery`, `FakePeriodApi` although 04 consumes `ChartOfAccountQuery`), `FakeGeographyReferenceGuard` (01; rule says the defining module ships the fake). Naming conflict: 01 `MutableClock` vs 06 `MutableBusinessClock` (07 uses both). | Extend the list and use one clock name. |
| R2A-014 | MINOR | `00-ARCHITECTURE.md` s5 Idempotency vs 01 s5 l.540, 03 l.308, 06 s7a | 00 limits `@Idempotent(required=true)` to endpoints that "create, post, reverse, close, approve or settle"; 01 and 03 apply it to "every POST/PUT/PATCH/DELETE" (06 s7a: "every state-changing endpoint"). Implementations and the OpenAPI snapshot will differ on plain PATCH/PUT edits. | State one rule in 00 s5 and reference it from the others. |
| R2A-015 | MINOR | `00-ARCHITECTURE.md` s1, s11, D-075; 07 s5, TM-15; `jira/tasks/` | `08-delivery-plan.md` is referenced as the owner of the calendar, tier split and TM-15 but does not exist; `jira/tasks/` is empty although DoD item 7 requires task briefs. Effort total is 317 engineer-days (311 without the cutover tier) against an RC target 45 days away, with no calendar to reconcile them (round-1 section 6 conclusion is unchanged). | Write 08 before agents start; create the briefs. |

## 1. Round-1 findings V-001..V-050

Legend: FIXED / PARTIALLY / NOT FIXED / REGRESSED. Evidence is file + heading or line (post-reconciliation numbering).

| V | Sev (r1) | Status | Evidence |
|---|---|---|---|
| V-001 | BLOCKER | FIXED | One `ledger.api.PostingApi`/`PostingCommand`/`PostedEntry` in `contracts/`; grep of 02/04/05 for `PostCommand`, `SubLedger`, `reverseBySource`, `LedgerLine`, `PostedLine` finds only reconciliation-log rows; 02 l.159 states "no Side, SubLedger, MAIN"; sourceType/sourceRef, `postBatch`/`reverseBatch`, `outstandingLegacyCompat(Batch)`, `migratedBalance` exist in `PostingApi`/`BalanceQuery`. |
| V-002 | BLOCKER | FIXED | Old names (`BillableConnectionQuery`, `BillingSnapshotQuery`, `BillingSourcePosting`, `ReadingRecorded`, `ConnectionPrintQuery`, `InstallmentPostingApi`, `UserCommands`) appear nowhere outside log rows; flow fixed in 06 s4.3 (billing calls `MeterReadingApi.record`); `MeterReadingRecorded` is informational (03 l.168-169). |
| V-003 | BLOCKER | FIXED | 05 l.275 and l.358: inventory has no `postDueInstallments`; billing posts one entry per bill (04 R9); `InvoiceBillingApi.loadScheduled/markPosted/unpostByBills` in contract; 06 s4.1-4.2. |
| V-004 | BLOCKER | FIXED | 04 s7A P15-P20, s7B P21-P24, tasks BILL-17..21; each of the six customers events appears 4-5x in 04; `fund_voucher`, `credit_invoice`, `meter_reading_balance_migration_log` exist in billing DDL and 04. |
| V-005 | BLOCKER | FIXED | 04 s7C (`OperatorEntryApproved` listener), s7D (`LedgerDirectoryAdapter`), s8A (budget/dashboard/agent report/production cost); tasks BILL-22, 25, 26. |
| V-006 | BLOCKER | FIXED | Masters in identity: DDL `schema/identity/V4__identity_account_masters.sql`, task PI-20, contracts `CashAccountQuery/ExpenseCategoryQuery/IncomeAccountQuery` + `AccountDefined/Renamed/Deactivated`; D-004 rows 16-18; ledger has no identity import. |
| V-007 | BLOCKER | FIXED | Grep for `V<n>_<m>`, 4-digit versions, `R__` in 01-05, 07: none; 24 real files named `V<n>__name.sql`, per-module versions 1..n gap-free (my rule 1-2 check); all file names cited in specs exist (only `V9__migration_support.sql` is cited, as deleted); `validate-schema.sh` applies all in order. |
| V-008 | BLOCKER | FIXED | No `3.5.0`, `spring-boot-starter-web`, `springdoc 2`, `com.fasterxml`, `@MockBean` in specs (one S0-12 mention); 01 s4.1 defers to T0-SPIKE, 19 "PROVISIONAL" markers. |
| V-009 | BLOCKER | FIXED | Graph check (section 4): all spec-derived edges are inside 00 s4; `notifications.api`/`ConnectionContactQuery` removed (05 l.73); `BackgroundTaskStatusChanged` and `TaskRetryHandler` live in `platform.api`; 02 l.196 "no OrgCreated listener". |
| V-010 | MAJOR | FIXED | Specs: only `enable_tenant_rls`/`grant_app` (02 l.317, 03 l.624); DDL: the only `create policy` are the 4 tables in `rls-exceptions.txt`; `platform.current_org()` uses `nullif(...,'')`; `softwater_migrator` appears only as "removed". `validate-schema.sh` structural checks: none. |
| V-011 | MAJOR | FIXED | `OrgId`, `platform.Money`, `OutboxWriter`, `ErrorCodes`, `ApiException`, `platform.storage` appear nowhere (01 l.159 states no `OrgId`); `FinancialPeriods`, `SecretCipher`, `FileStorage`, `AuditLog`, `TenantContext.zoneId/requireOrg` in contracts. |
| V-012 | MAJOR | FIXED | D-014; 03 l.308, 04 s8, 05 l.368, 06 s7a all "strings with 2 decimals"; no "JSON number" money rule remains (01 l.445 is about counts/readings). |
| V-013 | MAJOR | FIXED | No `size=`/0-based text outside D-L15 history; 02 E2E-LEDG-05 and 05 l.367 use `page`/`pageSize`. |
| V-014 | MAJOR | FIXED | Catalogue (78 rows) == `ErrorCode.java` (78 constants, statuses identical); no spec uses a code outside it (script, section 5); `ORG_MISMATCH`, `IDEMPOTENCY_KEY_REQUIRED`, `PAGE_SIZE_TOO_LARGE`, `PERIOD_CLOSED`, `UNBALANCED_ENTRY` appear only as "removed"; status adjacent to every code in specs equals the enum status (0 mismatches). |
| V-015 | MAJOR | FIXED | 07 rule 10 (l.812), E31 (l.917); 04 E2E-BILL-05; 03/05 follow `FORBIDDEN_ORG`/404. |
| V-016 | MAJOR | FIXED | `Idempotent` mentioned 9x (03), 13x (05), 14x (04), 14x (02); every non-read mutating route row in 03/04/05 has idempotent = yes; the exceptions are read-only POSTs and the 03 rows served by billing. See R2A-014 for scope wording. |
| V-017 | MAJOR | FIXED | Permission column in 03/04/05 tables never blank (scan of 228 route rows); every permission token is one of the 65 `Permission` names or a `Role` (script). |
| V-018 | MAJOR | FIXED | `schema/ledger/V1`: `check (amount >= 0 and (amount > 0 or book = 'AGENT'))`; 02 l.242, tests U-POST-AGT-ZERO, I-AGT-4. |
| V-019 | MAJOR | FIXED | 50 events in 06 s5 compared with the Java records: names, packages, producer module, header (eventId, orgId, occurredAt) and payload components identical (0 diffs); every `*Created/Posted/...` event name in specs exists in contracts except the retired `InstallmentsPosted`/`InvoiceAdjustmentCreated`, both stated as removed. |
| V-020 | MAJOR | FIXED | `validate-mapping.sh`: M1 (v2 target exists) 0 violations on 1,321 rows; every `schema.table(.column)` in specs resolves (section 3). |
| V-021 | MAJOR | FIXED | 07 l.574-576: `ORG<n>` -> `identity.org.code`, `connection.id` kept as text, table `bill_print`; `ORG_ID_NOT_UUID` only as a deleted name. |
| V-022 | MAJOR | FIXED | `tools/migrate` is the only tool (07 s3.1; 02 l.473; 01 PI-17; 03 CUST-15; 05 C5); old tool paths appear only in reconciliation logs. Residual: billing has no mapping task (R2A-003) and 07 Part F edits are unapplied (R2A-002). |
| V-023 | MAJOR | FIXED | 07 l.121 PIT targets `billing.calc`/`ledger.internal.posting` (the real packages); `billing.calculation` absent; 01 owns build files, 07 X2 extends (07 l.81, 01 l.296); precedence sentence at 01 l.492 and 07 l.134. |
| V-024 | MAJOR | FIXED | Module ids `E2E-<MODULE>-nn` (PLAT, IDEN, LEDG, CUST, BILL, INV, NOTIF); 0 bare `E<n>` ids left in 02/03/04 other than "(was E-n)" aliases; no ID family (U-, I-, IT-, T-, P-, C-, G-, S-) is defined in two of specs 01-05. See R2A-010 for alias overlap. |
| V-025 | MAJOR | FIXED | 07 l.930 lists the removed facilities (`?preview`, `X-Shadow-Clock`, `shadow_read_only`, `POST /entries`); E06/E15/E20/E24/E25 rewritten (l.1145); bill-run SLA aligned (D-043). |
| V-026 | MAJOR | FIXED | `billing.id_sequence` appears only as "no ..." (02 l.207, 04 l.551, 04 l.657); not in DDL; billing uses `ReferenceSequenceApi` (19 `ReferenceType` members). |
| V-027 | MAJOR | FIXED | 06 s8 normative; 01 has 11 `I-RLS-RUNAS` references; `platform.current_org()` returns zero rows on empty context. |
| V-028 | MAJOR | FIXED | 00 s9 DEV-A01..A11 each cited by the spec that relies on it; 07 D4 adds none. Residual: R2A-012. |
| V-029 | MAJOR | FIXED | `BalanceQuery.outstandingLegacyCompat` and `...Batch` in contract; used in 02 (12x), 04 (10x), 07. |
| V-030 | MAJOR | PARTIALLY | By design: every Boot-4-specific snippet is marked PROVISIONAL (01 19x, 02 4x, 04 3x) and gated by T0-SPIKE S0-1..S0-12 (06 s9). Still unverified until the spike passes. |
| V-031 | MAJOR | FIXED | `contracts/` exists, 166 files, `compile.sh` OK; rule P in 06 s10; no unknown prerequisite ids across 114 tasks, 0 cycles (section 5). Residual: R2A-009, R2A-013. |
| V-032 | MAJOR | FIXED | Readings are `int` in contract (`MeterReadingApi.RecordReadingCommand.value`, `ReadingView.value`), DDL `integer`, 05 D-INV-08. |
| V-033 | MAJOR | FIXED | Property `softwater.ledger.compat.unbalanced-pairs` (02 l.431, 598), `compat_unbalanced` column, D-L8 gated on audit 10.1(b), A-LED-01. |
| V-034 | MAJOR | FIXED | No `effective_from`/`valid_from` in customers DDL or mapping; 03 DEV-7 withdrawn. |
| V-035 | MAJOR | FIXED | 07 GM-S31..S39 and E37..E42 (idempotency replay, observer, bill print, org notice); 01 I-BP-005, I-ORG-009, I-IDEM-006, E2E-IDEN-OBS; 03 IT-IDEM-CUST. |
| V-036 | MINOR | FIXED | 01 T3 l.715-727 prerequisites and out-of-scope lines: `TenantAccessFilter` moved to PI-10, principal types in contracts. |
| V-037 | MINOR | FIXED | No "28 v1 codes" text; "31 v1 codes (+INVALID_ORG)". |
| V-038 | MINOR | FIXED | `@PreAuthorize` appears only in "no @PreAuthorize" rules (01 l.522, 02 l.351). |
| V-039 | MINOR | FIXED | Full DDL in `schema/customers/V1..V5`; `customer_log.org_id` not null (structural check: no `ORG_ID_NULLABLE`). |
| V-040 | MINOR | PARTIALLY | Totals recomputed from task tables: 01 33.5 (21 tasks), 02 49 (14), 03 50.5 (19), 04 62 (29), 05 43 (15; 28+15), 07 79 (16; 73+6) all match the claims; 01 critical path 21 matches. 03 critical path is wrong (R2A-008). |
| V-041 | MINOR | FIXED | Redis/rate-limit text gone except 07 l.258 (v1 sandbox compose for the Bull queue) and "withdrawn" rows. |
| V-042 | MINOR | FIXED | 00 s5 Events: "domain noun + past participle, no module prefix". |
| V-043 | MINOR | FIXED (text) | 02 now cites `trigger.migration.ts:33-52` (the verifier's figure) and 04 `bill.service.ts:793-827`; not re-checked against v1 (other verifier). |
| V-044 | MINOR | FIXED | 03 s5.2.2: preview returns rows only for the zero-difference case (D-031). |
| V-045 | MINOR | FIXED | `ux_bill_run_one_active (org_id)` in DDL, 04 l.913, 07 CH7. |
| V-046 | MINOR | FIXED | D-044/A-BIL-01 (`NONE` -> 0.00), 07 GM-S31 captures what v1 stored. |
| V-047 | MINOR | FIXED | 00 s3 lists `outbox`, `migration`, `ops` under platform; DEV-B12. |
| V-048 | MINOR | FIXED | 00 s4 rule 2 and DEV-B11 name the single FK `identity.role_permission -> platform.permission`. |
| V-049 | MINOR | FIXED | Precedence stated in 01 l.492 and 07 l.134 (07 s1.4 is the target, 01 s4.13 stage one). |
| V-050 | MINOR | FIXED | Single rule in 02 s10.1 (`account_balance` = sum of lines, drift reported, D-L7); 07 l.640 defers to it. |

Counts: FIXED 48 (incl. V-043 text-only), PARTIALLY 2 (V-030, V-040), NOT FIXED 0, REGRESSED 0.

## 2. Symbol resolution (specs 01-05, 07 against `contracts/src/main/java`)

Method: parsed the 166 Java files into a type/method/constant index (`types.json`), then scanned the specs for (a) `com.softwater.*` FQNs, (b) short qualified names `<module>.api[.sub].Type`, (c) `Type.method` with and without parentheses, (d) `Type.NESTED` and `Type.CONSTANT`, (e) CamelCase names ending in Api/Query/Posting/Directory/Guard/..., (f) event-like names.
- 21 distinct `com.softwater` FQNs: all are packages or internal classes except `com.softwater.platform.api.money.Money`, which resolves in the right package. 51 short-form `<m>.api...Type` names: 0 wrong package, 0 missing (the one "miss" is the wildcard `inventory.api.event.Complaint*`).
- `Type.method` references: 0 unknown methods or constants. 11 argument-count differences, all shorthand that omits the leading `orgId` (02 l.304 `ReferenceSequenceApi.next`, 02 l.360 `LedgerDirectory.agentAccountCode(GENERAL)` vs `(orgId, agentUserId, Book)`, 03 l.355, 03 l.385, 04 l.297/307/317/331/352/414, 07 l.511). Not defects under C-3, listed for completeness.
- Names that are not contract types: `OrgSettingsQuery`, `InstallmentPostingApi`, `ConnectionContactQuery`, `BillRunApi` occur only in "removed/does not exist" sentences. One real miss: `Role.CUSTOMER` (03 l.279) = R2A-005. Fakes not in the 06 s10 list = R2A-013.
- Events: all 50 catalogued events exist as records in the stated package with the stated payload (0 diffs); every event record in `contracts/**/api/event` is in the catalogue.

## 3. Schema resolution (specs against real DDL)

Method: applied all 24 files to a throwaway `postgres:16` (same procedure as `validate-schema.sh`), dumped `information_schema` (128 tables, 1,461 columns), parsed DDL for sequences/functions, then scanned all specs for `schema.table`, `schema.table.column`, and backticked `table.column` pairs.
- Missing tables: 0. Missing columns: 0 (the only flagged pairs are non-DB: `run.type`, `customers.tariff.math` as a property name, v1-only tables `receipt_unrecognized`, `bill_discount_meta`, `users`).
- Names that look like schema objects but are not tables are all in negations ("no `billing.id_sequence`", "no `platform.document_sequence`", "`ledger.account_type_map` deleted"); `identity.org_code_seq` resolves to a sequence in `V1__identity_baseline.sql`.
- Table-count claims match: ledger 11, customers 29, billing 23, inventory 19 (18 tenant + `unit`), v1 tables 105.
- Tables not mentioned as `schema.table` in 01-05, 07: 47 are mentioned by bare name only (normal, specs reference the files). Six `platform.batch_job_*`/`batch_step_*` tables are named only through the wildcard `platform.batch_*` (01 l.245, l.1184). No table is unmentioned entirely. `schema/rls-exceptions.txt` entries all exist.
- My re-implementation of `schema-check` rules 1,2,3,5,6 over the files: clean. Rule 4: R2A-004.

## 4. Module graph

Method: each spec section was assigned to its module (01 s5 = identity; 02 = ledger; 03 = customers; 04 = billing; 05 A = inventory, 05 B = notifications), every contract type name occurring in it was mapped to its defining `module::interface` (`api` or `events`), negations ("does not exist", "removed") skipped.

Edges found, all permitted by 00 s4 unless noted:
- identity -> platform::api
- ledger -> platform::api
- customers -> platform::api, identity::api (identity::events allowed, only events defined in contracts are `Account*`/`OrgCreated`, consumed by billing)
- inventory -> platform::api, identity::api, ledger::api, customers::api
- billing -> platform::api, identity::api, identity::events, ledger::api, ledger::events, customers::api, customers::events, inventory::api
- notifications -> platform::api, billing::events, identity::events (and inventory::events for `Complaint*`, 05 E6)
- 3 hits outside the table were false positives: prose in 02 l.195/196/285/526 and 03 l.104/165 describing what ledger/customers do NOT do ("no OrgCreated listener", "may not import identity", "allocated by billing through `ReferenceSequenceApi`").

Acyclic: every edge points from a later to an earlier module in the fixed topological order platform, identity, ledger, customers, inventory, billing, notifications; SPIs invert only at the interface (ledger defines `LedgerDirectory` implemented by billing, identity defines `GeographyReferenceGuard` implemented by customers, platform defines `PrincipalLoader/OrgResolver/PrincipalEnricher/TaskRetryHandler` implemented downstream), which adds no import edge. `allowedDependencies` strings in 03 l.449/495, 04 l.654, 05 l.829/918 equal the table.

Contracts source: scanned imports and inline FQNs in all 166 files: the only cross-module references are `<module> -> platform::api` (events and views import `Money`, `DomainEvent`, installment types). No contract imports another business module. (Cross-module compile-time coupling inside `contracts/` is therefore nil, so the single `javac` project cannot hide an illegal edge.)

Event consumers in 06 s5 map to permitted edges (billing consumes identity/customers/ledger events; notifications consumes billing/identity/inventory events and `BackgroundTaskStatusChanged`; identity/platform consume their own).

## 5. Cross-spec scalar consistency

| Item | Result |
|---|---|
| Error codes | 78 enum constants == 78 catalogue rows (name + status). Specs 01-05, 07 use no code outside the enum (backticked ALL_CAPS scan with 9 suffix families; remaining hits are permissions, enums, audit actions, anomaly codes `CUSID_MISSING`/`ORG_UNKNOWN`, metric `READING_RATE_MISMATCH`). No status mismatch next to any code. |
| Permissions | 65 in `Permission.java`; no unknown permission in any route row or token list; roles `USER, ADMIN, AGENT, OBSERVER` (except R2A-005). |
| Events | Section 2. |
| Pagination | `page` 1-based, `pageSize`, `{count,data}`, keyset `{data,nextCursor}` everywhere; no `size`/0-based left. |
| Money JSON | String with 2 decimals in 02, 03, 04, 05, 06, 00; quantities up to 4 decimals; input accepts string or number. |
| Cross-tenant | 403 `FORBIDDEN_ORG` / 404 foreign id / 400 `INVALID_ORG` in 00, 01, 04, 07 (rule 10, E31). |
| Idempotency | Single header `Idempotency-Key` (36 mentions, no variant); 400 `VALIDATION_ERROR` when missing; scope wording R2A-014. |
| Flyway | Plain integer versions, one instance per module, same text in 00 s6, 01 s3.0, 06 s6.2; real files conform; modules.txt order == 00 order. |
| Test ids | `E2E-<MODULE>-nn`: 01 IDEN/PLAT (+ 12 alias families), 02 LEDG 01-08, 03 CUST 01-13, 04 BILL 01-16, 05 INV 01-04 + NOTIF 01-03; 07 references them (no collision); R2A-010 for alias overlap. 07 has `E01..E42` (42 rows) and `GM-S01..S39` (39 rows), consistent with its text and with TM-05/TM-11. |
| Task ids | 114 tasks: PI/T0 21 (33.5 d), LG 14 (49), CUST 19 (50.5), BILL 29 (62), INV+NOT 15 (28+15), TM 16 (79) = 317 d. 0 duplicate primary ids; prerequisites reference existing ids only; 0 cycles across specs. Cross-spec edges: LG-1 -> PI-01/06, CUST-1 -> T0-SPIKE, TM-00/01 -> PI-01..03, TM-05 -> NOT-1..5. |
| Estimates | All stated totals recomputed from headings and from 01's table; one derived figure wrong (R2A-008). |
| Due dates | No task has a date; the only dates are the RC target (2026-12-31) and illustrative test dates (consistent with `FinancialPeriods`: 01 U-PER-001..006 and 04 R2 examples reproduce the javadoc rules, including the January rule and the capped month 12). Calendar missing: R2A-015. |

## 6. Ownership of ledger-posting and ledger-reading behaviours

Method: listed all v1 files that call the ledger service/proxy/repo (about 70 service, repo and controller files), then searched each basename and each controller route in the specs and mapping CSVs; mapped D-004's 24 rows to spec sections.

- Posting behaviours: every one resolves to exactly one section: receipts/refunds/deposits/vouchers/transfers P1-P14 (04 s7), plan postings P15-P20 (04 s7A), P21-P24 (04 s7B), bill run and readings (04 s4-s6), operator entries (02 s5.6), stock/GRN/GIN/invoice postings (05 A6), account registration (04 s7D), reference sequences and periods (02). No behaviour is owned twice. Route collision scan over 169 distinct method+path pairs in 01-05: only `POST /meter-readings` and `DELETE /meter-readings/{}` appear in two specs (03 as "served by billing", 04 as owner), which is intended.
- v1 files with no basename citation but covered by directory/route: `agent-report`, `budget`, `dashboard` (04 s8A), `bill-month-wise` (04), `stock-ledger` (05 l.91, l.387), `agent-ledger` (02), `expense.service` (no ledger call in v1).
- Orphans (read ledger data, no owner): R2A-001 (a)-(e). `recovery-installment.service` is covered through `plan_installment`.
- Double ownership: none found. Path ownership of the `GET` collections `/cash-accounts`, `/agents`, `/suppliers` is single (billing, D-051) and 01/03 state they do not map them.

## 7. Deviations register

Every `DEV-A01..A11`, `DEV-B01..B14` token in 01-05, 07 exists in 00 s9, and each spec cites only registered ones (01 s9 table, 02, 04, 05, 07 headers). Behavioural deviation lists are by design outside the register (D-L, D-INV, D-NOT, D-CUST, billing D2-D9, 07 D1-D6) but are said to be tracked in 07's diff-decision log: R2A-007. Unregistered architecture-level items: 03 DEV-1, DEV-2, DEV-6 (R2A-006). 07 D6 is DEV-B14 in substance but does not cite it (R2A-002). Also noted: the 05 stock engine replacing `stock_ledger` with an append-only log (D-INV-01) is an architecture-level change registered only as a behavioural deviation; acceptable under 00 s9 last paragraph.

## 8. Mechanical gates (run by me, one at a time)

`bash contracts/compile.sh`
```
contracts: javac OK (166 files)
exit 0
```
`bash tools/validate-schema.sh` (postgres:16 in Docker; 24 migration files applied in module order)
```
ok    platform/V1..V4, identity/V1..V4, ledger/V1..V4, customers/V1..V5,
      inventory/V1..V3, billing/V1..V3, notifications/V1..V2     (24 x ok)
== structural checks
none
== table counts
billing|23  customers|29  identity|23  inventory|19  ledger|11  notifications|4  outbox|1  platform|12
SCHEMA VALIDATION: PASS            exit 0
```
`bash tools/validate-mapping.sh`
```
M1 v2 target exists 0 violations      M2 type family 0      M3 columns of data tables covered 0
M4 every v2 table mapped or declared 0   M5a v1 columns covered 0   M5b not-migrated names known 0
M6 generated-columns rows valid 0     M7 not-migrated '*' tables no mapping rows 0   M8 no empty transform 0
mapping rows: 1321, v1 tables: 105, v2 target tables: 102, not-migrated rows: 124, generated rows: 119
reconciliation v2 queries on empty schema: ok (R01..R14, V01..V03, R09 generated 101 count statements)
reconciliation v1 queries on scratch mysql:8.0: ok (R01..R14, R09 generated)
RECON VALIDATION: PASS   MAPPING VALIDATION: PASS            exit 0
```
Note that the validators do not execute `schema-check` (script not yet written, owner PI-02); my own reimplementation of its rules is in sections 3 and R2A-004.

## What was not verified

- Behavioural fidelity to v1 (formulas, quirk flags, v1 line citations, V-043 line numbers) and test executability: covered by the other verifier.
- That any Boot 4 / Modulith 2 / Jackson 3 / Batch 6 API named in the specs exists (all PROVISIONAL until T0-SPIKE); `ApplicationModules.verify()` was not run (no `app/` project exists).
- `tools/ci/check-schema.sh`, `AllowedEdgesTest`, `app/src/test/resources/allowed-edges.csv`, `brief-lint` over real briefs (`jira/tasks/` is empty), and `tools/lint-briefs.js` were not run.
- Column-level wording in prose (for example "column X of table Y" without backticked `table.column`) is not machine-checked; only `schema.table[.column]`, backticked `table.column` and `table`-adjacent names were.
- Semantic equivalence of 07's reconciliation SQL beyond "parses and reads existing objects".
- Whether ledger V3's guarded `revoke` (executes only if role `softwater_app` exists at migration time) is acceptable given `forbid_change` triggers and D-059; flagged only as a design observation.
- Prior-state files under the v1 repo were not modified; no spec, contract, schema or tool file was edited. The scratch scripts are in `C:\Users\Mobius_N\AppData\Local\Temp\claude\b38b66a9d48e3fc1\30de9a2a-08a4-47e4-a03f-4e72937314c8\scratchpad\ver2a\`.
