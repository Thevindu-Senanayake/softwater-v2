# 99 - Verification report (independent verifier)

**VERDICT: FAIL**

The six implementation/test specs are individually detailed and, where spot-checked against v1, mostly accurate (see section 5). They are not yet implementable as a set. Each module spec defines its own version of the contracts it shares with its neighbours, and the versions do not agree: three incompatible `PostingApi` shapes (02, 04, 05), billing assumes a customers/inventory API that 03/05 do not provide, and the control flow for meter readings and installment posting is reversed between 03 and 04. Several v1 behaviours that post to the ledger (loan/fund/recovery/concession/new-connection postings, reconnect fee, fund voucher, credit invoice, balance migrator, income, budget/dashboard/agent-report) are assigned by one spec to another spec that does not contain them. Flyway versioning uses five different schemes and contains hard duplicate versions. The platform pins Spring Boot 3.5 although 00-ARCHITECTURE.md section 2 forbids starting on 3.x. The module dependency graph implied by 05 (and by 02's `OrgCreated` listener) cannot pass `ApplicationModules.verify()`. 07's migration mapping targets table and column names that exist in none of the module DDLs, and it asserts two v1 facts that are wrong (org ids are not uuids; `connection.id` is not a uuid). None of this is hard to fix, but it must be fixed by an architect-level reconciliation pass before agents start, otherwise agents will each build against a contract that the other side does not honour. A release candidate on 2026-12-31 is not feasible at the specified scope (section 6).

Method and limits. I read all of 00, 01, 02, 03, 04, 05 and 07 (about 6,400 lines) and compared them to each other and to the v1 source under `softwater-backend/src`. I did not execute any code, build, Flyway run or test. Statements about Flyway version comparison and Spring Boot 4 / Modulith / Jackson 3 behaviour come from reasoning and memory of those projects and are marked UNVERIFIED where I am not certain. v1 claims were checked only where stated in section 5.

---------------------------------------------------------------------------------------------------

## Findings

Severity: BLOCKER = agents cannot build a consistent system or CI cannot go green without a decision/rewrite; MAJOR = will cause rework, wrong behaviour or a failed gate; MINOR = local fix. Line numbers refer to the spec file as it exists on disk today.

| ID | Sev | Spec + location | Finding | Required fix |
|---|---|---|---|---|
| V-001 | BLOCKER | 02 s4.1-4.3 (l.141-253); 04 s2.1 (l.31-63); 05 s0.4 (l.47-83) | Three different `ledger.api.PostingApi` contracts. 02: `PostingCommand(orgId, Book{GENERAL,AGENT}, idempotencyKey, txnGroupKey, createdBy, List<PostingPair>)`, `PostedEntry(entryId, transactionNo, transactionLabel, lineIds, replayed)`, `reverse(ReverseCommand(referenceId...))`, `AccountRef(code,type,name,subtype,connection)`, lending as a boolean on the line. 04: `PostCommand(... Book{MAIN,AGENT_SUBSCRIPTION}, List<Line>, sourceType, sourceRef)`, `AccountRef(code, SubLedger)`, `reverseBySource(...)`, `BalanceQuery.latestPoints/migratedBalance`. 05: `PostCommand(... LedgerLine(AccountRef sealed Fixed/Connection/Named, Side DEBIT/CREDIT))`, `reverse(ReverseCommand(sourceType, sourceRef))`, `PostedEntry(... List<PostedLine>)`. Enum names (Book, Side, AccountType, SubLedger) and `Money` package also differ. Billing and inventory cannot compile against ledger. | Make 02 s4 the single contract (it is the owner). Rewrite 04 s2.1 and 05 s0.4 to import it, adding adapters only inside billing/inventory. Add to 02 the missing pieces billing needs: a `sourceType/sourceRef` or reference lookup for reversal, `migratedBalance` (MI_BAL-/CMIG- lookup), batch latest-balance read. Delete the duplicated record definitions from 04/05. |
| V-002 | BLOCKER | 04 s2.2 (l.65-101), s6 (l.457-462); 03 s4.2-4.4 (l.450-557), s5.2 (l.599-612) | Customers contract and control flow are opposite. 04 expects `BillableConnectionQuery`, `BillingSnapshotQuery`, `BillingSourcePosting.markPosted/unpostByBills`, `ReadingQuery.latestReadings/byReference`, `AgentQuery`, `SupplierQuery`, `ConnectionPrintQuery`, and a synchronous customers event `ReadingRecorded` that billing listens to. 03 provides `ConnectionQuery`, `TariffQuery`, `ReadingQuery.latestByConnection/byReferenceIds`, `ChargePlanQuery`, `PartyQuery`, `MeterReadingApi`, `InstallmentPostingApi.postDue/revertPosted`, and says billing CALLS `MeterReadingApi.record` and customers publishes async `MeterReadingRecorded`. Names, signatures, DTO fields and who-calls-whom all differ. | Pick one flow (recommended: billing calls `customers.api.MeterReadingApi.record` inside its own transaction, then performs bill close + ledger posting; no customers->billing event for readings). Rewrite 04 s2.2/s6 against 03 s4 names, or add the missing query methods to 03. Add a cross-spec contract table (see section 2a) as a normative appendix of 00. |
| V-003 | BLOCKER | 04 s2.3 (l.104-111), R9 (l.386-400), s5.2 step 3(b)(c); 05 A4 (l.608-639), A6 row INVOICE_INSTALLMENT_POSTING (l.703) | Invoice-installment posting has two owners and two APIs. 04: billing calls `InvoiceBillingApi.loadScheduled/markPosted/unpostByBills` and posts ONE journal entry per bill containing the MATERIAL_ISSUE pairs (key `BILL:{billId}`). 05: inventory exposes `postDueInstallments` and posts its OWN ledger entry per invoice per run (key `inv-inst:{billTaskId}:{invoiceId}`); there is no `unpostByBills`, which 04 s5.4 cancel/compensation requires. Following both specs double-posts or breaks cancel. | Choose billing-posts (matches 03 for the other plan kinds). Replace 05 A4 `postDueInstallments` with `loadScheduled/markPosted/unpostByBills` and delete A6 row INVOICE_INSTALLMENT_POSTING and IT-INV-BILL ledger assertions; keep `nextInstallments/totalPendingAmount/addInstallmentToBill`. |
| V-004 | BLOCKER | 03 s1.2 (l.20-29), s4.4 (l.546-557), s5.3 (l.624-627), DEV-2 (l.883); 04 s1, s7 (no handlers) | Behaviours moved from customers to billing do not exist in billing. 03 says billing must handle sync events `NewConnectionPaymentCreated`, `LoanCreated`, `FundCreated`, `RecoveryCreated`, `ConcessionApproved`, `ConnectionReconnected`, host the reconnect use case (`POST /connections/{id}/reconnect`), `fund_voucher`, `credit-invoice`, and the meter-reading-and-balance migrator. A grep of 04 finds none of these (0 hits for each event, `fund_voucher`, `credit_invoice`, `ReconnectConnectionUseCase`). 04 R5 even says reconnect posts no ledger line, contradicting 03 (Dr connection / Cr 403000 when fee > 0). 02 s10.3 also assigns `income` (INC-) to 04; 04 has no income table or endpoint. P14 (unrecognized receipt settlement) is explicitly "inferred, not read in v1". Result: loans, funds, recoveries, concessions, new connections, reconnects and income would never reach the ledger. | Add to 04: handlers for the six customers events with posting recipes (v1 refs are in 03 s4.4), reconnect use case, fund voucher, credit invoice, MI_BAL migrator, income, and settle (after reading v1). Add matching DDL and tests. Update 07 E18-E21, E23. |
| V-005 | BLOCKER | 02 D-L1, D-L11, s11 last bullet (l.960-985); 04 s1 (l.25), s2 | 02 moves budget, dashboard, agent receipt report and the production-cost P&L to 04 and requires billing to implement `LedgerDirectory` (`LedgerDirectoryAdapter`) and to listen to `OperatorEntryApproved` (creates invoice adjustments atomically). 04 declares those reports "owned by ledger, spec 02" and contains no `LedgerDirectory`, no `OperatorEntryApproved`, no budget/dashboard/agent-report/production-cost (0 hits). Without `LedgerDirectory` the statement endpoint cannot return user names or customer names; without the listener operator entries do not adjust invoices. | Assign explicitly: billing owns budget/dashboard/agent-report/production-cost read models, `LedgerDirectoryAdapter` (it needs customers + identity), and the `OperatorEntryApproved` listener. Add steps, endpoints, tests, tasks to 04; remove the contrary sentence in 04 s1. |
| V-006 | BLOCKER | 01 s1.2 + Q1 (l.1364); 02 D-L10, s4.4; 03 s1.2; 04 s2.4 (l.112-114); 07 s3.4 row 12 | Owner of cash/bank accounts (v1 `current_asset_account`), expense categories and income accounts is nobody. 01 assumes 02; 02 only owns an account registry populated by "owner modules" and puts "a new obligation on 01, 03, 04", but 03 forbids any ledger dependency and neither 01 nor 04 accepts it. 04 s2.4 requires `identity.api.CashAccountQuery/ExpenseCategoryQuery` that 01 does not define; 05 s0.3 requires `identity.api.ExpenseCategoryQuery`; 07 maps them to `ledger.cash_account_config/expense_category/income_account` which 02 does not have. Org setup (07 E01, E03) cannot be implemented. Also `ledger` seeding on `OrgCreated` makes ledger depend on identity (see V-009). | Decide: put these three masters in `identity` (config data), have identity publish `AccountDefined/Renamed/Deactivated` events, and have billing (not ledger, not customers) call `AccountRegistryApi.register`. Update 01 (tables, endpoints, `identity.api` queries), 02 (drop obligation on 03), 04, 05, 07. Same for connection/agent/supplier/fund accounts: billing registers them from customers events. |
| V-007 | BLOCKER | 01 s3.0 (l.284-291); 02 s6 (l.496-499); 03 header (l.4), DEV-4 (l.885); 04 s3 (l.120); 05 A3 (l.257), B2 (l.791); 07 s1.5 (l.186), s3.1 (l.560) | Five Flyway numbering schemes. 01: `V<moduleNo>_<seq3>` (platform 1, identity 2, customers 3, billing 4, ledger 5, inventory 6, notifications 7). 02: `V20_NNN` (identity V10, customers V30, billing V40...). 03: `V3001..V3099` and proposes 1xxx..7xxx. 04: `V1__billing_schema.sql`. 05: inventory `V1_0, V1_1, V1_2`, notifications `V1_0, V1_1`. 07: `platform/V1__roles.sql`, `platform/V9__migration_support.sql`. Under Flyway's comparison (missing version parts compare as 0; not executed here) `V1` (04), `V1_0` (05 inventory), `V1_0` (05 notifications) and `V1__roles` (07) are the SAME version 1 and `V1_1` is duplicated within 05: Flyway aborts with "more than one migration with version". In addition 01 sets `out-of-order: false` with ONE shared history table: as soon as any module adds a migration with a lower version than one already applied by another module (e.g. platform V1_004 after identity V2_001), `validateOnMigrate` fails on every existing database. The module-range scheme cannot work for parallel module development. | Adopt one rule in 00: either (preferred) one Flyway instance per module (own history table `<schema>.flyway_schema_history`, own location, ordered by a fixed module sequence), or timestamp versions with `outOfOrder=true`. Rewrite all migration file names in 01-05 and 07 accordingly. Add a CI check that fails on duplicate versions across locations. |
| V-008 | BLOCKER | 01 s4.1 (l.658-668), Q4 (l.1367); 00 s2 (l.15-17) | 01 pins `springBoot = "3.5.0"`, `springdoc 2.8.9` (Boot 3 line), `spring-boot-starter-web`, and defers the choice to an open question. 00 says Boot 4.x, "do not start on 3.x". This is not listed under 01 `## Deviations` (l.1353-1360) either. Every library choice (Jackson 2 vs 3, Hibernate 6 vs 7, Modulith 1.x vs 2.x, springdoc 2 vs 3, Spring Batch 5 vs 6, Security 6 vs 7) hangs on it, so agents cannot start T1 deterministically. | Architect decides Boot 4.x now (per 00), records the exact version/date in 00, and 01 s4.1 is rewritten for it (see V-030 for the Boot 4 API risks). If 3.5 is chosen instead, 00 s2 must be amended and listed as a deviation. |
| V-009 | BLOCKER | 05 I1 (l.757), N1 (l.976), B3 (l.863-871), B6; 02 s4.7 l.341, D-L10; 00 s4 rule 4 (l.46-50) | Module graph is illegal/cyclic against 00 s4. (1) `notifications` depends on `customers::api` (`ConnectionContactQuery`) although 00 says it "consumes events only"; yet customers publishes `BackgroundTaskStatusChanged`/`MeterReadingBilled`, which 05 defines in `notifications.api` => customers -> notifications -> customers cycle; `ApplicationModules.verify()` fails. (2) billing/customers/inventory must also depend on `notifications.api` (events, `TaskRetryHandler`), edges 00 does not list. (3) `inventory` depends on `customers::api`, `identity::api`, `notifications::api`; 00 only allows inventory -> ledger (+ billing -> inventory). (4) `ledger` must depend only on `platform` (00, 02 header, 02 s11) but listens to `identity` `OrgCreated` (02 l.341) and expects 01/03 to call `AccountRegistryApi`. 05 does not list these in its Deviations. | Move cross-module event types to the PRODUCER's api package (e.g. `billing.api.BillRunCompleted`), notifications listens to them (allowed edge: notifications -> producers' api event packages) and gets contact data from the event payload instead of `ConnectionContactQuery`. Add the inventory -> customers/identity edges to 00 s4 explicitly (or route through events/SPIs), and replace ledger's `OrgCreated` listener by a billing/identity-side call to `AccountRegistryApi.seedFixedAccounts`. Re-run `ModularityTests` on stubs before any module code. |
| V-010 | MAJOR | 03 s2.5 (l.317-333); 04 R__billing_rls (l.286-298); 05 V1_1 (l.574-589), B2; 01 s3.1 (l.298-311), s4.3 item 2 | RLS policies in customers/billing/inventory/notifications use `current_setting('app.org_id'[, true])::uuid`. 01's `TenantAwareDataSource` sets `app.org_id` to the EMPTY STRING when no tenant is set; `''::uuid` raises "invalid input syntax" instead of returning zero rows, so 07 s1.8 `no_context_returns_nothing` fails for these modules and platform-scope code (reconciliation, drift jobs) errors. 04 omits `missing_ok`. None honour `platform.is_platform_scope()`, none call `platform.enable_tenant_rls`/`grant_app`. 03 and 07 name a `softwater_migrator` owner role, 01 uses `softwater_owner`. 02 defines its own `ledger.current_org()`. | Mandate `call platform.enable_tenant_rls('<schema>.<table>')` and `platform.grant_app` in every module migration (01 s3.0 already says so); delete the hand-written policy loops; one owner role name. |
| V-011 | MAJOR | 02 l.137,350,397,800; 03 l.401,699,861; 04 l.299; 05 l.30-35; vs 01 s2.2 | Platform API surface used by 02-05 does not exist in 01. `Money` is `platform.Money` (02, `value()`, `signum()`), `platform.money.Money` (03), `platform.api.Money` (05); 01 has `platform.api.money.Money` with `amount()` only. `OrgId`: UUID in 02-05, record `OrgId` in 01. Missing in 01: `TenantContext.zoneId()/orgId()/run(...)` (02, 04, 05), `OutboxWriter` (02; 01 has `EventPublisher`), `FinancialPeriods` and `SecretCipher` (05), `ErrorCodes`+`ApiException` (05; 01 has `BusinessException`), `platform.storage.FileStorage` (03), `audit.event` (03; 01 has `AuditLog`), per-org time zone (02 OQ-8; 01 has one business zone). | Add the missing platform types to 01 (T3-T7) with exact signatures, or rewrite 02-05 to the 01 names. Provide one `OrgId`/UUID rule. Add `FinancialPeriods` (used by 04 R2 and 05 R-INV-33, which currently duplicate the same function). |
| V-012 | MAJOR | 01 s2.2 l.223; 07 s6.3 rule 3 (l.982); 02 s7 l.770; 05 A7 l.711; 03 (silent) | JSON money encoding conflicts: 01 and 07 say JSON number with 2 decimals; 02 and 05 say strings with 2 decimals; 03/04 silent. 01 Q3 and 02 OQ-3 both leave it open. A wrong guess breaks the front end and the contract tests. | Front-end owner decides from recorded v1 traffic (X5); then state ONE rule in 00 s5 and apply to all specs. |
| V-013 | MAJOR | 02 s4.3 l.260, s7; 05 A7 l.710; 03 s7, 04 s5.1/s8 (`page`,`size`); 01 s4.7 l.890; v1 `libs/common/src/decorators/paginate_props.decorator.ts` | Pagination parameters conflict, and two specs contradict v1. v1 (verified): query `page` is 1-based, size param is `pageSize`, `all` flag, `skip = pageSize*(page-1)`. 01 matches v1. 02 uses 0-based `page` + `size`; 05 uses `page=0&size=50`; 03/04 use `page&size` with unspecified base. 07 s6.3 rule 7 demands v1 parameter names. | Normalise on 01 (`page` 1-based, `pageSize`, `PageResponse{count,data}`) in 02-05 and their tests. |
| V-014 | MAJOR | 01 s4.6 (l.836-884), D5; 02 s7 l.771-772; 03 s3.1, s5.2-5.3, s7; 04 s5.1; 05 A7 | Error-code catalogue and statuses are not unified. 01's table lists 31 v1 codes (all 400 except NOT_FOUND, per D5) plus `PERIOD_CLOSED`, `UNBALANCED_ENTRY`. Specs introduce codes absent from 01: 02 `LEDGER_UNBALANCED/PERIOD_CLOSED/IDEMPOTENCY_CONFLICT/ALREADY_REVERSED/INVALID_POSTING`; 03 `INVALID_READING_DIFFERENCE, TARIFF_NOT_FOUND, SAME_CUSTOMER, CUSTOMER_NOT_FOUND, ORG_MISMATCH, CONNECTION_NOT_ACTIVE, INVALID_INSTALLMENT_COUNT, NO_TARIFF_RATES, NOT_IMPLEMENTED`; 04 `RUN_HAS_CLOSED_BILLS, BILL_NOT_LATEST, IDEMPOTENCY_KEY_REQUIRED, PAGE_SIZE_TOO_LARGE`; 05 `INVALID_PO_TRANSITION, PO_NOT_CONVERTIBLE, GRN_ALREADY_EXISTS, STOCK_NOT_IN_GRN, COMPLAINT_STATE_UNDETERMINED, ...`. Statuses contradict D5: 03 gives v1 codes 409/422 (`ALREADY_EXISTS_NIC` 409, `ID_ALREADY_EXISTED` 409, `CUSTOMER_ID_MUST_BE_SETUP_BY_ADMIN` 422, `CONNECTION_ALREADY_DISCONNECTED` 409); 04 `NO_CONNECTION_WITH_CLOSED_BILLS` 422, `NO_SUFFICIENT_CREDIT_AMOUNT` 422, `BILL_IS_ALREADY_PROCESSING` 409; 05 `NOT_ENOUGH_STOCK` 409, `REVERSED_ALREADY` 409. `ErrorCodeTest` (01 U-ERR-001) would reject these. | One enum owned by 01. Collect every new code from 02-05 into the 01 table with HTTP status. Decide whether D5 (v1 statuses, front-end compat) or "correct" statuses apply to v1-named codes and apply it uniformly (07 s6.3 rule 10 says same as v1). |
| V-015 | MAJOR | 01 s4.3 item 3 (l.805), I-TEN-001; 03 s7 (`ORG_MISMATCH`), E9; 05 A7 (`403 ORG_MISMATCH`); 07 s6.3 rule 10, E31; 04 E05 | Cross-tenant semantics differ: 403 `FORBIDDEN_ORG` (01), 403 `ORG_MISMATCH` (03, 05), 404 (07 rule 10 and E31, 03 E9), "403/404" (04 E05). | State once in 00: path-org mismatch => 403 `FORBIDDEN_ORG`; foreign resource id inside own org => 404. Align 03/05/07. |
| V-016 | MAJOR | 00 s5 Idempotency; 03 (0 mentions); 05 (0 mentions); 02 s7 l.788; 04 s7 l.468 | Arch requires `Idempotency-Key` on every state-changing posting/bill/receipt call. 03 (loans, funds, recoveries, concessions, connection create with payment, disconnect/reconnect) and 05 (GRN, GRN return, GIN, invoice run, complaint close) never mention it. 02 handles only reversal; 04 invents `IDEMPOTENCY_KEY_REQUIRED` (400) and per-call handling instead of platform `@Idempotent` (01 s4.9, which returns `VALIDATION_ERROR` when missing). | Mark all state-changing posting endpoints `@Idempotent(required=true)` in 03/05; use 01's mechanism; delete 04's code. |
| V-017 | MAJOR | 04 s7-s8 (no permission column); 00 s5 Auth; 01 s4.4 l.818 | None of 04's endpoints has a permission or role. Default-deny means every billing endpoint is unreachable until someone chooses; 01 s4.4 says the permission column is never blank and ArchUnit rule 11 fails controllers without a marker. | Add a Permission column to every table in 04 s5, s7, s8 (v1 names exist: BILL_*, CONNECTION_RECEIPT_FULL, BILL_DISCOUNT_*, RECEIPT_REVERSAL_AFTER_POSTED, VOUCHER_REVERSAL, CASH_ACCOUNT_*, AGENT_*, EXPENSE_*, LEDGER_*). |
| V-018 | MAJOR | 02 s5.7 (l.487-490) vs s6.1 `journal_line.amount ... check (amount > 0)` (l.583) | AGENT book must keep zero-amount pairs (v1 agent `saveAll` does not skip) but the table rejects zero amounts, and `PostingLine` allows both-zero lines. Agent postings with zero commission will fail. | Allow `amount >= 0` for `book='AGENT'` (check on book) or drop zero lines and document the deviation. |
| V-019 | MAJOR | 03 s4.4 (l.544-557), l.552; 04 s2.5 (l.116), s5.5; 05 B3 (l.863-871), A4; 01 s2.4 | Event contracts do not line up. Producers/names: 04 publishes `ReceiptPosted`, `AgentDepositPosted`, `BillRunStarted/Completed/Failed/Cancelled(runId uuid...)`, `BillIssued`; 05 consumes `PaymentReceived`, `AgentDepositReceived`, `BillRunCompleted(billTaskId...)`, `MeterReadingBilled` (producer: customers, but 03 emits `MeterReadingRecorded`), `BackgroundTaskStatusChanged(taskId long)` (producers billing/inventory/customers, none of which emit it; 04 uses `run_id uuid`). 01 `PasswordResetRequested(userId,email,name,resetUrl,orgName)` vs 05 consuming `email,name,resetUrl` declared in `notifications.api`. 03 defines its own `DomainEvent` with no `schemaVersion` (00 s5 requires it) and leaves `FundCreated(...)`/`RecoveryCreated(...)` payloads as an ellipsis; its contract test C11 needs those payloads. | Create one event catalogue (producer, class, package, payload, sync/async) in 00; fix 03 `DomainEvent` to the platform one; spell out all payloads. |
| V-020 | MAJOR | 07 s3.4 (l.607-656), s3.6, s4.1 R1-R13 | 07's mapping and reconciliation SQL name objects that do not exist in the module DDLs: `identity.app_user.idp_subject` (01: `firebase_uid`), `identity.org_bill_print` jsonb (01: `bill_print_config`+`bill_print_param`), `platform.document_sequence(org_id,type,prefix,pad_width,next_value)` (no such table; the id stores are `ledger.reference_sequence`, `customers.customer_id_store/connection_id_store/common_id_store`, `billing.id_sequence`, `inventory.document_sequence`, `identity.org_code_seq`), `customers.loan_installment/fund_installment/.../connection_payment_installment` (03: single `plan_installment`), `customers.fund_voucher`, `meter_reading_balance_migration_log`, `inventory.stock` (05: `stock_batch`; columns `stock_id`, `product_balance`), `inventory.complaint_installment` (05 drops it), `billing.receipt_unrecognized`, `billing.income`, `billing.bill_run_id` (04: `run_id`), `notifications.sms_provider_config` (05: `sms_settings`), `ledger.cash_account_config/expense_category/income_account`, `ledger.operator_entry`, and ledger columns `journal_entry.txn_no/legacy/source_ref/occurred_at/entry_date/period_*`, `journal_line.legacy_id/is_reversal/meta`, `account.sub_ledger/type_code`, `ledger.account_type_map`, trigger `trg_entry_balanced` (02 has `ledger_transaction.txn_no`, `is_legacy`, `is_reverse`, `legacy_ledger_id`, no meta jsonb, period on the line). 07 D2/D5 admit it. R1-R7, R11, R13 cannot run. | Regenerate 07 s3.4/s4 from the final DDLs (script it from Flyway metadata) after V-001..V-007 are fixed; add a CI test that every table named in `mapping.yml` exists. |
| V-021 | MAJOR | 07 s3.2 (l.575-579), s3.4 row 11; v1 `org-id-store.service.ts:29`, `connection.entity.ts:28-29`, `bill-print-detail.entity.ts:29-30` | Wrong v1 facts in the migration tool. (a) 07 says `orgId` is parsed to uuid and unparsable ids skip the org (`ORG_ID_NOT_UUID`); v1 org ids are `ORG<n>` strings, so every org would be skipped (01 F4 is right). (b) 07 lists `connection.id` among uuid keys "kept as-is"; v1 `connection.id` is a business string `<prefix><n>` (03 DEV-5 is right). (c) 07 calls the table `bill_print_detail`; the entity class is `BillPrint` (`@Entity()` => `bill_print`; 01 is right). | Rewrite 07 s3.2: org id => `identity.org.code` + generated uuid via `migration.id_map`; connection id stays text; fix table name. |
| V-022 | MAJOR | 01 T17 (l.1156); 02 L10 / s10.1; 03 C12; 05 I13 / C5; 07 s3 | Migration is specified five times with different tools and semantics: `tools/migration/identity/`, `tools/migrate-ledger`, `tools/migrate-customers`, `tools/migrate-inventory.sh`, and 07's single `tools/migrate` + `migration-lib`. Ledger rules differ: 02 keeps `Book.AGENT` as a separate stream and `account_balance` = sum of lines; 07 O3 folds `agent_ledger` into the main journal with `source_type='AGENT_LEDGER'`, seeds legacy chains from stored balance. Role/version differences too (07 `V9__migration_support`). | Make 07's `tools/migrate` the only tool; module specs supply mapping files and rules only; resolve the agent-ledger and legacy-chain rules once, in 02. |
| V-023 | MAJOR | 07 s1.3 (l.73-143) vs 01 s4.1 (l.691-746); 01 s4.13 | 07's Gradle block re-creates `integrationTest`/`e2eTest` source sets and tasks that 01 already registers (duplicate task registration error), builds classpaths from `test.output` instead of `testFixtures`, sets different JaCoCo gates (07: 80/70, ledger+billing.calculation 95/90; 01: 75 overall, 85 platform+identity), and PIT targets `com.softwater.billing.calculation.*`, but 04's package is `billing.calc`, so mutation testing of the bill calculator tests nothing. 07 CI stages (spotless, dependency-check, ZAP, pitest...) differ from 01's five jobs. 07 expects roles created by `platform/V1__roles.sql`; 01 creates them in `docker/postgres/init/01-roles.sql`. | Keep one build file owner (01 T1); 07 X2 extends it. Rename the PIT/JaCoCo package targets to the real packages (`billing.calc`, `ledger.internal.*`). |
| V-024 | MAJOR | 07 s8 (E01-E36); 04 s10.3 (E01-E09); 03 s9.3 (E1-E10); 02 s9.5 (E-1..E-6); 01 s7.3; 05 C3 | Test IDs collide: `E01` means "Onboard organisation" in 07 and "monthly cycle" in 04; `E1..E10` in 03 differ again. DoD says module tests "from the module's test spec" must exist; traceability tools (01 `SpecCoverageTest`, 05 R-INV tags) key on IDs. | Prefix module e2e IDs (`E2E-BILL-01`, `E2E-CUST-01`) and have 07's E-series reference them. |
| V-025 | MAJOR | 07 E06, E15, E20, E24, E25, s5.2 step 3, s5.5, s7.1 `postings.k6.js` | 07 scenarios and tooling require functions no module spec defines: opening-balance `MI_BAL-` entry endpoint (E06), cheque `SCHEDULED` status naming (04 uses `SCHEDULE`), fund voucher (E20), user-created scheduled adjustment (E24; 04 says adjustments are created only by billing code), bill reversal to status `REVERSED` (E25; 04 only has run-cancel and reading reversal), `?preview=true` bill run, `POST /v1/internal/bill-runs` with `X-Shadow-Clock`, `org_state` read-only filter returning `403 shadow_read_only`, and a `POST /entries` ledger endpoint (02 has none) for the k6 posting test. Bill-run SLA also conflicts (04: 50,000 bills <= 6 min; 07: 10,000 bills <= 10 min). | Either add these endpoints to 01/02/04 (shadow filter in 01) or remove the scenarios; align performance numbers. |
| V-026 | MAJOR | 02 D-L12, s4.5; 04 s3 (`billing.id_sequence`), s7 `IdSequenceService`; 03 s3; 05 A3 `document_sequence` | Reference-code sequences are implemented in five places. 02 says ledger owns them and billing uses `ReferenceSequenceApi`; 04 builds its own `billing.id_sequence` with the same 16 types (including TRANSACTION_ID, OPERATOR_LEDGER_ENTRY owned by ledger). Two writers on the same logical counter during migration/cutover produce duplicate codes. | Billing calls `ReferenceSequenceApi` (delete `billing.id_sequence`); keep customers/inventory stores (they are v1-separate) but document it. |
| V-027 | MAJOR | 01 s4.3 item 2 + s2.2 `runAs` (l.147-153, 800); 03 l.333; 04 l.299 | `TenantContext.runAs` semantics are undefined. 01 sets session-level `set_config(..., false)` on connection checkout; `runAs` in a thread that already holds a connection (inside a transaction) has no defined way to change the live connection. 03/04 instead say "executes set_config(..., true) at the start of every transaction". Batch workers (04 s5, 05 dispatcher, 07 s1.8) depend on this. | Specify precisely (recommended: `TenantAwareDataSource` plus a `TransactionSynchronization` that re-issues `set_config(..., true)` on `runAs` entry) and add I-RLS tests for `runAs` inside an open transaction. |
| V-028 | MAJOR | 00 s5 API (hard max 200, no unbounded list); 04 s8 l.496 (`limit<=1500`); 05 A7 `GET /reports/stock` CSV; 01 s5.7, s5.5 | Undeclared exceptions to the 200-row/no-unbounded rule: bill print 1,500 per page (07 D4 claims "never changes the cap of 200"), stock report CSV "unbounded by size", geography lists up to 5,000, user-roles 500, `with-latest-readings` 2,000 ids. None is listed under Deviations except 07 D4 (which contradicts 04). | List each as a Deviation with a bound and justification, or paginate. |
| V-029 | MAJOR | 02 s2.5/s4.3 `BalanceQuery.balance/lastEntry` (stream filter); 04 s4.1 `outstanding`, R3; v1 `ledger.repo.ts:192-201` | v1 `getTheOutStandingAmountOfAccount` filters `(orgId, accountCode, isLending=false)` only and orders by `createdAt DESC`: it does NOT exclude legacy `isOld` rows and does not order by id. Penalty/red-bill (`bill.service.ts:763-767`), cash-transfer checks and `last-entry` use it. 02 models the "stream" `(lending, legacy)` and `id desc`; 04 reads the "NORMAL stream". For orgs with `isOld` rows, or equal `createdAt`, penalty inputs can differ. | Add a `BalanceQuery.outstandingLegacyCompat` that reproduces the v1 query, use it from billing/penalty and cash-transfer, and cover with golden scenarios GM-S23 and GM-S05. |
| V-030 | MAJOR | 01 s4.1 (l.707-735), s4.4-4.5, s4.7, 4.8; 02 l.403; 04 s5.3 | UNVERIFIED assumptions that only hold on Boot 3.x or are uncertain on Boot 4: starter names (`spring-boot-starter-web`, `-oauth2-resource-server`; Boot 4 renamed/modularised starters and needs a Flyway starter and per-technology test starters, from my memory of the 4.0 migration guide), `springdoc 2.8.9` (Boot 3 line), Jackson 2 `Module`/`ObjectMapper` for `MoneyModule` (Boot 4 defaults to Jackson 3, package `tools.jackson`), `@Retryable` (02) and `RetryTemplate` (04) (Spring Framework 7 moved retry into core with different packages), Spring Batch 6 table schema and `JobLauncherTestUtils`/`TaskExecutorPartitionHandler`, Hibernate 7, Spring Modulith 2.x `@NamedInterface` semantics for `allowedDependencies={"platform"}` (05) vs `"platform::api-*"` (01). I could not verify any of these offline. | After V-008, add a "Boot 4 compatibility" task: build the skeleton with the exact versions and fix each spec's code samples; record results in 00. |
| V-031 | MAJOR | 00 s8 (06 reserved); 02 s8 prerequisite; 03 C3; 04 B8; 05 INV-6/INV-7; 07 T-tasks | No global build order or API-first sequencing. Examples that do not compile in the stated order: 02 L2 needs `identity.api.event.OrgCreated` (PI-10) but lists only "platform skeleton"; 03 C3 needs identity `UserCommands` (01 calls it `UserApi`, PI-12); 05 INV-6 needs `ConnectionSelectionApi` (not defined anywhere) and NOT-2; cycle risk: 04 task 5 (B8-9) needs inventory `InvoiceBillingApi` while 05 INV-7 needs "billing bill-run skeleton" (04 task 4/5). `06-` is reserved but nothing fills the contract-reconciliation role. | Add a spec 06 "contracts" containing every cross-module interface as compilable Java in one `api` stub module, built first (day 1-2); all specs implement against it. |
| V-032 | MAJOR | 03 s2.3 `meter_reading.value integer`; 04 s3 `current_reading numeric(14,2)`, s2.2 `readingValue BigDecimal`; 05 `reading numeric(20,4)`, `ComplaintMeterApi(BigDecimal ...)`; 07 s3.3/s3.4 `numeric(20,4)` | Meter reading numeric type differs across four specs; 03's `MeterReadingApi.record(int value)` cannot receive 04/05's BigDecimal; tariff calc takes int differences. | Decide the v1 type from the entity, then one type everywhere. |
| V-033 | MAJOR | 02 D-L8, s5.2 l.356-358 | New default rejects unbalanced pairs and single-zero-line pairs that v1 stores (D-L8). If production data contains such pairs (OQ-4), a bill run that v1 completes will fail in v2, and migration will quarantine entries (07 s3.6). The deviation is "pre-approved" in the spec without evidence. | Run the 02 s10.1 audit queries on real data before locking D-L8; keep a compat switch until the report is clean. |
| V-034 | MAJOR | 03 DEV-7 (l.889), s5.6 | Justification is false: 00 does not mention tariff versions or `TariffQuery.find(asOf)`. The feature adds `version/effective_from`, a changed unique index, and an off-by-default flag, plus migration `valid_from` (07 row 22 uses `valid_from`, 03 uses `effective_from`). | Remove from v2.0 scope (YAGNI) or get product sign-off; if kept, align names with 07. |
| V-035 | MAJOR | 07 s2.9 (GM-S01..S30), s8 (E01-E36); 02 s9.5 | Behaviours with no test in 07 and thin elsewhere: operator (manual) ledger entries and approval (only 02 E-1/I-OPE), premises-number shifting and connection transfer (only 03 E6/E7), observer role, bill-print config, org notices, idempotency replay across modules, notifications golden master for SMS text (only 05 C4), 04 payout recipes P5-P13 beyond a single table test (I11), bill-discount/special-note endpoints (04 B15 "integration + E02" with no named cases), unrecognized-receipt settlement (no test, spec inferred), tenant isolation of Redis keys beyond a naming test. | Add named cases (see section 4). |
| V-036 | MINOR | 01 s6 T3 (l.1100-1102), T4 (l.1104-1106) | T3 done-criteria need `UserPrincipal`/`CurrentPrincipal` (U-ERR-003/004, U-PERM-003) created only in T5; T4 creates `TenantAccessFilter` that depends on T5 (`UserPrincipal`) and T10 (`OrgResolverImpl`). | Move the principal types into T3, or move U-ERR-003/004 and filter tests to T5/T10. |
| V-037 | MINOR | 01 s1.3 l.64 vs s4.6 l.884 | "28 v1 codes" vs 31 (v1 enum has 31; verified). | Fix text. |
| V-038 | MINOR | 02 L6 (l.820) vs 01 s4.4 | 02 says `@PreAuthorize`; 01 defines `@RequiresPermission/@RequiresRole` and ArchUnit rule 11 requires them. | Use 01 annotations. |
| V-039 | MINOR | 03 s2.1-2.4 (l.51-54, 77-95) | DDL omits audit columns "for brevity" and marks tables with `-- A`; `customers.customer` carries no marker although its index uses `deleted_at`; `customer_log.org_id` is nullable (00 s4 rule 5: `org_id uuid not null`). Agents will guess. | Write the full DDL; make `customer_log.org_id` not null. |
| V-040 | MINOR | 02 OQ-10 (l.997) vs task table (l.1018); 01 l.1396 | Totals inconsistent (02: 47 vs 49 days; 01 "critical path about 14 days" vs a longer chain once PI-12/13/16 are summed). | Fix. |
| V-041 | MINOR | 00 s5 (rate limits); 07 s7.4 V13, CH5; 01-05 | Redis is mandated for "cache and rate limits" but no spec implements rate limits or a Redis cache; 07 tests Redis behaviour that has no implementation. | Add a rate-limit task to 01 (auth + posting) or drop from 07. |
| V-042 | MINOR | 00 s5 Events; 01-05 | "name `<Module><PastTense>`" is not followed literally by any spec (`OrgCreated`, `LoanCreated`, `BillIssued`...). | Clarify the rule in 00 (domain noun + past tense is fine). |
| V-043 | MINOR | 02 s3 rows 1-6 (e.g. `trigger.migration.ts:27-47`); 04 Q1 (`bill.service.ts:827`) | Several v1 line citations are off by 5-6 lines (actual: trigger 33-52, 53-63, 65-76). Semantics are right. | Refresh citations. |
| V-044 | MINOR | 03 s4.3 vs v1 `meter-reading.service.ts:931-1000` | 03's `preview` returns a rate breakdown; v1 only creates rate rows when `currentReading` is non-null, so the v1 preview returns charges but no consumption rows (except the zero special case). | Decide whether preview returns rows (change) or not (parity). |
| V-045 | MINOR | 04 s3 `ux_bill_run_one_active (org_id)`; 07 CH7 | One active run per ORG in 04 vs advisory lock per (org, month, zone) in 07; GM-S21 runs two zones in sequence only. | Align; confirm v1 semantics. |
| V-046 | MINOR | 04 R3 (l.365) vs v1 `bill.service.ts:1045-1055` | v1 `calculatePenalty` returns `undefined` for type `NONE`/other (not 0). Effect on stored `penaltyAmount` unverified (column default/NaN). | Add a golden-master case for red-bill/penalty type NONE. |
| V-047 | MINOR | 04 s3 l.299; 07 s3.1 (`migration`), s7.5 (`ops.drill_marker`) vs 00 s3 | Extra schemas (`batch`, `migration`, `ops`) outside the module list; 01 puts Batch tables in `platform.batch_*`. | List them in 00 or move into `platform`. |
| V-048 | MINOR | 01 s3.2 `identity.role_permission.permission references platform.permission(name)` | Cross-schema FK from identity to platform (platform is shared kernel; acceptable) but contradicts "no FK across schemas" stated in 03. | State the exception in 00. |
| V-049 | MINOR | 01 s4.13 vs 07 s1.4 | Two CI definitions (5 jobs vs 12 stages) with no precedence. | Make 07 s1.4 the target, 01 s4.13 stage one. |
| V-050 | MINOR | 02 s3 row 13, s10.1; 07 s3.6 | Both define the legacy chain seed and `drift` handling differently (`account_balance` recomputed from sums vs "seed from stored balance - (D-C)"). | See V-022. |

