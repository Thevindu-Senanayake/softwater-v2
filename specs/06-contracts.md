# 06 - Cross-module contracts (normative)

Status: normative. Overrides any conflicting text in 01-05 and 07. Signatures are NOT repeated here: the compilable source
in `softwater-backend-v2/contracts/src/main/java/com/softwater/**` is the single definition (169 files, compiled with
`javac --release 21` and no classpath; `contracts/compile.sh`). This file holds the rules, the matrices and the tables
that explain how modules use those types. Decisions and evidence: `00-DECISIONS.md` (D-nnn).

## 1. Rules

- C-1 A type that crosses a module boundary is defined in `contracts/` only. Specs 01-05 must delete any redefinition and refer to the contract by simple name plus module (for example `ledger.api.PostingApi`).
- C-2 Packages: `com.softwater.<m>.api` (interfaces, records, enums), `com.softwater.<m>.api.event` (events), `com.softwater.<m>.api.spi` (SPI defined by m, implemented elsewhere; only ledger has one) and `com.softwater.platform.api.<x>`.
- C-3 Organisation id is `java.util.UUID orgId` in every signature (D-012). Business ids keep their v1 type: connection id `String`, codes `String`, readings `int`, complaint id `long`, task id `long`.
- C-4 Money is `platform.api.money.Money` (scale 2, HALF_UP, accessor `amount()`); never `BigDecimal`/`double` for money in an API. Inventory quantities are `BigDecimal` (scale up to 4).
- C-5 Every cross-module method joins the caller's transaction unless its Javadoc says otherwise; none opens `REQUIRES_NEW`.
- C-6 Bulk arguments are limited to 2,000 ids (DEV-A04) unless the Javadoc states another bound; exceeding it throws `IllegalArgumentException("chunk too large")`.
- C-7 Failures are `BusinessException(ErrorCode)`; modules never throw module-specific exception classes across the boundary.
- C-8 Test doubles: every contract interface has one `Fake<Interface>` in the `app` test-fixtures source set, package `com.softwater.<m>.testfixtures` where `<m>` is the module that DEFINES the interface (path `app/src/testFixtures/java/com/softwater/<m>/testfixtures/`, Gradle `java-test-fixtures`; D-079). The complete list and the one task that delivers each fake are in s10. A consumer's unit tests use the fake, never Mockito on a contract.
- C-9 `package-info.java` with `@NamedInterface` lives in `app` (see `contracts/README.md` rule 3).
- C-10 Changing a contract after tag `contracts-v1` = PR touching `contracts/` + `00-DECISIONS.md` entry + approval by the owner and each consumer in section 3.

## 2. Package inventory (all exist in `contracts/`)

| Package | Types |
|---|---|
| `platform.api.tenant` | `TenantContext`, `OrgResolver` (+`OrgRef`) |
| `platform.api.security` | `AppKind`, `Authenticated`, `ConfirmableAction`, `CurrentPrincipal`, `Permission`, `PrincipalLoader`, `PublicEndpoint`, `RequiresPasswordConfirmation`, `RequiresPermission`, `RequiresRole`, `Role`, `UserPrincipal` |
| `platform.api.numbering` | `DocType`, `DocumentNumber`, `DocumentNumbers` |
| `platform.api.sms` | `SmsGateway`, `SmsLanguage`, `SmsSendResult`, `SmsTemplateKey` |
| `platform.api.attention` | `AttentionItem`, `AttentionSource` |
| `platform.api.kernel` | `MobileNumber`, `Nic` |
| `platform.api.output` | `DocumentData`, `DocumentDataProvider`, `Indicator`, `IndicatorProvider`, `ReportProvider`, `ReportTable` |
| `platform.api.tx` | `RetryableCommand`, `RetryableConflict` |
| `platform.api.org` | `OrgInitializer` |
| `platform.api.error` | `ErrorCode`, `BusinessException`, `NotFoundException` |
| `platform.api.event` | `DomainEvent`, `AggregateEvent`, `EventPublisher`, `EventEnvelope`, `ExternalEventSink`, `BackgroundTaskStatusChanged` |
| `platform.api.task` | `TaskRetryHandler` |
| `platform.api.money` | `Money` |
| `platform.api.id` | `Ids`, `TaskIds` |
| `platform.api.paging` | `PageRequest`, `PageResponse`, `KeysetPage`, `AllowUnbounded` |
| `platform.api.idempotency` | `Idempotent` |
| `platform.api.time` | `BusinessClock`, `FinancialPeriods`, `OperationPeriod` |
| `platform.api.audit` | `AuditLog`, `AuditEntry` |
| `platform.api.files` | `FileStorage` |
| `platform.api.crypto` | `SecretCipher` |
| `platform.api.installment` | `PostedStatus`, `InstallmentType`, `InstallmentKind`, `InstallmentLine`, `InstallmentSource`, `PostedInstallment` |
| `identity.api` | `AdminUnitQuery`, `OrgQuery`, `SettingChangeValidator`, `SettingsQuery`, `SupplyType`, `SupplyTypePolicy`, `SupportTicketApi`, `TicketLinkTarget`, `UnsyncedReadingsGuard`, `UserApi` (nested types `OrgView`, `UserView`, `AdminUnit`, `DeviceReport`, `LinkType`, `State`). Identity language codes are strings (`EN`, `SI`, `TA`). |
| `ledger.api` | `PostingApi`, `PostingCommand`, `PostingPair`, `PostingLine`, `PostedEntry`, `ReverseCommand`, `ReverseResult`, `AccountRef`, `FixedAccount`, `AgentBookAccounts`, `Book`, `AccountType`, `BalanceQuery`, `StatementQuery`, `PeriodApi`, `AccountRegistryApi`, `ChartOfAccountQuery`, `ChartNode`, `ProfitAndLossQuery`, `ReferenceType`, `ReferenceSequenceApi`; `ledger.api.spi.LedgerDirectory`, `UserSummary` |
| `customers.api` | `ConnectionQuery` (+`ConnectionReportFilter`, `ConnectionReportRow`, `ConnectionDocCounts`), `TariffQuery`, `ReadingQuery`, `ChargePlanQuery`, `ChargePlanPosting`, `PartyQuery` (+`FundCategoryView`), `MeterReadingApi`, `ConnectionLifecycleApi`, `ConnectionSelectionApi`, `ComplaintMeterApi`, `ConnectionContact`, views/enums (`ConnectionView`, `TariffView`, `ReadingView`, `RateBreakdown`, `ActiveStatus`, `ReadingStatus`, `PaymentMethod`, ...) |
| `inventory.api` | `InvoiceBillingApi`, `GrnSummaryApi` |
| `*.api.event` | see section 5 |
| `billing.api` | (none; billing exposes only events in v2.0) |
| `notifications.api` | (none) |

## 3. Provider / consumer matrix

| Contract | Provider (implements) | Consumers (calls) |
|---|---|---|
| `PostingApi`, `BalanceQuery`, `StatementQuery`, `PeriodApi`, `ReferenceSequenceApi`, `ChartOfAccountQuery`, `ProfitAndLossQuery`, `AccountRegistryApi` | ledger | billing (all), inventory (`PostingApi` only) |
| `LedgerDirectory` | billing | ledger |
| `OrgQuery`, `UserApi` | identity | customers, billing, inventory |
| `GeographyReferenceGuard` | customers | identity |
| `ConnectionQuery`, `TariffQuery`, `ReadingQuery`, `ChargePlanQuery`, `ChargePlanPosting`, `PartyQuery`, `MeterReadingApi`, `ConnectionLifecycleApi` | customers | billing |
| `ConnectionSelectionApi`, `ComplaintMeterApi`, `PartyQuery.supplier*`, `ConnectionQuery.find` | customers | inventory |
| `InvoiceBillingApi`, `GrnSummaryApi` | inventory | billing |
| `PrincipalLoader`, `OrgResolver` | identity | platform |
| `TaskRetryHandler` | billing (WATER_BILL), inventory (INVOICE), customers (FUND, LOAN, RECOVERY) | notifications |
| `FileStorage`, `SecretCipher`, `AuditLog`, `EventPublisher`, `TenantContext`, `BusinessClock` | platform | all |

## 4. Flows that cross modules (call order is normative)

