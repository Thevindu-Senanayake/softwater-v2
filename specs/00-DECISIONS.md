# 00 - Decision log (architect reconciliation, 2026-11-15)

Scope: every decision taken while reconciling specs 01-05 and 07 against `99-verification-report.md`. Normative text is in
`00-ARCHITECTURE.md` (rules) and `06-contracts.md` + `contracts/` (signatures). This file records WHY.

Marker legend
- `CONFIRMED-BY-EVIDENCE`: backed by v1 source (paths relative to `softwater-backend/src`) or by another normative spec; no human needed.
- `DEFAULT-NEEDS-HUMAN`: the safest default was chosen so work can proceed; the named person must confirm or overrule. An overrule is a new decision entry and a contracts change, never a silent edit.

v1 evidence paths below are relative to `C:\Users\Mobius_N\Downloads\softwater\softwater-backend\src` unless a file extension-less spec name is given.

---

## Part A - Cross-module contracts

### D-001 One ledger posting contract (V-001, V-029)
- Decision: `ledger.api.PostingApi` of spec 02 s4 is the only posting contract. Final signatures are in `contracts/src/main/java/com/softwater/ledger/api/`. Extensions required by billing and inventory, all added to the owner's contract and nowhere else:
  - `PostingCommand` gains `sourceType` and `sourceRef` (stored on the journal entry); it has NO `entryDate` (v1 stamps rows with the save time).
  - `PostingApi.reverse(ReverseCommand)` reverses by `referenceId` with optional `sourceType` filter (v1 reverseByRefId) and `reverseBatch` exists for run cancellation.
  - `BalanceQuery.latestBalances(orgId, book, Collection<AccountKey>)` (batch, one statement), `migratedBalance(orgId, connectionCode, postedBefore)` (v1 getPreviousMigratedBalance), `outstandingLegacyCompat(orgId, accountCode)` (v1 getTheOutStandingAmountOfAccount).
  - `PostedEntry.empty()` when every pair of a GENERAL-book command is an all-zero pair (v1 skips them).
  - `FixedAccount` enum (v1 FixedAccountType + codes) and `AgentBookAccounts` constants; nobody hard-codes account numbers.
  - Enum names fixed: `Book{GENERAL,AGENT}`, `AccountType{ASSETS..EXPENSE}`; there is no `Side`, `SubLedger` or `MAIN/AGENT_SUBSCRIPTION`. Lending is a boolean on the leg (v1 `isLending`).