Counts: BLOCKER 9, MAJOR 26, MINOR 15 (total 50). The UNVERIFIED items are explicit in V-007 (Flyway comparison, reasoning only) and V-030.

---------------------------------------------------------------------------------------------------

## 1. Architecture conformance (00-ARCHITECTURE.md sections 2-8)

Legend: OK = conforms as written; V-nnn = violation (see findings); n/a = not applicable.

| Rule (00 section) | 01 | 02 | 03 | 04 | 05 | 07 |
|---|---|---|---|---|---|---|
| s2 Boot 4.x, Java 21, Gradle KTS, Modulith, Security, Flyway | V-008 (3.5.0, springdoc 2.x) | OK (no versions) | OK | OK | OK | pit/test-retry pinned "latest at start" OK; V-023 |
| s2 Postgres 16, schema per module, numeric(20,2), timestamptz | OK | OK | OK | OK | OK (quantities numeric(20,4)) | adds schemas `migration`, `ops` (V-047) |
| s2 Redis cache/rate limits only, never SoT/queue | OK (Caffeine; Redis optional) | OK | OK | OK (Bull replaced by Batch) | OK (delivery queue is a DB table) | CH5 tests rate limit nobody builds (V-041) |
| s2 outbox poller v2.0, Debezium/Kafka deferred behind `EventPublisher` | OK (`ExternalEventSink`) | writes through non-existent `OutboxWriter` (V-011) | "outbox for external" with no mechanism; uses `ApplicationEventPublisher` | via `platform.EventPublisher` (not in 01 under that package) | `ApplicationEventPublisher` + "ext also written to outbox" with no mechanism; D-ARCH-01 | Kafka container tagged, CH10 Phase 8 OK |
| s2 tests: JUnit5, Testcontainers, jqwik, ArchUnit, Modulith verify, WireMock, k6 | OK | OK | OK | OK | OK | OK |
| s3 module/package list | OK | OK | OK | OK | OK | OK |
| s4.1 cross-module only through `api` | OK | OK | OK | OK | `notifications.api` hosts events produced elsewhere (V-009) | n/a |
| s4.2 no cross-module tables / schema joins | OK | OK | OK (no FKs) | OK | OK | 07 R7/R11 join `customers.connection` with `ledger.account` and `billing.bill` in reconciliation SQL; acceptable for tools (read-only) but note it |
| s4.3 events for reactions; sync reads through api | OK | OK | sync events declared (DEV-3) - justified | listener on customers sync events missing (V-004) | `BackgroundTaskStatusChanged` flow undefined (V-019) | n/a |
| s4.4 no cycles; direction `platform <- identity <- customers <- billing -> ledger`, `inventory -> ledger`, notifications events only; approved: billing -> inventory.api, LedgerDirectory SPI | OK | `OrgCreated` listener adds ledger -> identity; asks customers to call ledger (V-009, V-006) | ok; "customers imports only platform and identity.api" OK | OK (billing -> inventory approved) | inventory -> customers/identity/notifications; notifications -> customers; cycle (V-009) | n/a |
| s4.5 `org_id not null` + RLS on every table | OK (global reference tables excepted) | OK | `customer_log.org_id` nullable; policy form (V-010, V-039) | policy form (V-010) | policy form; `processed_event` infra (acceptable) | n/a |
| s4.6 one transaction may span modules, no sagas/XA | OK (IdP compensation is external, acceptable) | OK | OK | chunk-level transactions + cancel compensation (D4): saga-like but single DB; acceptable if documented | OK | n/a |
| s4.7 controllers thin, pure calculators no I/O | OK | OK | OK (`TariffCalculator`) | OK (`BillCalculator`) | OK | n/a |
| s4.8 enforced by Modulith/ArchUnit/Flyway folder per module/CI | OK (but V-007) | OK | OK | OK | OK | OK |
| s5 Money BigDecimal scale 2 HALF_UP via `Money` | OK | `Money.value()` (V-011) | OK | OK | OK | OK; V-012 |
| s5 IDs uuid v7; bigint identity for ledger | OK | OK | `connection.id` text (DEV-5, justified) | OK | `complaint.id` bigint identity (justified: v1 numeric) | 07 says connection.id uuid (V-021) |
| s5 Time: Instant/LocalDate, financial period calendar, inject Clock | OK | uses `TenantContext.zoneId()` (V-011) | OK | OK (`JsDate` legacy emulation under flags) | OK | OK |
| s5 API: /v1, OpenAPI, problem+json with stable `code`, pagination <= 200, no unbounded | OK | `size`/0-based (V-013) | V-013 | V-013, V-028 | V-013, V-028 | contract rules conflict (V-012, V-015) |
| s5 Auth: OIDC JWT, roles/permissions from v1, default deny | OK | OK | OK | no permissions (V-017) | permissions listed | n/a |
| s5 Idempotency-Key on state-changing posting calls | OK (platform) | partly | V-016 | V-016 | V-016 | tests idempotency |
| s5 Soft delete master data only | OK | OK (never ledger) | OK | OK (bills not soft-deleted) | OK | OK |
| s5 Events: eventId, orgId, occurredAt, schema version | OK | OK | missing `schemaVersion` (V-019) | not specified | via platform DomainEvent | n/a |
| s5 Logging no PII, secrets via env | OK | OK | OK | OK | OK (API key redaction) | OK |
| s6 repository layout | OK | `src/perfTest/k6` vs 07 `perf/k6` (minor) | OK | `perf/` | OK | OK |
| s7 Definition of done | DoD mapped in s8 | acceptance s11 | s11 | s13 | D1 | s5.4 go/no-go |