4.1 Bill run chunk (billing, one DB transaction per chunk): `ConnectionQuery.getDetails` + `TariffQuery.findAll` + `ChargePlanQuery.loadScheduled` + `ChargePlanQuery.scheduledReconnectFees` + `InvoiceBillingApi.loadScheduled` + `BalanceQuery.latestBalances` + `BalanceQuery.migratedBalance` (only for connections without a previous bill) + `BalanceQuery.outstandingLegacyCompat` (penalty input) -> `BillCalculator` (pure) -> bill insert -> `PostingApi.postBatch` (one `PostingCommand` per bill, key `BILL:{billId}`, `sourceType=BILL`, `sourceRef=billCode`, book GENERAL) -> `ChargePlanPosting.markPosted` + `InvoiceBillingApi.markPosted` -> receipts/adjustments POSTED -> `EventPublisher.publish(BillIssued)`.
4.2 Run cancel compensation: `PostingApi.reverseBatch` (`ReverseCommand.referenceId=billCode`, `sourceType=BILL`) -> `ChargePlanPosting.unpostByBills` + `InvoiceBillingApi.unpostByBills`.
4.3 Meter reading (billing use case, one transaction): `MeterReadingApi.record` -> close bill -> `PostingApi.post` (two pairs: Dr connection NORMAL / Cr `FixedAccount.INCOME_CONSUMPTION` and `INCOME_FIXED_RENTAL`, key `READING:{readingId}`) -> `publish(MeterReadingBilled)`. Reversal: `MeterReadingApi.reverse` -> `PostingApi.reverse` (referenceId `billCode`, `sourceType=METER_READING`) -> reopen bill.
4.4 Plan creation (customers transaction): customers writes the plan and calls `publishLocal(LoanCreated|FundCreated|RecoveryCreated|ConcessionApproved|NewConnectionPaymentCreated|ConnectionReconnected)`; billing's `@EventListener` + `MANDATORY` handler posts via `PostingApi.post` (key `LOAN:{loanId}` etc.). A posting failure rolls back the plan.
4.5 Account setup: identity publishes `AccountDefined|Renamed|Deactivated` (sync); customers publishes `PartyAccountChanged` (sync); billing registers via `AccountRegistryApi` and posts opening balances. `OrgCreated` (sync) -> billing calls `AccountRegistryApi.seedFixedAccounts`.
4.6 Operator entry approval: ledger posts and calls `publishLocal(OperatorEntryApproved)`; billing creates invoice adjustments in the same transaction.
4.7 Invoice creation (inventory): `ConnectionSelectionApi.resolve` -> stock engine -> `PostingApi.post` (one entry per invoice, key `invoice:{invoiceId}`). Complaint resolve: `ComplaintMeterApi`.
4.8 Receipts and SMS: billing posts then `publishLocal(ReceiptPosted)`; notifications handles it after commit (contact data and `orgSmsName` are inside the event).
4.9 Reconnect: billing use case checks `BalanceQuery.balance(NORMAL) <= 0` (else `CANNOT_RECONNECT_SINCE_BALANCE_IS_POSITIVE`) -> `ConnectionLifecycleApi.reconnect` -> sync `ConnectionReconnected` -> billing posts fee when > 0.
4.10 Ledger-reading facades (billing, read-only; D-078): `POST /connection-report/*`, `GET /connections/{id}/balances`, `GET /connections/agent/{id}` and `GET /connections/{id}/transaction-doc-count` read customers through `ConnectionQuery.pageReport|getDetails|displayNames|exists|documentCounts` and `ReadingQuery.latestValuesAsOf`, ledger through `BalanceQuery.balances|balancesIncludingLegacy|connectionBalance|outstandingLegacyCompat`, inventory through `InvoiceBillingApi.invoiceCount` and billing's own `bill`/`bill_run`/`connection_receipt` tables; `POST /bill-report/utility-bill` reads billing's `bill` table plus `ConnectionQuery.pageReport|displayNames`. Customers never call ledger.

## 5. Event catalogue

Common: every event is a record whose first three components are `UUID eventId, UUID orgId, Instant occurredAt`; `schemaVersion()` defaults to 1; `eventType()` = simple class name. Delivery: SYNC = plain `@EventListener` + `@Transactional(MANDATORY)` consumer in the producer's transaction; ASYNC = `@ApplicationModuleListener` after commit, handler idempotent by `eventId` (`processed_event`). Outbox: `yes` = `EventPublisher.publish`, `no` = `publishLocal`. Consumers (not derivable from the class): `OrgCreated` initializers and audit; `PartyAccountChanged` billing; `OperatorEntryApproved` billing; the six plan events billing; `BackgroundTaskStatusChanged` notifications; `UserRegistered` welcome SMS; `OtpSmsSent` onboarding history; `MeterReadingBilled`, `ReceiptPosted`, `AgentDepositPosted`, `BillRunCompleted` (reserved) notifications; `Complaint*` notifications (disabled by default); `OrgUpdated/UserUpdated` identity/platform caches; see spec 11 §5 for all identity consumers. Events without a tenant use the all-zero platform UUID.

