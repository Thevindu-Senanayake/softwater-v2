# Gaps reported by brief writers (to be fixed in one pass before Jira push)

## Prerequisite / ownership gaps (plan defects)
- G-01 (01) PI-10 acceptance needs `generateOpenApiDocs`, created by PI-08 (tier 2).
- G-02 (01) Spikes T0-SPIKE-B..E need the `integrationTest` source set from PI-01, which is not their prerequisite.
- G-03 (01) PI-10..PI-15, PI-20: no task creates `AbstractIntegrationTest` / `AbstractE2ETest`.
- G-04 (01) PI-07 `ReadOnlyPostNoWriteIT` covers handlers that do not exist yet (acceptance must say: passes over the handlers registered at merge time).
- G-05 (01) PI-10 card names `OrgCodes`, U-CODE-001 names `OrgCode.from` - one name.
- G-06 (01) I-TEN-006/007 need resources from later tasks.
- G-07 (04) BILL-23 `PrintParityIT` needs golden fixtures produced only by tier-2 BILL-28.
- G-08 (04) MIBAL key differs between 04 s2.7 and s7B (BILL-02, BILL-21).
- G-09 (04) Wall-clock perf thresholds in BILL-08, BILL-23 conflict with D-083 (mechanical acceptance).
- G-10 (02) LG-3 tests P-5/P-6 and T-CON-4 need close/reverse from LG-4; outbox assertion needs PI-06; RLS needs PI-04 (not ancestors). LG-5 also needs PI-04.
- G-11 (02) LG-10: no ancestor creates `SpecCoverageTest` or wires pitest.
- G-12 (02) LG-13 needs `validate-scenarios.js` (TM-05) and the replay harness (TM-09), not prerequisites.
- G-13 (02) LG-6: no task owns `OpenApiSnapshotTest`.
- G-14 (02) `BalanceDriftJob` missing from the runAsPlatform allow-list (LG-14).
- G-15 (03) Statement-count tests need QueryCountAssert (T0-SPIKE-E), not an ancestor of CUST-5..8, CUST-11, CUST-18, CUST-19.
- G-16 (03) Real EventPublisher (PI-06) is not an ancestor of CUST-4..7, CUST-10A, CUST-10B.
- G-17 (03) CUST-10B asserts loadScheduled, which CUST-11 delivers.
- G-18 (03) CUST-18 edits PartyQueryService, created by CUST-12 (not an ancestor).
- G-19 (03) IT-CONN-RPT-2 empty-set contradiction; with-latest-readings owner unclear; CUST-6 contactDetails interim body.
- G-20 (03) CUST-15 references a customers.yml that no longer exists (CSV mapping, D-073).
- G-21 (05) INV-1, NOT-1: ModularityTests/AllowedEdgesTest come from T0-SPIKE-B, not an ancestor.
- G-22 (05) INV-1: no task creates AbstractPostgresIT (same family as G-03).
- G-23 (05) INV-2: no ancestor creates OpenApiSnapshotTest (same as G-13). INV-2..8, NOT-1..3: FORBIDDEN_ORG checks need PI-10.
- G-24 (05) INV-3, NOT-3: no task creates the runAsPlatformAllowList ArchUnit rule; ArchitectureTests and @Idempotent (PI-07) not ancestors.
- G-25 (05) INV-9: MappingCoversSchemaIT and pitest owners are not ancestors.
- G-26 (07) No task creates the SeedRoles fixture (TM-11A, TM-13) or the brief-lint CI job (TM-00).
- G-27 (07) TM-07 needs GM-S23/S24 (TM-05); TM-11B needs TM-06A/07/08, GM-NOT strings (TM-05) and PI-17; TM-14 needs tools/reconcile (TM-08); TM-06B needs migrate verify checks (TM-07) - none are ancestors.
- G-28 (07) Cycle: scenario E11 (TM-11A) composes CH1, which TM-14 owns.
- G-29 (07) TM-15 shadow clock not decided in 08; tools/backsync scope unclear.