### 1.1 Deviations judged

| Spec | Deviation | Verdict | Reason |
|---|---|---|---|
| 01 s9.1 | Platform-scope escape hatch (`app.scope='ALL'`) | JUSTIFIED, conditional | Login and outbox are cross-tenant. Condition: all modules' RLS must use the shared helper (V-010). |
| 01 s9.2 | `testFixtures` source set | JUSTIFIED | Shared containers/tokens. 07 must reuse it (V-023). |
| 01 s9.3 | Single Flyway instance, module-number prefixes | REJECT as specified | Breaks with `outOfOrder=false` and is contradicted by 02-05/07 (V-007). |
| 01 s9.4 | Caffeine in-process caches | JUSTIFIED | Arch says Redis cache only, does not forbid in-process caches. |
| 01 s9.5 / D1-D3 | Enforce authz everywhere; restrict `GET /orgs`; strict booleans | JUSTIFIED | F1/F3 verified in v1 (section 5). Front-end must send valid tokens (front-end owner to confirm). |
| 01 (undeclared) | Boot 3.5 pin | REJECT | Violates 00 s2 and is not declared (V-008). |
| 02 D-L1 | Budget/dashboard/agent-report/production-cost out of ledger | JUSTIFIED | Needs billing data; but receiver spec does not accept (V-005). Amend 00 s3 row for ledger. |
| 02 D-L10 | Registry populated by owner modules; "new obligation" on 01/03/04 | REJECT as worded | 03 may not call ledger; route via billing/identity events (V-006). |
| 02 D-L11 | `LedgerDirectory` SPI implemented by billing | JUSTIFIED | Already approved in 00 s4; billing must implement it (V-005). |
| 02 D-L12 | Reference sequences live in ledger | JUSTIFIED | v1 parity; 04 duplicates (V-026). |
| 02 D-L2, D-L5, D-L6, D-L7, D-L9, D-L13, D-L14 | Behaviour fixes | JUSTIFIED | Each is a defect fix or tightening; D-L2 default-false verified (ledger.controller.ts:97-104). Log them in 07 decision log. |
| 02 D-L3 | Reject second reversal | JUSTIFIED | v1 has no guard (ledger.service.ts:430-505 verified). |
| 02 D-L4 | Replace 5-minute window with explicit `txnGroupKey` | JUSTIFIED pending OQ-5 | Window verified (trigger.migration.ts:40,49); confirm no caller relies on cross-request grouping. |
| 02 D-L8 | Reject unequal pairs | JUSTIFIED only after data audit | See V-033. |
| 03 DEV-1 | Single `plan_installment` | JUSTIFIED | Five identical copies in v1 (loan-bill.service.ts and siblings). 07 must follow (V-020). |
| 03 DEV-2 | Move fund voucher, credit invoice, migrator to billing | JUSTIFIED | But 04 omits them (V-004). |
| 03 DEV-3 | Synchronous same-transaction events | JUSTIFIED | Needed for arch rule 6. 00 must add the category; 04 describes the same mechanism differently (`BEFORE_COMMIT` listener vs `@EventListener` + `MANDATORY`). |
| 03 DEV-4 | Flyway ranges 1xxx..7xxx | REJECT | Conflicts with 01 and 02 (V-007). |
| 03 DEV-5 | Text `connection.id` | JUSTIFIED | v1 `@PrimaryColumn() id: string` (connection.entity.ts:28-29). |
| 03 DEV-6 | Default-deny where v1 had empty permissions | JUSTIFIED | Product must confirm mapping (OQ-1). |
| 03 DEV-7 | Tariff versioning | REJECT (not supported by 00) | V-034. |
| 04 D1 | billing -> inventory.api | JUSTIFIED | Already approved in 00 s4. |
| 04 D2 | One journal entry per bill | JUSTIFIED | Fits 02 (<=500 pairs per command). |
| 04 D3 | Bill codes by (zone, premises) order | JUSTIFIED | Q12; GM compares by format. |
| 04 D4 | Chunk-transactional run with isolate/cancel compensation | JUSTIFIED | Better than v1 single three-DB transaction; `ALL_OR_NOTHING` emulation flag provided. |
| 04 D5 | Admin repair endpoints not ported | JUSTIFIED | Replace by tools; confirm with ops. |
| 04 D6 | Sync reading event | JUSTIFIED in principle, but conflicts with 03 flow (V-002). |
| 04 D7 | Idempotency-Key mandatory | JUSTIFIED | Arch requires; front-end change (front-end owner). |
| 04 D8 | Unique bill_discount per (org, connection) | JUSTIFIED | Needs dedupe check in migration. |
| 05 D-INV-01..15 | Stock/GRN/invoice fixes, flags | JUSTIFIED individually; D-INV-02/04/09 behind flags | D-INV-03 and D-INV-10/12/14 change visible behaviour: log in decision log, finance sign-off. |
| 05 D-NOT-01..04 | SMS gating, encryption, generic retry | JUSTIFIED | |
| 05 D-ARCH-01 | Modulith JDBC registry for in-process delivery | JUSTIFIED | Same mechanism as 01 s4.8. |
| 05 (undeclared) | New dependency edges, events in `notifications.api`, `page` 0-based, money strings | REJECT | V-009, V-012, V-013. |
| 07 D1-D4, D6 | CI tools, legacy-errors profile, list-envelope caps, migrator bypass | JUSTIFIED | D3 duplicates 01 D5 (merge). D4 contradicts 04's 1,500 print limit (V-028). |
| 07 D5 | Ledger DDL lacks fields; "assumed added to 02" | REJECT | 02 does not add them; 02 already models legacy/reverse differently (V-020). |