| Producer | Class (package) | Payload (after eventId, orgId, occurredAt) | Delivery | Outbox |
|---|---|---|---|---|
| billing | `com.softwater.billing.api.event.AgentDepositPosted` | `UUID depositId, String depositCode, String agentCode, String agentName, String contactNumber, String orgSmsName, Money paidAmount, Money balanceAfter` | ASYNC | no |
| billing | `com.softwater.billing.api.event.BillClosed` | `UUID billId, String billCode, String connectionId` | ASYNC | yes |
| billing | `com.softwater.billing.api.event.BillIssued` | `UUID billId, String billCode, String connectionId, UUID runId, Money dueAmount` | ASYNC | yes |
| billing | `com.softwater.billing.api.event.BillRunCancelled` | `UUID runId, long taskId, int operationYear, int operationMonth, UUID createdBy` | ASYNC | yes |
| billing | `com.softwater.billing.api.event.BillRunCompleted` | `UUID runId, long taskId, int operationYear, int operationMonth, int totalItems, int failedItems, UUID createdBy` | ASYNC | yes |
| billing | `com.softwater.billing.api.event.BillRunFailed` | `UUID runId, long taskId, int operationYear, int operationMonth, int totalItems, int failedItems, String error, UUID createdBy` | ASYNC | yes |
| billing | `com.softwater.billing.api.event.BillRunStarted` | `UUID runId, long taskId, int operationYear, int operationMonth, int totalItems, UUID createdBy` | ASYNC | yes |
| billing | `com.softwater.billing.api.event.MeterReadingBilled` | `String connectionId, String customerName, String mobileNumber1, String mobileNumber2, String fixedLineNumber, String orgSmsName, int billMonth, Money bfBalance, Money payments, Money debit, Money cfBalance, Integer previousReading, Integer currentReading, Integer consumption, Money consumptionCharge, Money fixedRental, Money totalDueBalance` | ASYNC | no |
| billing | `com.softwater.billing.api.event.ReceiptPosted` | `UUID receiptId, String receiptCode, String connectionId, String customerName, String mobileNumber1, String mobileNumber2, String fixedLineNumber, String orgSmsName, Money paidAmount, Money balanceAfter, ReceiptChannel channel, UUID cashAccountId` | ASYNC | no |
| customers | `com.softwater.customers.api.event.ConcessionApproved` | `UUID concessionId, String code, String connectionId, String connectionName, String customerName, Money concessionAmount, Money serviceCharge, Money documentCharge, String description, UUID actor` | SYNC | no |
| customers | `com.softwater.customers.api.event.ConnectionCreated` | `String connectionId, String cusId` | ASYNC | yes |
| customers | `com.softwater.customers.api.event.ConnectionReconnected` | `String connectionId, String connectionName, String reconnectCode, Money fee, UUID actor` | SYNC | no |
| customers | `com.softwater.customers.api.event.ConnectionStatusChanged` | `String connectionId, ActiveStatus from, ActiveStatus to` | ASYNC | yes |
| customers | `com.softwater.customers.api.event.ConnectionUpdated` | `String connectionId` | ASYNC | yes |
| customers | `com.softwater.customers.api.event.CustomerCreated` | `String cusId, UUID userId` | ASYNC | yes |
| customers | `com.softwater.customers.api.event.CustomerUpdated` | `String cusId` | ASYNC | yes |
| customers | `com.softwater.customers.api.event.FundCreated` | `UUID fundId, String fundCode, String connectionId, String connectionName, Money fundAmount, Money serviceCharge, Money documentCharge, String creditAccountCode, String creditAccountName, String description, UUID actor` | SYNC | no |
| customers | `com.softwater.customers.api.event.LoanCreated` | `UUID loanId, String loanCode, String connectionId, String connectionName, Money loanAmount, Money discountAmount, Money interestAmount, Money serviceCharge, Money documentCharge, UUID currentAssetAccountId, PaymentMethod paymentMethod, String chequeReference, String remark, UUID actor` | SYNC | no |
| customers | `com.softwater.customers.api.event.MeterInstalled` | `String connectionId, String serialNumber, int initialReading` | ASYNC | yes |
| customers | `com.softwater.customers.api.event.MeterReadingRecorded` | `String connectionId, UUID readingId, int value, int consumption, String referenceId` | ASYNC | yes |
| customers | `com.softwater.customers.api.event.MeterReadingReversed` | `String connectionId, UUID readingId, String billCode` | ASYNC | yes |
| customers | `com.softwater.customers.api.event.NewConnectionPaymentCreated` | `String connectionId, String connectionName, String paymentCode, Money amount, Money serviceCharge, Money documentCharge, String remark, UUID actor` | SYNC | no |
| customers | `com.softwater.customers.api.event.PartyAccountChanged` | `PartyAccountKind kind, Action action, String accountCode, String accountName` | SYNC | no |
| customers | `com.softwater.customers.api.event.RecoveryCreated` | `UUID recoveryId, String recoveryCode, String connectionId, String connectionName, Money charge, Money serviceCharge, Money documentCharge, String creditAccountCode, String creditAccountName, String description, UUID actor` | SYNC | no |
| customers | `com.softwater.customers.api.event.TariffChanged` | `UUID tariffId` | ASYNC | yes |
| identity | `com.softwater.identity.api.event.OrgCreated` | `String orgCode, UUID divisionId` | SYNC + ASYNC | yes |
| identity | `com.softwater.identity.api.event.OrgUpdated` | `String orgCode` | ASYNC | yes |
| identity | `com.softwater.identity.api.event.OrgStatusChanged` | `String orgCode, String status, String reason` | ASYNC | yes |
| identity | `com.softwater.identity.api.event.UserRegistered` | `UUID userId, String mobile, String language` | ASYNC | no |
| identity | `com.softwater.identity.api.event.UserStatusChanged` | `UUID userId, String from, String to, String reason` | ASYNC | yes |
| identity | `com.softwater.identity.api.event.UserRoleChanged` | `UUID userId, Role fromRole, Role toRole` | ASYNC | yes |
| identity | `com.softwater.identity.api.event.SessionRevoked` | `UUID sessionId, UUID userId, String reason` | ASYNC | yes |
| identity | `com.softwater.identity.api.event.SettingChanged` | `String level, String key` | ASYNC | yes |
| identity | `com.softwater.identity.api.event.SupportTicketStatusChanged` | `UUID ticketId, String from, String to` | ASYNC | yes |
| identity | `com.softwater.identity.api.event.OtpSmsSent` | `UUID userId, String purpose, String outcome` | ASYNC | no |
| identity | `com.softwater.identity.api.event.OrgNoticeChanged` | `String paymentStatus, String specialNotice, LocalDate noteExpiredDate` | ASYNC | yes |
| identity | `com.softwater.identity.api.event.UserCreated` | `UUID userId, Role role, String email` | ASYNC | yes |
| identity | `com.softwater.identity.api.event.UserUpdated` | `UUID userId` | ASYNC | yes |
| inventory | `com.softwater.inventory.api.event.ComplaintClosed` | `long complaintId, String connectionId, ComplaintType type, int categoryId, String customerName, String mobileNumber1, String mobileNumber2, String orgSmsName` | ASYNC | no |
| inventory | `com.softwater.inventory.api.event.ComplaintCreated` | `long complaintId, String connectionId, ComplaintType type, int categoryId, String customerName, String mobileNumber1, String mobileNumber2, String orgSmsName` | ASYNC | no |
| inventory | `com.softwater.inventory.api.event.ComplaintResolved` | `long complaintId, String connectionId, ComplaintType type, int categoryId, String customerName, String mobileNumber1, String mobileNumber2, String orgSmsName` | ASYNC | no |
| inventory | `com.softwater.inventory.api.event.ComplaintWorkOrderCreated` | `long complaintId, String connectionId, ComplaintType type, int categoryId, String customerName, String mobileNumber1, String mobileNumber2, String orgSmsName` | ASYNC | no |
| inventory | `com.softwater.inventory.api.event.GinPosted` | `UUID ginId, String ginCode, Money netAmount, UUID expenseCategoryId` | ASYNC | yes |
| inventory | `com.softwater.inventory.api.event.GrnReceived` | `UUID grnId, String grnCode, UUID supplierId, Money netAmount` | ASYNC | yes |
| inventory | `com.softwater.inventory.api.event.GrnReturnPosted` | `UUID grnReturnId, String debitNoteCode, Money amount` | ASYNC | yes |
| inventory | `com.softwater.inventory.api.event.InvoiceIssued` | `UUID invoiceId, String invoiceCode, String connectionId, Money netAmount` | ASYNC | yes |
| ledger | `com.softwater.ledger.api.event.FiscalPeriodClosed` | `int year, int month` | ASYNC | yes |
| ledger | `com.softwater.ledger.api.event.FiscalPeriodReopened` | `int year, int month, String reason` | ASYNC | yes |
| ledger | `com.softwater.ledger.api.event.LedgerBatchPosted` | `Book book, long firstEntryId, long lastEntryId, int entryCount, Money totalDebit` | ASYNC | yes |
| ledger | `com.softwater.ledger.api.event.LedgerEntryPosted` | `long entryId, Book book, long transactionNo, List<String> referenceIds, Money totalDebit` | ASYNC | yes |
| ledger | `com.softwater.ledger.api.event.LedgerEntryReversed` | `String referenceId, String reversingReferenceId, long transactionNo` | ASYNC | yes |
| ledger | `com.softwater.ledger.api.event.OperatorEntryApproved` | `UUID requestId, String code, UUID approvedBy, List<ApprovedLine> lines` | SYNC | no |
| platform | `com.softwater.platform.api.event.BackgroundTaskStatusChanged` | `long taskId, TaskType taskType, Status status, UUID createdBy, Map<String, Object> payload, String error` | ASYNC | no |

## 6. Database migration contract (D-007)

6.1 Layout. DDL is real files: `softwater-backend-v2/schema/<module>/V<n>__<snake_name>.sql`, plus `schema/modules.txt` (apply order, one module per line), `schema/rls-exceptions.txt` (tables without `org_id`/RLS), `schema/README.md`. Gradle task `copyMigrations` copies `schema/<module>` to `db/migration/<module>` on the classpath. Specs reference files by path and describe columns in prose or tables only; they do not embed DDL.

6.2 Rules. One Flyway instance per module, schema = module name, history table `<schema>.flyway_schema_history`, location `classpath:db/migration/<module>`, integer versions `V1`, `V2`, ... strictly increasing without gaps, `outOfOrder=false`, `validateOnMigrate=true`, `baselineOnMigrate=false`, `cleanDisabled=true`, no repeatable (`R__`) migrations, Spring's Flyway autoconfiguration disabled (`spring.flyway.enabled=false`); `platform.ModuleFlywayRunner` migrates in `schema/modules.txt` order: `platform, identity, ledger, customers, inventory, billing, notifications`. Runs as role `softwater_owner`; runtime role `softwater_app` (not owner, no BYPASSRLS). A module's SQL may reference only its own schema and `platform` objects.

6.3 Platform helpers (created by `schema/platform/V1__platform_baseline.sql`, signatures normative):
- `platform.current_org() returns uuid` (stable; `nullif(current_setting('app.org_id', true), '')::uuid`)
- `platform.is_platform_scope() returns boolean` (stable; `coalesce(current_setting('app.scope', true), '') = 'ALL'`)
- `procedure platform.enable_tenant_rls(p_table regclass)`: enables and forces RLS and creates policy `tenant_isolation` using `org_id = platform.current_org() or platform.is_platform_scope()` for both `using` and `with check`.
- `procedure platform.grant_app(p_schema text)`: grants usage on the schema and select/insert/update/delete on all tables and usage/select on all sequences to `softwater_app` and sets default privileges. Append-only tables (ledger journal, `platform.audit_log`) then `revoke update, delete` explicitly in the same migration.
- `function platform.forbid_change() returns trigger`: raises on UPDATE/DELETE (immutability triggers).
Hand-written `create policy`, `current_setting('app.org_id')::uuid`, or a module-local `current_org()` function are forbidden except for the tables listed in `rls-exceptions.txt` (`platform.audit_log`, `outbox.event`, global reference tables).

- `platform.app_restriction(schema_name, table_name, mode)` (table, primary key `(schema_name, table_name)`, no tenant) and `procedure platform.restrict_app(p_table regclass, p_mode text)`; modes `APPEND_ONLY` (revoke update, delete, truncate from `softwater_app`), `NO_DELETE` (revoke delete, truncate), `READ_ONLY` (revoke insert, update, delete, truncate). `restrict_app` registers the table and applies the revoke immediately.
- Extended `platform.grant_app(p_schema text)`: after the grants it (1) revokes all privileges on `<schema>.flyway_schema_history` from `softwater_app` (the runtime role never sees history tables), (2) re-applies every registered restriction of the schema, and (3) treats every table with a `platform.forbid_change()` trigger as `APPEND_ONLY`. Consequence: a later `grant_app` call can never undo a restriction. Modules therefore call `restrict_app` (or attach the `forbid_change` trigger) and still end with `grant_app`; explicit one-off `revoke` statements remain valid but are redundant (D-059).
- `platform.forbid_change()` takes NO arguments, `returns trigger`, raises SQLSTATE `42501` with message `<op> on <table> is not allowed (append-only table)`, and is usable as `BEFORE UPDATE OR DELETE ... FOR EACH ROW` (or statement-level) trigger on a table of any schema (D-059).

6.4 File plan (extracted by the patch agents from the specs; names are fixed):