- Evidence: `ledger-service/src/ledger/ledger.repo.ts:45-72` (migrated balance: `Like('MI_BAL-%')`/`Like('CMIG-%')`, `accountCode`, `createdAt < date`, order `id DESC`, NO isLending/isOld filter - so 04's "NORMAL sub-ledger" wording is wrong); `ledger.repo.ts:192-201` (outstanding: `isLending:false` only, `order createdAt DESC`, legacy rows included); `ledger.repo.ts:123-128` (all-zero pair skipped); 02 s4.
- Rejected: 04's `PostCommand/Line/Side/SubLedger` and 05's sealed `AccountRef` (three incompatible shapes); adapters inside billing/inventory are allowed but are internal classes, never in `api`.
- Marker: CONFIRMED-BY-EVIDENCE.

### D-002 Customers <-> billing reading flow (V-002, V-032)
- Decision: billing calls `customers.api.MeterReadingApi.record(...)` inside its own transaction, then closes the bill and posts consumption + fixed rental in the same transaction. Customers publishes no event that billing must react to for readings; `MeterReadingRecorded/Reversed` are informational async events. Reversal: billing calls `MeterReadingApi.reverse`, then reverses bill + ledger. Names used by 03 and 04 are now identical (list in `06-contracts.md` s4): `ConnectionQuery`, `TariffQuery`, `ReadingQuery`, `ChargePlanQuery`, `ChargePlanPosting`, `PartyQuery`, `MeterReadingApi`, `ConnectionLifecycleApi`. 04's `BillableConnectionQuery`, `BillingSnapshotQuery`, `BillingSourcePosting`, `AgentQuery`, `SupplierQuery`, `ConnectionPrintQuery` and events `ReadingRecorded/ReadingReversed` are deleted.
- Evidence: 03 s4.3 + s5.2 already specify `MeterReadingApi` called by billing; v1 does the same in one process: `connection-service/src/meter-reading/meter-reading.service.ts` calls the ledger proxy for the bill close and ledger lines in one request (lines 140-262 reverse, 330-440 create, per 04 s1).
- Rejected: customers -> billing sync event for readings (needs the edge customers -> billing, a cycle with billing -> customers).
- Marker: CONFIRMED-BY-EVIDENCE.

### D-003 Installment posting owner (V-003)
- **SUPERSEDED in 3.0** by spec 15 §4.6 and §6 (`InstalmentBilling`, IN5-07) and spec 21 (MB11 cards).
  The 3.0 baseline removed the v2 `billing.calc` code (MB11-03 rebuilds the package for 3.0); BILL-02/05 are
  WITHDRAWN (`specs/sw3-task-disposition.csv`).
- Decision: billing is the only poster. Selection logic exists once: `billing.calc.InstallmentSelector` (04 R9, tests C31-C39). Owners expose DATA and STATE changes only:
  - customers: `ChargePlanQuery.loadScheduled`, `ChargePlanQuery.scheduledReconnectFees`, `ChargePlanPosting.markPosted`, `ChargePlanPosting.unpostByBills`.
  - inventory: `InvoiceBillingApi.loadScheduled`, `markPosted`, `unpostByBills`, `totalPendingAmount`, `addInstallmentToBill`.
  - Shared DTOs `InstallmentSource/InstallmentLine/PostedInstallment/PostedStatus/InstallmentType/InstallmentKind` live in `platform.api.installment` (shared kernel, no module owns them).
  - Deleted: 03 `InstallmentScheduler` + `InstallmentPostingApi.postDue/revertPosted` and its tests; 05 `InstallmentScheduler`, `InvoiceBillingApi.postDueInstallments`, `nextInstallments`, ledger row `INVOICE_INSTALLMENT_POSTING` and `IT-INV-BILL` ledger assertions.
- Evidence: 04 R9 and Q6 (selection quirks verified in `connection-service/src/loan/loan-bill.service.ts:67-110` per report s5 #13); one journal entry per bill is 04 D2 (JUSTIFIED by the verifier); `unpostByBills` is required by 04 s5.4 cancel compensation and exists in neither 03 nor 05.
- Rejected: inventory posting its own entry per invoice per run (05 A6): double posting and no unpost path.
- Marker: CONFIRMED-BY-EVIDENCE.

### D-004 Ownership matrix for every v1 ledger-posting behaviour (V-004, V-005, V-006, V-029)
Exactly one owner each. "Spec section" is where the owner's spec must hold it (new sections are created by the patches in `06-reconciliation-patches.md`).

| # | v1 behaviour | Owner | Spec section | Trigger / interface |
|---|---|---|---|---|
| 1 | Loan creation postings (service, doc, interest, discount, principal) | billing | 04 s7A P15 | sync `customers.api.event.LoanCreated` |
| 2 | Fund creation postings | billing | 04 s7A P16 | sync `FundCreated` |
| 3 | Recovery creation postings | billing | 04 s7A P17 | sync `RecoveryCreated` |
| 4 | Concession approval postings | billing | 04 s7A P18 | sync `ConcessionApproved` |
| 5 | New-connection payment postings | billing | 04 s7A P19 | sync `NewConnectionPaymentCreated` |
| 6 | Reconnect fee posting + reconnect use case `POST /connections/{id}/reconnect` (balance check first) | billing | 04 s7A P20, s7B | uses `BalanceQuery` then `ConnectionLifecycleApi.reconnect`, sync `ConnectionReconnected` |
| 7 | Fund voucher (`fund_voucher`) | billing | 04 s7B P21 | REST, table `billing.fund_voucher` |
| 8 | Credit invoice + details | billing | 04 s7B P22 | REST, tables `billing.credit_invoice(_detail)` |
| 9 | Income (`INC-`) | billing | 04 s7B P23 | REST, table `billing.income` |
| 10 | Meter-reading-and-balance migrator (`MI_BAL-`) | billing | 04 s7B P24 | REST, calls `MeterReadingApi.recordMigrated` + `PostingApi` |
| 11 | Unrecognized-receipt settlement | billing | 04 s7 P14 (rewritten from v1, see D-047) | REST |
| 12 | Budget, dashboard, agent receipt report, production-cost P&L | billing (read models) | 04 s8A | uses `BalanceQuery`, `ProfitAndLossQuery`, `ChartOfAccountQuery`, customers/billing tables |
| 13 | Operator (manual) entries create/approve/preview | ledger | 02 s5.6 | REST |
| 14 | Invoice adjustments created by an approved operator entry | billing | 04 s7C | sync `ledger.api.event.OperatorEntryApproved` listener |
| 15 | `LedgerDirectory` SPI implementation | billing | 04 s7D `LedgerDirectoryAdapter` | implements `ledger.api.spi.LedgerDirectory` |
| 16 | Cash/bank account, expense category, income account masters (CRUD, code allocation) | identity | 01 s3.2 tables + new s5.9 endpoints | tables `identity.cash_account/expense_category/income_account`; sync `AccountDefined/Renamed/Deactivated` |
| 17 | Opening-balance posting when a cash account is created with `openingBalance` | billing | 04 s7D `AccountMasterListener` | sync `AccountDefined` (kind CASH_ACCOUNT, `openingBalance`, `openingReferenceId`) |
| 18 | Ledger account registration (cash/expense/income, connection, agent, agent subscription, supplier, fund category) and `seedFixedAccounts` | billing | 04 s7D listeners | sync `AccountDefined/Renamed/Deactivated`, `PartyAccountChanged`, `OrgCreated`; ledger also seeds lazily |
| 19 | Receipts, agent receipts, deposits, refunds, subscriptions, vouchers, supplier vouchers/refunds, cash transfer, cash interest | billing | 04 s7 P1-P13 | REST |
| 20 | Bill run postings (penalties, consumption, installments) and reading postings | billing | 04 s4-s6 | batch / `MeterReadingApi` |
| 21 | Stock, GRN, GRN return, GIN, invoice creation postings | inventory | 05 A6 | direct `PostingApi` in the same transaction |
| 22 | `cash-accounts` / `agents` / `suppliers` listings with balance (`withBalance`) | billing facade controllers | 04 s8A | identity/customers lists + `BalanceQuery.balances` |
| 23 | Reference sequences (all `LedgerServiceIdType`) | ledger | 02 s4.5 | `ReferenceSequenceApi` (billing has no sequence table) |
| 24 | Fiscal period close/reopen | ledger | 02 s5 | `PeriodApi` |

- Evidence: verifier recommendations V-004/V-005/V-006 (report s1 and s7 items 4-5); v1 behaviour locations: `connection-service/src/loan/loan.service.ts:194-375`, `fund/fund.service.ts:195-300`, `recovery/recovery.service.ts:225-330`, `concession/concession.service.ts` (approveConcession ledger block), `org-service/src/current-asset-account-service/current-asset-account.service.ts:66-105` (opening balance Dr cash / Cr EQUITY_INITIAL_BALANCE), `ledger-service/src/ledger/operator-ledger-entry/operator-ledger-entry.service.ts:62-95` (invoice adjustment on approval), `ledger-service/src/connection-receipt/receipt-unrecognized.service.ts:52-138`.
- Marker: CONFIRMED-BY-EVIDENCE for rows 1-15, 19-24; rows 16-18 DEFAULT-NEEDS-HUMAN (finance: account model - masters in identity, registry fed by billing; alternative is a ledger-owned master).

### D-005 Account masters in identity, registry fed by billing, LedgerDirectory by billing (V-006, V-005, V-009) — SUPERSEDED by spec 11
- Decision: see D-004 rows 15-18. Identity exposes `CashAccountQuery`, `ExpenseCategoryQuery`, `IncomeAccountQuery` (+ enums `CashAccountType`, `CurrentAssetAccountType`, `ExpenseCategoryType`, `IncomeCategoryType`) and publishes `AccountDefined/AccountRenamed/AccountDeactivated`. Customers publishes `PartyAccountChanged`. Billing is the only caller of `AccountRegistryApi`. Ledger depends on `platform` only; its `OrgCreated` listener is removed.
- Evidence: 00 s4 rule 4 ("ledger depends on nothing but platform"); 03 s1.2 forbids a customers -> ledger dependency; v1 `org-service/src/current-asset-account-service/current-asset-account.service.ts:48-64` allocates account codes in org-service (so identity already owned the masters).
- Rejected: ledger-owned masters (ledger would need cash-account CRUD, permission CASH_ACCOUNT_*, which are org settings); customers calling the registry (illegal edge).
- Marker: DEFAULT-NEEDS-HUMAN (finance).

### D-006 Module dependency graph and Modulith (V-009, V-048)
- Decision: allowed-edges table in `00-ARCHITECTURE.md` s4 (summary): `platform` none; `identity -> platform`; `ledger -> platform`; `customers -> platform, identity`; `inventory -> platform, identity, ledger, customers`; `billing -> platform, identity, ledger, customers, inventory`; `notifications -> platform, identity(events), billing(events), inventory(events)`. Acyclic with topological order platform, identity, ledger, customers, inventory, billing, notifications. Event types live in the PRODUCER's `api.event` package; notifications gets contact data inside event payloads (no `ConnectionContactQuery`). SPIs are declared in the DEFINING module and implemented downstream (`GeographyReferenceGuard` defined by identity, implemented by customers; `LedgerDirectory` defined by ledger, implemented by billing; `PrincipalLoader/OrgResolver` defined by platform, implemented by identity).
- `ApplicationModules.verify()` is satisfied by: (1) each module's `package-info.java` in `app` carries `@ApplicationModule(allowedDependencies = {...})` generated from the table (names use named interfaces `platform::api`, `<m>::api`, `<m>::events`); (2) `app/src/main/java/com/softwater/<m>/api/package-info.java` = `@NamedInterface("api")`, `<m>/api/event/package-info.java` = `@NamedInterface("events")`, every `platform/api/*` sub-package = `@NamedInterface("api")`; (3) `AllowedEdgesTest` compares the declared edges to `app/src/test/resources/allowed-edges.csv` (the machine copy of the table); (4) `ModularityTests` runs on stubs on day 2 before any module code (Boot 4 spike criterion 4). Cross-schema FK exception: `identity.role_permission.permission -> platform.permission(name)` only (platform is the shared kernel).
- Evidence: 99 report V-009 and s1 row "s4.4"; 05 I1/N1 originally required customers/identity/notifications edges that created the cycle.
- Marker: CONFIRMED-BY-EVIDENCE. Named-interface merging across several packages is UNVERIFIED on Modulith 2.x and is spike criterion S0-4.

### D-007 Flyway: one instance per module (V-007, V-010, V-047)
- Decision: see `00-ARCHITECTURE.md` s6 and `06-contracts.md` s6. Per module: own history table `<schema>.flyway_schema_history`, location `db/migration/<module>`, plain integer versions `V1__name.sql`, `V2__...`. Fixed apply order: platform, identity, ledger, customers, inventory, billing, notifications. One DB owner role `softwater_owner`; runtime role `softwater_app`. Extra schemas: `outbox` (platform-owned, tenant RLS variant), `migration` and `ops` (platform-owned tooling schemas, created by `platform` `V4`); Spring Batch and Modulith publication tables are in schema `platform` (`platform.batch_*`, `platform.event_publication`). No other schema without a decision entry. Every tenant table calls `call platform.enable_tenant_rls('<schema>.<table>')`; every migration that creates tables ends with `call platform.grant_app('<schema>')`. DDL lives in `softwater-backend-v2/schema/<module>/V<n>__<name>.sql`; specs reference files and do not duplicate DDL. CI check `tools/ci/check-schema.sh` (rules in `06-contracts.md` s6.5).
- Evidence: V-007 analysis (five numbering schemes, `V1`==`V1_0` collisions, `out-of-order:false` with one shared history); 01 s3.0 already mandates `enable_tenant_rls/grant_app`; hand-written policies use `''::uuid` which raises (V-010), `platform.current_org()` uses `nullif(...,'')` (01 s3.1).
- Rejected: module-range version numbers in one history table; timestamp versions with `outOfOrder=true` (hides ordering mistakes).
- Marker: CONFIRMED-BY-EVIDENCE (Flyway comparison semantics are reasoning only; verified by spike criterion S0-3).

### D-008 Spring Boot 4.x stance and the compatibility spike (V-008, V-030)
- Decision: keep Boot 4.x (00 s2). Exact versions are pinned on repo creation day in `gradle/libs.versions.toml` and recorded in `app/README`: Spring Boot 4.0.x or newer GA patch, Spring Framework 7, Spring Modulith 2.x, Spring Batch 6, Spring Security 7, Hibernate 7, Jackson 3, springdoc 3.x, Flyway matching the Boot BOM, Testcontainers 2.x, JDK 21. 01 s4.1 is rewritten from 3.5.0. First task `T0-SPIKE` ("Boot 4 compatibility spike", day 1-2) with acceptance criteria S0-1..S0-12 in `06-contracts.md` s9. Provisional (UNVERIFIED on Boot 4) code samples are listed in the same section; implementers must not copy them without the spike's confirmation record `docs/boot4-spike.md`.
- Evidence: 00 s2 text; 99 report V-008/V-030 (offline, from memory, UNVERIFIED).
- Marker: CONFIRMED-BY-EVIDENCE (stance); API details provisional.

### D-009 Naming alignments (V-002, V-011, 2a table)
Final names: identity `BillPrintQuery` (not `BillPrintSetupQuery`), `UserApi.displayNames` (not `UserQuery.names`), `OrgQuery.getSettings().mustChargeForNewConnections()` (not `OrgSettingsQuery`), `CashAccountQuery/ExpenseCategoryQuery/IncomeAccountQuery/ComplaintMetadataQuery`; customers `PartyQuery` (not `SupplierQuery/AgentQuery`), `ConnectionSelectionApi`, `ComplaintMeterApi`; billing events `ReceiptPosted`, `AgentDepositPosted`, `MeterReadingBilled`, `BillRun*`; platform `EventPublisher` (the ledger's `OutboxWriter` is deleted), `BusinessException` (no `ApiException`), `TenantContext.requireOrg()` (no `orgId()`), `FinancialPeriods`. Marker: CONFIRMED-BY-EVIDENCE.

### D-010 Event catalogue rules (V-009, V-019)
- Decision: one catalogue (`06-contracts.md` s5; records in `contracts/**/api/event`). Producer's package owns the type. Events with several producers are shared-kernel events in platform: `platform.api.event.BackgroundTaskStatusChanged` (replaces 05's per-module expectation). `TaskIds` and `TaskRetryHandler` are in platform so producers never import notifications. `MeterReadingBilled` is produced by BILLING (05 said customers; customers has no bill data). `PaymentReceived` -> `ReceiptPosted`, `AgentDepositReceived` -> `AgentDepositPosted`, `BillRunCompleted` carries `runId` (uuid) AND `taskId` (long). `PasswordResetRequested(userId,email,name,resetUrl,orgName)` is identity's. 03's private `DomainEvent`/`SyncDomainEvent` is deleted; the platform `DomainEvent` (`eventId, orgId, occurredAt, schemaVersion`, `eventType()` default) is the only base. Events carrying phone numbers or reset links are `publishLocal` (never written to the outbox).
- Marker: CONFIRMED-BY-EVIDENCE.

### D-011 Event delivery classes
- SYNC: the consumer is a plain `@EventListener` + `@Transactional(propagation = MANDATORY)`, runs inside the publisher's transaction, failure rolls the publisher back. `@Async` on such listeners is forbidden (ArchUnit `syncEventsMustNotBeAsync`). ASYNC: consumer is `@ApplicationModuleListener` (after commit, JDBC event publication registry, at-least-once, handler idempotent by `eventId` via `processed_event`). `EventPublisher.publish` = outbox row + Spring publication; `publishLocal` = Spring publication only. A producer may deliver one event to both kinds of listeners with one `publish`/`publishLocal` call. Each event in the catalogue states delivery and outbox. Marker: CONFIRMED-BY-EVIDENCE (resolves 03 DEV-3 vs 04 `BEFORE_COMMIT`: `BEFORE_COMMIT` is not used).

### D-012 Organisation id type (V-011)
`java.util.UUID` everywhere (API parameters, event fields, TenantContext). The record `OrgId` of 01 is deleted. v1 organisation ids are strings `ORG<n>` (`org-service/src/org/org-id-store/org-id-store.service.ts:29,34`) and their mapping to `identity.org.code` is **replaced by D-S3-06**; the uuid is generated at migration (D-029). Marker: CONFIRMED-BY-EVIDENCE.

### D-013 Platform shared-kernel additions (V-011)
Added to platform with exact signatures in `contracts/`: `Money` (`amount()` accessor, `signum()`, `negate()`, `abs()`, `max/min`, `times`, `dividedBy`, `sum`), `Ids`, `TaskIds`, `TenantContext` (`requireOrg`, `zoneId`, `runAs`, `runAsPlatform`), `EventPublisher/EventEnvelope/ExternalEventSink/AggregateEvent`, `ErrorCode/BusinessException/NotFoundException`, `PageRequest/PageResponse/KeysetPage/AllowUnbounded`, `Idempotent`, `RequiresPermission/RequiresRole/Authenticated/PublicEndpoint`, `BusinessClock`, `FinancialPeriods/OperationPeriod`, `AuditLog/AuditEntry`, `FileStorage`, `SecretCipher`, `TaskRetryHandler`, `installment.*`. `ApiException` is not created. Marker: CONFIRMED-BY-EVIDENCE.

---

## Part B - Conventions

### D-014 JSON money encoding (V-012)
- Decision: money fields serialize as JSON strings with exactly 2 decimals (`"1234.50"`); input accepts a JSON string or a JSON number. Quantities (inventory) are strings with up to 4 decimals. Integers (meter readings, counts) are JSON numbers.
- Evidence: v1 stores money as MySQL `decimal(20,2)` (for example `ledger-service/src/common/schema/ledger.entity.ts:99-107`, `bill.entity.ts:134-145`) read through `mysql2 ^2.3.3` + `typeorm ^0.2.45` (`package.json:46,56`) with no `decimalNumbers`/transformer anywhere (grep of the repo is empty), so entity-sourced money reaches the client as strings; code that needs numbers wraps `Number(...)` (`bill-task.service.ts:300,307,319`) and `bill-get.service.ts:443` casts `toFixed(2) as any` (a string). 02 s7 already specifies strings.
- Rejected: JSON numbers (01/07 text): would change every stored-money field's type for the front end and lose exactness above 2^53 cents.
- Marker: DEFAULT-NEEDS-HUMAN (front-end owner: confirm with recorded v1 traffic, 07 X5; the contract test tolerates number-or-string on INPUT only).

### D-015 Meter reading numeric type (V-032)
- Decision: meter readings, bill reading fields, consumption and tariff band bounds are `int` (Java `int`, SQL `integer`). `numeric(20,4)` / `numeric(14,2)` in 04/05/07 are wrong. Quantities of inventory stock stay `numeric(20,4)`.
- Evidence: `connection-service/src/common/schema/meter-reading.entity.ts:30-31` (`@Column() value: number` => int), `ledger-service/src/common/schema/bill.entity.ts:117-130` (`currentReading/previousReading/consumption: number` with plain `@Column`), `inventory-service/src/common/schema/complaint.entity.ts:76` (`reading: number`).
- Marker: CONFIRMED-BY-EVIDENCE.

### D-016 Error catalogue and status policy (V-014, V-037)
- Decision: one enum `ErrorCode` owned by 01, source `contracts/.../platform/api/error/ErrorCode.java` (merged table in `06-contracts.md` s7). v1 has 31 enum values (not 28). Policy: v1-named codes keep the v1 HTTP status (400 by default, `NOT_FOUND` 404, `UNEXPECTED_ERROR` 500) so existing clients keep working; v2-new codes use semantic statuses (400 validation, 401, 403, 404, 409 state conflict, 422 business-rule, 501). Removed codes: `IDEMPOTENCY_KEY_REQUIRED` and `PAGE_SIZE_TOO_LARGE` (-> `VALIDATION_ERROR`), `ORG_MISMATCH` (-> `FORBIDDEN_ORG`), `UNBALANCED_ENTRY`/`PERIOD_CLOSED` (-> `LEDGER_UNBALANCED`/`LEDGER_PERIOD_CLOSED`). 03/04/05 statuses that contradicted this (`ALREADY_EXISTS_NIC` 409, `ID_ALREADY_EXISTED` 409, `CUSTOMER_ID_MUST_BE_SETUP_BY_ADMIN` 422, `CONNECTION_ALREADY_DISCONNECTED` 409, `NO_CONNECTION_WITH_CLOSED_BILLS` 422, `NO_SUFFICIENT_CREDIT_AMOUNT` 422, `BILL_IS_ALREADY_PROCESSING` 409, `NOT_ENOUGH_STOCK` 409, `REVERSED_ALREADY` 409, `NOT_ENOUGH_CASH_TO_TRANSFER` 422, `CANNOT_REVERSE_POSTED_RECEIPT` 403, `NO_AGENT_FOUND_FOR_GIVEN_AGENT_ID` 404, `DUPLICATE_TARIFF_NAME` 409, `ALREADY_APPROVED` 409, `CANNOT_FIND_ACCOUNT` 404) become 400. `ErrorCodeTest` asserts the 31 v1 names and that every code has a unique name, that V1 codes have status 400/404/500 only, and that module specs reference only enum members.
- Evidence: `libs/common/src/exceptions/error-with-code.exception.ts:15-19` (`options?.status ?? HttpStatus.BAD_REQUEST`), `connection-service/src/connection/connection.service.ts:805` (`{status: 404}`), `inventory-service/src/grn-return/grn-return.service.ts:97` (`status: 400`), `libs/common/src/constants/Error-code.enum.ts` (31 values, lines 7-37).
- Marker: CONFIRMED-BY-EVIDENCE.

### D-017 Pagination (V-013, V-028)
- Decision: query `page` (1-based) and `pageSize` (default 20, max 200), response `{ "count": n, "data": [...] }`; `all=true` only on handlers annotated `@AllowUnbounded(max, deviation)` naming an approved Deviation (D-027). Keyset endpoints return `{ "data": [...], "nextCursor": string|null }`. 02/05 `page=0&size=`, 03/04 `page&size` are replaced.
- Evidence: `libs/common/src/decorators/paginate_props.decorator.ts:19-25` (`all`, `page`, `pageSize`; page required unless `all`), `libs/common/src/util/PaginateUtil.ts` (`skip = pageSize * (page - 1)`).
- Marker: CONFIRMED-BY-EVIDENCE.

### D-018 Cross-tenant semantics (V-015)
Path `{orgId}` that does not match the caller's tenant (non-ADMIN/OBSERVER) => 403 `FORBIDDEN_ORG`. A resource id that exists in another tenant but is requested inside the caller's own org => 404 `NOT_FOUND` (RLS makes it invisible). 400 `INVALID_ORG` for blank/`undefined`/`null`. `ORG_MISMATCH` does not exist. 07 E31 and rule 10 follow this. Marker: CONFIRMED-BY-EVIDENCE (01 s4.3 item 3 is the owner text; v1 `OrgIDGuard` behaviour for `undefined`).

### D-019 `TenantContext.runAs` semantics (V-027)
Specified in the Javadoc of `TenantContext` and `06-contracts.md` s8: stack of scopes, transaction-local `set_config(..., true)` re-issued on entry when a transaction is active and as the first statement of every transaction begun inside the scope, session-level values set by `TenantAwareDataSource` at checkout for non-transactional statements, restore in `finally`. Required tests: I-RLS-RUNAS-1..4 (runAs inside an open transaction, nested runAs, runAs in a Spring Batch chunk, runAsPlatform inside runAs). Marker: CONFIRMED-BY-EVIDENCE (design; correctness verified by spike S0-7).

### D-020 Idempotency (V-016, V-017)
Every `POST/PUT/PATCH/DELETE` that creates, posts, reverses, closes, approves or settles anything carries `@Idempotent(required = true)`; the platform interceptor is the only mechanism (module-specific `IDEMPOTENCY_KEY_REQUIRED` removed). Posting idempotency keys passed to `PostingApi` are deterministic business keys generated before posting (`BILL:{billId}`, `REC:{receiptId}`, `GRN:{grnId}` ...) so a controller replay and a retried job both converge. Customers (loans, funds, recoveries, concessions, connection create-with-payment, disconnect, reconnect, installment runs) and inventory (GRN, GRN return, GIN, invoice run, complaint transitions) add the annotation. Marker: DEFAULT-NEEDS-HUMAN (front-end: must send `Idempotency-Key` on these calls; v1 clients do not).

### D-021 `FinancialPeriods` single implementation (V-011)
`platform.api.time.FinancialPeriods.fromOperationMonth(int operationMonth0, LocalDate today)` reproduces `util/financial-year-util.ts:15-34` exactly (month index 0..11; same month => (today.year, month+1); January today => previous year; else this year). 04 R2 and 05 R-INV-33 call it. Calendar period of a date = `calendarPeriod(date)` (v1 `getFinancialYearAndPeriod`, `ledger.repo.ts`). Marker: CONFIRMED-BY-EVIDENCE.

### D-022 Permission annotation names (V-017, V-038)
`@RequiresPermission(any={...})`, `@RequiresRole({...})`, `@Authenticated`, `@PublicEndpoint` (all in `platform.api.security`). Spring's `@PreAuthorize` is not used. Every endpoint table in 01-05 has a never-blank Permission column; 04 gets the v1 names (BILL_READ/BILL_FULL, CONNECTION_RECEIPT_FULL, BILL_DISCOUNT_*, RECEIPT_REVERSAL_AFTER_POSTED, VOUCHER_REVERSAL, CASH_ACCOUNT_*, AGENT_*, EXPENSE_*, LEDGER_*). Marker: CONFIRMED-BY-EVIDENCE.

### D-023 Reference sequences (V-026)
Ledger owns all `LedgerServiceIdType` sequences (`ReferenceSequenceApi`); billing deletes `billing.id_sequence` and `IdSequenceService`. Customers keep `customers.customer_id_store/connection_id_store/common_id_store`, inventory keeps `inventory.document_sequence`, identity keeps its org/account-code store: these are separate in v1 (`connection-service/src/connection-common-id-store/*`, `inventory-service/src/inventory-service-id-store/*`, `org-service/src/org-service-id-store/*`) and stay separate. There is no `platform.document_sequence` (07 mapping rows 8, 15, 30, 41, 48 are corrected to the owning tables). Marker: CONFIRMED-BY-EVIDENCE.

### D-024 AGENT book zero amounts (V-018)
`journal_line.amount >= 0` is allowed when `book = 'AGENT'`; for `GENERAL` `amount > 0` with all-zero pairs skipped before insert. DDL check: `check (amount > 0 or book = 'AGENT')`. The pair-balance trigger still requires equal sums. Evidence: `ledger-service/src/agent-ledger/agent-ledger.repo.ts:13-38` (no zero-skip, unlike `ledger.repo.ts:123-128`). Marker: CONFIRMED-BY-EVIDENCE.

### D-025 Agent ledger: single rule (V-022, V-050)
`agent_ledger` is migrated as `Book.AGENT` in the same journal tables with its own balance stream `(org, account)`; it is NOT folded into the GENERAL chain and `source_type='AGENT_LEDGER'` is not used. Balance after migration = sum of lines (02 D-L7); drift against v1 stored balance is reported, not copied. The rule lives only in 02 s10.1; 07 s3.6 and mapping row 39 refer to it. Evidence: v1 has a separate `agent_ledger` table and trigger `update_running_balance_agent_ledger` with stream key `(orgId, accountCode)` (`trigger.migration.ts:105-124`, per 02 s3 row 6); `ledger-service/src/agent-ledger/agent-ledger.repo.ts`. Marker: CONFIRMED-BY-EVIDENCE.

### D-026 Unbalanced pairs compat switch (V-033)
Property `softwater.ledger.compat.unbalanced-pairs` = `REJECT` (default) | `ACCEPT_AND_LOG`. `ACCEPT_AND_LOG` stores the entry flagged `compat_unbalanced=true` (the integrity trigger skips flagged entries), increments `ledger.compat.unbalanced.accepted`, and is the setting of the golden-master replay profile and of the migration tool. D-L8 stays "approved" only after audit queries 02 s10.1(b) return zero on the anonymised snapshot; until then the switch stays and the cutover checklist (07 s5.4) carries the gate. Evidence: `ledger.repo.ts:123-128` shows v1 only skips all-zero pairs and checks nothing else. Marker: DEFAULT-NEEDS-HUMAN (finance + engineering after the audit).

### D-027 Explicit bounded Deviations to the 200-row rule (V-028)
Registered in `00-ARCHITECTURE.md` s9: DEV-A01 bill print keyset limit <= 1,500 (`POST /bills/print`, `/bills/by-billing-zones`); DEV-A02 `GET /reports/stock` CSV stream, hard cap 200,000 rows; DEV-A03 reference-data lists `@AllowUnbounded(max=5000)` (geography, 01 s5.7); DEV-A04 internal API bulk arguments <= 2,000 ids and keyset `limit` <= 2,000 (not REST); DEV-A05 `GET .../user-roles` max 500; DEV-A06 `POST /connections/with-latest-readings` <= 2,000 ids; DEV-A07 `ConnectionSelectionApi` result <= 20,000; DEV-A08 `BillableFilter.excludeConnectionIds` <= 5,000. Anything else over 200 needs a new entry. 07 D4 is rewritten to point here. Marker: CONFIRMED-BY-EVIDENCE.

### D-028 Redis (V-041)
Dropped from v2.0 scope as a dependency: Redis is optional and unused (Caffeine in-process caches per 01); NO application rate limiting in v2.0 (ingress/gateway concern, tracked in `08-delivery-plan.md`). 00 s2 wording changes accordingly; 07 CH5, V13 and the Redis key-prefix test (07 s1.8) are removed; Testcontainers Redis is dropped from default test containers. Evidence: no spec implements rate limits or a Redis cache (V-041). Marker: DEFAULT-NEEDS-HUMAN (ops/security: confirm gateway rate limiting exists).

### D-029 Migration tool (V-021, V-022, V-020)
`tools/migrate` (07 s3) is the only migration tool. Module specs contain mapping rules only (a `mapping/<module>.yml` file each, generated and validated against `schema/` per 07 patch list). `tools/migration/identity`, `tools/migrate-ledger`, `tools/migrate-customers`, `tools/migrate-inventory.*`, `tools/reconcile-inventory.sql` are deleted from 01/02/03/05. Id strategy: `orgId` (`ORG<n>`) -> `identity.org.code` + generated uuid recorded in `migration.id_map`; `connection.id` stays text; bill print table is `bill_print` (entity class `BillPrint`). The tool connects as `softwater_owner` with `app.scope='ALL'` set per session; role `softwater_migrator` does not exist. Evidence: `org-service/src/org/org-id-store/org-id-store.service.ts:29,34`; `connection-service/src/common/schema/connection.entity.ts:28-29`; `org-service/src/common/schema/bill-print-detail.entity.ts:29-30`. Marker: CONFIRMED-BY-EVIDENCE.

### D-030 Test ID scheme (V-024)
Module end-to-end test IDs are `E2E-<MODULE>-nn` with MODULE in `PLAT, IDEN, LEDG, CUST, BILL, INV, NOTIF`. 01's existing `E2E-ORG..MIG` names are kept as aliases listed in its table; 03 `E1..E10` -> `E2E-CUST-01..10`; 04 `E01..E09` -> `E2E-BILL-01..09`; 02 `E-1..E-6` -> `E2E-LEDG-01..06`; 05 `E2E-INV-0n`/`E2E-NOT-0n` -> `E2E-INV-nn`/`E2E-NOTIF-nn`. 07's `E01..E36` scenario list keeps its own IDs (system scenarios) and each row gets a column "Module tests it composes" referencing the `E2E-<MODULE>-nn` IDs. `SpecCoverageTest` keys on these ids. Marker: CONFIRMED-BY-EVIDENCE.

### D-031 Reading preview (V-044)
Parity with v1: `MeterReadingApi.preview` returns `consumptionCharge`, `fixedRental`, `consumption` and rate rows only for the zero-difference special case. Evidence: `connection-service/src/meter-reading/meter-reading.service.ts:931-1000` (per verifier; rate rows are created only when `currentReading` is non-null). A richer preview is a later product decision. Marker: DEFAULT-NEEDS-HUMAN (product).

### D-032 Tariff versions removed from v2.0 (V-034)
DEV-7 of 03 is withdrawn: no `version`, `effective_from`, changed unique index, flag, or `valid_from` migration column; `TariffQuery.find(orgId, tariffId)` has no `asOf`; a tariff edit changes rates in place (v1). Evidence: 00 does not mention tariff versions; v1 `tariff` has no version column (`connection-service/src/common/schema/tariff.entity.ts`). Marker: DEFAULT-NEEDS-HUMAN (product: any future versioning is a v2.1 decision).

### D-033 Business time zone (V-040 related, report s7 #9)
Single business zone `Asia/Colombo` for all organisations (`BusinessClock.zone()`, property `softwater.business-zone`); `TenantContext.zoneId()` returns it. Evidence: `.env.prod:33` `TZ=Asia/Colombo` (also `.env.dev:33,35`); MySQL datetimes were written in this process zone, so the migration `--source-zone` default is `Asia/Colombo` (still a mandatory explicit CLI argument). Marker: CONFIRMED-BY-EVIDENCE.

### D-034 Event naming wording (V-042)
00 s5 rule becomes: "Event class name = domain noun + past participle (`BillIssued`, `OrgCreated`, `ReceiptPosted`), no module prefix, unique across the codebase, in the producer's `api.event` package; JSON `eventType` = simple class name". Marker: CONFIRMED-BY-EVIDENCE.

### D-035 File storage and signed URLs (report s7 #21)
`FileStorage` port in platform; v2.0 adapter = the same provider as v1 (Firebase Storage); `signedUrl` default TTL `PT15M` (property `softwater.storage.signed-url-ttl`). Evidence: 03 OQ-5 says the v1 constant is at `auth-user-service/customer.service.ts:335` (to be read by the implementer; if it differs, the property default changes, nothing else). Marker: DEFAULT-NEEDS-HUMAN (ops).

---

## Part C - Process and delivery

### D-036 Contracts-first build order (V-031)
`contracts/` is built and reviewed on day 1-2 (task T0) and tagged `contracts-v1`; every module compiles against it. Build order (a module task may start only when all rows above it in its dependency list are merged or stubbed with the contract's test double): T0 contracts + spike -> platform skeleton (01 PI-01..PI-06) -> {identity, ledger} in parallel -> customers -> inventory -> billing -> notifications; notifications N1..N3 and ledger LG-1..LG-3 may start right after PI-06; billing may start its calculator (B2-B6) immediately after T0 because `billing.calc` has no I/O. Details and the per-task prerequisite rule in `06-contracts.md` s10. Marker: CONFIRMED-BY-EVIDENCE.

### D-037 Assumptions policy (task item 11)
Every spec (01-05, 07) ends with a mandatory section `## Assumptions and unknowns` using the table in `00-ARCHITECTURE.md` s10. Markers: `ASSUMED-DEFAULT` (implement the default behind a named property or isolated class, add a test named after the assumption id) and `STOP-AND-ASK` (implementer must not guess: stop the task, add an entry to the spec's table, raise it to the architect). A spec with an undocumented unverified fact fails review. Seed list: `06-contracts.md` s11. Marker: CONFIRMED-BY-EVIDENCE.

### D-038 Release tiers pointer
00 states: "Release tiers and calendar: see `08-delivery-plan.md` (to be written later)". The verifier's finding that 2026-12-31 at full scope is infeasible (report s6) is not decided here; the date in 00 s1 is retained as a target only. Marker: DEFAULT-NEEDS-HUMAN (tech lead / product owner).

### D-039 Gradle and CI ownership (V-023, V-049)
01 T1 owns `settings.gradle.kts`, `app/build.gradle.kts` and the version catalog and registers the `integrationTest` and `e2eTest` source sets once with `testFixtures` classpaths; 07 X2 only EXTENDS (extra tasks, plugins) and never re-registers them. Coverage gates: JaCoCo 75 % overall, 85 % for `platform` and `identity`, 90 % line / 85 % branch for `ledger.internal.posting|balance`, 90 / 85 for `billing.calc` (07's higher numbers for those two packages are kept); PIT targets `com.softwater.billing.calc.*` and `com.softwater.ledger.internal.posting.*`. CI: 07 s1.4 is the target pipeline, 01 s4.13 is stage one of it; roles are created by `docker/postgres/init/01-roles.sql` (`softwater_owner`, `softwater_app`); no migration creates roles. Added CI jobs: `contracts-javac`, `schema-check`. Marker: CONFIRMED-BY-EVIDENCE.

### D-040 Permission mapping for v1 endpoints without permissions (report s7 #13, 03 OQ-1, 05 D-INV-11) — SUPERSEDED by spec 11
Default-deny stays. For each v1 endpoint that declared empty `@RequirePermissions()`, the endpoint requires the permission named in the spec table; the identity seed (`schema/identity/V2__identity_seed_reference.sql`) and the migration grant that permission to every v1 role that today reaches the screen (07 s3.4 row 2 adds the role->permission rule). Roles named in 07's authz matrix (accountant, cashier, meter reader, customer) are tenant data: 07 X-task creates them in a test fixture `SeedRoles` (not in production seed). Marker: DEFAULT-NEEDS-HUMAN (product + customer admins).

### D-041 Plan-creation event payloads (V-019)
`FundCreated`, `RecoveryCreated`, `ConcessionApproved`, `LoanCreated`, `NewConnectionPaymentCreated`, `ConnectionReconnected` are fully specified in `contracts/.../customers/api/event` from the v1 posting code (see Javadoc, which cites the v1 lines). Credit accounts of fund/recovery are passed as `creditAccountCode/creditAccountName` (customers resolves the fund category / income account via identity). Marker: CONFIRMED-BY-EVIDENCE.

### D-042 Bill-run concurrency scope (V-045)
One active bill run per ORGANISATION (04 `ux_bill_run_one_active (org_id)`); 07 CH7 and GM-S21 are aligned (advisory lock per org). Evidence: `ledger-service/src/bill-task/bill-task.service.ts:109-115` (`isThereBillTaskProcessing(orgId)` -> `BILL_IS_ALREADY_PROCESSING`). Marker: CONFIRMED-BY-EVIDENCE.

### D-043 Bill-run performance target (V-025)
One number everywhere: 50,000 bills in <= 6 minutes on the reference runner (4 vCPU, Postgres 16, `shared_buffers=512MB`) as the SLO hypothesis (04 s12); the CI gate is 10,000 bills in <= 2 minutes; 07's "10,000 in 10 minutes" is deleted. Both are hypotheses until the v1 baseline exists. Marker: DEFAULT-NEEDS-HUMAN (ops).

### D-044 Penalty type NONE (V-046)
v2 returns `0.00` when penalty type is not PERCENTAGE/FIXED_AMOUNT. v1 `calculatePenalty` returns `undefined` (`ledger-service/src/bill/bill.service.ts:1045-1055`) into NOT NULL decimal columns without default (`bill.entity.ts:134-145`), so what v1 stored is unknown (MySQL strict-mode dependent). Golden-master case GM-S31 (hasPenalty=true, type NONE) must be captured; the decision is revisited if v1 produced anything other than 0. Marker: DEFAULT-NEEDS-HUMAN (finance).

### D-045 Spec-defect corrections that need no decision (V-043, V-036, V-040, V-039, V-037)
Citations, task order, totals, DDL completeness and counts are corrected by the patch list. Total of 02's task table is 49 days (2+3+5+3+4+3+2+3+3+4+4+5+4+4). Marker: CONFIRMED-BY-EVIDENCE.

### D-046 Shadow-run / cutover tooling and test-only endpoints (V-025)
Removed from the v2.0 module specs and from 07's must-pass scenarios: `?preview=true` bill run, `POST /v1/internal/bill-runs` with `X-Shadow-Clock`, `org_state` read-only filter `403 shadow_read_only`, ad-hoc `POST /entries`. They move to the cutover tier in `08-delivery-plan.md`. Replacements: E06 uses the billing balance migrator endpoint (D-004 row 10), E20 fund voucher (row 7), E24 uses an operator entry approval (the only v1 way to create an invoice adjustment), E25 is rewritten as run-cancel (`CANCELLED`) plus reading reversal (v1 has no bill reversal endpoint), cheque status stays `SCHEDULE` (v1 `PostedStatus`), `postings.k6.js` drives real receipt and bill-run endpoints. Marker: DEFAULT-NEEDS-HUMAN (tech lead / ops).

### D-047 Unrecognized-receipt settlement (V-004 row 11, V-035)
04 P14 is rewritten from v1: `POST /receipt-unrecognized` (v1 `receipt-unrecognized.controller.ts:22-27`) loads the connection receipt, sets `unrecognizedReceiptSettleCode` (sequence `UNRECOGNIZED_SETTLE_RECEIPT_ID`, prefix `" UN/REC-"` with leading space), settle date = now, remark, settled-by, and `connectionId`; posts one pair: Dr `200000` LIABILITY (fixed) amount `receipt.amount` / Cr connection NORMAL (`isConnection`, accountName = connectionId, ASSETS), `hasFinancialPeriod=false`, remark `combine("Receipt Account - <cashAccountName> / <code> / <type>, Settled Date - y - m - d, Remark <r>", DATE(unrecognizedPaymentDate))` (`receipt-unrecognized.service.ts:52-138`). `GET /receipt-unrecognized/balance` = balance of `200000` (`:39-50`). The v1 table `receipt_unrecognized` is unused (create/find code is commented out, `:140-190`): v2 has no such table; the settlement columns live on `billing.connection_receipt`. v1 allows settling twice (no guard); v2 rejects a second settlement with 409 `CONFLICT` (new). Permission: `CONNECTION_RECEIPT_FULL`. Marker: DEFAULT-NEEDS-HUMAN for the double-settle guard (finance); the rest CONFIRMED-BY-EVIDENCE.

### D-048 Cash-account opening balance and listing (D-004 rows 17, 22)
Identity creates the cash account and generates its code (v1 `getNextIdForCurrentAssets`, `current-asset-account.service.ts:48-52`) and the opening reference id (`CURRENT_ASSET_ACCOUNT_INITIAL_BALANCE`, `:75-79`) from its own id store; the opening posting itself is billing's (D-004 row 17). Balances in cash-account listings come from billing's facade (v1 `current-asset-account.service.ts:143-151` called the ledger proxy). Marker: DEFAULT-NEEDS-HUMAN (finance), same item as D-005.


---

## Part D - Resolutions of "Requests to architect" (2026-11-16)

Source: the final sections `## Requests to architect` of specs 01-05. Per-request mapping and exact edits: `06-resolutions.md`.

### D-049 Billing-owned document codes in `ReferenceType` (04 R-1, 03 R-1)
- Decision: `ledger.api.ReferenceType` gains `FUND_VOUCHER("FNVOU-", 3)`, `CREDIT_INVOICE_ID("CRINV-", 3)`, `METER_READING_AND_BALANCE_MIGRATOR("MI_BAL-", 3)` (19 members). Billing allocates them with `ReferenceSequenceApi`; billing creates no sequence table and customers exposes no allocator. The three v1 counters move from `connection_common_id_store` to `ledger.reference_sequence` in the migration; the three types are removed from the `common_id_store` check directly in `schema/customers/V1` (nothing is released yet, so no new migration).
- Evidence: v1 `connection-service/src/common/constants/connection-service-id-type.ts:16-17` (types), `:22-23`, `:38-41` (prefixes `FNVOU-`, `MI_BAL-`, `CRINV-`), `:48-58` (digits `'000'` default); `MI_BAL-` is already searched by `ledger.repo.ts:45-72`. `ReferenceType.format` never truncates, fixing the v1 `slice(-3)` collision (report s5 #4).
- Rejected: billing-owned sequence table (second writer on the same logical counter during cutover, V-026); allocator contract in customers (customers would own a billing document).
- Marker: CONFIRMED-BY-EVIDENCE.

### D-050 Fund category lookup (04 R-2)
`customers.api.PartyQuery` gains `FundCategoryView(UUID id, String fundCode, String name)`, `fundCategory(orgId, id)` and `fundCategories(orgId, Collection<UUID>)`. Evidence: the fund voucher uses `fundCategory.fundCode` and its name (04 s7B P21); `FundCreated` already carries the same pair. Marker: CONFIRMED-BY-EVIDENCE.

### D-051 Cash accounts: list method and path owner (04 R-3, 01 request 3)
- Decision: `identity.api.CashAccountQuery.list(UUID orgId)` added. v1 serves list, create, get, update and delete at ONE controller path with an optional `withBalance` flag that adds `accountBalance` (`org-service/src/current-asset-account-service/current-asset-account.controller.ts:21,35-39`; `current-asset-account.service.ts:136-155`). v2 keeps one path: `GET /v1/orgs/{orgId}/cash-accounts` (the collection, both variants) is owned by BILLING (facade: `CashAccountQuery.list` + `BalanceQuery.balances(orgId, GENERAL, codes, Stream.NORMAL, today)`; field `accountBalance` as money string, absent without `withBalance`). Identity owns every other verb of the same base path (`POST`, `GET /{id}`, `PATCH /{id}`, `DELETE /{id}`) and does NOT map `GET` on the collection. Permission `CASH_ACCOUNT_READ`.
- Rejected: two different paths (front-end change); identity calling ledger (illegal edge).
- Marker: CONFIRMED-BY-EVIDENCE.

### D-052 `GrnLine` product code and total cost (04 R-4)
`GrnSummaryApi.GrnLine` gains `productCode` (after `productId`) and `Money totalCost` (after `unitCost`; equals `stock.totalCost`, used by v1 budget supplier-voucher lines). Marker: CONFIRMED-BY-EVIDENCE (04 R-4 quotes the v1 budget use; the implementer re-checks `ledger-service/src/budget`).

### D-053 Unbounded v1 lists (04 R-5)
Registered Deviations: DEV-A09 `POST /agent/report/receipt` response cap 20,000 rows (more => 400 `VALIDATION_ERROR` asking for a narrower range); DEV-A10 request arrays of the mobile reading batch and the balance migrator capped at 200 items per call (more => 400 `VALIDATION_ERROR`; the client splits); DEV-A11 master-data lists (cash accounts, expense categories, income accounts) at most 1,000 rows. Marker: DEFAULT-NEEDS-HUMAN (ops/front-end: confirm real v1 batch sizes before enforcement; raise the numbers rather than remove the bound).

### D-054 Batch outstanding query (04 R-6)
`BalanceQuery.outstandingLegacyCompatBatch(UUID orgId, Collection<String> accountCodes)` returns `Map<String, OutstandingPoint>` in ONE statement (<= 2,000 codes; codes without lines absent), same semantics as `outstandingLegacyCompat` (v1 `ledger.repo.ts:192-201`). The name differs from 04's proposal to avoid an overload ambiguity. Marker: CONFIRMED-BY-EVIDENCE.

### D-055 Reading reversal period and remarks (04 R-7, A-BIL-13)
- Decision: `ReverseCommand` is NOT extended. v1 does not reverse readings by reference: it builds explicit pairs from the CLOSED BILL's fields with `isReverse=true`, reference `REV/<referenceID>`, `financialYear/Period = closedBill.operationYear/Month` and remarks `Meter Reading Reverse / Consumption charges` and `... / Fixed Rental` (+ ` / <remark>`) (`connection-service/src/meter-reading/meter-reading.service.ts:145-237`). Contract: `PostingLine` gains the component `reverse` and `asReversal()` (stored as `journal_line.is_reverse`, same balance stream, no reversal marker, no `LEDGER_ALREADY_REVERSED` check; billing guards with `BILL_NOT_LATEST`). Billing posts the two reversing pairs with `PostingApi.post`, `withPeriod(bill.operationYear, bill.operationMonth)` and `asReversal()`; zero-amount pairs are skipped by the GENERAL rule.
- Marker: CONFIRMED-BY-EVIDENCE.

### D-056 Per-line `is_connection` flag (04 A-BIL-07)
The `connection` flag is per LINE, taken from `AccountRef.connection()` of that line and stored in the new column `ledger.journal_line.is_connection`; `ledger.account` keeps the flag of the first registration only. Lending legs use `AccountRef.connectionLending(id, name)` (`connection=false`), normal legs `AccountRef.connection(id, name)`. Evidence: v1 rows carry `isConnection` per row; bill installment pairs credit the lending account with `isConnection=false` (04 R9) and the statement query switches names by the row flag (02 s2.10). Marker: CONFIRMED-BY-EVIDENCE.

### D-057 `ApprovedLine` unchanged (02 R-02-7)
The invoice adjustment created on operator-entry approval uses only `connectionId`, `creditAmount`, `debitAmount`, `orgId`, `referenceId` (`ledger-service/src/ledger/operator-ledger-entry/operator-ledger-entry.service.ts:79-100`; `invoice-adjustment/invoice-adjustment.service.ts:19-30`). No period field is needed; `ApprovedLine(accountCode, connection, debit, credit, referenceId)` is final. v1 reads each row and its partner; the event lists every line and billing handles each `connection=true` line once. Marker: CONFIRMED-BY-EVIDENCE.

### D-058 Income-category map owner (02 R-02-6)
The v1 `accountMap` (income account type -> `FixedAccountType`, second map in `libs/common/src/constants/fixed-account-type.ts`) is owned by BILLING (`billing.internal.accounts.IncomeCategoryAccountMap`, spec 04 s7D) because it joins identity's income types with ledger's `FixedAccount`. Customers (recovery) passes `creditAccountCode` and never needs it. Marker: CONFIRMED-BY-EVIDENCE.

### D-059 Platform SQL registry, `forbid_change` (01 request 1, 02 R-02-2)
Registered in `06-contracts.md` s6.3: `platform.app_restriction`, `platform.restrict_app(regclass, text)` (APPEND_ONLY, NO_DELETE, READ_ONLY), the extended `platform.grant_app` (hides `flyway_schema_history`, re-applies restrictions, treats `forbid_change`-trigger tables as APPEND_ONLY) and `platform.forbid_change()` (no arguments, any schema, SQLSTATE 42501). Evidence: implemented in `schema/platform/V1__platform_baseline.sql` and applied by `tools/validate-schema.sh` (PASS on Postgres 16). Marker: CONFIRMED-BY-EVIDENCE.

### D-060 `check-schema.sh` rules and ownership (01 requests 2 and 5, 02 R-02-1, 05 R-3)
Rule 3 scans ALL files of a module together (RLS calls may sit in a later file such as `V4__ledger_rls.sql`); rule 4 requires `grant_app` in the LAST migration of the module and no table creation after it, with schemas `migration` and `ops` exempt; `schema/rls-exceptions.txt` format `<schema>.<table>   # reason`, shared and appended by every patcher (`inventory.unit` and `notifications.processed_event` are already added). `ModuleFlywayRunner`, `ModuleCatalog`, `tools/ci/check-schema.sh` and `docker/postgres/init/01-roles.sql` are owned by spec 01 PI-02; 07 references them and never recreates them. `tools/validate-schema.sh` (lead) is wired as CI job `schema-validate`. Marker: CONFIRMED-BY-EVIDENCE.

### D-061 Fakes and test doubles (02 R-02-3, R-02-4)
The module that DEFINES a contract interface (an SPI included) ships its `Fake<Interface>` in `com.softwater.<m>.testfixtures`; the lists are in `06-contracts.md` s10. `FakeLedgerDirectory` is shipped by ledger (ledger tests cannot depend on billing); billing ships none. Marker: CONFIRMED-BY-EVIDENCE.

### D-062 `PostedEntry.empty()` (02 R-02-5)
Confirmed: `entryId = 0`, `transactionNo = 0`, empty `lineIds`, `isEmpty()`. Billing and inventory must not treat 0 as an error. Marker: CONFIRMED-BY-EVIDENCE.

### D-063 `bill_run_id` naming and v1 `billTaskId` mapping (03 R-2, R-3, A-CUS-08)
`bill_run_id uuid` on `customers.plan_installment`, `customers.connection_reconnect`, `inventory.invoice_installment` and `billing.bill` carries `MarkPostedCommand.runId` = `billing.bill_run.id`. v1 `bill_task.id` IS a uuid (`ledger-service/src/common/schema/bill-task.entity.ts:13`), so the migration keeps it as `bill_run.id` and copies v1 `billTaskId` values unchanged into every `bill_run_id`; no lookup through `bill_run.task_id`. `bill_run.task_id` (bigint notification task id from `TaskIds.next()`) is NEW in v2 (v1 task ids exist only in `org_notification`, `org-notification.entity.ts:21`); migrated runs get unique `TaskIds.next()` values. The SQL comment "v1 BillTask id" in `schema/billing/V1` and assumption A-CUS-08 are wrong and are corrected. 07 also drops `valid_from` for tariffs and `current_posted_installment`. Marker: CONFIRMED-BY-EVIDENCE.

### D-064 Async creation responses
`POST /loans|/funds|/recoveries` (customers) and `POST /invoices` (inventory) answer `202 {taskId}` with a long from `TaskIds.next()` (v1 producers: `loan-producer.service.ts:42`, `fund-producer.service.ts:37`, `recovery-producer.service.ts:39`, `invoice-producer.service.ts:37`); `POST /bill-runs` answers `202 {runId, taskId}`. Each job publishes `BackgroundTaskStatusChanged` and registers a `TaskRetryHandler`. Marker: CONFIRMED-BY-EVIDENCE.

### D-065 Connection contact details (05 R-5)
`customers.api.ConnectionContact(connectionId, customerName, contactNumber, mobileNumber1, mobileNumber2, fixedLineNumber)` and `ConnectionQuery.contactDetails(orgId, Collection<String>)` (<= 2,000 ids) replace the three-call chain. `contactNumber` = the customer user's `mobileNumber1` (v1 complaint contact details, per 05 R-5). Marker: DEFAULT-NEEDS-HUMAN (product: confirm which number is the contact number).

### D-066 `runAsPlatform` allow-list and platform-scope jobs (05 R-2)
See `06-contracts.md` s8a. Added call sites: `inventory.internal.stock.StockReconciliationJob`, `notifications.internal.delivery.DeliveryDispatcher`, `notifications.internal.delivery.DeliveryRetentionJob` and `platform.internal.flyway.ModuleFlywayRunner`. Jobs enumerate organisations from their OWN tables under platform scope and re-enter `runAs(orgId)` for every write; no organisation-list contract is added. DEV-B01 is updated. Marker: CONFIRMED-BY-EVIDENCE.

### D-067 Fakes list
The concrete lists are in `06-contracts.md` s10; the rule is D-061. Marker: CONFIRMED-BY-EVIDENCE.

### D-068 `PartyAccountChanged` name rules (03 R-4)
Confirmed as specified in 03 (A-CUS-10): connection account name = `formatMemberName(customer)`; RENAMED on customer rename or connection transfer; agent kinds `AGENT_LIABILITY` (code `agentCode`) and `AGENT_SUBSCRIPTION` (code `agentSubscriptionCode`); supplier `account_code`; fund category `fund_code`. Billing's `PartyAccountListener` maps DEFINED to `register`, RENAMED to `rename`, DEACTIVATED to `deactivate`; `AccountRegistryApi.rename` changes `ledger.account.name` only (journal line name snapshots are immutable history, as in v1 where `accountName` is stored per row). Marker: CONFIRMED-BY-EVIDENCE.

### D-069 Complaint category ids are integers (05 R-1, 01 request 4)
- Decision: `identity.complaint_category.id` stays `integer` (no UUID, no `legacy_id`); `GET /v1/complaint-all` keeps integer ids; no mapping rule in the inventory migration. Contract changed: `ComplaintMetadataQuery.supportiveData(UUID, Collection<Integer> categoryIds, Collection<UUID> solutionIds, Collection<UUID> workOrderActionIds)`, `SupportiveData.categoryNames` is `Map<Integer,String>`, and `Complaint{Created,WorkOrderCreated,Resolved,Closed}.categoryId` is `int`. Solution and work-order ids remain uuid.
- Evidence: `org-meta-service/src/common/schema/complaint-category.entity.ts:6` (`increment`), `complaint-solution.entity.ts:6` and `complaint-work-order-action.entity.ts:5` (`uuid`); `inventory-service/src/common/schema/complaint.entity.ts:29-30,56-57,69-70` stores them as strings (inventory `complaint.category_id` becomes `integer`, migration casts).
- Marker: CONFIRMED-BY-EVIDENCE.

### D-070 Reconnect fees (03 R-5)
Confirmed: no `ConnectionLifecycleApi` method for reconnect fees; billing consumes and releases them with `ChargePlanPosting.markPosted(... reconnects)` and `unpostByBills`. Marker: CONFIRMED-BY-EVIDENCE.

### D-071 Notification test-id prefix (05 R-4)
`E2E-NOTIF-nn` (D-030) is final; `E2E-NOT-nn` is not used. Marker: CONFIRMED-BY-EVIDENCE.


---

## Part E - Spec 07 requests (2026-11-17)

### D-072 Receipt `posted_at`, `rescheduled_at`, `reposted_at` are dropped (07 R-07-1)
- Decision: `billing.connection_receipt` does NOT get the three columns. They stay in `schema/mapping/not-migrated.csv` with the rule "must be NULL in every v1 row; `migrate verify` rule R-RCPT-NULLDATES fails (ERROR anomaly `RECEIPT_DATE_NOT_NULL`) if any row has a value, and then the architect re-opens this decision". Receipt posting time is `created_at`; the POSTED transition is recorded by the status and by the ledger entry. GM-S16 and E15 keep not asserting them (A-MIG-15 closes).
- Evidence: the columns exist only in the entity (`ledger-service/src/common/schema/connection-receipt.entity.ts:81-88`, plain nullable timestamps); a grep of `ledger-service/src` outside entities finds no read or write of `postedAt`, `rescheduledAt` or `repostedAt` (the installment base entity has the same names, `libs/common/src/schema/super-installment.entity.ts:49-55`, but receipts are not installments).
- Rejected: adding columns nobody sets (dead schema).
- Marker: CONFIRMED-BY-EVIDENCE.

### D-073 Mapping artefacts are CSV, validated by `tools/validate-mapping.sh` (07 R-07-2)
Replaces `tools/migrate/mapping/<module>.yml`, `tools/migrate/gen-mapping` and `MappingCoversSchemaTest` (D-029 text) by: `schema/mapping/{v1-to-v2,not-migrated,v1-entities,generated-columns}.csv`, the script `tools/validate-mapping.sh` and the integration test `MappingCoversSchemaIT`. CI job `mapping-validate` (runs the script, needs Postgres 16 like `schema-validate`) is added to the D-039 list: `contracts-javac`, `schema-check`, `schema-validate`, `mapping-validate`. Rule 8 of `06-contracts.md` s6.5 now reads: every v1 entity/column listed in `v1-entities.csv` is either mapped in `v1-to-v2.csv` to an existing `schema/` table and column, or listed in `not-migrated.csv` with a reason, and every NOT NULL column without default of a migrated v2 table is mapped or listed in `generated-columns.csv`. Module specs supply rows for their own tables only (01 PI-17, 02 LG-12, 03 CUST-15, 05 INV-9/C5 are retargeted). Marker: CONFIRMED-BY-EVIDENCE.

### D-074 Reload mode is an approved deviation (07 R-07-3)
- Decision: registered as DEV-B14: `migrate run --mode reload` may disable the three ledger immutability triggers (`journal_entry`, `journal_line`, `ledger_transaction` guards) inside ONE transaction of the migration tool, because `softwater_owner` is not a superuser and the app role has no such right. Guards (all mandatory): (1) only for organisations whose `migration.org_state.state = 'NOT_CUTOVER'`; (2) only on a connection of the migration tool, never from `app`; (3) the transaction deletes that organisation's ledger rows, reloads them, re-enables the triggers and runs `migrate verify` before commit, otherwise rolls back; (4) an audit row in `platform.audit_log` and `migration.anomaly` (`LEDGER_RELOAD`) is written; (5) ArchUnit forbids `alter table ... disable trigger` outside `tools/migrate`; (6) refused when the organisation has any `SHADOW`, `CUTOVER` or `ROLLED_BACK` state. Alternative 3.8(b) (restore the snapshot) remains the procedure for any organisation not in `NOT_CUTOVER`.
- Marker: DEFAULT-NEEDS-HUMAN (tech lead + finance: accepts that migrated ledger rows of not-yet-cutover tenants are rewritable by the migration tool).

### D-075 Ownership of shadow/cutover (07 R-07-4)
Confirmed: `08-delivery-plan.md` owns shadow sync, the shadow bill run, the write filter, backsync and tasks TM-15 and following (tier 2). Section 5 of 07 stays as the contract 08 must satisfy (go/no-go checklist, success criteria); changing it needs a decision entry. Marker: DEFAULT-NEEDS-HUMAN (tech lead; same as D-046/D-038).

### D-076 New repository artefacts
`tools/validate-schema.sh` (applies all `schema/` files to Postgres 16; job `schema-validate`), `tools/validate-mapping.sh` (job `mapping-validate`), `tools/lint-briefs.js` (lints task briefs against `specs/09-task-brief-template.md`; job `brief-lint`), `specs/09-task-brief-template.md` (mandatory format of every implementer task brief), `jira/` (one file per task under `jira/tasks/`, each conforming to the template). The DoD gains: the module's task briefs exist in `jira/tasks/` and pass `brief-lint`. Marker: CONFIRMED-BY-EVIDENCE (files exist on disk).


---

## Part G - Round-2 verification resolutions (2026-11-16)

Sources: `99-verification-report-2a.md` (R2A-nnn) and `99-verification-report-2b.md` (R2B-nnn). Per-spec follow-up edits: `06-resolutions.md` Part G. Marker rule as before: CONFIRMED-BY-EVIDENCE (v1 file:line or an executed check) or DEFAULT-NEEDS-HUMAN (owner named).

### D-077 `schema-check` rule 4 is the table-creating rule (R2A-004)
- Decision: rule 4 of `06-contracts.md` s6.5 now reads: every migration file that contains `create table <S>.<t>` also contains `call platform.grant_app('<S>')` on a line after the last `create table <S>.` of that file, for every schema `<S>` the file creates tables in; migrations without `create table` (RLS-only, guards, seed) need no `grant_app`; schemas `migration` and `ops` are exempt. `tools/ci/check-schema.sh` (PI-02) implements it. `tools/validate-schema.sh` needs no change: it checks forced RLS, `org_id uuid not null` and no missing `org_id`, none of which conflicts, and it does not test `grant_app`.
- Evidence: a script over the 24 committed files (`schema/*/V*.sql`) reports 0 violations of the new rule; the verbatim old rule (last migration of each module) fails for ledger V4, inventory V3, billing V3, notifications V2 and platform V4 (2a R2A-004). 00 s6 already stated the weaker rule.
- Marker: CONFIRMED-BY-EVIDENCE.

### D-078 Ledger-reading v1 routes without an owner now belong to billing (R2A-001)
- Decision: billing owns the seven read-only behaviours below, as a facade in package `billing.report` (04 s8A, task BILL-31, DEV-B16). Customers cannot own them (`customers` may not depend on `ledger`, 00 s4); ledger cannot (it holds no connection data). Billing uses only: `ConnectionQuery.pageReport|getDetails|displayNames|exists|documentCounts`, `ReadingQuery.latestValuesAsOf`, `GeographyQuery.postOffices|areas|states|streets`, `BalanceQuery.balances|balancesIncludingLegacy|connectionBalance|outstandingLegacyCompat`, `InvoiceBillingApi.invoiceCount`, and billing's own `bill`, `bill_run`, `connection_receipt` tables. Contract additions (all in `contracts/`, javac clean, 169 files): `ConnectionQuery.pageReport` + `ConnectionReportFilter` + `ConnectionReportRow`, `ConnectionQuery.documentCounts` + `ConnectionDocCounts`, `ReadingQuery.latestValuesAsOf`, `BalanceQuery.balancesIncludingLegacy` + `BalanceWithLegacy`, `InvoiceBillingApi.invoiceCount`; `BalanceQuery.latestBalances` bound lowered from 5,000 to 2,000 keys (R2A-012: a bill-run chunk has 200 connections, 400 keys, so DEV-A12 is not needed for it).
- Table (all paths under `/v1/orgs/{orgId}`; permission default per A-PRM-01 because v1 had empty `@RequirePermissions()` or none):

| # | v1 source | v2 endpoint | Permission | Behaviour fixed here |
|---|---|---|---|---|
| 1 | `connection-service/src/connection/connection-report/connection-report.controller.ts:73-82`, service `connection-report.service.ts:195-331` | `POST /connection-report/connection-directory` (read-only POST) | `CONNECTION_READ` | Body `ConnectionDirectoryForm`. `redBillIssued` 1..3: billing computes the connection ids from its own bills as v1 `ledger-service/src/bill/bill-get.service.ts:78-120` (runs ordered by operation year/month desc, the last `redBillIssued` distinct months, red bills with `is_old = false`, count >= redBillIssued); an empty id list answers `[]` (v1 `:196-206`). Rows from `ConnectionQuery.pageReport` (keyset pages of 2,000, at most 20,000 rows in total, else 400 `VALIDATION_ERROR`, DEV-A12), `address` field via `GeographyQuery`. When `sortBy=accountBalance`, `greaterThanAccountBalance` is truthy or `fields` has `accountBalance`: the result is restricted to connections that have a ledger line (`BalanceQuery.balances(orgId, GENERAL, codes, Stream.NORMAL, today)`, absent codes dropped, v1 `:262-312`), sorted ascending by balance, filtered by balance >= `greaterThanAccountBalance`, then re-sorted by premises/account number when asked. |
| 2 | `connection-report.controller.ts:84-93`, service `:44-139` (isLending=false, withOld=true) | `POST /connection-report/connection-balance` (read-only POST) | `CONNECTION_READ` | `pageReport` + `ReadingQuery.latestValuesAsOf(asOf=body.date)` only when `fields` has `latestMeterReading` (default 0) + `BalanceQuery.balancesIncludingLegacy(orgId, codes, body.date)` only when `sortBy=accountBalance` or `fields` has `accountBalance` (missing = 0; `isOld` = legacy flag). Order: DB order by account number or premises number; `accountBalance` sorts descending (v1 `b - a`). Response `ConnectionBalanceModel{id, accountNumber, premisesNumber, latestMeterReading, accountBalance, isOld, customerName}`. |
| 3 | `connection-report.controller.ts:95-105` (isLending=true, withOld=false) | `POST /connection-report/connection-lending-balance` (read-only POST) | `CONNECTION_READ` | Same as 2 with `BalanceQuery.balances(orgId, GENERAL, codes, Stream.LENDING, body.date)`; rows whose balance is 0 are removed (v1 `:131-136`). |
| 4 | `ledger-service/src/bill/bill-report/bill-report.controller.ts:28-44`, service `bill-report.service.ts:73-140` | `POST /bill-report/utility-bill?page&pageSize` (read-only POST) | `BILL_READ` | Own `billing.bill` filtered by `operation_year`, `operation_month` (when given), `status in billStatus`, `is_old = false`, `run_id in billTaskId` (the v1 `billTaskId` list is `bill_run.id`, D-063), `is_red_bill` only when exactly one of `red`/`normal` is requested, and `connection_id in` the ids from `ConnectionQuery.pageReport` for the four geography/tariff filters (at most 20,000 ids, DEV-A12). Sort `consumption` / `premises_number` / `connection_id` ascending. Response `{count, data[]}` with `customerName` (`displayNames`), `billCode, status, readDate (current_reading_at), connectionId, type red|normal, consumption, consumptionCharge, fixedRental, totalMonthlyBill, totalPenalty, totalLending, total` as strings with 2 decimals; v1 additionally spread every column of the bill entity into the row (`Object.assign(billR, e)`): v2 returns only the listed fields (INTENTIONAL, D-BIL-12). |
| 5 | `connection.controller.ts:125-143`, service `connection.service.ts:896-910` | `GET /connections/{id}/balances` | `CONNECTION_READ` | `{normalBalance, lendingBalance}` from `BalanceQuery.connectionBalance`; 404 `NOT_FOUND` when `ConnectionQuery.exists` is false. `GET /connections/{id}` (customers) ignores `withLendingAndNormalBalance` (DEV-B18). |
| 6 | `connection.controller.ts:145-149`, service `connection.service.ts:~940-990`, proxy `connection-service/src/proxy/impl/ledger-service.proxy.impl.ts:70-76`, `ledger.service.ts:673-679` | `GET /connections/agent/{id}` | `CONNECTION_READ` (seeded to role AGENT, D-040) | Connection and customer through `ConnectionQuery.getDetails`, addresses through `GeographyQuery`, `runningBalance` = `BalanceQuery.outstandingLegacyCompat(orgId, id)` balance (omitted when the connection has no ledger line, as v1 `latestLedgerRecord.balance` of an empty model); 404 when the connection does not exist. |
| 7 | `connection.controller.ts:219-225`, service `connection.service.ts:141-167` | `GET /connections/{id}/transaction-doc-count` | `CONNECTION_READ` | Seven plain counts, no status filter: `ConnectionQuery.documentCounts` (loan, fund, recovery, concession, newConnections = 1 if a connection payment exists) + `InvoiceBillingApi.invoiceCount` + billing's own count of `connection_receipt` rows of the connection; 404 `NOT_FOUND` for an unknown id (v1 raised a TypeError at `:157`). The path segment is the v1 name `transaction-doc-count` (03 had `doc-counts`; 03 s7 row is deleted there and points here). |

- Markers: ownership and behaviour CONFIRMED-BY-EVIDENCE (v1 files above). DEFAULT-NEEDS-HUMAN: (a) DEV-A12 cap 20,000 rows (product and ops: largest organisation connection count); (b) DEV-B18 move of `withLendingAndNormalBalance` to `/balances` (front-end); (c) permissions (product, A-PRM-01); (d) `contactNumber` of the directory = customer `mobileNumber1`, else `mobileNumber2`, else `mobileNumber3` (v1 `connection-report.service.ts:236-240`, kept) while complaints use `mobileNumber1` only (D-065).

### D-079 Fakes: complete list, one package, one owner per fake (R2B-001, R2B-010, R2A-013, R2B-015)
- Decision: the list in `06-contracts.md` s10 is complete: 42 fakes (`specs/fakes.csv`, generated by `node specs/task-dag.js`). ONE package rule: source set `app/src/testFixtures/java/com/softwater/<m>/testfixtures/` (Gradle `java-test-fixtures`), package `com.softwater.<m>.testfixtures`, `<m>` = the module that DEFINES the interface (SPIs included). ONE owner task per fake, delivered before its first consumer: TF-1 (platform and identity, 3.5 d, prerequisites PI-01, T0-SPIKE-A), TF-2 (ledger, 3 d), CUST-2 (customers; existing task "Test fakes", 1 d becomes 3 d), TF-4 (inventory, 1 d). Billing and notifications have no fake. Added to the earlier list: `FakeStatementQuery`, `FakePeriodApi`, `FakeChartOfAccountQuery`, `FakeProfitAndLossQuery`, `FakePrincipalLoader`, `FakeOrgResolver`, `FakePrincipalEnricher`, `FakeTaskRetryHandler`, `FakeExternalEventSink`, `FakeGeographyReferenceGuard`. Clock: ONE name, `MutableBusinessClock` (implements `BusinessClock`, adds `set(Instant)`, `advance(Duration)`, `asClock()`); `MutableClock` is retired. D-061 is amended: "the defining module ships its fake" now means "the owner task named in the table ships it"; the owning module's later real implementation task keeps the fake in sync (C-10: a contract change updates its fake in the same pull request, enforced by `FakeConformanceTest`). Rule P2: a card that names a fake lists the owner task in its prerequisites; Rule P3: fakes before first consumer.
- Evidence: 2b R2B-001 counted 30 of 114 cards NOT READY, 17 solely because of missing fakes; `grep Fake` over spec 01 finds only three; 2a R2A-013 lists the missing names.
- Marker: CONFIRMED-BY-EVIDENCE.

### D-080 T0-SPIKE is split into five spike tasks (R2B-004)
- Decision: T0-SPIKE-A (boot, Jackson 3, Security 7, OpenAPI, test-stack compatibility; 1.5 d; S0-1, S0-2, S0-6, S0-11, S0-12, S0-13), -B (Modulith and events; 1 d; S0-4, S0-5, S0-8), -C (Batch 6, retry, Testcontainers 2; 1.5 d; S0-9, S0-10, S0-14, S0-15), -D (Hibernate 7, JDBC, Flyway, `ddl-auto=validate`; 1.5 d; S0-3, S0-7, S0-16, S0-17, S0-18), -E (observability, datasource-proxy, pitest and test-retry plugins; 1 d; S0-19, S0-20, S0-21). Total 6.5 d (was 2 d), critical latency 3 d (A then the longest of B-E). Each criterion is mechanical (named test class or command, `Boot4SpikeReportTest`). The claims 2b listed as ungated now have criteria: Hibernate `AttributeConverter<Money>` and `ddl-auto=validate` (S0-16), observability property names (S0-19), `JobOperator.stop`/restart and `JobLauncherTestUtils` (S0-14), datasource-proxy (S0-20), REST Assured/WireMock/jqwik/ArchUnit compatibility (S0-13), Gradle plugin versions (S0-21), JPA properties (S0-18). 07 s1.3 and s1.5 snippets (including `new PostgreSQLContainer<>("postgres:16")`) are PROVISIONAL.
- Marker: DEFAULT-NEEDS-HUMAN (tech lead: accepts +4.5 d of effort for a safer gate).

### D-081 Ledger and billing data access is JdbcClient with plain SQL (R2B-005)
- Decision: `JdbcClient` / `NamedParameterJdbcTemplate`, SQL as text blocks in repository classes, `batchUpdate` for multi-row inserts, no jOOQ, no code generation, no Spring Data JDBC. JPA stays allowed for identity, customers, inventory, notifications; a repository class never mixes JPA and JDBC. 01 s4.1 capability table gains the row "JDBC: `spring-boot-starter-jdbc` (JdbcClient)", verified by S0-17. Rejected: jOOQ (adds a code-generation step against a live database to the build and a dependency that no gate of 01 s4.1 covers), Spring Data JDBC (its aggregate model does not fit multi-row append-only postings).
- Marker: DEFAULT-NEEDS-HUMAN (tech lead; open question N1 of 2b).

### D-082 One idempotency rule (R2A-014)
- Decision: text in 00 s5. Every handler mapped with POST, PUT, PATCH or DELETE has `@Idempotent(required = true)` except read-only POSTs listed in `app/src/test/resources/readonly-posts.txt` and (round 4, R3-006) the `@PublicEndpoint` authentication handlers `POST /v1/auth/login*`, which write an audit row; GET never; `IdempotencyCoverageTest` (PI-07) and `ReadOnlyPostNoWriteIT` enforce it. 01 s5, 03 s7 note and 06 s7a only refer to it. The `Idempotent` javadoc in `contracts/` states the same rule.
- Evidence: v1 has no idempotency mechanism (`grep -rli idempoten softwater-backend/src` has no hit), so no v1 behaviour contradicts the rule; the 00 wording "creates, posts, ... " was narrower than 01/03/06 s7a and would have left plain PATCH/PUT edits unkeyed.
- Marker: DEFAULT-NEEDS-HUMAN (front-end must send `Idempotency-Key` on every non-read call; A-GLB-02 unchanged).

### D-083 Acceptance items are commands, named tests, or listed human gates (R2B-009)
- Decision: 00 s8a. Exact rewrites of LG-14, PI-16, BILL-29, TM-05, TM-13, LG-10, CUST-16 and the human-gates table HG-1..HG-7 are in `06-resolutions.md` Part G.3. `check-perf-baseline.sh <suite>` (owner TM-01) fails when a measured p95 exceeds 120 % of the stored baseline; `SpecCoverageTest` additionally fails when a test method carrying a spec id contains no assertion call.
- Marker: CONFIRMED-BY-EVIDENCE (each rewritten item was shown unfalsifiable or non-mechanical by 2b section 2.3); human gates DEFAULT-NEEDS-HUMAN with the approver roles named in the table.

### D-084 Behavioural deviation ids are checked against the diff-decision log (R2A-006, R2A-007)
- Decision: namespaces `D-L<n>` (02), `D-CUST-<nn>` (03), `D-BIL-<nn>` (04: its `D2..D9` become `D-BIL-02..D-BIL-09`), `D-INV-<nn>`, `D-NOT-<nn>` (05), `D-TM-<n>` (07 `D1..D6`), and since round 4 `D-PI-<nn>` (01: its local `D1..D13` become `D-PI-01..D-PI-13`, R3-008; `D-PI-09` is a withdrawn gap). Each id has an entry in the new section `registry:` of `golden-master/decisions/diff-decisions.yml` (`{specId, kind: intentional|quirk-kept|not-observable, decisions: [GM-D-nnnn...], rationale}`; the registry is exempt from the stale-decision rule 5 of 07 s2.8); `node tools/check-diff-decisions.js` (owner TM-09, run by `ci`; the script already exists in 07 s2.8) additionally exits 1 for a spec id of specs 01-05 and 07 without registry entry, a registry entry without spec id, or an observable `intentional` entry without decisions. 03's local `DEV-1,2,3,5,6` become DEV-B15 (DEV-1), DEV-B16 (DEV-2), DEV-B04 (DEV-3), DEV-B06 (DEV-5), DEV-B17 (DEV-6); a spec may not invent `DEV-n` ids. `D-CUST-09` is a withdrawn id (listed as such).
- Marker: CONFIRMED-BY-EVIDENCE (ids found by grep in 2a).

### D-085 Alias namespaces, task-id references and stale numbers (R2A-009, R2A-010, R2A-011, R2A-012)
- Decision: 07 task aliases `T1..T15` become `TMX-1..TMX-15` (or are dropped); 01 old ids `T1..T17` are kept only in the column "Old id" and never referenced elsewhere; 05 B3 event ids `E1..E7` become `EV-1..EV-7`; references to `X1..X16` as tasks are replaced by `TM-nn` (`X2` -> `TM-01`, "tools/migrate skeleton" -> `TM-06A`); 06 header says 169 files; the register range is `DEV-A01..A12`, `DEV-B01..B18`; `BalanceQuery.latestBalances` is bounded at 2,000 keys (contracts fixed), no DEV needed.
- Marker: CONFIRMED-BY-EVIDENCE.

### D-086 Where the read-only v1 repository is (R2B-018)
- Decision: implementers read v1 at `$V1_REPO` (environment variable); default `../softwater-backend` relative to the v2 repository root (sibling folder); v1 file citations in specs are relative to `$V1_REPO/src`. Every brief's `Read first` lists `$V1_REPO/src/<cited file>` for each cited v1 file. A-OPS-04. Text for 09 s2 item 2 is in Part G.5.
- Marker: DEFAULT-NEEDS-HUMAN (tech lead; question N2 of 2b).

### D-087 A second reversal of a connection receipt or agent deposit receipt is rejected (R2B-007)
- Decision: INTENTIONAL difference `D-BIL-10`: reversing a receipt whose `transaction_status` is already `REVERSED` answers 400 `REVERSED_ALREADY` (existing v1 code, also used by v1 vouchers); same for agent deposit receipts. Flag `softwater.billing.receipt.allow-repeat-reversal` (default false); with true the v1 behaviour is reproduced.
- Evidence (checked in v1): the guard is commented out at `ledger-service/src/connection-receipt/connection-receipt.service.ts:476-478` and at `agent-deposit-receipt/agent-deposit-receipt.service.ts:231-232`; a repeat runs the agent-commission reversal pair again (`:489-531`, agent book, `REV/<receiptCode>`), skips the ledger reversal only through the `reversedAt` guard (`:534`), overwrites `reverseRemark/reversedBy/reversedAt` (`:545-547`), and creates no second adjustment because `(receipt.status = PostedStatus.SCHEDULE)` at `:562` is an assignment that already turned the status into CANCELED. 2b's wording "second `bill_adjustment`" is therefore too strong; the corrected description is the one above. Spec 04 row P4 ("already reversed => REVERSED_ALREADY as v1") is rewritten accordingly.
- Marker: DEFAULT-NEEDS-HUMAN (finance).

### D-088 Fund voucher errors propagate as in v1; concession approve keeps the swallow quirk (R2B-011)
- Decision: (a) `POST /fund-vouchers`: any error propagates to the caller (no swallowing); success returns an empty body (v1 returned `undefined`). No difference from v1, so no diff-decision entry and A-BIL-17 / "D9 fund voucher part" are withdrawn. Evidence: `connection-service/src/fund-category/fund-voucher/fund-voucher.service.ts:40` is `return this.connection.transaction(...)` inside `try` without `await`, so a rejected promise bypasses the `catch` at `:110-112`. (b) `POST /concessions/{id}/approve`: QUIRK-KEPT `D-CUST-14`: any exception inside the approve transaction rolls the transaction back (status stays unchanged and the SYNC posting is undone), is logged at ERROR with metric `concession_approve_swallowed_total`, and the caller receives 200 with an empty body. Flag `softwater.customers.concession.approve-swallows-errors` (default true). Evidence: `connection-service/src/concession/concession.service.ts:56-58` awaits the transaction and `:192-194` catches without rethrow. The `ALREADY_APPROVED` check of D-090 runs before the swallowing region and propagates.
- Marker: (a) CONFIRMED-BY-EVIDENCE; (b) DEFAULT-NEEDS-HUMAN (finance).

### D-089 Cash transfer from an account without ledger lines answers 400 (R2B-012)
- Decision: INTENTIONAL difference `D-BIL-11`: when the source cash account has no ledger line, v2 treats the balance as 0 and, for any amount > 0, answers 400 `NOT_ENOUGH_CASH_TO_TRANSFER`. v1 read `latest.balance` of an undefined row and failed with a TypeError (500 `UNEXPECTED_ERROR`). Evidence: `ledger-service/src/cash-transfer/cash-transfer.service.ts:49-53` (`getTheOutStandingAmountOfAccount` result used without a null check), `:55` the only check. Spec 04 row P12 text "missing = 0" is kept for the behaviour but registered as a difference.
- Marker: DEFAULT-NEEDS-HUMAN (finance).

### D-090 Concession re-approval is rejected (R2B-013)
- Decision: INTENTIONAL difference `D-CUST-13`: a concession whose status is already APPROVED answers 400 `ALREADY_APPROVED` for both approve and reject requests; REJECTED and PENDING concessions may be approved (the operator-entry rule, `ledger-service/src/ledger/operator-ledger-entry/operator-ledger-entry.service.ts:48-100`). `ALREADY_APPROVED` is now raised by ledger and customers (06 s7 row 30). Evidence: `concession.service.ts:66-69` assigns the status and saves with no state check, then posts the ledger again for APPROVED, and a reject after approve leaves the postings (`:69` returns for non-APPROVED). Complaint state resolution (v1 plain `Error` at `complaint.service.ts:182`, 500) stays 422 `COMPLAINT_STATE_UNDETERMINED` (R-INV-31, already documented).
- Marker: DEFAULT-NEEDS-HUMAN (finance).

### D-091 `specs/task-dag.csv` is the single input of the delivery planner (R2B-003)
- Decision: `node specs/task-dag.js` regenerates `specs/task-dag.csv` (`task_id,spec,estimate_days,prerequisites,earliest_finish_day`) and `specs/fakes.csv` from `specs/task-dag.base.csv` (declared prerequisites of the 114 cards) plus the rules in the script: spike split, fake owners, the 44 undeclared prerequisites of 2b, LG-1/BILL-01/INV-1/NOT-1 relaxed to PI-02 (CUST-1 to PI-02, PI-04), splits BILL-27A/B, TM-06A/B, TM-11A/B, new BILL-30 and BILL-31. Result: 126 tasks (127 after the round-4 split of CUST-10 into CUST-10A/10B, R3-011), 338 ideal days, critical path 46 working days (T0-SPIKE-A -> ... -> TM-11B), against 35 declared and 59 with the undeclared edges before this decision. `lint-briefs` must check each brief's `depends_on` equals the CSV prerequisites. Spec task tables are updated by the patchers to match; on conflict the CSV wins.
- Marker: CONFIRMED-BY-EVIDENCE (script output).

### D-092 External inputs have owner roles and gate their tasks to tier 2 (R2B-008)
- Decision: the following inputs have no provider today. Until the owner role confirms by committing `docs/inputs/EXT-n.md` (what, where, date), the dependent tasks are tier 2 and their cards say so in the first line of `Preconditions`. EXT-1 anonymised v1 MySQL snapshot (owner role ops; tasks TM-03, TM-04, TM-05, TM-09, LG-13, CUST-15, BILL-28, INV-9 golden-master part, PI-17); EXT-2 runnable v1 sandbox with libfaketime (ops; TM-04); EXT-3 recorded v1 HTTP traffic (ops; TM-10); EXT-4 v1 performance baseline on dataset M (ops; TM-12); EXT-5 staging environment (ops; TM-14); EXT-6 finance sign-off of golden-master scenarios (finance lead; TM-05, human gate HG-4). A-EXT-01..06 in `06-contracts.md` s11.
- Marker: DEFAULT-NEEDS-HUMAN (ops lead and finance lead).

### D-093 Customer users get `Role.USER` and no role assignment (R2A-005) — SUPERSEDED by spec 11
- Decision: `UserApi.create(new CreateUser(orgId, Role.USER, ..., roleId = null, isReader = false, sendInvite = false, origin = null))` for customers; they hold no `user_role`, hence no permission (v1 `auth-user-service/src/customer` code sets no role; `Role` has only USER, ADMIN, AGENT, OBSERVER, `role.const.ts:6-11`). Marker: ASSUMED-DEFAULT (A-CUS-13, owner product).

### D-094 Registrations of this part
`DEV-A12`, `DEV-B15..B18` (00 s9); ids `D-BIL-10`, `D-BIL-11`, `D-BIL-12`, `D-CUST-13`, `D-CUST-14`; assumptions A-EXT-01..06, A-OPS-04 (06 s11); error code table row 30 now lists ledger and customers. Contract changes of this part: `BalanceQuery.balancesIncludingLegacy`, `BalanceWithLegacy`, `latestBalances` bound 2,000; `ConnectionQuery.pageReport|documentCounts`; `ConnectionReportFilter`, `ConnectionReportRow`, `ConnectionDocCounts`; `ReadingQuery.latestValuesAsOf`; `InvoiceBillingApi.invoiceCount`; `Idempotent` javadoc. Marker: CONFIRMED-BY-EVIDENCE (`bash contracts/compile.sh`: javac OK, 169 files; `-Werror` clean).

### D-095 Architecture deviations in the ledger registry stay as `not-observable` (R-02-8, R3-008)
- Decision: `D-L1` and `D-L10..D-L12` (ledger behaviour moved to another module or changed only below the HTTP surface; each also cites its `DEV-B` id) keep their registry entries with `kind: not-observable`; they are not exempted from the registry, so rule 7 of 07 s2.8 still finds every id. If a gm-diff report later shows one of them, TM-09 changes the kind to `intentional`, sets `observable: true` and lists the GM-D ids (D-097).
- Marker: CONFIRMED-BY-EVIDENCE (`node tools/check-diff-decisions.js` PASS with these entries; the kinds are accepted by the checker, `tools/check-diff-decisions.js` kind set).

### D-096 Empty `decisions` lists are valid until a difference is observed (R-02-9, R3-008)
- Decision: a registry entry may carry `decisions: []` while `observable: false`. Rule 9 of 07 s2.8 fails only an `intentional` entry with `observable: true` and no GM-D id, so LG-13, CUST-15, BILL-28, INV-9 and TM-09 add the GM-D ids when the first gm-diff report shows the difference; no GM-D id is invented before TM-09.
- Marker: CONFIRMED-BY-EVIDENCE (rule 9 in `tools/check-diff-decisions.js`: the check runs only when `kind === intentional && observable === true`).

### D-097 Registry kinds, the `observable: false` default, and external inputs in the DAG (lead requests, round 4)
- Decision: (1) the registry kinds are exactly `intentional | quirk-kept | not-observable | withdrawn` (`withdrawn` only for numbering gaps and retracted ids, which need no spec occurrence, rule 8); (2) every new registry entry, in any namespace including `D-PI-nn`, is created with `observable: false` and `decisions: []`; only TM-09 (or the golden-master task of the owning spec) sets `observable: true`, and then lists the GM-D ids (D-096). 07 s2.8 states the same. (3) External inputs EXT-1..EXT-6 (D-092) are not tasks: they never appear in `specs/task-dag.csv`; the dependent cards keep their `Preconditions` note and are tier 2 until `docs/inputs/EXT-n.md` exists.
- Marker: CONFIRMED-BY-EVIDENCE (checker kind set and seed header of `golden-master/decisions/diff-decisions.yml`); (3) DEFAULT-NEEDS-HUMAN for the EXT dates (ops lead, finance lead, D-092).

### D-098 Brief-gap and v1-coverage resolutions (lead, 2026-11-17)
Found while writing the 139 Jira briefs (jira/brief-gaps.md G-01..G-31) and by the v1 route coverage audit (specs/10-v1-coverage.md). Marker: CONFIRMED-BY-EVIDENCE unless noted.
- Shared test artefacts have one owner each and every user depends on it: `QueryCountAssert` T0-SPIKE-E; `ModularityTests`/`AllowedEdgesTest` T0-SPIKE-B; `AbstractIntegrationTest`/`AbstractE2ETest` TF-1 (`AbstractPostgresIT` in spec 05 means `AbstractIntegrationTest`; PI-12 adds `FakeIdentityProvider` to it); JaCoCo gates PI-01; `SeedRoles` TM-11A; `SpecCoverageTest` PI-16; `MappingCoversSchemaIT` TM-06A; `check-perf-baseline.sh` TM-01; ArchUnit `runAsPlatformAllowList` PI-04; real `EventPublisher` PI-06; `@Idempotent` PI-07. Edges are in `specs/task-dag.js` (`artefactEdges`).
- An assertion whose artefact arrives later moves to the later task instead of adding a late edge: PI-10 OpenAPI snapshot -> PI-08; I-TEN-006/007 -> PI-16; BILL-23 `PrintParityIT` -> BILL-28 and `PrintPerformanceIT` -> BILL-29; BILL-08 `BillRunPerformanceIT` threshold -> BILL-29; BILL-06 `billing.calc` mutation gate -> BILL-29 (PIT config is TM-01's, which also defines `-Pmutation.targetClasses`); CUST-5 `TariffCalculatorBench` -> CUST-16; LG-3 P-5/P-6/T-CON-4 -> LG-4; CUST-10B "PENDING concession absent from loadScheduled" -> CUST-11; CUST-6 `with-latest-readings` -> CUST-7.
- `403 FORBIDDEN_ORG` is produced by the global `TenantAccessFilter` (PI-10) and asserted per endpoint by TM-13's authorization matrix; module tasks assert only cross-tenant 404 (RLS).
- Fake fallback beans: TF-1's test-only `FakeContractsAutoConfiguration` registers each `Fake*` of `com.softwater.*.testfixtures` for its `api` interfaces only when no other bean of that interface exists, so module integration tests start before the real implementation is merged; a test that asserts calls on a fake or scripts its returns declares it `@Primary` in its own `@TestConfiguration`, so it behaves the same before and after the real implementation is merged.
- Test principals: `AbstractIntegrationTest`/`AbstractE2ETest` (TF-1) default to `softwater.test.principal-loader=fake`, which makes `FakePrincipalLoader` `@Primary` and registers each `bearer(...)` principal in it; tests of the real `PrincipalLoaderImpl` (PI-11 and later identity tests that need real users) set `real` and seed `identity.app_user`. PI-11's listener is `PrincipalCacheEvictionListener`, its e2e class `IdentityE2E`.
- `TenantStepListener` (PI-04) is the bean `tenantStepListener`; job configurations (BILL-08) attach it by bean name without importing `platform.internal`. Billing's I12 test is `BillRunOutboxIT` so that `*OutboxIT` selects only PI-06's platform test.
- Identity e2e classes, one per task so parallel tasks never share a file: `IdentityE2E` PI-11, `UserE2E` PI-12, `AuthE2E` PI-13, `BillPrintE2E` PI-14, `GeographyE2E` PI-15, `AccountMasterE2E` PI-20, `IdentityHardeningE2E` PI-16 (E2E-IDEN-01, -02, -09, -12), `IdentityGoldenMasterE2E` PI-17; platform e2e class `PlatformE2E` PI-16 (E2E-PLAT-01..04); P-001..P-008 are measured only by PI-16's k6 script.
- Shared billing test classes `PostingRecipesTest` (BILL-12..BILL-21), `PostingTableIT` (BILL-14, BILL-15) and `BillingReadsApiIT` (BILL-12, BILL-14, BILL-15, BILL-19) are written by tasks that are not all ordered: each task creates the class if absent, otherwise adds its rows, and keeps all rows on merge.
- `ReferenceSequenceApi.nextBlock` with `count` outside 1..100,000 throws `BusinessException(VALIDATION_ERROR)` (LG-7).
- PI-13: the enricher aggregation is `PrincipalEnrichmentService`; `FakeIdentityProvider` signs its ID tokens with the `TestTokens` key (PI-05) so the full login flow of E2E-IDEN-03 runs against `JwksWireMock`.
- `AesGcmSecretCipher` (PI-19) reads `softwater.crypto.secret-key` (bound to env `SOFTWATER_SECRET_KEY`); profile `test` sets a fixed test-only key (Base64 of 32 zero bytes) so test contexts start; no other profile has a default.
- PLAN-3 (2026-11-17, product owner request): tier-2 tasks get the projected post-RC sprint S8..S17 (weekly from 2027-01-04) and their projected finish as due date (`specs/plan.js` SPRINTS2, label `projected` in Jira); re-planned at REL-04.
- `POST /loans|funds|recoveries` (202 jobs) are added by CUST-10B; CUST-10A delivers `PlanService`, the GET routes and the fund-category routes.
- Ledger audit actions: `LEDGER_REVERSE` (02 s5.5), `LEDGER_PERIOD_CLOSE`, `LEDGER_PERIOD_REOPEN` (LG-4).
- LG-8 `RecordingOperatorEntryListener` is in the `integrationTest` source set. NOT-4 `canSend` = `api_key_enc` not null and `sms_mask` not blank.
- Each module owns its OpenAPI snapshot test (`com.softwater.<module>.OpenApiSnapshotTest`) and snapshot file `app/src/test/resources/openapi/<module>.json`: ledger LG-6, customers CUST-13, inventory INV-2. The comparison is a subset check: every path in the snapshot file must equal the generated `/v3/api-docs` entry; generated paths absent from the file are ignored, so other tasks that add endpoints do not break it. The whole-application drift check is PI-08's `app/openapi/openapi.json`; after PI-08 merges, any task that changes an endpoint runs `./gradlew generateOpenApiDocs` and commits the file (PI-10 and PI-16 do so only if the file exists). `app/testing-layers.gradle.kts` is created by T0-SPIKE-E; TM-01 makes it equal 07 s1.3 and CUST-16 adds only the JMH plugin and source set.
- Spike A creates the `integrationTest` source set; PI-01 adds `e2eTest`, the stage-one CI jobs of spec 01 s4.13 and `brief-lint` (`tools/lint-briefs.js` exists); PI-02 adds `schema-check` (it writes `tools/ci/check-schema.sh`, 06 s6.5) and `schema-validate`; TM-00 adds `mapping-validate` and verifies the five required jobs.
- `OrgCode.from(long)` is the org-code helper name (spec 01 U-CODE-001).
- Billing migrator idempotency key is `MIBAL:{referenceId}`: v1 posts once per request after the loop (`connection-service/src/meter-reading-and-balance-migrator/meter-reading-and-balance-migrator.service.ts:246`); spec 04 s2.7 corrected.
- Connection report filters: an empty list means no restriction, except a non-null empty `onlyConnectionIds`, which returns no rows (v1 `connection-report.service.ts:69-79, 175-181`).
- `ledger.internal.ops.BalanceDriftJob` joins the `runAsPlatform` allow-list of 06 s8a (enumerates its own tables only).
- Until CUST-19 merges, `ConnectionQueryService.contactDetails` throws `UnsupportedOperationException`; its callers (INV-8, NOT-4, both tier 2) use `FakeConnectionQuery` until then. Marker: DEFAULT-NEEDS-HUMAN (tech lead).
- Until CUST-18 merges, `PartyQueryService.fundCategory` and `fundCategories` (created by CUST-12) throw `UnsupportedOperationException`; callers use `FakePartyQuery` until then (same pattern as `contactDetails`; CUST-18 depends on CUST-12).
- BILL-04: the R4 penalty pair builder is the method `PenaltyRules.pairs` and the third `evaluate` parameter is the BILL-03 `LegacyEndDate` value (the card named neither).
- Module `package-info.java` files: T0-SPIKE-A creates every root stub, PI-01 sets its `@ApplicationModule`, T0-SPIKE-B creates the `api` and `api.event` named interfaces; module tasks (LG-2, LG-11, CUST-1, INV-1, BILL-01, NOT-1) only make them equal their card. `ModuleCatalog.ORDER` reads `schema/modules.txt` and is never edited by a module task.
- Reference audit (2026-11-17): edges PI-09 <- PI-03 (Money converter), BILL-28 <- BILL-23 (print service under PrintParityIT), PI-08 <- PI-06 (outbox meters), TM-10 <- TM-01 (`contractTest`); `failure-mode=ALL_OR_NOTHING` (fail the run and compensate) belongs entirely to BILL-10, BILL-09 implements isolate mode only; T0-SPIKE-C records the Testcontainers 2 names and PI-01 creates `PostgresTestContainer` with them.
- Review pass 2026-11-17: PI-17 adds no reconcile query file (R14 exists, R9 is generated, `IdentityMappingIT` in `tools/migrate` checks role permissions, bill-print params and store counters); BILL-27B creates only `BillingMigrationsIT` (I09) among the §10.2 integration classes, tags the others, and its `SpecCoverageTest` binding excludes I13 (BILL-28, checked by BILL-29); billing e2e classes `EscalationE2E` -02, `BillingSecurityE2E` -05, `ProblemJsonE2E` -07, `ConcurrentRunCreateE2E` -09, `ObserverRoleE2E` -10.
- The JMH Gradle plugin for CUST-16 is not fixed by any source (A-CUS-17). Marker: DEFAULT-NEEDS-HUMAN (tech lead).
- v1 route coverage: 432 live v1 routes, 131 scaffold stubs not ported; the 11 real routes that had no v2 row and the 12 found in the second pass now have rows (spec 03 s7, spec 04 s7/s8A, spec 05 A7) with DEV-B19 and DEV-B20 for the shape changes. Marker: DEFAULT-NEEDS-HUMAN (front-end) for DEV-B19/DEV-B20.

### D-099 JUnit Jupiter 6 instead of JUnit 5 (product owner, 2026-12-08)
- Decision: tests use JUnit Jupiter 6 at the version Spring Boot 4 manages, not JUnit 5. Spring Framework 7 requires Jupiter 6 for `SpringExtension` (Spring Framework 7.0 reference, TestContext support classes); T0-SPIKE-A observed on JDK 21 with Spring Framework 7.1.0 that a Spring TestContext test failed with Jupiter 5.14.1 (`NoSuchMethodError` for `ExtensionContext.Store.computeIfAbsent`) and passed with 6.1.3 (STOP-AND-ASK on SW-99). Specs 00 s2, 01 s4.1, 02, 03 s9.1, 04 s10.1 and 05 now say JUnit Jupiter 6. T0-SPIKE-A records the pinned version in `docs/boot4-spike.md`.
- Not changed: the pitest plugin keeps its product name "JUnit 5 plugin" (`pitest-junit5-plugin`); whether its pinned version runs on Jupiter 6 is checked by T0-SPIKE-E (S0-21), which records a replacement if it does not.
- Marker: CONFIRMED-BY-EVIDENCE (spike A test run).

### D-100 V3 follows the Spring Batch 6 PostgreSQL schema (product owner, 2026-12-10)
- Decision: `schema/platform/V3__platform_batch.sql` creates the job-instance sequence as `platform.batch_job_instance_seq`, the name Spring Batch 6 uses; the Batch 5 name `platform.batch_job_seq` is gone. T0-SPIKE-C (S0-9, STOP-AND-ASK on SW-103) diffed V3 against `org/springframework/batch/core/schema-postgresql.sql` in the pinned `spring-batch-core-6.1.0.jar`: after normalising the table prefix, constraint names, explicit `DEFAULT NULL` clauses and the `platform.grant_app` call, this sequence name was the only difference. Spring Batch 6 asks for `BATCH_JOB_INSTANCE_SEQ` when it creates a job instance, so with the old name every job failed on its first launch. V3 has not been applied to any database, so no migration step is needed. Spec 01 s3.1 and s10 row A-PLT-02 are updated (resolved).
- Not changed: the other two sequences and all tables already match Batch 6.
- Marker: CONFIRMED-BY-EVIDENCE (spike C diff; the jar's DDL checked by the maintainer).

## Softwater 3.0 platform and identity (spec 11 §1)

The following local decisions from spec 01 are **SUPERSEDED by spec 11**.

| Decision | Status |
|---|---|
| D-PI-02 | SUPERSEDED by spec 11 §4.3 |
| D-PI-04 | SUPERSEDED by spec 11 §4.1 |
| D-PI-07 | SUPERSEDED by spec 11 §4.4 |
| D-PI-08 | SUPERSEDED by spec 11 §4.4 |

| Id | Decision | Reason |
|---|---|---|
| D-S3-01 | **Firebase Authentication is not used.** Softwater issues and validates its own tokens. Login = mobile + password. OTP by SMS only for sign-up (activation) and forgotten password. Supersedes D-PI-04. | PO1 RC-02/Q30, FR-02-083..095 |
| D-S3-02 | Access token = signed JWT, 10 minutes. Refresh token = opaque value in a **session family** with rotation and reuse detection. **Revocation is checked on every request** against the database, never from a cache. | FR-02-102, -106, -117, -120 |
| D-S3-03 | **Seven fixed roles, one per account:** `SYSTEM_ADMINISTRATOR`, `SUPERVISOR`, `OBSERVER`, `OPERATOR`, `METER_READER`, `MONITOR`, `AGENT`. Roles are not user-definable, and a user cannot switch roles. The System Administrator may change an eligible account's role and assignments, with history (§4.5). | FR-02-011..060, -131..135, PO1 RC-02 |
| D-S3-04 | Permissions are a code-defined catalogue. The role → permission matrix is fixed seed data until the client's register arrives (PO2 G Priority 02). | ANN-04 |
| D-S3-05 | **Administrative hierarchy:** Project → Province → District → Division → Organization. SUPERVISOR and OBSERVER are scoped to one node. | FR-01-003..005, FR-02-021..030 |
| D-S3-06 | Organization code = the client's numeric Organization ID (`400101`..`400999`, keep 400101–400117, new from 400118, hard cap). The UUID primary key stays (D-012). | FR-01-017..022, PO1 RC-07 |
| D-S3-07 | One numbering service. Standard `PREFIX-0000125` (exactly 7 digits); monthly `YYYYMM-PREFIX-01` (at least 2 digits, by document date). Allocated inside the business transaction, so there are no gaps. Exhaustion is an error, never a wider number. | FR-04-039..055, ANN-05, PO1 RC-06/Q10, PO2 F2/F3 |
| D-S3-08 | Password confirmation = a one-time token bound to user + action, consumed atomically inside the protected operation's transaction. | FR-04-106..109, ANN-04 §60 |
| D-S3-09 | Settings are typed definitions with per-definition read and write authority, two levels (global, organization), and full change history. | FR-04-005..027, ANN-04 §56–58, PO2 F4 |
| D-S3-10 | Support tickets (FR-27) are built in this slice. | FR-27-087..115 |
| D-S3-11 | **SMS uses the current provider** (the one v1 uses, `$V1_REPO/src/org-service/src/sms-sender`), through the platform port `SmsGateway`. This slice builds the provider adapter for OTP and welcome messages. Template administration in EN/SI/TA belongs to the notifications slice. Until then OTP and welcome texts are fixed seeded templates in the three languages. | PO1 §31 |
| D-S3-12 | The **NIC value type `Nic` is owned by this slice** (normative for FR-02, FR-03 and FR-05). It keeps `normalized` (as entered, spaces and hyphens removed, letter upper-cased) and `canonical` (12-digit). Old ↔ new comparison uses `canonical`. An old NIC is never derived from a new one. | FR-05-062..094, FR-02-061..071 |
| D-S3-13 | **Organization creation requires every mandatory initializer** (§4.2). A missing initializer refuses creation outside the `test` profile. | FR-01-035..041 |
| D-S3-14 | **One account-eligibility predicate** is used by sign-up, login, refresh and every request (§4.1). | FR-02-084..090, finding N1 |
| D-S3-157 | **Support ticket documents stay outside Softwater** (PO4 Q11B). Each ticket shows an Upload Supporting Documents link to the company-controlled Google Form, pre-filled with the org and ticket number; files are kept in the company's Google Drive, organised by org and ticket. Softwater stores only the validated reference, never the files, and users never get folder access. Supersedes the five-attachment proposal. | PO4 Q11 |