---------------------------------------------------------------------------------------------------

## 2. Cross-spec consistency

### 2a. Public interfaces consumed vs defined

| Interface / method | Consumer (spec, loc) | Defined in | Status |
|---|---|---|---|
| `PostingApi.post/postBatch` | 04 s2.1; 05 s0.4 | 02 s4.2 | MISMATCH (command, entry, enums) V-001 |
| `PostingApi.reverse` | 04 `reverseBySource`; 05 `reverse(sourceType, sourceRef)` | 02 `reverse(ReverseCommand(referenceId))` | MISMATCH |
| `BalanceQuery` (`latestPoints`, `migratedBalance`) | 04 s2.1, s5.2 | 02 s4.3 (`balance, balances, connectionBalance, lastEntry, periodNet, periodOf`) | MISSING `migratedBalance`, `latestPoints` |
| `LedgerDirectory` (users, connectionNames, agentAccountCode) | 02 s4.6 (implemented by billing) | none | MISSING in 04 V-005 |
| `AccountRegistryApi.register/seedFixedAccounts` | 02 D-L10 (callers: 01, 03, 04) | 02 s4.4 | NO CALLER; customers may not call ledger V-006 |
| `ReferenceSequenceApi` | 02 D-L12 (billing) | 02 s4.5 | billing builds its own V-026 |
| `OperatorEntryApproved` event | 02 s4.7 (billing listener) | 02 | MISSING listener V-005 |
| `UserApi.create` (01) | 03 s5.8 (`UserCommands.createUser`) | 01 s2.3 | NAME/SIGNATURE MISMATCH |
| `OrgQuery.getSettings().mustChargeForNewConnections` | 03 s5.3 (`OrgSettingsQuery.mustChargeForNewConnections`) | 01 s2.3 | NAME MISMATCH |
| `OrgQuery.getName`, `OrgView.smsName` | 05 s0.3 (`OrgQuery.smsName/displayName`) | 01 | partial (record field exists) |
| `GeographyQuery` | 04 (through customers/identity), 03 (ids) | 01 s2.3 | OK (names/records match 03 usage) |
| `BillPrintQuery.get` | 04 s2.4 (`BillPrintSetupQuery.get`) | 01 | NAME MISMATCH; `BillPrintView` fields differ from v1 print setup unverified |
| `CashAccountQuery`, `ExpenseCategoryQuery` | 04 s2.4; 05 s0.3 | none | MISSING V-006 |
| `UserQuery.names / getAll` | 04 s2.4; 05 s0.3 | 01 has `UserApi.findAll(Collection<UUID>)` | NAME MISMATCH |
| `ComplaintMetadataQuery` | 05 s0.3 | 01 (REST only, no api) | MISSING |
| `PrincipalEnricher` impl (customers adds agent fields) | 01 s5.2 | 03 | NOT IMPLEMENTED in 03 |
| `GeographyReferenceGuard` impl | 01 s2.3 (customers) | 03 | NOT IMPLEMENTED in 03 |
| `BillableConnectionQuery.listActive` | 04 s2.2 | 03 `ConnectionQuery.pageBillable(keyset)` | MISMATCH |
| `BillingSnapshotQuery.load` | 04 | 03 `ConnectionQuery.getDetails`, `TariffQuery.findAll`, `ChargePlanQuery.findOpenPlans` | MISMATCH (different shape and DTOs) |
| `BillingSourcePosting.markPosted/unpostByBills` | 04 | 03 `InstallmentPostingApi.postDue/revertPosted`, `ConnectionLifecycleApi.consumeReconnectFees` | MISMATCH; 03 selects installments itself, 04 selects in `InstallmentSelector` (two copies) |
| `ReadingRecorded` / `ReadingReversed` events | 04 s6 | 03 emits `MeterReadingRecorded/Reversed` async | MISMATCH V-002 |
| `ReadingQuery.latestReadings/byReference` | 04 | 03 `latestByConnection/byReferenceIds` | NAME MISMATCH |
| `AgentQuery.byUserId`, `SupplierQuery.byId` | 04 | 03 `PartyQuery.agentByCode/supplier(userId)` | MISMATCH |
| `ConnectionPrintQuery.load` | 04 | none (03 `getDetails`) | MISSING |
| `InvoiceBillingApi` | 04 s2.3 | 05 A4 | MISMATCH V-003 |
| `InvoiceAdjustmentCreated` event | 04 s7 l.488 | 05 (none) | MISSING producer |
| `ConnectionSelectionApi.resolve` | 05 s0.3 | none (03 has REST search only) | MISSING |
| `SupplierQuery.get/getAll` | 05 | 03 `PartyQuery.supplier` | NAME MISMATCH |
| `ComplaintMeterApi` | 05 s0.3 | none | MISSING |
| `ConnectionContactQuery` | 05 s0.3, notifications | none | MISSING |
| `PasswordResetRequested` | 05 B3 E5 (`notifications.api`) | 01 `identity.api.event` | LOCATION/FIELDS MISMATCH |
| `BackgroundTaskStatusChanged`, `MeterReadingBilled`, `PaymentReceived`, `AgentDepositReceived` | 05 B3 | no producer in 03/04/05 | MISSING producers V-019 |
| `BillRunCompleted` | 05 E7 | 04 (`runId`, no `billCount`, no `billTaskId`) | PAYLOAD MISMATCH |