| Module | Files | Content |
|---|---|---|
| platform | `V1__platform_baseline.sql`, `V2__platform_modulith_events.sql`, `V3__platform_batch.sql`, `V4__platform_tooling_schemas.sql` | helpers, `platform.permission` (65), `idempotency_key`, `audit_log`, schema `outbox` + `outbox.event`; `platform.event_publication`; `platform.batch_*`; schemas `migration`, `ops` (07 s3.1, s7.5; no app grants on `migration`) |
| identity | `V1__identity_baseline.sql`, `V2__identity_seed_reference.sql`, `V3__identity_bill_print_fields.sql`, `V4__identity_account_masters.sql` | existing 01 tables; seed; 141 bill-print params; `cash_account`, `expense_category`, `income_account` + code stores |
| ledger | `V1__ledger_core.sql`, `V2__ledger_manual_entries.sql`, `V3__ledger_integrity.sql`, `V4__ledger_rls.sql` | 02 s6 with: `sourceType/sourceRef` columns on `journal_entry`, `compat_unbalanced boolean`, `check (amount > 0 or book = 'AGENT')`, RLS via `platform.enable_tenant_rls` (no `ledger.current_org`) |
| customers | `V1__customers_ids_people.sql`, `V2__customers_tariff_connection.sql`, `V3__customers_metering.sql`, `V4__customers_plans.sql`, `V5__customers_rls.sql` | 03 s2.1-2.5 complete DDL (audit columns written out, `customer_log.org_id not null`, readings `integer`, no tariff version columns) |
| inventory | `V1__inventory_schema.sql`, `V2__inventory_rls.sql`, `V3__inventory_guards.sql` | 05 A3 |
| billing | `V1__billing_schema.sql`, `V2__billing_plan_postings.sql`, `V3__billing_rls.sql` | 04 s3 minus `id_sequence`; plus `income`, `fund_voucher`, `credit_invoice(_detail)`, `meter_reading_balance_migration_log`, settlement columns on `connection_receipt` |
| notifications | `V1__notifications_schema.sql`, `V2__notifications_rls.sql` | 05 B2 |

6.5 CI check `tools/ci/check-schema.sh` (job `schema-check`, runs before tests; owner: spec 01 PI-02 together with `ModuleFlywayRunner`/`ModuleCatalog`; D-060): (1) file names match `^V[1-9][0-9]*__[a-z0-9_]+\.sql$`; (2) per module versions are unique, increasing, gap-free; (3) the script reads `schema/rls-exceptions.txt` (format `<schema>.<table>   # reason`, blank lines and lines starting with `#` ignored) and, scanning ALL files of a module together in version order (not file by file), requires for every `create table <schema>.<t>` not listed there an `org_id uuid not null` column and a `call platform.enable_tenant_rls('<schema>.<t>')` somewhere in the module's files; (4) every migration file that contains `create table <S>.<t>` also contains `call platform.grant_app('<S>')` on a line AFTER the last `create table <S>.` of that file, for every schema `<S>` in which the file creates a table (so no table is created after the last `grant_app` of its file, and therefore of the module); migrations without `create table` (RLS-only, guards, seed) need no `grant_app`; schemas `migration` and `ops` are exempt (platform tooling schemas, no grants to `softwater_app`, D-029; `V4__platform_tooling_schemas.sql` may still call `grant_app('ops')`) (D-077; verified with 0 violations over the 24 committed files); (5) no reference to another module's schema except `platform.` and the single allowed FK `identity.role_permission -> platform.permission`; (6) no `create role`, no `create policy` outside tables listed in `rls-exceptions.txt`; (7) `schema/modules.txt` equals the Java `ModuleCatalog.ORDER`; (8) mapping coverage (job `mapping-validate`, `tools/validate-mapping.sh`, and integration test `MappingCoversSchemaIT`; D-073): every v1 entity/column listed in `schema/mapping/v1-entities.csv` is either mapped in `schema/mapping/v1-to-v2.csv` to an existing `schema/` table and column or listed in `schema/mapping/not-migrated.csv` with a reason, and every NOT NULL column without default of a migrated v2 table is mapped or listed in `schema/mapping/generated-columns.csv`. A second job `schema-validate` runs `tools/validate-schema.sh`, which applies every file of `schema/` in module order to a real Postgres 16 and fails on any error (owner: lead/PI-02).

## 7. Error-code catalogue (merged, owner: spec 01)

Generated from `contracts/src/main/java/com/softwater/platform/api/error/ErrorCode.java` (99 codes).

| # | Code | HTTP | Origin | Raised by module(s) |
|---|---|---|---|---|
| 1 | `CANNOT_RECONNECT_SINCE_BALANCE_IS_POSITIVE` | 400 | v1 | billing |
| 2 | `NOT_ENOUGH_CASH_TO_TRANSFER` | 400 | v1 | billing |
| 3 | `CONNECTION_ALREADY_NOT_DISCONNECTED` | 400 | v1 | customers |
| 4 | `CONNECTION_ALREADY_DISCONNECTED` | 400 | v1 | customers |
| 5 | `CANNOT_FIND_ACCOUNT` | 400 | v1 | ledger |
| 6 | `COMMITTEE_MEMBER_ALREADY_EXISTS` | 400 | v1 | customers |
| 7 | `DUPLICATE_STOCK` | 400 | v1 | inventory |
| 8 | `NOT_ENOUGH_STOCK` | 400 | v1 | inventory |
| 9 | `NO_CONNECTION_WITH_CLOSED_BILLS` | 400 | v1 | billing |
| 10 | `CANNOT_REVERSE_POSTED_RECEIPT` | 400 | v1 | billing |
| 11 | `REVERSED_ALREADY` | 400 | v1 | billing,inventory |
| 12 | `NO_PREVIOUS_METER_READING_FOUND` | 400 | v1 | customers |
| 13 | `NO_OPEN_BILL` | 400 | v1 | billing |
| 14 | `METER_NOT_FOUND` | 400 | v1 | customers |
| 15 | `METER_NOT_ACTIVE` | 400 | v1 | customers |
| 16 | `NOT_FOUND` | 404 | v1 | platform |
| 17 | `DUPLICATE_TARIFF_NAME` | 400 | v1 | customers |
| 18 | `BILL_IS_ALREADY_PROCESSING` | 400 | v1 | billing |
| 19 | `EMAIL_ALREADY_EXIST` | 400 | v1 | identity,customers |
| 20 | `UNEXPECTED_ERROR` | 500 | v1 | platform |
| 21 | `CUSTOMER_ID_MUST_BE_SETUP_BY_ADMIN` | 400 | v1 | customers |
| 22 | `CONNECTION_ID_MUST_BE_SETUP_BY_ADMIN` | 400 | v1 | customers |
| 23 | `INSUFFICIENT_QTY_TO_RETURN` | 400 | v1 | inventory |
| 24 | `ID_ALREADY_EXISTED` | 400 | v1 | customers |
| 25 | `NO_AGENT_FOUND_FOR_GIVEN_AGENT_ID` | 400 | v1 | billing |
| 26 | `NO_SUFFICIENT_SUBSCRIPTION_AMOUNT` | 400 | v1 | billing |
| 27 | `NO_SUFFICIENT_CREDIT_AMOUNT` | 400 | v1 | billing |
| 28 | `NO_TARIFF_FOUNT_FOR_GIVEN_ID` | 400 | v1 | customers |
| 29 | `TASK_IS_ALREADY_FINISHED` | 400 | v1 | notifications |
| 30 | `ALREADY_APPROVED` | 400 | v1 | ledger |
| 31 | `ALREADY_EXISTS_NIC` | 400 | v1 | customers |
| 32 | `INVALID_ORG` | 400 | v1 | platform |
| 33 | `VALIDATION_ERROR` | 400 | v2 | platform |
| 34 | `ORIGIN_NOT_ALLOWED` | 400 | v2 | identity |
| 35 | `UNAUTHENTICATED` | 401 | v2 | platform |
| 36 | `FORBIDDEN` | 403 | v2 | platform |
| 37 | `FORBIDDEN_ORG` | 403 | v2 | platform |
| 38 | `CONCURRENT_MODIFICATION` | 409 | v2 | platform |
| 39 | `CONFLICT` | 409 | v2 | platform |
| 40 | `IDEMPOTENCY_KEY_REUSED` | 409 | v2 | platform |
| 41 | `REQUEST_IN_PROGRESS` | 409 | v2 | platform |
| 42 | `ROLE_IN_USE` | 409 | v2 | identity |
| 43 | `HAS_CHILDREN` | 409 | v2 | identity |
| 44 | `NOT_IMPLEMENTED` | 501 | v2 | platform |
| 45 | `LEDGER_UNBALANCED` | 422 | v2 | ledger |
| 46 | `LEDGER_PERIOD_CLOSED` | 409 | v2 | ledger |
| 47 | `LEDGER_IDEMPOTENCY_CONFLICT` | 409 | v2 | ledger |
| 48 | `LEDGER_ALREADY_REVERSED` | 409 | v2 | ledger |
| 49 | `LEDGER_INVALID_POSTING` | 422 | v2 | ledger |
| 50 | `INVALID_READING_DIFFERENCE` | 422 | v2 | customers |
| 51 | `TARIFF_NOT_FOUND` | 404 | v2 | customers |
| 52 | `SAME_CUSTOMER` | 409 | v2 | customers |
| 53 | `CUSTOMER_NOT_FOUND` | 404 | v2 | customers |
| 54 | `CONNECTION_NOT_ACTIVE` | 409 | v2 | customers |
| 55 | `INVALID_INSTALLMENT_COUNT` | 422 | v2 | customers |
| 56 | `NO_TARIFF_RATES` | 422 | v2 | customers |
| 57 | `RUN_HAS_CLOSED_BILLS` | 409 | v2 | billing |
| 58 | `BILL_NOT_LATEST` | 409 | v2 | billing |
| 59 | `INVALID_PO_TRANSITION` | 409 | v2 | inventory |
| 60 | `PO_NOT_CONVERTIBLE` | 409 | v2 | inventory |
| 61 | `GRN_ALREADY_EXISTS` | 409 | v2 | inventory |
| 62 | `STOCK_NOT_IN_GRN` | 422 | v2 | inventory |
| 63 | `INVALID_QUANTITY` | 422 | v2 | inventory |
| 64 | `COMPLAINT_STATE_UNDETERMINED` | 422 | v2 | inventory |
| 65 | `INSTALLMENT_NOT_SCHEDULED` | 409 | v2 | inventory |
| 66 | `INSTALLMENT_ALREADY_ADDED` | 409 | v2 | inventory |
| 67 | `PRODUCT_IN_USE` | 409 | v2 | inventory |
| 68 | `CATEGORY_IN_USE` | 409 | v2 | inventory |
| 69 | `UNIT_IN_USE` | 409 | v2 | inventory |
| 70 | `PRODUCT_NOT_FOUND` | 404 | v2 | inventory |
| 71 | `CATEGORY_NOT_FOUND` | 404 | v2 | inventory |
| 72 | `UNIT_NOT_FOUND` | 404 | v2 | inventory |
| 73 | `SUPPLIER_NOT_FOUND` | 404 | v2 | inventory |
| 74 | `PO_NOT_FOUND` | 404 | v2 | inventory |
| 75 | `STOCK_NOT_FOUND` | 404 | v2 | inventory |
| 76 | `EXPENSE_CATEGORY_NOT_FOUND` | 404 | v2 | inventory |
| 77 | `OPERATION_MONTH_REQUIRED` | 422 | v2 | inventory |
| 78 | `DELIVERY_NOT_DEAD` | 409 | v2 | notifications |
| 79 | `INTEGRATION_MISSING` | 409 | v2 | platform |
| 80 | `ORG_CODE_EXHAUSTED` | 409 | v2 | identity |
| 81 | `ORG_INITIALIZERS_MISSING` | 409 | v2 | identity |
| 82 | `MOBILE_IN_USE` | 409 | v2 | identity |
| 83 | `NIC_DUPLICATE_WARNING` | 409 | v2 | identity |
| 84 | `UNSYNCED_READINGS` | 409 | v2 | identity |
| 85 | `AGENCY_LINKED` | 409 | v2 | identity |
| 86 | `REFRESH_RACE` | 409 | v2 | identity |
| 87 | `SETTING_CHANGE_REFUSED` | 409 | v2 | identity |
| 88 | `TICKET_LINKS_UNRESOLVED` | 409 | v2 | identity |
| 89 | `DOCUMENT_NUMBER_EXHAUSTED` | 409 | v2 | platform |
| 90 | `APP_NOT_ALLOWED` | 403 | v2 | identity |
| 91 | `ACCOUNT_NOT_ACTIVATED` | 403 | v2 | identity |
| 92 | `ACCOUNT_LOCKED` | 403 | v2 | identity |
| 93 | `PASSWORD_CONFIRMATION_REQUIRED` | 403 | v2 | platform |
| 94 | `SCOPE_VIOLATION` | 403 | v2 | platform |
| 95 | `ORG_INACTIVE` | 403 | v2 | identity |
| 96 | `OTP_INVALID` | 400 | v2 | identity |
| 97 | `OTP_EXPIRED` | 400 | v2 | identity |
| 98 | `SETTING_INVALID` | 400 | v2 | identity |
| 99 | `OTP_RATE_LIMITED` | 429 | v2 | identity |