## Open questions recorded as STOP-AND-ASK (not plan defects unless noted)
- (01) A-GLB-03, A-PLT-01/02/04, A-IDN-09, A-IDN-13.
- (04) EXT-1 + GM-S31 (BILL-28); HG-3 (BILL-29); A-BIL-03 for P6/P8/P9/P11; A-GLB-03 (Batch/retry).
- (02) audit action names for close/reopen (LG-4); `nextBlock` out-of-range error (LG-7); location of RecordingOperatorEntryListener (LG-8); EXT-1 (LG-13); A-GLB-03; A-LED-03; fixed-account parent_code/is_leaf (LG-2).
- (03) A-CUS-02 (CUST-12); EXT-1 (CUST-15); CUST-10A POST response before 10B; CUST-13 ProblemMapper; CUST-14 DB access in test; CUST-16 assertNoRepeatedSql and perf-50k loader.
- (05) A-EXT-01 (INV-9 golden master), A-NOT-03, meaning of canSend (NOT-4).
- (07) EXT-1..5 and HG-4..7 on TM-03/04/05/09/10/12/13/14/15; A-MIG-01/09/14/15/17/20, A-LED-03; TM-01 rule R5 internal fakes.

## Resolution log (lead, 2026-11-18; decision D-098 in specs/00-DECISIONS.md)
- G-01 RESOLVED: OpenAPI snapshot check moved from PI-10 to PI-08.
- G-02 RESOLVED: T0-SPIKE-A creates the `integrationTest` source set; PI-01 adds `e2eTest`.
- G-03, G-22 RESOLVED: `AbstractIntegrationTest`/`AbstractE2ETest` created by TF-1; `AbstractPostgresIT` means `AbstractIntegrationTest`.
- G-04 RESOLVED: `ReadOnlyPostNoWriteIT` covers handlers registered at merge time.
- G-05 RESOLVED: helper is `OrgCode.from(long)`.
- G-06 RESOLVED: I-TEN-006/007 moved to PI-16.
- G-07, G-09 RESOLVED: `PrintParityIT` -> BILL-28, `PrintPerformanceIT` -> BILL-29, `BillRunPerformanceIT` threshold -> BILL-29.
- G-08 RESOLVED: migrator key `MIBAL:{referenceId}` (v1 posts once per request); spec 04 s2.7 corrected.
- G-10 RESOLVED: P-5/P-6/T-CON-4 belong to LG-4; PI-06 edge added to LG-3; RLS via PI-04 ancestry.
- G-11 RESOLVED: LG-10 depends on PI-16 (`SpecCoverageTest`); pitest wiring comes from T0-SPIKE-E (ancestor).
- G-12 RESOLVED: LG-13 depends on TM-05 and TM-09.
- G-13, G-23 RESOLVED: module-owned `OpenApiSnapshotTest`; `FORBIDDEN_ORG` comes from PI-10's filter and TM-13's matrix.
- G-14 RESOLVED: `BalanceDriftJob` on the `runAsPlatform` allow-list (06 s8a, spec 01, PI-04).
- G-15, G-16, G-21, G-24, G-25 RESOLVED: owner edges added in `specs/task-dag.js` (`artefactEdges`).
- G-17 RESOLVED: "PENDING concession absent from loadScheduled" asserted by CUST-11.
- G-18 RESOLVED: CUST-18 depends on CUST-12.
- G-19 RESOLVED: contactDetails interim (DEFAULT-NEEDS-HUMAN), with-latest-readings -> CUST-7, empty report filters per v1 evidence.
- G-20 RESOLVED: CUST-15 uses the CSV mapping (no customers.yml remains).
- G-26 RESOLVED: `SeedRoles` created by TM-11A; `mapping-validate`/`brief-lint` CI jobs created by PI-01.
- G-27 RESOLVED: TM-07/TM-11B/TM-14/TM-06B edges added.
- G-28 RESOLVED (default in TM-11A): E11 asserts its own Then column; the CH1 link is checked by TM-14.
- G-29 KEPT as STOP-AND-ASK in TM-15 (tier 2): shadow clock and backsync scope are decided in 08 before TM-15 starts.
- Coverage audit (specs/10-v1-coverage.md): 23 v1 routes without a v2 row were added to specs 03/04/05 and their briefs.