### 2b. Flyway ranges (summary of V-007)

| Module | 01 | 02 | 03 | 04 | 05 | 07 |
|---|---|---|---|---|---|---|
| platform | `V1_001-003` | `V1_xxx` | 1xxx | - | - | `V1__roles`, `V9__migration_support` |
| identity | `V2_001-003` | `V10_xxx` | 2xxx | - | - | - |
| customers | `V3_xxx` | `V30_xxx` | `V3001-3005` | - | - | - |
| billing | `V4_xxx` | `V40_xxx` | 4xxx | `V1__`, `R__billing_rls` | - | - |
| ledger | `V5_xxx` | `V20_001-004` | 5xxx | - | - | - |
| inventory | `V6_xxx` | `V50_xxx` | 6xxx | - | `V1_0, V1_1, V1_2` | - |
| notifications | `V7_xxx` | `V60_xxx` | 7xxx | - | `V1_0, V1_1` | - |

Collisions: version 1 (04 `V1`, 05 inventory `V1_0`, 05 notifications `V1_0`, 07 `V1__roles`); version 1.1 (05 inventory and notifications `V1_1`); 07 `V9` sorts after 01's `V2`..`V7` but before 02's `V10`/`V20` and 03's `V3001`, so it would run before the ledger and customers tables exist if it references them. Ordering problem under `outOfOrder=false` also stated in V-007.