Error-code rules: (a) this table is generated from `ErrorCode.java` and owned by spec 01; (b) a module spec may use only codes in this table; a new code is a PR to `ErrorCode.java` + this table; (c) v1-origin codes keep their v1 status (D-016); (d) problem+json keeps the v1 fields `code`, `known`, `params`, `timestamp`.

### Permission catalogue

Generated from `platform.api.security.Permission` (163 constants). The standalone permission is `READ_ERROR_STACK`.

| Read | Write | Admin |
|---|---|---|
| `ORG_READ` | `ORG_WRITE` | `ORG_ADMIN` |
| `USER_READ` | `USER_WRITE` | `USER_ADMIN` |
| `SETTINGS_READ` | `SETTINGS_WRITE` | `SETTINGS_ADMIN` |
| `SUPPORT_TICKET_READ` | `SUPPORT_TICKET_WRITE` | `SUPPORT_TICKET_ADMIN` |
| `AUDIT_READ` | `AUDIT_WRITE` | `AUDIT_ADMIN` |
| `MEMBERSHIP_READ` | `MEMBERSHIP_WRITE` | `MEMBERSHIP_ADMIN` |
| `CUSTOMER_READ` | `CUSTOMER_WRITE` | `CUSTOMER_ADMIN` |
| `CUSTOMER_LOOKUP_READ` | `CUSTOMER_LOOKUP_WRITE` | `CUSTOMER_LOOKUP_ADMIN` |
| `CUSTOMER_MOBILE_AGENT_READ` | `CUSTOMER_MOBILE_AGENT_WRITE` | `CUSTOMER_MOBILE_AGENT_ADMIN` |
| `CONNECTION_READ` | `CONNECTION_WRITE` | `CONNECTION_ADMIN` |
| `PREMISES_READ` | `PREMISES_WRITE` | `PREMISES_ADMIN` |
| `ZONE_READ` | `ZONE_WRITE` | `ZONE_ADMIN` |
| `TARIFF_READ` | `TARIFF_WRITE` | `TARIFF_ADMIN` |
| `EMPLOYEE_READ` | `EMPLOYEE_WRITE` | `EMPLOYEE_ADMIN` |
| `COA_READ` | `COA_WRITE` | `COA_ADMIN` |
| `JOURNAL_READ` | `JOURNAL_WRITE` | `JOURNAL_ADMIN` |
| `PERIOD_READ` | `PERIOD_WRITE` | `PERIOD_ADMIN` |
| `OPENING_BALANCE_READ` | `OPENING_BALANCE_WRITE` | `OPENING_BALANCE_ADMIN` |
| `LEDGER_REPORT_READ` | `LEDGER_REPORT_WRITE` | `LEDGER_REPORT_ADMIN` |
| `MONETARY_ACCOUNT_READ` | `MONETARY_ACCOUNT_WRITE` | `MONETARY_ACCOUNT_ADMIN` |
| `FUND_TRANSFER_READ` | `FUND_TRANSFER_WRITE` | `FUND_TRANSFER_ADMIN` |
| `CHEQUE_READ` | `CHEQUE_WRITE` | `CHEQUE_ADMIN` |
| `BANK_RECONCILIATION_READ` | `BANK_RECONCILIATION_WRITE` | `BANK_RECONCILIATION_ADMIN` |
| `INVOICE_READ` | `INVOICE_WRITE` | `INVOICE_ADMIN` |
| `INSTALMENT_PLAN_READ` | `INSTALMENT_PLAN_WRITE` | `INSTALMENT_PLAN_ADMIN` |
| `RECURRING_CHARGE_READ` | `RECURRING_CHARGE_WRITE` | `RECURRING_CHARGE_ADMIN` |
| `RECEIPT_READ` | `RECEIPT_WRITE` | `RECEIPT_ADMIN` |
| `CUSTOMER_ADVANCE_READ` | `CUSTOMER_ADVANCE_WRITE` | `CUSTOMER_ADVANCE_ADMIN` |
| `SUPPLIER_READ` | `SUPPLIER_WRITE` | `SUPPLIER_ADMIN` |
| `PURCHASE_ORDER_READ` | `PURCHASE_ORDER_WRITE` | `PURCHASE_ORDER_ADMIN` |
| `GRN_READ` | `GRN_WRITE` | `GRN_ADMIN` |
| `SRN_READ` | `SRN_WRITE` | `SRN_ADMIN` |
| `PAYMENT_VOUCHER_READ` | `PAYMENT_VOUCHER_WRITE` | `PAYMENT_VOUCHER_ADMIN` |
| `ITEM_READ` | `ITEM_WRITE` | `ITEM_ADMIN` |
| `STOCK_READ` | `STOCK_WRITE` | `STOCK_ADMIN` |
| `WAREHOUSE_READ` | `WAREHOUSE_WRITE` | `WAREHOUSE_ADMIN` |
| `METER_READ` | `METER_WRITE` | `METER_ADMIN` |
| `METER_READING_READ` | `METER_READING_WRITE` | `METER_READING_ADMIN` |
| `BILL_READ` | `BILL_WRITE` | `BILL_ADMIN` |
| `ACCOUNT_STATEMENT_READ` | `ACCOUNT_STATEMENT_WRITE` | `ACCOUNT_STATEMENT_ADMIN` |
| `AGENCY_READ` | `AGENCY_WRITE` | `AGENCY_ADMIN` |
| `AGENCY_PAYMENT_READ` | `AGENCY_PAYMENT_WRITE` | `AGENCY_PAYMENT_ADMIN` |
| `AGENCY_TOPUP_REQUEST_READ` | `AGENCY_TOPUP_REQUEST_WRITE` | `AGENCY_TOPUP_REQUEST_ADMIN` |
| `AGENCY_WALLET_READ` | `AGENCY_WALLET_WRITE` | `AGENCY_WALLET_ADMIN` |
| `AGENCY_SUBSCRIPTION_READ` | `AGENCY_SUBSCRIPTION_WRITE` | `AGENCY_SUBSCRIPTION_ADMIN` |
| `AGENCY_SUBSCRIPTION_REQUEST_READ` | `AGENCY_SUBSCRIPTION_REQUEST_WRITE` | `AGENCY_SUBSCRIPTION_REQUEST_ADMIN` |
| `SERVICE_REQUEST_READ` | `SERVICE_REQUEST_WRITE` | `SERVICE_REQUEST_ADMIN` |
| `WORK_ORDER_READ` | `WORK_ORDER_WRITE` | `WORK_ORDER_ADMIN` |
| `ISSUE_CATEGORY_READ` | `ISSUE_CATEGORY_WRITE` | `ISSUE_CATEGORY_ADMIN` |
| `NOTIFICATION_READ` | `NOTIFICATION_WRITE` | `NOTIFICATION_ADMIN` |
| `REPORT_READ` | `REPORT_WRITE` | `REPORT_ADMIN` |
| `DASHBOARD_READ` | `DASHBOARD_WRITE` | `DASHBOARD_ADMIN` |
| `DOCUMENT_OUTPUT_READ` | `DOCUMENT_OUTPUT_WRITE` | `DOCUMENT_OUTPUT_ADMIN` |
| `MIGRATION_READ` | `MIGRATION_WRITE` | `MIGRATION_ADMIN` |