## Pre-push audit (2026-11-17)

Found while re-reading every open question before the Jira push; all resolved under D-098.

| Id | Briefs | Finding | Resolution |
|---|---|---|---|
| G-32 | T0-SPIKE-B..E | OQ-1 still said PI-01 registers `integrationTest` | replaced: T0-SPIKE-A declares it (D-098) |
| G-33 | BILL-23, spec 04 card | `PrintParityIT` still listed as a test and subtask check; card still ran `PrintPerformanceIT` | removed; owners BILL-28 and BILL-29 |
| G-34 | BILL-02 | key written as `MIBAL:...` | `MIBAL:{referenceId}` |
| G-35 | PI-10..PI-15, PI-20, spec 01 s7 | base classes owned by TF-1 but no edge to PI-10; spec put `FakeIdentityProvider` (PI-12) into a TF-1 class | edge PI-10 <- TF-1; PI-12 registers its fake in `AbstractIntegrationTest` |
| G-36 | BILL-06, BILL-29, TM-01, spec 07 s1.3 | BILL-06 (tier 1) ran pitest before the PIT config (TM-01) existed and had no JaCoCo owner ancestor; `-Pmutation.targetClasses` was defined nowhere | edge BILL-06 <- PI-01; mutation gate moved to BILL-29 item (10); TM-01 defines the property |
| G-37 | INV-1, NOT-1, INV-3, NOT-3, INV-9, LG-3, LG-5, LG-6, LG-10, LG-13, PI-08, TM-07 | open questions about prerequisites that D-098 edges or owners had already closed | rewritten as Resolved lines naming the owning ancestor |
| G-38 | CUST-12 | `PartyQueryService` must compile before CUST-18 adds the fund-category methods | interim `UnsupportedOperationException` (D-098) |
| G-39 | PI-01, TM-00, spec 01 s2, D-098 | CI job owners contradicted each other (PI-01 vs PI-02 for schema jobs, PI-01 vs TM-00 for mapping-validate, brief-lint unowned) | PI-01: stage one + `brief-lint`; PI-02: `schema-check`, `schema-validate`; TM-00: `mapping-validate` |
| G-40 | BILL-02, BILL-21 | resolved notes still carried "earlier note" instructions | removed |
| G-41 | PI-02 | applies V3 changes from spike C (S0-9) without T0-SPIKE-C as ancestor | edge PI-02 <- T0-SPIKE-C (no date change) |
| G-42 | PI-03 | uses the converter API of spike D without T0-SPIKE-D as ancestor | edge PI-03 <- T0-SPIKE-D |
| G-43 | V1-02, V1-08 | modify `.env.example` created by V1-01 without depending on it | edges V1-02 <- V1-01, V1-08 <- V1-01 (no date change) |
| G-44 | BILL-04, spec 04 card | R4 pair builder and the third evaluate parameter were unnamed | `PenaltyRules.pairs(...)`; parameter `LegacyEndDate legacyEnd` (D-098) |
| G-45 | BILL-01, CUST-1, INV-1, NOT-1, specs 03/04/05 cards | skeleton tasks "created" module package-info files that PI-01/T0-SPIKE-B create; BILL-01 edited platform ModuleCatalog | modify-to-equal rule; ModuleCatalog verify only (D-098) |
| G-46 | INV-1 | AbstractInventoryIT vs TF-1 base class (TF-1 not an ancestor) | module-local base on PostgresTestContainer (PI-01) |
| G-47 | PI-09, BILL-28, PI-08, TM-10, CUST-18 | used artefacts of tasks that were not ancestors (Money converter, print service, outbox meters, contractTest); CUST-18 <- T0-SPIKE-E was silently overwritten by a duplicate key in artefactEdges | edges added, duplicate keys merged (plan tier/sprint/due unchanged) |
| G-48 | BILL-09, BILL-10, spec 04 cards | ALL_OR_NOTHING split across two unrelated tasks | owned entirely by BILL-10 |
| G-49 | T0-SPIKE-C, PI-01, spec 01 A-PLT-07 | spike C (S1) "modified" PostgresTestContainer that PI-01 (S2) creates | spike records names; PI-01.2 blocked by T0-SPIKE-C (subtask link) |
| G-50 | TM-01, 08 risks R4/R5 | open risk and STOP-AND-ASK about module-internal fakes already settled in 06 s10 / 07 s1.3; R4 settled by BILL-27A/B | closed |
| G-51 | LG-2, LG-11, D-098 wording | ledger named-interface/root package-info rows said create; root stubs come from T0-SPIKE-A | modify-to-equal; wording T0-SPIKE-A stub + PI-01 annotation |
| G-52 | CUST-4/5/7/8/10A/10B/11/18/19, TM-02/06B/11B/13/14 | "prerequisite gap" lines about tasks that are now ancestors; TM-02 relied on BILL-08 without an edge | rewritten as Resolved; edge TM-02 <- BILL-08 (plan unchanged) |
| G-53 | CUST-3 | acceptance ran IdStoreReadApiIT that no file row or subtask created | added to Files and CUST-3.3 |
| G-54 | INV-2, LG-6, CUST-13, INV-3, D-098 | OpenAPI snapshot test with no named snapshot file and no rule for paths added by other tasks; INV-3 modified InventoryApiIT that a non-ancestor (INV-2) creates | `openapi/<module>.json` rows, subset comparison rule; INV-3 row create-or-modify |
| G-55 | TM-01, CUST-16, PI-08, PI-10, PI-16, D-098 | ownership scan: TM-01 created testing-layers.gradle.kts that T0-SPIKE-E creates; CUST-16 wired JMH into it without a row; PI-10/PI-16 modified PI-08 openapi.json without the edge | TM-01 modify; CUST-16 row; PI-10/PI-16 modify-only-if-present + regenerate rule in PI-08 and D-098 |
| G-56 | TF-1, CUST-4, BILL-07, INV-4, spec 01, D-098 | module integration tests inject contracts (UserApi PI-12, FileStorage PI-18) whose real implementation is not an ancestor; no brief said how fakes become beans | TF-1 FakeContractsAutoConfiguration (fallback beans for api-interface fakes, real bean wins) + test; CUST-4 declares @Primary fakes for its call assertions; tests that script fake returns also pin them @Primary (BILL-07) |
| G-57 | PI-10 | Files/acceptance listed I-TEN-001..007 though PI-16 owns 006/007 (card already 001..005); ARCH 9/11/14 listed as tests to write though PI-04/PI-05/PI-07 own the rules; duplicate TF-1 precondition | aligned to card; rules re-run, not created |
| G-58 | TF-1, PI-11, D-098 | after PI-11 the real PrincipalLoaderImpl would reject TestPrincipals tokens (no app_user rows) in every module IT; PI-11 file rows had no class names | TF-1 Behaviour 9: fake loader @Primary by default via softwater.test.principal-loader, real-loader tests opt in; PI-11 PrincipalCacheEvictionListener, IdentityE2E |
| G-59 | LG-3 | file row "create" folder included extending LG-2 LedgerArchitectureTest | separate modify row |
| G-60 | LG-3 | acceptance ran T-CON-1..4 while T-CON-4 belongs to LG-4 (OQ-1) | T-CON-1..3 |
| G-61 | BILL-08, PI-04, spec 01/04, D-098 | billing had to "create TenantStepListener wiring" for a platform-internal class; I01/I03 asserted DB ledger rows though LG-3 is not an ancestor; billing OutboxIT name clashed with PI-06 OutboxIT; card still had BillRunPerformanceIT | tenantStepListener bean attached by name; assertions on pinned FakePostingApi; BillRunOutboxIT; card aligned |
| G-61 | BILL-08, PI-04, spec 01/04, D-098 | billing had to "create TenantStepListener wiring" for a platform-internal class; I01/I03 asserted DB ledger rows though LG-3 is not an ancestor; billing OutboxIT name clashed with PI-06 OutboxIT; card still had BillRunPerformanceIT | tenantStepListener bean attached by name; assertions on pinned FakePostingApi; BillRunOutboxIT; card aligned |
| G-62 | PI-11..PI-15, PI-17, D-098 | identity e2e scenarios had no class names and parallel tasks would share one file; P-001/P-003 said "measured" without saying by whom | one named e2e class per task, acceptance per class; P-00x measured only by PI-16 k6 |
| G-63 | PI-12 | FakeIdentityProvider registered beside the real adapter without @Primary; Firebase SDK init would fail in contexts without credentials; subtask listed P-003 (PI-16 k6) and an unnamed e2e check | @Primary fake, lazy SDK init, P-003 removed, UserE2E check |
| G-64 | CUST-6 | acceptance ran ConnectionIdsApiIT/ConnectionContactNumbersApiIT with no file row or subtask; stale STOP-AND-ASK pointer; OrgQuery/UserApi/FileStorage scripted without pinned fakes | file row, CUST-6.4 check, resolved wording, @Primary fakes |
| G-65 | BILL-12 | files said "tests below"; BillingReadsApiIT shared with BILL-14/15/19 unlisted; I04 asserted ledger balance without LG ancestor | concrete test rows, create-or-modify rule, pinned fakes |
| G-66 | BILL-12..BILL-21, D-098 | PostingRecipesTest created by BILL-12 and "modified" by eight posting tasks that do not depend on BILL-12 (the path-based scan missed it while BILL-12 used another path) | path aligned; all rows create-or-modify with merge rule |
| G-67 | LG-7, D-098 | STOP-AND-ASK on the error code for nextBlock out of range | VALIDATION_ERROR decided |
| G-68 | BILL-11, PI-06, PI-07 | idempotent endpoints and outbox event without PI-07/PI-06 ancestors; IT relied on unpinned fakes | edge BILL-11 <- PI-07 PI-06 (plan unchanged); pinned fakes |
| G-69 | BILL-14/15/16/18/19/20/21/24 | idempotent endpoints without PI-07 ancestor (infra scan) | edges <- PI-07 (plan unchanged) |
| G-70 | PI-13, D-098 | unnamed enricher aggregation; full login e2e needed FakeIdentityProvider tokens signed by the TestTokens key; real-loader opt-in missing | PrincipalEnrichmentService; FakeIdentityProvider modify row; real loader for AuthE2E and /me case |
| G-71 | REL-01, TM-00 | REL-01 header said "Blocked by: none" while its preconditions need TM-00 (plan.js simPre) | depends_on [TM-00]; TM-00 blocks REL-01 via syncfm EXTRA_BLOCKS |
| G-72 | PI-19, D-098 | startup fails without SOFTWATER_SECRET_KEY, which would stop every test context; .env.example row missing | property bound to env, fixed test-only key in application-test.yml, .env.example verify row |
| G-73 | plan.js, lint-briefs.js, 76 tier-2 briefs, 08 s10, 09 template, PLAN-3 | tier-2 tasks had no sprint or due date | post-RC sprints S8..S17 (projection) and projected finish as due; tier-1 plan byte-identical |
| G-74 | CUST-10A, CUST-10B, D-098 | open STOP-AND-ASK on POST /loans|funds|recoveries before the job runner; FundCategoryByIdApiIT not created; identity queries unpinned | POST handlers move to CUST-10B; file row and subtask check; pinned fakes |
| G-75 | CUST-12 | acceptance ran PartyByIdApiIT/PartySoftDeleteApiIT with no file row or subtask; PrincipalEnricherIT path unclear without PI-13; UserApi unpinned | file row, CUST-12.2 check, enricher tested directly, pinned FakeUserApi |
| G-76 | TF-1, BILL-09/14/15/19/22/27B/31, CUST-7, CUST-11, INV-7, TM-06A | acceptance scan: test classes run by acceptance with no file row ("tests below" rows, coverage ITs, AbstractIntegrationTestSmokeIT, BillingReadsApiIT) | concrete file rows; shared BillingReadsApiIT create-or-modify; Nfc*Test named NfcNormalizationTest |
| G-77 | CUST-7 | read-only POSTs not listed in readonly-posts.txt; coverage ITs in no subtask | readonly-posts row; CUST-7.4 check |
| G-78 | TM-03 | golden-master/package.json card gap left as "report it" | file row and resolved item |
| G-79 | CUST-10B | acceptance asserted loadScheduled (CUST-11, a descendant) while its own resolved item moved that assertion to CUST-11 | acceptance and tests aligned |
| G-80 | CUST-8, TM-04 | CUST-8 goal claimed CUST-10B uses it; TM-04 created GM-S01 scenario.yml without a file row | wording; file row and resolved item |
| G-81 | LG-4, D-098 | STOP-AND-ASK on audit action names for period close/reopen | LEDGER_PERIOD_CLOSE / LEDGER_PERIOD_REOPEN decided |
| G-82 | BILL-10, spec 04 | Behaviour 0 claimed to set FAILED (BILL-09, not an ancestor); CancelMidRunIT asserted real-ledger net 0 without LG ancestors; fakes unpinned | compensation-only wording; fake assertions; net-0 moved to E2E-BILL-06 (BILL-27A) |
| G-83 | 18 tier-2 briefs (BILL-13..26, BILL-31, INV-5, INV-8, LG-6, CUST-19), BILL-17 | review pass: integration tests used contracts whose real owners are not ancestors without pinned fakes; BILL-17 asserted real ledger lines | pinned-fakes line per brief (owner map); BILL-17 asserts commands on FakePostingApi, real lines in E2E-BILL-11 |
| G-84 | LG-8, NOT-4, D-098 | STOP-AND-ASK on test-double location and on canSend definition, both with clear defaults | decided |
| G-85 | PI-16, PI-20, spec 01, D-098 | PI-16 named no e2e classes and re-listed E2E-IDEN-11, which PI-20 owns; PI-20 had no e2e class row | `PlatformE2E`, `IdentityHardeningE2E` (PI-16), `AccountMasterE2E` (PI-20) |
| G-86 | PI-17, spec 01, spec 07 | PI-17 would create "next free R<n>" reconcile files, but 07 s4 queries are the single source and TM-08 tests a fixed id set; `IdentityMappingTest` named by R14 had no owner row | R14 verify only, generated R9, new `IdentityMappingIT` with synthetic JSONL fixture |
| G-87 | BILL-27B, spec 04 | `BI/*IT` row vague ("not created by earlier tasks"); five E2E ids had no class names; SpecCoverage acceptance required I13 from BILL-28, not a prerequisite | `BillingMigrationsIT` (I09) plus explicit tag-check list; classes named; I13 excluded (checked by BILL-29) |
| G-88 | spec 04, spec 07, TM-06B, 10-v1-coverage | coverage re-audit (2026-11-18): v1 `POST /:orgId/expense` was labelled MATCHED to `POST /vouchers` with no recorded decision (the v1 route cannot save a valid row: no voucher, cash account, payment method, paid amount or operation year); `reset-previous-bill-due-amount` was labelled MATCHED though D-BIL-05 drops it | D-BIL-13 (spec 04 + registry); A-MIG-21 `ERROR EXPENSE_VOUCHER_MISSING` in TM-06B; both rows DECIDED in `tools/coverage/report.js` |
| G-89 | T0-SPIKE-A | STOP-AND-ASK (2026-12-08): every acceptance command uses `./gradlew`, but no task created the Gradle Wrapper and the brief did not list its files | the wrapper files are added to the T0-SPIKE-A file table; the Gradle version is recorded in `docs/boot4-spike.md` |
| G-90 | T0-SPIKE-B, PI-01 | STOP-AND-ASK (2026-12-10): S0-4 needs `SoftwaterApplication` and the `@ApplicationModule` metadata, which PI-01 creates, but PI-01 depends on T0-SPIKE-B; the Spike B report gate could not see `ModulithEventsSpikeIT` because `app/build.gradle.kts` adds the `integrationTest` classpath only for spikes C..E | T0-SPIKE-B creates `SoftwaterApplication` and the seven `@ApplicationModule` package-infos (contents as in PI-01) and adds `B` to the report-gate set; PI-01 modifies these files instead of creating them (A-PLT-07: the later merge rebases) |
| G-91 | PI-01, AGENTS.md | the maintenance change that added the foojay toolchain resolver (2026-12-10) also created `.gitignore`, which AGENTS.md and the PI-01 brief assigned to PI-01 (`create`) | PI-01 keeps ownership and modifies the existing file; its required content (`.env*` except `.env.example`, spec 01 s4) is already present |
| G-92 | T0-SPIKE-D | STOP-AND-ASK (2026-12-10, after review): S0-16 needs a migrated `numeric(20,2)` column for the Money converter, but the brief allowed only platform V1..V4 tables (none has one) and `ledger.journal_line` (ledger is JDBC-only, D-081) | S0-16 maps `identity.package.rental` with a test-only entity in `app/src/integrationTest/` (identity is a JPA module, D-081); the other column families use platform tables; production identity entities stay with PI-09 |
| G-93 | T0-SPIKE-E, TM-01, spec 07 s1.3 | STOP-AND-ASK (2026-12-10): Spike E must pin versions in `gradle/libs.versions.toml` and run `./gradlew pitest` through `app/testing-layers.gradle.kts`, but its file list omitted `libs.versions.toml` and `app/build.gradle.kts`, and 07 s1.3 gave the `apply(from)` line to TM-01 (which depends on Spike E) with a `plugins {}` block that a script applied with `apply(from)` cannot use | Spike E pins the versions, declares the pitest and test-retry plugins in `app/build.gradle.kts` through `libs.plugins` aliases, adds the `apply(from)` line and creates the script; TM-01 only extends the script; 07 s1.3 and the TM-01 brief updated (maintainer approved option A) |
| G-94 | BILL-02, BILL-06, spec 04 s4.1 | STOP-AND-ASK (2026-12-10): `BillResult` (`billing.calc`) holds `Bill bill`, but `Bill` was placed in `billing.bill` and `calcIsPure` forbids `billing.calc` importing it, at any task order | `Bill` moves to `billing.calc` (billing has no JPA, D-081, so it is a pure record): BILL-02 creates it with the columns of `billing.bill`, BILL-06 adds the R10 methods and `BillTest` under `billing/calc/`; `calcIsPure` unchanged (maintainer chose option 1 of 3) |
| G-95 | BILL-02, BILL-01 | STOP-AND-ASK (2026-12-10): `Flags` must be "bound from `billing.legacy-quirks.*`" but lives in `billing.calc`, where `calcIsPure` forbids Spring; BILL-01's `BillingProperties` owns that prefix and is not a BILL-02 prerequisite | `Flags` is a pure record with a `defaults()` factory (every flag `true`); `BillingProperties` (BILL-01) binds the prefix and builds `Flags` |
| G-96 | BILL-05, spec 04 s4.3-4.4 | STOP-AND-ASK (2026-12-10): R9 text gave `select(InstallmentSource)` while the BILL-05 card gave `select(InstallmentSource, Flags)`; oracles E5/E6 used type `MONTHLY`, which `platform.api.installment.InstallmentType` does not define | two-argument selector (`Flags` carries Q6); E5/E6 use `INSTALLMENT` (the contract outranks the spec) |
| G-97 | BILL-03, spec 04 s4.4 | STOP-AND-ASK (2026-12-10): the BILL-03 acceptance cites Sunday-run and 31st-run `LegacyEndDate` oracles of s4.4, which gave only the Wednesday example | oracles added to s4.4 from v1 `getStartDateAndEndDate` run in Node: 2026-11-01 / `input0=11` → 2026-10-31; 2026-05-31 / `input0=3` → 2026-03-02 |
| G-98 | BILL-05, BILL-06 | STOP-AND-ASK (2026-12-10): `InstallmentPostingRules` had responsibilities but no method signature or result type | package-private `Result calculate(BillingSnapshot)`; nested `Result` = six installment totals, bill-adjustment delta, pairs, `installments`, `concessionIdsPosted` (not a partial `Effects`); BILL-06's `BillCalculator` folds it in |