### 2c. Table/column names in 07 vs module DDL

See V-020 for the full list. Names that DO match: `identity.org/package/role/area/billing_zone/gn_division/post_office/state/street/valve`, `identity.complaint_*`, `customers.customer/customer_log/agent/employee/supplier/connection/connection_log/connected_meter/water_meter/meter_reading/meter_reading_rate/tariff/tariff_rate/loan/fund/fund_category/concession/recovery/connection_payment/beneficiary/committee_member/customer_serving_log/connection_document(_log)`, `billing.bill/bill_adjustment/bill_discount/bill_special_note/connection_receipt/voucher/expense/supplier_refund(_detail)/cash_transfer/cash_interest/subscription_*/agent_deposit_*`, `billing.bill_run`, `ledger.account_balance`, `inventory.product/product_category/unit/purchase_order(_detail)/grn/grn_return(_detail)/gin(_detail)/invoice(_detail)/invoice_installment/complaint/complaint_log`, `notifications.task_notification`.

### 2d. Posting ownership and account codes

| Operation | Owner per specs | Debit / Credit | Codes agree with 02 catalogue and v1? |
|---|---|---|---|
| Penalties (4 components) | 04 R4 | conn NORMAL / 405000, 415000, 404000, 414000 | Yes |
| Consumption and fixed rental at reading | 04 s6 | conn NORMAL / 402000, 401000 | Yes |
| Installments of loan/fund/concession/recovery/new-connection | 04 R9 (03 s5.4 agrees on shape) | conn NORMAL / conn LENDING | Yes (accounts are connection codes) |
| Installments of invoices | 04 R9 AND 05 A6 | same | DOUBLE OWNER V-003 |
| Loan/fund/recovery/concession/new-connection creation | 03 s4.4 says billing; 04 silent | e.g. Dr conn LENDING / Cr 412000, 406000, 408000, EXPENSE_DISCOUNT_GIVEN 599001 | UNOWNED V-004 |
| Reconnect fee | 03 s4.4 (billing), 04 R5 says none | Dr conn / Cr 403000 | CONTRADICTION V-004 |
| Invoice creation | 05 A6 | Dr conn LENDING / Cr 103000; 599001; 409000; 408000; 406000 | Yes (codes match 02 s5.4 and v1 fixed-account-type.ts) |
| Opening stock / GRN / GRN return / GIN | 05 A6 | 103000 / 301000 / supplier / expense | Yes |
| Receipts, agent receipts, deposits, subscriptions | 04 P1-P8 | cash account, 200000, agent codes, `'102001'`, `'199000'` | Yes; literals verified (connection-receipt.service.ts:211,510; subscription-*.service.ts:85,78) but 02's catalogue does not list them (auto-registered on first use) |
| Vouchers, supplier voucher/refund | 04 P9-P11 | expense / supplier / cash; 413000, 599001 | Yes |
| Cash transfer, cash interest | 04 P12-P13 (recipes also in 02 s10.3) | agree | Yes |
| Income (INC-) | 02 s10.3 says 04 | Dr cash / Cr income account | UNOWNED V-004 |
| Operator entries | 02 s5.6 | arbitrary | owner 02; invoice adjustment side effect UNOWNED V-005 |
| Unrecognized receipt settle | 04 P14 | inferred | UNVERIFIED |

### 2e. Permissions