## 7a. Cross-cutting rules (normative)

- Money JSON: string, 2 decimals (D-014). Pagination: `page` 1-based, `pageSize` <= 200, `{count,data}`; keyset `{data,nextCursor}` (D-017). Bounded exceptions: DEV-A01..A12 (00 s9).
- Tenant: path org mismatch -> 403 `FORBIDDEN_ORG`; foreign resource id -> 404 `NOT_FOUND` (D-018).
- Idempotency (one rule, D-082, full text in 00 s5): `@Idempotent(required=true)` on EVERY handler mapped with POST, PUT, PATCH or DELETE, except the read-only POSTs listed in `app/src/test/resources/readonly-posts.txt`; GET never; posting keys are deterministic business keys.
- Permissions: `@RequiresPermission(any={...})`, `@RequiresRole`, `@Authenticated`, `@PublicEndpoint`; default deny (D-022).
- Time: inject `BusinessClock`/`Clock`; zone Asia/Colombo (D-033); period helpers only `FinancialPeriods` (D-021).
- Ids: UUID v7 `Ids.newId()` for new aggregates; bigint identity for ledger tables; `TaskIds.next()` for task ids.

## 8. TenantContext.runAs (D-019)

1. Thread-local stack of scopes `(orgId|null, platform)`. `runAs(org, work)` pushes, executes, pops in `finally`.
2. If a transaction is active when a scope is pushed or popped, the platform issues `select set_config('app.org_id', ?, true), set_config('app.scope', ?, true)` on that transaction's connection with the new top-of-stack values (empty string when none).
3. The platform transaction manager wrapper registers, for every new transaction, a first statement with the current top-of-stack values; therefore a Spring Batch chunk wrapped by `TenantStepListener` and `@Transactional` methods called inside `runAs` both see the right tenant.
4. `TenantAwareDataSource` sets session-level values (`false`) at checkout for statements outside transactions; transaction-local values override them inside a transaction.
5. RLS policies use only `platform.current_org()` (`nullif(current_setting('app.org_id', true),'')::uuid`) and `platform.is_platform_scope()`; an unset or empty context returns zero rows and never raises.
6. Required tests: I-RLS-RUNAS-1 (runAs inside open tx switches tenant), -2 (nested runAs restores), -3 (batch chunk per tenant), -4 (runAsPlatform allow-list), -5 (no context => zero rows, no error).

## 8a. `runAsPlatform` allow-list and platform-scope jobs (D-066)

Allowed call sites (ArchUnit `runAsPlatformAllowList`, DEV-B01): `identity.internal.auth.{AuthService, OtpService, RefreshService, DbPrincipalLoader}`, `identity.internal.application.{PrincipalLoaderImpl, OrgResolverImpl, OrgService, AuthService}`, `platform.internal.outbox.OutboxPoller`, `platform.internal.idempotency.IdempotencyCleaner`, `inventory.internal.stock.StockReconciliationJob`, `notifications.internal.delivery.{DeliveryDispatcher, DeliveryRetentionJob}`, `ledger.internal.ops.BalanceDriftJob` (enumerates `select distinct org_id` of ledger tables only, D-098), `platform.internal.flyway.ModuleFlywayRunner`, and the migration tool (not part of `app`). The four auth classes wrap the whole repository operation as specified in spec 11 §3.1. For jobs, platform scope is used ONLY to enumerate or claim rows of the caller's own module (`select distinct org_id ...`, `... for update skip locked`); every write re-enters `runAs(orgId, ...)` per organisation or per claimed row.

## 9. Boot 4 compatibility spikes (tasks T0-SPIKE-A..E) and provisional samples

D-080 replaces the single task T0-SPIKE (2 d) by five spike tasks. Output of all five: one file `docs/boot4-spike.md` (versions pinned with date, one row per criterion with result `PASS` or `WAIVED <D-nnn>`, evidence command, list of required spec changes). Mechanical gate for every spike: the test `Boot4SpikeReportTest` (created by T0-SPIKE-A; run as `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=<A|B|C|D|E>`) fails unless every criterion row of that spike is `PASS` or `WAIVED` with an existing decision id and the named spike test classes exist and are green. Only contract review and tasks whose prerequisites list a spike id may merge before that spike is green; the gating is the `prerequisites` column of `specs/task-dag.csv`.

| Task | Estimate | Prerequisite | Criteria (S0-1..S0-12 keep their ids; S0-13..S0-21 are new) |
|---|---|---|---|
| T0-SPIKE-A boot, jackson, security, openapi | 1.5 d | none | S0-1, S0-2, S0-6, S0-11, S0-12, S0-13 |
| T0-SPIKE-B modulith and events | 1 d | A | S0-4, S0-5, S0-8 |
| T0-SPIKE-C batch, retry, testcontainers | 1.5 d | A | S0-9, S0-10, S0-14, S0-15 |
| T0-SPIKE-D hibernate, JDBC, flyway, ddl validate | 1.5 d | A | S0-3, S0-7, S0-16, S0-17, S0-18 |
| T0-SPIKE-E observability, datasource-proxy, build plugins | 1 d | A | S0-19, S0-20, S0-21 |

| # | Spike | Acceptance criterion (mechanical: the named test class is green under `./gradlew test integrationTest`, or the named command exits 0) |
|---|---|---|
| S0-1 | A | `./gradlew build` is green on a skeleton with 7 empty modules, JDK 21, Boot 4.x, Modulith 2.x, Batch 6, Security 7, Hibernate 7, Flyway, Testcontainers 2.x, ArchUnit, jqwik, springdoc 3.x; `gradle/libs.versions.toml` pins every version with the pin date; `docs/boot4-spike.md` lists them. |
| S0-2 | A | `bash contracts/compile.sh` exits 0 and `app` depends on project `:contracts` (`./gradlew :app:dependencies` lists it); the six rules (1-6) of 06 s6.5 are implemented in `SchemaRulesSpikeTest` and report 0 violations on `schema/` (PI-02 re-uses them in `tools/ci/check-schema.sh`). |
| S0-6 | A | `JacksonMoneySpikeTest`: the Jackson 3 module serialises `Money` as `"12.50"`, reads `12.5` and `"12.5"`, rejects `"abc"` with HTTP 400 and problem+json `code=VALIDATION_ERROR`; `Instant` and `OffsetDateTime` serialise as ISO-8601 strings. |
| S0-11 | A | `SecuritySpikeIT`: the resource server accepts a Firebase-style JWT (issuer + audience) against a WireMock JWKS; a method annotated `@RequiresPermission` is enforced through an `AuthorizationManager`; a missing token gives 401 and a missing permission 403, both `application/problem+json`. |
| S0-12 | A | `OpenApiSpikeIT`: springdoc 3.x serves `/v3/api-docs` containing the path of a probe controller; `MockBeanReplacementSpikeTest` uses the replacement for `@MockBean`/`@SpyBean` named in `docs/boot4-spike.md`. |
| S0-13 | A | Test-stack compatibility with Boot 4 and Jackson 3, one green class each: `RestAssuredSpikeIT` (POST JSON, assert body), `WireMockSpikeIT` (stub a JWKS and a JSON body), `JqwikSpikeTest` (one property, 1,000 tries), `ArchUnitSpikeTest` (one rule). A library that fails is replaced in the doc by the working alternative and the affected spec sections are listed. |
| S0-4 | B | `ModularityTests`: `ApplicationModules.of(SoftwaterApplication.class).verify()` passes with the allowed-edges table; `ModularityNegativeTest` (a class importing `billing.internal` from `customers`) makes `verify()` throw; `@NamedInterface("api")` on several `platform.api.*` packages merges into one interface `platform::api`; an `api` package split between the `contracts` jar and `app` works. |
| S0-5 | B | `AllowedEdgesTest` reads `app/src/test/resources/allowed-edges.csv` (copy of 00 s4) and equals the actual module graph. |
| S0-8 | B | `ModulithEventsSpikeIT`: `@ApplicationModuleListener` runs after commit; the JDBC event-publication table is `platform.event_publication` and its columns equal `schema/platform/V2__platform_modulith_events.sql` (diff recorded, mismatches listed as required changes to V2); a plain `@EventListener` + `@Transactional(MANDATORY)` runs in the publisher's transaction and its exception rolls the publisher back. |
| S0-9 | C | `BatchTenantSpikeIT`: Spring Batch 6 uses table prefix `platform.batch_` and its DDL equals `schema/platform/V3__platform_batch.sql` (diff recorded); a partitioned step (`TaskExecutorPartitionHandler` or its named successor) runs two partitions, each inside `TenantStepListener`, writing rows for two organisations that RLS keeps apart. |
| S0-10 | C | The retry API is named (Framework 7 core retry or Spring Retry) and `RetrySpikeTest` shows 3 attempts with backoff then success, and a non-retryable exception is not retried; the doc lists the lines of 02 s5.1 and 04 s5.3 to change. |
| S0-14 | C | `BatchControlSpikeIT`: `JobOperator.stop` on a running chunked job ends it in status STOPPED between chunks (bill-run cancel, BILL-10); restart of a FAILED execution resumes after the last committed chunk; `JobLauncherTestUtils` (or its named successor) launches a job in a test (07 s1.4). |
| S0-15 | C | `TestcontainersSpikeIT` with Testcontainers 2.x: starts `postgres:16` using the class and package names recorded in the doc (they replace the 1.x-style `new PostgreSQLContainer<>("postgres:16")` of 07 s1.5, which is PROVISIONAL), runs `docker/postgres/init/01-roles.sql`; the `KafkaContainer` class name is recorded (not started). |
| S0-3 | D | `FlywaySpikeIT`: the per-module runner migrates an empty Postgres 16 container in the fixed order; seven `<schema>.flyway_schema_history` tables exist; adding a `V2` file to platform after identity `V1` is applied does not fail validation; two migrations with the same version in one module fail `SchemaRulesSpikeTest`. |
| S0-7 | D | `TenantRunAsSpikeIT`: `TenantAwareDataSource` + transaction wrapper pass the five cases I-RLS-RUNAS-1..5 on Postgres 16; `enable_tenant_rls` returns zero rows (no exception) with an empty context. |
| S0-16 | D | `HibernateConverterSpikeIT`: the Hibernate 7 `AttributeConverter<Money,BigDecimal>` round-trips `12.50`; with `spring.jpa.hibernate.ddl-auto=validate` the context starts against the migrated database for one sample entity per column family the specs use (uuid, `numeric(20,2)` via the converter, `timestamptz` as `Instant`, `integer`, `bigint generated always as identity`, and `text[]` or `jsonb` where a table has them). |
| S0-17 | D | `JdbcClientSpikeIT` (D-081): `JdbcClient` and `NamedParameterJdbcTemplate` run (a) a 1,000-row `batchUpdate` into `ledger.journal_line` inside `TenantContext.runAs` with the update-count array asserted, (b) `select ... for update` ordered by id, (c) a `distinct on` query, all under RLS in the platform transaction manager. |
| S0-18 | D | `JpaPropertiesSpikeIT`: the effective values `spring.jpa.open-in-view=false`, `hibernate.jdbc.time_zone=UTC` and second-level cache disabled are read back from the `SessionFactory` and `Environment`; the doc records the property names Boot 4 binds. |
| S0-19 | E | `ObservabilitySpikeIT`: with the property names recorded in the doc, (a) `/actuator/prometheus` exposes `jvm_memory_used_bytes` and a custom counter, (b) a console log line is one JSON object containing `traceId` and an MDC `orgId`, (c) an OTLP trace export to a WireMock endpoint is received (endpoint property name recorded). |
| S0-20 | E | `QueryCountSpikeIT`: datasource-proxy (or the named replacement) around Hikari counts the statements of a repository call and `QueryCountAssert.assertMax(n)` fails when exceeded (03 CUST-16, 04 I08). |
| S0-21 | E | `./gradlew pitest` runs on a sample class and writes a mutation report with mutation score > 0 using `info.solidsoft.pitest` and the JUnit 5 plugin at the pinned versions; `org.gradle.test-retry` re-runs a deliberately flaky sample test and passes on the second attempt; the pinned plugin versions (07 s1.3 lists 1.15.0, 1.2.1 and 1.5.10 as PROVISIONAL) are recorded. |

Provisional (UNVERIFIED on Boot 4; do not copy until the named spike is green): `build.gradle.kts` dependency lines and starter names in 01 s4.1 (A); `MoneyModule` (Jackson 2 `Module` in 01 s4.7 becomes Jackson 3 `JacksonModule`/`tools.jackson`) (A); `AuthorizationManager<MethodInvocation>` advisor and `NimbusJwtDecoder` setup (01 s4.4) (A); `@MockBean`/`@SpyBean` usage in any test (A); springdoc configuration (01 s4.12) (A); `@NamedInterface` and `allowedDependencies` strings in every `package-info.java` (01 s2.1, 05 I1) (B); `@Retryable` (02 s5), `RetryTemplate` (04 s5.3) (C); Spring Batch `JobLauncherTestUtils`, `TaskExecutorPartitionHandler`, `JobOperator`, job repository schema (04 s5.2) (C); `DelegatingDataSource` wrapper (01 s4.3) (D); Hibernate 7 `AttributeConverter` for `Money` and `ddl-auto=validate` (01 s4.7, s3.3) (D); `JdbcClient` batch code in 02 s5.1 and 04 s5 (D); Micrometer/OTLP/structured-log property names (01 s4.11) (E); datasource-proxy N+1 guard (03, 04 I08) (E); Testcontainers 2.x snippets (C) and Gradle plugin versions (E) in 07 s1.3 and s1.5.

## 10. Build order and per-task prerequisite rule

Order: spike A, then spikes B-E in parallel with PI-01, then TF-1 (platform and identity fakes), then TF-2, CUST-2 and TF-4 (module fakes) in parallel with the platform skeleton PI-02..PI-07, then identity (PI-09..), ledger (LG-1..), customers, inventory, billing, notifications; 07 tooling follows its own `TM-nn` tasks. The binding order is the `prerequisites` column of `specs/task-dag.csv` (D-091), not this sentence.

Rule P: a task may start only when (1) every `contracts/` type it imports exists (guaranteed once T0-SPIKE-A is merged), (2) every module it CALLS is either merged or replaced by the `Fake<Interface>` delivered by the owner task of the fakes table below, and that owner task is in the `prerequisites` of the calling task (rule P2), and (3) its Flyway files exist in `schema/<module>/`. A task may never block on another module's internals and may never create another module's fake. Consequently: billing `billing.calc` (BILL-02..BILL-06) starts after spike A; billing BILL-07 onward lists TF-1, TF-2, CUST-2 (and TF-4 where `InvoiceBillingApi` or `GrnSummaryApi` is called); inventory INV tasks list TF-1, TF-2, CUST-2; notifications NOT tasks need only the event records and TF-1 (`FakeEventPublisher`, `FakeSecretCipher`, `FakeTaskRetryHandler`).

Fakes (C-8, D-061, D-067, D-079). ONE package rule: source set `app/src/testFixtures/java/com/softwater/<m>/testfixtures/` (Gradle `java-test-fixtures`, DEV-B02), package `com.softwater.<m>.testfixtures`, where `<m>` is the module that DEFINES the interface (an SPI is faked by the module that defines it, never by the implementer). ONE owning task per fake (table below, machine copy `specs/fakes.csv`). A contract change (C-10) updates the fake in the same pull request, and `FakeConformanceTest` (delivered by TF-1) fails when a `Fake<Interface>` does not implement every method of its interface, is not listed in `specs/fakes.csv` (or in the module-internal list below), or lives in another package. Rule P3: fakes are delivered before the first consumer task: the owner task of every fake a card names must appear in that card's prerequisites (checked by the lint extension in `06-resolutions.md` Part G.4).