All permission names used in 02, 03, 04, 05, 07 exist in v1 `permission.const.ts` (65 values; script comparison with 01's list identical). Gaps: 04 assigns none (V-017); 03 OQ-1 and 05 D-INV-11 rely on role migration that no spec performs; 02 D-L14 requires ADMIN to hold `OPERATOR_LEDGER_ENTRY_*` (true by 01 F5). 07 s7.4 authz matrix uses roles "accountant, cashier, meter reader, customer" which are tenant-defined `identity.role` rows, not `Role` enum values (USER, ADMIN, AGENT, OBSERVER); the CSV needs the seed roles to be defined somewhere (nothing seeds them).

### 2f. Error codes

See V-014. v1 count 31 verified in `Error-code.enum.ts`. Additional status conflicts for the same code between specs: `REVERSED_ALREADY` (01 400, 05 409), `NOT_ENOUGH_STOCK` (01 400, 05 409), `ALREADY_APPROVED` (01 400, 02/03 409), `NO_PREVIOUS_METER_READING_FOUND` (01 400, 03 400/422 unspecified).

### 2g. Spring Boot and library assumptions

01 pins Boot 3.5.0 and springdoc 2.8.9 (V-008). Other specs state no versions but rely on: `@Retryable` (02), `RetryTemplate` (04), `@ApplicationModuleListener`/`@TransactionalEventListener(BEFORE_COMMIT)` (03, 04, 05), Spring Batch partitioning (04), datasource-proxy (03), `jakarta.persistence` in ArchUnit rules (01 l.986, fine on both lines), PIT/test-retry plugin versions (07). UNVERIFIED for Boot 4: starter names, Jackson 3 `MoneyModule`, springdoc line, Spring Framework 7 retry packages, Spring Batch 6 schema, Modulith 2.x named-interface semantics, `@MockBean` removal (no spec uses it). No spec uses `javax.*`.

---------------------------------------------------------------------------------------------------

## 3. Executability (could a Claude Code agent build each module from its spec alone?)

| Spec | Verdict | Blocking gaps |
|---|---|---|
| 01 platform/identity | Yes for platform, identity after V-007/V-008 | Boot version open (Q4); T3/T4 order (V-036); `runAs` semantics (V-027); Firebase emulator availability ("or WireMock stub") ambiguous; T17 depends on an anonymised snapshot that does not exist yet; no `FileStorage`, `FinancialPeriods`, `SecretCipher`, `OutboxWriter` (V-011). |
| 02 ledger | Yes for the core after V-001/V-018 | Prerequisite lists platform skeleton only but L2 needs `OrgCreated` (V-031); `TenantContext.zoneId()` undefined; L8 needs billing's listener stub; `Money` API mismatch; migration tool duplication (V-022). Detailed, with DDL, algorithm, lock order, tests: strongest spec. |
| 03 customers | Partly | Contracts with billing and identity differ (V-002, V-011); audit columns not spelled out (V-039); `FundCreated(...)`, `RecoveryCreated(...)`, `CreateConnectionCommand/UpdateConnectionCommand` and "full command records mirror REST bodies" are undefined (s4.3 l.541); agent/supplier/employee rules "read at outline level" (OQ-6) so C9 is under-specified; `strictLegacy=false` semantics intentionally absent (D-CUST-03). |
| 04 billing | No | Depends on contracts that do not exist (V-001, V-002, V-003); missing handlers (V-004, V-005); no permissions (V-017); P14 inferred; Flyway `V1__` collides (V-007); DDL lacks income, receipt_unrecognized (settlement fields folded into `connection_receipt`), fund_voucher, credit invoice. The Quirk catalogue, R1-R12 and worked examples are executable once contracts are fixed. |
| 05 inventory/notifications | Mostly, after V-001/V-003/V-009 | Depends on non-existent customers/identity APIs (`ConnectionSelectionApi`, `ComplaintMeterApi`, `ConnectionContactQuery`, `ComplaintMetadataQuery`); Flyway names (V-007); `tools/golden/capture-inventory.ts` is a v1 script not described elsewhere; "adapt names and record under Deviations" (s0 header) pushes the integration risk onto the implementing agent. |
| 07 testing/migration | Partly | Mapping stale (V-020), wrong v1 facts (V-021), build file conflicts (V-023). The GM framework, diff tool, decisions log, reconciliation and cutover runbooks are concrete. X-steps have done criteria; T-tasks are one-line summaries that point to them. |

Other executability observations:

- Circular/ambiguous task dependencies: 04 task 5 needs inventory `InvoiceBillingApi`; 05 INV-7 needs "billing bill-run skeleton"; 03 CUST-11 needs "billing spec" while 04 task 7 needs customers events. Break by API-first stubs (V-031).
- Placeholders found: 04 s7 P14 "Inferred, not read in v1"; 03 `FundCreated(...)`; 05 "adapt the name" (s0 header); 07 O5 trigger bodies "only headers were read" (the ledger and connection trigger bodies are in v1 and could simply have been read).
- Missing endpoints: see V-025 and V-004; missing error handling: see V-014; missing permission mapping: V-017.
- Jira lists: 01, 03, 05, 07 map tasks to steps with dependencies; 02 and 04 give dependencies and spec refs but acceptance is only in the step text; none of the six has a combined cross-spec dependency list.

---------------------------------------------------------------------------------------------------

## 4. Test completeness

| Module | Unit | Integration | E2E | Property / concurrency | Security / tenancy | Performance | Golden master |
|---|---|---|---|---|---|---|---|
| 01 platform/identity | 21 named groups U-* with given/when/then | I-DB, I-RLS, I-SEC, I-TEN, I-OUT, I-IDEM, I-AUD, I-ORG/ROLE/PRIN/USER/IDP/AUTH/BP/GEO/CMP concrete | 11 named (E2E-ORG..MIG) | Permission matrix (jqwik), RLS property | Strong (default deny route walk E2E-SEC-001) | P-001..P-008 with thresholds | E2E-MIG-001 (needs T17 + snapshot) |
| 02 ledger | U-BAL, U-PER, U-POST, U-HASH, U-REV, U-REM, U-SEQ, U-STM, U-CHART/PNL | I-POST, I-REV, I-PER, I-QRY, I-PLAN, I-AGT, I-OPE, I-MIG | E-1..E-6 | P-1..P-8 + T-CON-1..5 (best in set) | E-4 and I-POST-5; "every endpoint has a permission test" has no named IDs | PF-1..6 (hypotheses, regression 20 %) | G-LEDGER-DUMP, G-BAL, G-STM, G-PNL, G-CHART, G-REPLAY, G-REV, G-SEQ |
| 03 customers | 8 test classes (T1-T9, L1/F1/R1, S1-S6 worked examples) | RLS, keyset, N+1 counts, idempotency, atomicity, audit, security | E1-E10 | jqwik on calculator and scheduler; concurrency ITs | RLS per table; 401/403/404 generic | budgets on perf-50k | G1-G9 |
| 04 billing | C01-C45 named, flag-off variants | I01-I14 | E01-E09 | P1-P4 jqwik; I04 concurrent receipts | E05 only; no permission tests (none defined) | s12 targets | s11 capture SQL, mandatory scenario list |
| 05 inventory/notif | UT-INV-* and UT-NOT-* with fixtures | IT-INV-*, IT-NOT-* (concurrency IT-INV-STOCK-03/04, SKIP LOCKED) | E2E-INV-01..04, E2E-NOT-01..03 | PT-INV-STOCK-01 | IT-INV-RLS-01, IT-NOT-RLS-01, permission matrix in IT-INV-API | PERF-INV/NOT | C4 fixtures (invoice calc, selection, stock, sms) |
| 07 | n/a (framework) | `AppRoleSecurityIT`, `TenantIsolationSuite`, migration ITs | E01-E36 | `TenantPropertyTest`, chaos CH1-CH10 | ASVS list, authz matrix | k6 scripts with thresholds | S01-S30 + diff tool |

Findings:

1. Every module has concrete named cases with thresholds; this is better than typical. The gaps are in alignment, not volume.
2. 07 covers all modules at scenario level, but E2E/GM names do not map to module spec IDs (V-024) and several scenarios cannot run (V-025).
3. Untested or thinly tested behaviours: operator ledger entries in 07; premises shifting and connection transfer outside 03; observer-role behaviour outside 01 E2E-OBS-001; fund voucher and credit invoice (no spec owns them); SMS golden strings only in 05; idempotency across modules; reversal of bills (07 E25 has no implementation); P5-P13 only via one table test; bill-discount/special-note endpoints; unrecognized receipt settlement; multi-instance bill-run start (07 CH7 vs unique index); Redis key prefix (07 s1.8) has no implementation to test; 04 has no permission tests at all.
4. Test names in module specs vs 07: only 01's `SpecCoverageTest` enforces its own IDs; 07 `ApiCoverageGateTest` (100 % operations hit) is a sound gate but will fail until V-001..V-006 are resolved because endpoints are missing.
5. Thresholds are labelled "hypotheses" in 02, 03 and 07 and 04 requires v1 baselines that do not yet exist. Acceptable if the baseline task is scheduled (07 T12 depends on T6, T11, i.e. late).

---------------------------------------------------------------------------------------------------

## 5. v1 fidelity spot checks (verified against `softwater-backend/src`)

| # | Claim (spec) | v1 evidence | Result |
|---|---|---|---|
| 1 | 5-minute `tempTransactionId` window; else `max(transactionId)+1` per org (02 s2.5, s3 row 1-2) | `ledger-service/src/common/sql/migrations/trigger.migration.ts:33-63`: `l.createdAt >= DATE_SUB(NOW(6), INTERVAL 5 MINUTE)` at :40 and :49; `CONVERT(previousId, UNSIGNED INTEGER) + 1` at :62 | CONFIRMED (spec cites :27-47, off by about 6 lines) |
| 2 | Trigger maintains transactionId/balance only for `isOld = 0` (02 s2.3) | same file :33 `IF (NEW.isOld = 0)`; after-insert trigger :101 | CONFIRMED |
| 3 | Balance signed `prev + debit - credit`; stream key `(orgId, accountCode, isLending, isOld)` (02 s2.1-2) | trigger :76; `ledger-balance.entity.ts:18` unique index on those four | CONFIRMED |
| 4 | `slice(-3)` makes 4-digit types collide: `LO-1234 -> LO-234` (03 s3.2) | `connection-service/src/connection-common-id-store/connection-common-id-store.repo.ts:31-36` (`.slice(-3)` at :34); digits `'0000'` for LOAN/CONNECTION_PAYMENT_ID/FUND/RECOVERY in `connection-service-id-type.ts`; `'0000'+1234` last 3 = `234` | CONFIRMED |
| 5 | Ledger codes use `slice(-numOfDigits)`; `SUBSCRIPTION_RETURN_ID` has no padding; `' UN/REC-'` has a leading space (02 s2.16, s4.5) | `ledger-service-id-store.repo.ts:33-36, 66-69`; `ledger-service-id-type.ts` (`return ' UN/REC-'`, digits `''`) | CONFIRMED |
| 6 | Inventory codes wrap at 1000 (`1000 -> "000"`) (05 R-INV-02) | `inventory-service-id-store.repo.ts:31-36` + digits `'0000'` | CONFIRMED |
| 7 | Tariff maths: negative diff throws; `(0,0)` band special case; full band `units=(to-from)+1`; current band when `to >= diff && from <= diff` with `units=(diff-from)+1`; no top-band fallback (03 s5.1, Q1/Q2) | `connection-service/src/meter-reading/meter-reading.service.ts:904` (generic `Error`), `:905-925`, `:926-927`, `:931-939`, `:975-1000`; fallback commented out below | CONFIRMED. Difference: rate rows are created only if `currentReading` is non-null, so the v1 preview returns charges without consumption rows (V-044) |
| 8 | Red-bill `NOT_PAID_IN_3_MONTHS`: `months >= 3` else early return `isRedBill=false` with no penalty (04 Q1, R3) | `ledger-service/src/bill/bill.service.ts:793` (`redBillPenaltyCreditLimit < balance`), `:807` (`months >= 3`), return false after (spec cites :827) | CONFIRMED |
| 9 | End-date uses `getDay()` as day-of-month and `diff = abs(op - (month+1))` (04 Q2) | `bill.service.ts:154-169` | CONFIRMED |
| 10 | Penalty `PERCENTAGE = balance*pct/100`, `FIXED_AMOUNT = fixed`, other => 0 (04 R3) | `bill.service.ts:1045-1055`: no return for other types, i.e. `undefined` | PARTIAL: returns undefined, not 0 (V-046) |
| 11 | `newConnectionAmount` is assigned, others accumulate (04 Q5) | `bill.service.ts:712` assignment | CONFIRMED |
| 12 | "Previous bill exists" is `Boolean(previousBill?.getDueAmount)` (04 Q10) | `bill.service.ts:366` | CONFIRMED |
| 13 | Installment selection incl. Q6 (first non-fee installment added without status check) (03 s5.4 Q7, 04 Q6) | `connection-service/src/loan/loan-bill.service.ts:67-110` (add at :99; spec cites :96-100) | CONFIRMED |
| 14 | Receipt reversal `if ((receipt.status = PostedStatus.SCHEDULE))` assignment, POSTED receipts create a debit adjustment first (04 Q7) | `ledger-service/src/connection-receipt/connection-receipt.service.ts:551-565` (assignment at :562) | CONFIRMED |
| 15 | Reconnect fees with `SCHEDULE` or `CANCELED` are billed (03 s5.3, 04 Q4) | `connection-disconnect-reconnect.service.ts:55` `In([SCHEDULE, CANCELED])` | CONFIRMED |
| 16 | Fund installment ignores down payment (03 Q4) | `connection-service/src/fund/fund.service.ts:191-192` (`fundAmount / noOfInstallments`); loan uses `(gross - down)/n` at `loan.service.ts:174-175` | CONFIRMED |
| 17 | NIC conversion rules and examples (03 s3.3) | `auth-user-service/src/customer/customer.service.ts:262-275` | CONFIRMED (all four examples reproduce) |
| 18 | Operation year/month resolver (04 R2, 05 R-INV-33) | `util/financial-year-util.ts:15-37` | CONFIRMED |
| 19 | Fixed-account names: first map entry wins (`412000 -> INCOME_NEW_CONNECTION`, `450000 -> INCOME_CASH_INTEREST`) (02 s5.4) | `libs/common/src/constants/fixed-account-type.ts:51,63` and `:69,82` | CONFIRMED |
| 20 | `detailedRemark` quirk (separator after `accountName` depends on referenceID/remark) (02 s2.9) | `ledger-service/src/common/schema/ledger.entity.ts:145-174` | CONFIRMED |
| 21 | Reversal: `REV/` reference, swap amounts, period = now (`saveAll(..., false)`), no double-reversal guard (02 s2.8) | `ledger-service/src/ledger/ledger.service.ts:430-505` (REV at :470, :495; saveAll :503) | CONFIRMED |
| 22 | `last-entry` unauthenticated; `isReverse` defaults false (02 D-L2, D-L13) | `ledger.controller.ts:97-104` (no `@UseGuards`; guards only at :54,61,68,118) | CONFIRMED |
| 23 | Guards never registered (01 F1); body limit 50 MB, timeout 360 s (F11); `Boolean("false")` (F3) | grep of `PrivilegeGuard\|RoleGuard` outside `libs/common/src/guards` is empty; `main.ts:16,33-34`; `org-service/src/org/org.service.ts:96` with `@QueryRequired('value')` string | CONFIRMED |
| 24 | 31 error codes; 65 permissions of which 28 end with READ; OBSERVER = READ + `OPERATOR_LEDGER_ENTRY_FULL` (01 s4.6, F5) | `Error-code.enum.ts` (31); `permission.const.ts` (65; 28); `firebase_auth.strategy.ts:42-55` | CONFIRMED (permission list identical to 01 V1_001) |
| 25 | Pagination contract (01 s4.7) | `libs/common/src/decorators/paginate_props.decorator.ts` (`page`, `pageSize`, `all`), `libs/common/src/util/PaginateUtil.ts` (`skip = pageSize * (page - 1)`) | CONFIRMED for 01; 02 (0-based `size`) and 05 (`page=0&size`) WRONG |
| 26 | Org ids are `ORG<n>` strings (01 F4) | `org-service/src/org/org-id-store/org-id-store.service.ts:29,34` (`prefix: 'ORG'`, `${prefix}${nextId}`) | CONFIRMED; 07 s3.2 "orgId parsed to uuid" WRONG |
| 27 | `connection.id` is a business string (03 DEV-5) | `connection-service/src/common/schema/connection.entity.ts:28-29` (`@PrimaryColumn() id: string`) | CONFIRMED; 07 s3.2 "uuid" WRONG |
| 28 | Bill print: 141 params, table name (01 s3.2 vs 07 row 11) | `bill-print-detail.entity.ts:29-30` (class `BillPrint`, `@Entity()`); `grep -c "Column(() => BillParam"` = 141 | 141 CONFIRMED; 07 `bill_print_detail` WRONG |
| 29 | Invoice maths: `installmentAmount = grossAmount / noOfInstallments`; down payment added as a separate installment; check `quantity * connections.length` with message `'Error: Not Enough Stock '`; gross stored as int (05 R-INV-14..17, D-INV-08) | `inventory-service/src/invoice/invoice.service.ts:152-168, 206, 294-300`; `invoice.entity.ts:59-60` (`grossAmount: number`, no decimal type) | CONFIRMED |
| 30 | Due-amount and lending-total formulas (04 R10) | `ledger-service/src/common/schema/bill.entity.ts:164-211` | CONFIRMED |
| 31 | Period net query semantics (02 s2.11) | `ledger.repo.ts` `getBalanceFromToOperationDate` (month-start `between` from/to) | CONFIRMED; soft-delete exclusion relies on TypeORM behaviour - UNVERIFIED |
| 32 | `payGRNs` is a no-op (05 A1) | `inventory-service/src/grn/grn.service.ts:314-326` commented out | CONFIRMED |
| 33 | Outstanding amount query (02/04) | `ledger.repo.ts:192-201`: filters `isLending:false` only, `order createdAt DESC` | PARTIAL (V-029) |
| 34 | v1 TZ value, MySQL rounding of per-installment double (03 Q5), `getRandomTempTransactionId` UUID kind, SMS sent in `finally` (05 B1) | not checked | UNVERIFIABLE here |

---------------------------------------------------------------------------------------------------

## 6. Schedule realism (today 2026-11-15; target 2026-12-31)

### 6.1 Estimates

| Spec | Tasks | Sum (ideal engineer/agent days incl. review) | Spec's own critical path |
|---|---|---|---|
| 01 platform/identity | PI-01..PI-17 | 27.0 | about 14 days |
| 02 ledger | LG-1..LG-14 | 49.0 | LG-1 -> 2 -> 3 -> (4,5) -> 6 -> 14 |
| 03 customers | CUST-1..14 | 44.0 | about 19 days |
| 04 billing | tasks 1-13 | 52.0 | not stated |
| 05 inventory + notifications | INV-1..9 (29.5) + NOT-1..6 (15.0) | 44.5 | INV-1 -> 3 -> 6 -> 7 -> 9 -> NOT-6 |
| 07 testing/migration | T1..T15 | 75.0 | T3 -> T4 -> T5 -> T9 -> T15 |
| **Total** | 96 tasks | **291.5** | |

Calendar: 34 weekdays from 2026-11-16 to 2026-12-31, 33 after 25 December, before any further public holidays (unknown) and before the 2-4 days needed to repair the specs (section 1/2 findings).

### 6.2 Critical path (sequential dependency chain)

Using the specs' own dependencies and ignoring waiting:

1. Contract reconciliation (V-001..V-009): 3-4 days, one architect, before any agent starts.
2. Platform skeleton, RLS, tenancy, outbox (PI-01..PI-04, PI-06): about 7 days.
3. Ledger posting available (LG-1..LG-3): 10 days => day 17-21.
4. Customers `postDue`/queries (CUST-1,2,5,7,8): about 16-19 days in parallel => day 21-23.
5. Billing run (B7-B9 6 + 3 days), cancel (3), integration/e2e (6), GM/perf/observability (3-4): about 20 days after contracts exist => day 38-44.
6. 07 E2E suite (T11, 8 days after modules) and GM replay (T9, 5 days after billing): about 8 more days => day 45-52.
7. A real shadow billing cycle (07 s5.3) needs a full calendar month of v1 operation and is impossible inside the window.

### 6.3 Conclusion

A release candidate on 2026-12-31 at the full scope of the six specs is NOT feasible. Required effort is 291.5 ideal days against about 33 working days: an average of 8.8 fully-utilised parallel engineers with perfect packing and no review latency, while the dependency chain alone is 45+ working days. Even if every task were parallel, the critical path (reconciliation -> platform -> ledger -> customers -> billing -> e2e/GM) exceeds the window by roughly 2-3 weeks. The per-spec estimates are also optimistic: they assume one agent session plus human review per task, with no integration cost between modules (which this review shows is large) and no rework from golden-master diffs (07 expects "zero undecided diffs" before cutover; first runs typically produce many).

What could be delivered by 2026-12-31 with explicit cuts (an "RC-minus" that is a demonstrable vertical slice, not a production candidate):

- Team: 6-8 parallel agents plus 2 reviewers and 1 architect; contract reconciliation completed by 2026-11-20.
- Keep: platform + identity (without T17 migration, bill-print only if time), ledger core (LG-1..LG-6, LG-8..LG-9 reduced), customers core (CUST-1..CUST-8), billing core (tasks 1-5, 7, 8; run, calculator, reading, receipts), minimal 07 (T1, T2, a 10-scenario E2E subset, GM scenarios S01-S05).
- Cut/defer: shadow tooling and cutover (T15), soak/chaos/DR (T14), contract recorder (T10), mutation testing, security scanners beyond gitleaks/trivy (T13), migration tooling (PI-17, LG-12, CUST-12, INV-9 migration part, T6-T8), v1 baselines/perf suites (LG-14, CUST-13, T12), billing cancel/compensation (task 6), payouts (task 9) except cash receipt, notifications except task notifications (NOT-1,2), inventory beyond INV-1..INV-4, bill-print/month-wise/read APIs beyond list/print.
- Remaining effort after cuts is roughly 150-170 ideal days; still about 5 agents fully busy for 33 days with a 30-day critical path, so zero slack. Confidence: low. Any contract-rework slip moves the date into January.

Cutover of real tenants (a stretch goal in 00) is not achievable before at least one clean shadow billing cycle after the RC; realistically March 2027 or later.

---------------------------------------------------------------------------------------------------

## 7. Consolidated open questions (deduplicated; ordered by what blocks implementation)

| # | Question | Source(s) | Recommended default | Who answers |
|---|---|---|---|---|
| 1 | Which Spring Boot line? | 01 Q4, 00 s2 | Boot 4.x per 00; record exact version and date | Tech lead / architect |
| 2 | One Flyway strategy (per-module history tables vs ranges with out-of-order) | 02 OQ-6, 03 DEV-4, V-007 | Per-module Flyway instances with own history tables | Tech lead |
| 3 | Single ledger API contract (shape of lines, accounts, sub-ledgers, reversal) | 04 OQ1, 05 OQ-3, 07 O1 | 02 s4 is canonical; others adapt | Tech lead + ledger owner |
| 4 | Who owns cash/bank accounts, expense categories, income accounts, and who registers ledger accounts | 01 Q1, 02 D-L10 | `identity` owns masters; billing registers accounts via events | Finance (account model) + tech lead |
| 5 | Who posts plan-creation entries (loan, fund, recovery, concession, new connection, reconnect fee), fund voucher, credit invoice, MI_BAL migrator, income, budget/dashboard/agent-report | 03 DEV-2, 02 D-L1, 04 | Billing owns all of them | Tech lead + finance |
| 6 | Reading flow: who calls whom (customers `MeterReadingApi` vs `ReadingRecorded` event) and charge computation | 04 OQ2, V-002 | Billing calls customers API in one transaction | Tech lead |
| 7 | JSON money encoding (number vs string) | 01 Q3, 02 OQ-3, 07 s6.3 | Number with 2 decimals (v1 compat), unless recorded traffic shows strings | Front-end owner |
| 8 | Can the front end change: page/size params, error body shape, path prefix `/v1`, org-scoped URLs | 07 O7, O8; 01 D6 | Keep v1 pagination (`page` 1-based, `pageSize`); legacy-errors profile on; `/v1` prefix with gateway rewrite | Front-end owner |
| 9 | Business time zone and org time zone (v1 `TZ`) | 01 default, 02 OQ-8, 04 OQ7, 07 O6 | `Asia/Colombo` single zone; confirm from v1 `.env.prod` | Ops + product |
| 10 | Real data audit: unequal pairs, `isOld` rows, balance drift, cross-request `tempTransactionId` use, pairs with different periods | 02 OQ-4, OQ-5, 07 O2 | Run 02 s10.1 queries on anonymised snapshot before locking D-L4/D-L8 | Finance + engineering |
| 11 | Agent ledger: separate book or folded into main journal | 07 O3, 02 s5.7 | Separate `Book.AGENT` as in 02 | Finance |
| 12 | Meter reading numeric type | V-032 | Take from v1 entity; one type | Engineering |
| 13 | Permission mapping for v1 endpoints with empty `@RequirePermissions()` and role grants | 03 OQ-1, 05 OQ-9, 01 D1 | 03 OQ-1 proposal; migration grants every role currently using the screen | Product + customer admins |
| 14 | OBSERVER semantics (cross-org write to operator entries) | 01 Q5 | Keep v1: read all + operator entries | Product |
| 15 | Org columns `registrationNumberOfDepartmentBR`, `divisionalSecretariat`, `accountId` used? | 01 Q2 | Default `''` | Product |
| 16 | Chart quirks: `599001` and cash-interest `450000` hidden from P&L | 02 OQ-1, OQ-2 | Preserve v1 | Finance |
| 17 | Tariff: corrected maths (Q1/Q2), tariff change semantics, tariff versioning | 03 OQ-2, OQ-3, DEV-7 | Legacy maths; in-place update; no versioning in v2.0 | Finance + product |
| 18 | Instalment policy: remainder policy, Q4 fund down payment, Q7 re-post, `noOfInstallments=0`, invoice installments with down payment | 03 OQ-3/4, 05 OQ-1/2 | Legacy flags on; decide after golden-master reports | Finance |
| 19 | Billing quirks to keep or fix: Q4 canceled reconnects, Q7 receipt reversal, Q11 subscription check, OQ3 `MoreThan(undefined)` | 04 OQ3-OQ5 | Keep (flags on) until finance signs | Finance |
| 20 | Unrecognized-receipt settlement rules (P14) | 04 OQ6 | Read v1 and fix spec before B13 | Engineering (spec fix), finance (review) |
| 21 | Signed-URL TTL and object storage provider | 03 OQ-5 | Keep Firebase Storage, 15 min | Ops |
| 22 | Agent/supplier/employee extra rules not yet read | 03 OQ-6 | Read v1 `agent.service.ts`, `supplier.service.ts` before C9 | Engineering |
| 23 | Are `current_posted_installment` columns read anywhere? | 03 OQ-7 | Drop if unused | Engineering |
| 24 | Product code uniqueness; PO `PENDING` to GRN; complaint SMS wanted; agent SMS recipient | 05 OQ-5..OQ-8 | Unique index only after dedupe check; allow PENDING; SMS off; customer only | Product |
| 25 | Hot-account strategy for 402000 (skip running balance) | 02 OQ-7 | v1 parity (off) until PF-1 misses | Engineering |
| 26 | Data volumes, RPO/RTO, largest tenant | 07 O4, O9 | Measure in X1; RPO 5 min, RTO 60 min proposed | Ops + product |
| 27 | v1 rounding of penalties/charges (double), trigger bodies for connection/inventory, MySQL libfaketime, bill endpoint for capture | 07 O5, O10-O12 | Resolve in X1/X4 by reading v1 | Engineering |

---------------------------------------------------------------------------------------------------

## What was not verified

- No code, build, Flyway migration, test or SQL was executed. DDL was read, not applied.
- Flyway version equality (`V1` == `V1_0`) and out-of-order behaviour are from knowledge of Flyway, not from a run.
- All Spring Boot 4 / Framework 7 / Modulith 2 / Batch 6 / Jackson 3 statements are UNVERIFIED (offline, from memory).
- Only the v1 behaviours listed in section 5 were checked; other claims in 03-05 (for example 03 agent/supplier flows, 04 P5-P13 recipes, 05 stock trigger maths, SMS templates, complaint workflow) were not compared line by line to v1.
- The front end and any production data were not inspected, so every "default" in section 7 is a recommendation, not a fact.