| Owner task (spec) | Fakes (package `com.softwater.<m>.testfixtures`) | Estimate | Prerequisites |
|---|---|---|---|
| PI3-01 (11) | `FakeSmsGateway`, `FakeDocumentNumbers`, `FakeOrgInitializer`, `FakeSettingsQuery`, `FakeSupplyTypePolicy`, `FakeUnsyncedReadingsGuard`, `FakeSupportTicketApi` | 1.5 d | PI-01 |
| TF-1 (01) | platform: `FakeEventPublisher` (records published and local events), `FakeTenantContext`, `MutableBusinessClock` (implements `BusinessClock`; `set(Instant)`, `advance(Duration)`, `asClock()`; the only clock fake, `MutableClock` is retired), `FakeFileStorage`, `FakeSecretCipher`, `FakeAuditLog`, `FakePrincipalLoader`, `FakeOrgResolver`, `FakeTaskRetryHandler`, `FakeExternalEventSink`; identity: `FakeOrgQuery`, `FakeUserApi`; plus `FakeConformanceTest` and the `TestPrincipals` builder | 3.5 d | PI3-01, T0-SPIKE-A |
| TF-2 (02) | ledger: `FakePostingApi` (records commands, assigns ids, honours idempotency keys, supports `postBatch`, `reverse`, `reverseBatch`), `FakeBalanceQuery` (all methods incl. `balancesIncludingLegacy`), `FakeStatementQuery`, `FakePeriodApi`, `FakeReferenceSequenceApi`, `FakeAccountRegistryApi`, `FakeChartOfAccountQuery`, `FakeProfitAndLossQuery`, `FakeLedgerDirectory` (SPI defined by ledger, implemented by billing) | 3 d | TF-1 |
| CUST-2 (03; existing task "Test fakes", re-estimated 1 d to 3 d) | customers: `FakeConnectionQuery` (incl. `pageReport`, `documentCounts`), `FakeTariffQuery`, `FakeReadingQuery` (incl. `latestValuesAsOf`), `FakeChargePlanQuery`, `FakeChargePlanPosting`, `FakePartyQuery`, `FakeMeterReadingApi`, `FakeConnectionLifecycleApi`, `FakeConnectionSelectionApi`, `FakeComplaintMeterApi` | 3 d | TF-1 |
| TF-4 (05) | inventory: `FakeInvoiceBillingApi` (incl. `invoiceCount`), `FakeGrnSummaryApi` | 1 d | TF-1 |
| module-internal ports | `FakeIdentityProvider` (PI-12, port `identity.internal.idp.IdentityProviderPort`), `FakeSmsSender` and `FakeEmailSender` (NOT-3, ports `notifications.internal.port.SmsSender/EmailSender`) are fakes of module-internal ports. ONE rule (R3-003): they live in the same source set as every other fake, `app/src/testFixtures/java/com/softwater/<m>/testfixtures/` (package `com.softwater.<m>.testfixtures` of the module that defines the port; `java-test-fixtures`), so they are visible to `test`, `integrationTest` and `e2eTest`; no source set depends on `test.output` and no fake lives under `src/test` or `src/integrationTest`. They are not contract fakes, so they are not in `specs/fakes.csv`; `FakeConformanceTest` accepts exactly these three names through its constant `MODULE_INTERNAL_FAKES` and checks them like the others (every port method implemented, package rule). Their owner task is the task that creates the port (PI-12, NOT-3); no other module may use them | - | - |
| none | billing and notifications define no consumable contract interface (billing implements `LedgerDirectory` and `TaskRetryHandler`, which are faked by their definers); their listeners are tested with the event records and `FakeEventPublisher` | - | - |

Cycle breakers fixed by this rule: 04 task 5 no longer needs the inventory implementation (uses `FakeInvoiceBillingApi`); 05 INV-7 no longer needs the billing skeleton (selection moved to billing); 03 CUST-11 needs only the event records; 03 C3 uses `UserApi` (not `UserCommands`).

## 11. Assumptions and unknowns (seed list; each spec copies its own rows into `## Assumptions and unknowns`)

Marker ASSUMED-DEFAULT = implement the default behind a named property/isolated class and name a test after the id. STOP-AND-ASK = do not guess; stop the task and ask the architect.

| Id | Unverified fact | Default | Marker | Owner |
|---|---|---|---|---|
| A-GLB-01 | Front end accepts money as strings (D-014) | strings | ASSUMED-DEFAULT | front-end |
| A-GLB-02 | Front end can send `Idempotency-Key` on all state-changing calls (D-020) | required | ASSUMED-DEFAULT | front-end |
| A-GLB-03 | Boot 4 / Modulith 2 / Jackson 3 / Batch 6 API details (section 9) | spike result | STOP-AND-ASK until S0 passes | tech lead |
| A-LED-01 | Production data has no unequal pairs (D-026) | `REJECT`, switch exists | ASSUMED-DEFAULT | finance |
| A-LED-02 | No caller relies on cross-request `tempTransactionId` grouping (02 OQ-5) | explicit `txnGroupKey` | ASSUMED-DEFAULT | engineering |
| A-LED-03 | `isOld` rows exist in production data (02 OQ-4) | legacy stream kept | STOP-AND-ASK before migration | finance |
| A-CUS-01 | Tariff math quirks Q1/Q2 are wanted (03 OQ-2) | legacy (`strictLegacy=true`) | ASSUMED-DEFAULT | finance |
| A-CUS-02 | Agent/supplier/employee extra rules (03 OQ-6) | read v1 `auth-user-service/src/agent|supplier|employee` first | STOP-AND-ASK for rules not in 03 | engineering |
| A-CUS-03 | `current_posted_installment` columns unused (03 OQ-7) | dropped | ASSUMED-DEFAULT | engineering |
| A-BIL-01 | Penalty type NONE stores 0 (D-044) | 0.00 | ASSUMED-DEFAULT | finance |
| A-BIL-02 | Double settlement of unrecognized receipt rejected (D-047) | 409 `CONFLICT` | ASSUMED-DEFAULT | finance |
| A-BIL-03 | Recipes P6, P8, P9 (line level) and P11 match v1 (round 2 compared P5, P7, P12, P13 and the P10 discount account with v1: exact) | spec as written | STOP-AND-ASK on any mismatch found while coding P6, P8, P9, P11 | engineering |
| A-INV-01 | Product code uniqueness, PO PENDING -> GRN, complaint SMS (05 OQ-5..8) | unique after dedupe check; allowed; off | ASSUMED-DEFAULT | product |
| A-IDN-01 | Org columns `registrationNumberOfDepartmentBR`, `divisionalSecretariat`, `accountId` (01 Q2) | `''` | ASSUMED-DEFAULT | product |
| A-IDN-02 | OBSERVER semantics (01 Q5) | v1: all READ + operator entries | ASSUMED-DEFAULT | product |
| A-PRM-01 | Permission grants for v1 endpoints with empty permission lists (D-040) | grant to every role using the screen | ASSUMED-DEFAULT | product |
| A-OPS-01 | Signed-URL TTL and storage provider (D-035) | PT15M, Firebase | ASSUMED-DEFAULT | ops |
| A-OPS-02 | Data volumes, RPO/RTO (07 O4, O9) | RPO 5 min, RTO 60 min | ASSUMED-DEFAULT | ops |
| A-OPS-03 | Gateway provides rate limiting (D-028) | yes | ASSUMED-DEFAULT | ops |
| A-MIG-01 | v1 trigger bodies for connection/inventory (07 O5) | read v1 | STOP-AND-ASK if behaviour differs from spec | engineering |
| A-EXT-01 | Anonymised v1 MySQL snapshot exists (07 TM-03/04/05/09, LG-13, CUST-15, BILL-28, INV-9, PI-17) | none; dependent tasks are tier 2 until it exists | STOP-AND-ASK (task cannot start without it) | ops |
| A-EXT-02 | Runnable v1 sandbox with libfaketime (07 TM-04) | none; tier 2 | STOP-AND-ASK | ops |
| A-EXT-03 | Recorded v1 HTTP traffic (07 TM-10) | none; tier 2 | STOP-AND-ASK | ops |
| A-EXT-04 | v1 performance baseline on dataset M (07 TM-12) | none; tier 2 | STOP-AND-ASK | ops |
| A-EXT-05 | Staging environment for the restore drill (07 TM-14) | none; tier 2 | STOP-AND-ASK | ops |
| A-EXT-06 | Finance sign-off of golden-master scenarios S03, S04, S05, S12, S18, S31, S36 (07 TM-05) | none; human gate HG-4 | STOP-AND-ASK | finance |
| A-OPS-04 | Read-only v1 repository is available to implementers as `$V1_REPO` (default `../softwater-backend` relative to the v2 root; v1 file citations in specs are relative to `$V1_REPO/src`) (R2B-018, D-086) | sibling folder | ASSUMED-DEFAULT | tech lead |
