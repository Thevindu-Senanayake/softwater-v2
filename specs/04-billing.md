# 04 — Billing module (`com.softwater.billing`)

> **Superseded in 3.0 (v2 design, kept for reference).** Cards BILL-01..31 are WITHDRAWN
> (`specs/sw3-task-disposition.csv`); 3.0 billing is spec 21 and instalment billing is spec 15 §4.6. The 3.0 baseline
> removed the v2 `billing.calc` and `billing.internal` code (MB11-03 rebuilds `billing.calc` for 3.0). Do not build
> 3.0 work from this file.

Status: implementation spec for a Claude Code agent. Conforms to `00-ARCHITECTURE.md`, `00-DECISIONS.md`, `06-contracts.md` and the compilable `contracts/` sources, except where `## Deviations` says otherwise. Reconciled on 2026-11-15 (log at the end).
Source of truth for behaviour: the read-only v1 repository at `$V1_REPO` (default `../softwater-backend`, D-086); every v1 path below is relative to `$V1_REPO/src`.
Rule of this spec: **v1 behaviour first, including its quirks**. Every quirk is listed in §4.2 (calculator) or §7/§8A (use cases) with a flag; flipping a flag requires a decision-log entry (`07-testing-and-migration.md`, "Diff decisions").

How to work: implement the tasks `BILL-01..BILL-26`, `BILL-27A`, `BILL-27B`, `BILL-28`, `BILL-29`, `BILL-30`, `BILL-31` (32 tasks; the machine copy of ids, estimates and prerequisites is `specs/task-dag.csv`, D-091) of the Jira-ready list at the end, in dependency order. Every task states its prerequisites, files, behaviour and acceptance criteria. Never edit another module's package; never invent a contract symbol. If you need something that is not in `contracts/`, stop and add it to `## Requests to architect` instead of creating it. Items marked STOP-AND-ASK in `## Assumptions and unknowns` must not be guessed.

All endpoints are under `/v1/orgs/{orgId}`. Every state-changing endpoint carries `@Idempotent(required = true)` per `00-ARCHITECTURE.md` s5 (D-082; read-only POSTs are listed in `app/src/test/resources/readonly-posts.txt` and are not idempotent-keyed) and every endpoint carries `@RequiresPermission` (and `@RequiresRole` where v1 had one). Lists use `page` (1-based) and `pageSize` (default 20, max 200) and answer `{count, data}`; keyset endpoints answer `{data, nextCursor}`. Money is a JSON string with 2 decimals (D-014); readings and consumption are JSON integers (D-015). Path org mismatch is 403 `FORBIDDEN_ORG`, a foreign resource id inside the caller's org is 404 `NOT_FOUND`, blank org 400 `INVALID_ORG` (D-018).

---

## 1. Scope and v1 mapping

| v2 package (`com.softwater.billing.…`) | Responsibility | v1 source |
|---|---|---|
| `run` | bill run lifecycle, planner, Spring Batch job, cancel/retry, `TaskRetryHandler(WATER_BILL)` | `ledger-service/bill/bill.service.ts#create`, `bill-producer/*`, `bill-task/*` |
| `calc` | pure `BillCalculator`, `PenaltyRules`, `InstallmentSelector`, period resolver, `legacy.JsDate/LegacyEndDate` (**real package name `billing.calc`; PIT/JaCoCo target**) | `bill.service.ts#getPenaltyAmounts,createLedgerForPenalty,calculatePenalty,getStartDateAndEndDate`; `util/financial-year-util.ts`; `loan/loan-bill.service.ts`, `fund/bill-fund.service.ts`, `concession/bill-concession.service.ts`, `recovery/bill-recovery.service.ts`, `connection/connection-payment/connection-payment-bill.service.ts`, `inventory-service/invoice/invoice-bill.service.ts` (selection + posting rules only) |
| `bill` | `Bill` aggregate, repository, read/list/print APIs, month-wise insight, next-installments preview | `bill/bill.repo.ts`, `bill-get.service.ts`, `bill-month-wise.*`, `common/model/bill-print.model.ts` |
| `receipt` | connection receipts (cash, agent, unrecognized), reversal, unrecognized-receipt settlement (P14) | `connection-receipt/*`, `connection-receipt/receipt-unrecognized.*` |
| `agent` | agent deposit receipt/refund, subscription receipt/refund | `agent-deposit-receipt/*`, `agent-deposit-refund/*`, `subscription-receipt/*`, `subscription-refund/*` |
| `payout` | voucher, supplier voucher, supplier refund, cash transfer, cash interest, income | `voucher/*`, `voucher/supplier-voucher/*`, `supplier-refund*/*`, `cash-transfer/*`, `cash-interest/*`, `income/*` |
| `adjust` | bill adjustments, bill discounts, special notes | `invoice-adjustment/*`, `bill-discount/*`, `bill-special-note/*` |
| `reading` | meter-reading **use cases** (record, mobile batch, reverse) that call `MeterReadingApi`, close/reopen the bill and post consumption + fixed rental (no listener) | `connection-service/meter-reading/meter-reading.service.ts` lines 140-262 (reverse) and 330-440 (create) |
| `plan` | sync handlers of the six customers events (P15-P20), `ReconnectConnectionUseCase`, `FundVoucher`, `CreditInvoice`, `MeterReadingBalanceMigrator` | `loan/loan.service.ts:194-375`, `fund/fund.service.ts:195-300`, `recovery/recovery.service.ts:225-335`, `concession/concession.service.ts:60-190`, `connection/connection.service.ts:455-575`, `connection-disconnect-reconnect.service.ts:98-190`, `fund-category/fund-voucher/*`, `credit-invoice/*`, `meter-reading-and-balance-migrator/*` |
| `account` | `LedgerDirectoryAdapter`, `AccountMasterListener`, `PartyAccountListener`, `OrgCreatedListener`, `OperatorEntryAdjustmentListener` | `org-service/.../current-asset-account.service.ts:66-105`, `ledger/operator-ledger-entry/operator-ledger-entry.service.ts:62-95` |
| `report` | budget, dashboard, agent receipt report, production-cost P&L read models; `withBalance` facades; ledger-reading connection facades (connection-directory, connection-balance, connection-lending-balance, utility-bill, `/connections/{id}/balances`, `/connections/agent/{id}`, `/connections/{id}/transaction-doc-count`; D-078, DEV-B16) | `ledger-service/budget/*`, `dashboard/*`, `agent-report/*`, `p-and-l/p-and-l.controller.ts#production-cost`; org/auth `findAll(withBalance)`; `connection-service/src/connection/connection-report/*`, `ledger-service/src/bill/bill-report/*`, `connection-service/src/connection/connection.controller.ts:125-149,219-225` |
| `internal` | `LedgerRemarks` (v1 `LedgerRemarkUtil`), `AccountRefs`, posting-key factory, `BillingProperties` | `libs/common/src/util/LedgerRemarkUtil.ts` |

Billing has **no `billing.api` interface** in v2.0; it exposes events (contract `billing.api.event.*`) and implements SPIs (`ledger.api.spi.LedgerDirectory`, `platform.api.task.TaskRetryHandler`).

Out of scope (owned elsewhere): tariff block maths `calculateAmountForReading` (customers, spec 03), chart of accounts / pure ledger P&L / statements / operator entries / fiscal periods / reference sequences (ledger, spec 02), SMS/e-mail delivery (notifications, spec 05), bill-print layout storage (identity, spec 01), cash/expense/income account masters and their CRUD (identity), v1 admin repair endpoints `bill-task/reset-previous-bill-due-amount`, `reset-bill-adj`, `reset-bill-all` (replaced by reconciliation tooling in `tools/`, Deviation D-BIL-05), v1 `POST /:orgId/expense` (expenses are created only as voucher lines, P9; Deviation D-BIL-13).

---

## 2. Contracts used and provided

Signatures are NOT repeated: the single definition is `contracts/src/main/java/com/softwater/**`. This section lists which symbol billing uses for what. Names below are exactly those of the contract sources.

### 2.1 `ledger.api` (provider: ledger)
| Symbol | Used for |
|---|---|
| `PostingApi.post/postBatch/reverse/reverseBatch` | every ledger write. Keys are deterministic business keys (§2.7). `postBatch` max 2,000 commands / 10,000 pairs. |
| `PostingCommand(orgId, book, idempotencyKey, txnGroupKey, createdBy, sourceType, sourceRef, pairs)` | no entry date; periods are set per line with `PostingLine.withPeriod(year, month)` (both lines of a pair) |
| `PostingPair.transfer(Leg debit, Leg credit, Money, referenceId, remark)`, `PostingPair.Leg.normal/lending(AccountRef)`, `PostingLine.debit/credit/withPeriod/withCustomerName/asReversal` (v1 `isReverse` line built by the caller, D-055) | pair construction. `Book.GENERAL` = v1 `ledger`, `Book.AGENT` = v1 `agent_ledger`. v1 `SubLedger.NORMAL/LENDING` = `Leg.normal/lending` (boolean `lending` on the line). |
| `PostedEntry.empty()` | result when every pair of a GENERAL command is all-zero (v1 skips them): billing must tolerate it |
| `ReverseCommand(orgId, book, referenceId, sourceType, remark, createdBy, idempotencyKey)` | reversal by referenceId, optional `sourceType` filter (v1 `reverseByRefId`); `ReverseResult.nothingToReverse` |
| `AccountRef.fixed/connection/connectionLending/named/typed`, `FixedAccount`, `AgentBookAccounts.CASH_OR_BANK/ADMIN_ACCOUNT`, `AccountType` | accounts; nobody hard-codes numbers (the v1 code list is in `FixedAccount`, first-entry-wins for aliases `412000`, `450000`) |
| `BalanceQuery.balance(orgId, book, code, Stream)`, `balances`, `connectionBalance`, `lastEntry`, `latestBalances(orgId, book, Collection<AccountKey>)`, `outstandingLegacyCompatBatch(orgId, Collection<String>)` (one statement, ≤ 2,000 codes, D-054), `migratedBalance(orgId, connectionCode, postedBefore)`, `outstandingLegacyCompat(orgId, accountCode)`, `periodNet`, `balancesIncludingLegacy(orgId, Set<String> codes, LocalDate asOf)` -> `Map<String, BalanceWithLegacy(Money balance, boolean legacy)>` (connection-balance facade, D-078; `latestBalances` is bounded at 2,000 keys, D-085) | reads. **Penalty input and the cash-transfer check use `outstandingLegacyCompat`** (v1 `ledger.repo.ts:192-201`: `isLending=false` only, legacy rows included, `createdAt DESC`). `migratedBalance` is v1 `ledger.repo.ts:45-72` (any sub-ledger, any legacy flag). |
| `ReferenceSequenceApi.next/nextBlock`, `ReferenceType` | all codes: `BILL_CODE` (INV-), `RECEIPT_ID` (REC-), `UNRECOGNIZED_SETTLE_RECEIPT_ID` (` UN/REC-`, leading space), `VOUCHER_ID`, `INCOME_ID`, `SUPPLIER_REFUND_ID`, `DEPOSIT_RECEIPT_ID`, `DEPOSIT_REFUND_RECEIPT_ID`, `SUBSCRIPTION_RECEIPT_ID`, `SUBSCRIPTION_RETURN_ID`, `INTER_CASH_ACCOUNT_TRANSFER`, `CASH_ACCOUNT_INTEREST`. Billing has NO sequence table. |
| `AccountRegistryApi.register/rename/deactivate/seedFixedAccounts/find` | chart registration (billing is the only caller; D-005) |
| `ChartOfAccountQuery.tree`, `ProfitAndLossQuery.profitAndLoss` | dashboard and production-cost read models |
| `spi.LedgerDirectory`, `spi.UserSummary` | **implemented** by billing (`LedgerDirectoryAdapter`) |
| `event.OperatorEntryApproved`, `event.ApprovedLine` | consumed (§7C) |

### 2.2 `customers.api` (provider: customers)
| Symbol | Used for |
|---|---|
| `ConnectionQuery.pageBillable/getDetails/displayNames/find/exists/counts/pageReport/documentCounts` (`pageReport(orgId, ConnectionReportFilter, cursor, limit<=2000)` -> `KeysetPage<ConnectionReportRow>`; `documentCounts(orgId, connectionId)` -> `ConnectionDocCounts`; both D-078), `ConnectionDetail`, `ConnectionView`, `BillableFilter`, `BillableConnection` | run planner (keyset, limit ≤ 2,000, DEV-A04), chunk snapshot (≤ 4 statements), print/list enrichment, dashboard counts |
| `TariffQuery.findAll`, `TariffView.penalty()/redBill()` (`PenaltyRules`, `RedBillRules`, `PenaltyType`, `RedBillCondition`) | penalty configuration |
| `ReadingQuery.latestByConnection/latestForConnection/byReferenceIds/latestValuesAsOf(orgId, connectionIds, Instant asOf)`, `ReadingView` | bill print (previous readings, rates); `latestValuesAsOf` for the connection-balance facade (D-078) |
| `ChargePlanQuery.loadScheduled/scheduledReconnectFees` → `InstallmentSource`, `ReconnectFeeView` | bill-run data for `InstallmentSelector` |
| `ChargePlanPosting.markPosted(MarkPostedCommand)/unpostByBills` | state change after posting / cancel compensation |
| `PartyQuery.agentByUserId/agentByCode/supplier/suppliers/customers/agents` | agent and supplier accounts, `withBalance` facades |
| `MeterReadingApi.record/preview/reverse/recordMigrated` | reading use cases and the balance migrator |
| `ConnectionLifecycleApi.reconnect` | reconnect use case |
| events `LoanCreated`, `FundCreated`, `RecoveryCreated`, `ConcessionApproved`, `NewConnectionPaymentCreated`, `ConnectionReconnected`, `PartyAccountChanged` (+`PartyAccountKind`, `Action`) | consumed synchronously (§2.7) |

### 2.3 `inventory.api` (provider: inventory; edge billing -> inventory is approved, DEV-B05)
`InvoiceBillingApi.loadScheduled(orgId, connectionIds)` (kind `MATERIAL_ISSUE`), `markPosted(orgId, runId, postedAt, installments)`, `unpostByBills(orgId, billIds)`, `totalPendingAmount`, `addInstallmentToBill`, `invoiceCount(orgId, connectionId)` (transaction-doc-count facade, D-078). Inventory never depends on billing.

### 2.4 `identity.api` (provider: identity)
`CashAccountQuery.byId/byIds` (`CashAccountView(id, accountCode, name, type, currentAssetType, active)`), `ExpenseCategoryQuery.byId/byIds`, `IncomeAccountQuery.byId/byIds`, `UserApi.displayNames`, `BillPrintQuery.get` (`BillPrintView`), `OrgQuery.getById` (SMS name), `GeographyQuery.postOffices|areas|states|streets` (address of the connection-directory and agent-app facades, D-078), enums `CashAccountType`, `CurrentAssetAccountType`, `ExpenseCategoryType`. Time zone is not an org setting (D-033): use `BusinessClock`. Events consumed: `AccountDefined`, `AccountRenamed`, `AccountDeactivated`, `OrgCreated`.

### 2.5 `platform.api` (shared kernel)
`Money`, `Ids.newId()`, `TaskIds.next()`, `BusinessClock`, `FinancialPeriods.fromOperationMonth/calendarPeriod`, `OperationPeriod`, `EventPublisher.publish/publishLocal`, `DomainEvent`, `BackgroundTaskStatusChanged` (+`TaskType.WATER_BILL`, `Status`), `TaskRetryHandler`, `TenantContext`, `PageRequest/PageResponse/KeysetPage/AllowUnbounded`, `Idempotent`, `RequiresPermission/RequiresRole` (`Permission`, `Role`), `BusinessException/ErrorCode`, `AuditLog`, `installment.*` (`InstallmentSource`, `InstallmentLine`, `PostedInstallment`, `PostedStatus`, `InstallmentType`, `InstallmentKind`).

### 2.6 Provided by billing
- Events (records in `contracts/.../billing/api/event`; catalogue in `06-contracts.md` s5): `BillRunStarted|Completed|Failed|Cancelled` (`runId` uuid + `taskId` long), `BillIssued`, `BillClosed`, `ReceiptPosted` (with contact fields and `channel`), `AgentDepositPosted`, `MeterReadingBilled`. Delivery/outbox per the catalogue: bill/run events `publish` (outbox yes); `ReceiptPosted`, `AgentDepositPosted`, `MeterReadingBilled` `publishLocal` (PII, outbox no).
- SPI implementations: `LedgerDirectoryAdapter implements ledger.api.spi.LedgerDirectory` (§7D); `WaterBillRetryHandler implements platform.api.task.TaskRetryHandler` (taskType `WATER_BILL`, §5.5).
- Platform event published: `BackgroundTaskStatusChanged` (`PROCESSING` at run start, `SUCCESS`/`ERROR` at finish) with `TaskIds.next()`.

### 2.7 Event handlers and posting keys owned by billing
All sync handlers are `@EventListener` + `@Transactional(propagation = MANDATORY)` (never `@Async`, never `BEFORE_COMMIT`; D-011). A posting failure rolls back the producer (the plan, the account master, the approval).

| Event (producer) | Handler (`billing.…`) | Posting idempotency key | Spec |
|---|---|---|---|
| `LoanCreated` (customers) | `plan.LoanPostingHandler` | `PLAN:LOAN:{loanId}` | §7A P15 |
| `FundCreated` | `plan.FundPostingHandler` | `PLAN:FUND:{fundId}` | P16 |
| `RecoveryCreated` | `plan.RecoveryPostingHandler` | `PLAN:RECOVERY:{recoveryId}` | P17 |
| `ConcessionApproved` | `plan.ConcessionPostingHandler` | `PLAN:CONCESSION:{concessionId}` | P18 |
| `NewConnectionPaymentCreated` | `plan.NewConnectionPaymentPostingHandler` | `PLAN:NEWCONN:{paymentCode}` | P19 |
| `ConnectionReconnected` | `plan.ReconnectFeePostingHandler` | `PLAN:RECONNECT:{reconnectCode}` | P20 |
| `AccountDefined/Renamed/Deactivated` (identity) | `account.AccountMasterListener` | opening balance `OPENING:{masterId}` | §7D |
| `PartyAccountChanged` (customers) | `account.PartyAccountListener` | none (registry only) | §7D |
| `OrgCreated` (identity, SYNC) | `account.OrgCreatedListener` | none (`seedFixedAccounts`) | §7D |
| `OperatorEntryApproved` (ledger) | `account.OperatorEntryAdjustmentListener` | none (creates `bill_adjustment` rows) | §7C |

Keys for REST postings: bill `BILL:{billId}`, reading `READING:{readingId}`, reading reversal `REVREAD:{readingId}`, run cancel `REVBILL:{billId}`, receipt `REC:{receiptId}`, receipt reversal `REVREC:{receiptId}`, agent receipt agent-book leg `RECAGT:{receiptId}`, deposit `DEP:{id}`, deposit refund `DEPREF:{id}`, subscription receipt `SUBREC:{id}`, subscription refund `SUBREF:{id}`, voucher `VOU:{id}`, supplier voucher `SUPVOU:{id}`, supplier refund `SUPREF:{id}`, cash transfer `IAT:{id}`, cash interest `INT:{id}`, income `INC:{id}`, fund voucher `FNVOU:{id}`, unrecognized settlement `UNREC:{receiptId}`, balance migrator `MIBAL:{referenceId}` (one command per request; v1 calls `createLedgerRecord` once after the loop, `meter-reading-and-balance-migrator.service.ts:246`, D-098), and the reversal key `REV{...}` of each. Ids are generated (`Ids.newId()`) BEFORE the posting so a retry converges.

---

## 3. Database

Data access (D-081): billing repositories use `JdbcClient` / `NamedParameterJdbcTemplate` with SQL as Java text blocks, `batchUpdate` for multi-row inserts; no JPA entity, no jOOQ, no Spring Data JDBC in this module, and a repository class never mixes styles. Every SQL sample and repository sketch in §5.2, §5.3 and §7 is PROVISIONAL until spikes T0-SPIKE-C (batch, retry) and T0-SPIKE-D (JDBC, Flyway; criteria S0-3, S0-7, S0-16..S0-18) pass.

DDL source of truth: the SQL files below (`softwater-backend-v2/schema/billing/`). This spec does not embed DDL (D-007). Flyway: module `billing`, history table `billing.flyway_schema_history`, versions 1..3, plain integers. All 23 tables carry `org_id uuid not null`; RLS through `call platform.enable_tenant_rls` (V3); `call platform.grant_app('billing')` ends V1 and V2. No cross-schema reference. There is no `billing.id_sequence` (reference codes come from `ledger.api.ReferenceSequenceApi`, D-023) and no `receipt_unrecognized` table (D-047).

| File | Purpose | Tables |
|---|---|---|
| [`V1__billing_schema.sql`](../schema/billing/V1__billing_schema.sql) | bill run, bills, adjustments, discounts, notes, receipts, agent flows, vouchers, supplier refunds, transfers, interest | `bill_run`, `bill_run_item`, `bill`, `bill_adjustment`, `bill_discount_setting`, `bill_discount`, `bill_special_note`, `connection_receipt` (incl. unrecognized-settlement columns), `agent_deposit_receipt`, `agent_deposit_refund`, `subscription_receipt`, `subscription_refund`, `voucher`, `expense`, `supplier_refund`, `supplier_refund_detail`, `cash_transfer`, `cash_interest` |
| [`V2__billing_plan_postings.sql`](../schema/billing/V2__billing_plan_postings.sql) | responsibilities moved to billing by the reconciliation | `income`, `fund_voucher`, `credit_invoice`, `credit_invoice_detail`, `meter_reading_balance_migration_log` |
| [`V3__billing_rls.sql`](../schema/billing/V3__billing_rls.sql) | tenant isolation for all 23 tables | (policies via `platform.enable_tenant_rls`) |

Column conventions (full column lists are in the files): money `numeric(20,2)`; `connection_id text` (the v1 connection id is the water account number and the ledger account code, DEV-B06); `current_reading/previous_reading/consumption integer` (D-015); ids of identity/customers masters (`cash_account_id`, `agent_id`, `supplier_id`, `expense_category_id`, `fund_category_id`) are `uuid` without foreign keys; `bill_run.task_id bigint` (notification task id from `TaskIds.next()`, NEW in v2, unique per org, regenerate on the rare collision; the v1 `bill_task.id` uuid becomes `bill_run.id`, D-063); `bill_run.request jsonb` keeps the original request for `TaskRetryHandler`; enumerations are `text` + `check`. Partial unique indexes `ux_bill_run_one_active (org_id)` (one active run per ORGANISATION, D-042) and `ux_bill_one_open (org_id, connection_id)` enforce the run/bill invariants. Spring Batch metadata lives in `platform.batch_*` (not subject to RLS). The application role is `softwater_app` (not owner, no BYPASSRLS). `TenantContext.runAs` provides the tenant for batch worker threads (06-contracts s8).

---

---

## 4. `BillCalculator` — pure function

Package `billing.calc` (the real package name; PIT mutation target and JaCoCo gate 90 % line / 85 % branch, D-039). No Spring annotations, no I/O, no `Instant.now()`. All money is `platform.api.money.Money` (scale 2, `HALF_UP`). Rounding happens once, when a derived amount is produced (penalty percentage); the same rounded value is used in the bill column and the ledger line (v1 stored the same double rounded independently by MySQL `decimal(20,2)`, so the stored values were equal).

### 4.1 Types
Contract types are used as they are (no copies): `customers.api.ConnectionDetail`, `TariffView` (`PenaltyRules`, `RedBillRules`, `PenaltyType`, `RedBillCondition`), `ChargePlanQuery.ReconnectFeeView`, `platform.api.installment.InstallmentSource/InstallmentLine/PostedInstallment/PostedStatus/InstallmentType/InstallmentKind`, `platform.api.time.OperationPeriod`, `ledger.api.BalanceQuery.OutstandingPoint/MigratedBalance`. Types defined in `billing.calc` (records, package-private builders):

| Type | Fields |
|---|---|
| `BillingSnapshot` | `orgId, billId, billCode, createdBy`; `ConnectionDetail connection`; `OperationPeriod period`; `LocalDate dateToPrint`; `LocalDate todayForLegacyDates` (from `BusinessClock`, zone Asia/Colombo); `Optional<OutstandingPoint> outstanding` (`BalanceQuery.outstandingLegacyCompat`, input of R3); `Optional<PreviousBill> previousClosedBill` (latest bill status CLOSED, `is_old=false`, Q10); `Optional<MigratedBalance> migratedBalance` (used only if `previousClosedBill` is empty; `BalanceQuery.migratedBalance(orgId, connectionId, null)`); `List<ScheduledReceipt> scheduledReceipts` (status SCHEDULE, `created_at desc`); `List<ScheduledAdjustment> scheduledAdjustments` (status SCHEDULE and `created_at > afterDate`); `List<ReconnectFeeView> reconnects`; `List<InstallmentSource> sources` (all kinds incl. MATERIAL_ISSUE); `Money discount` (0 unless discounts enabled and a row exists); `SpecialNotes notes` (all null unless enabled); `Flags flags` (§4.2) |
| `BillResult` | `Bill bill`, `List<PostingPair> pairs` (balanced, ready for `PostingCommand`), `Effects effects` |
| `Bill` | the columns of `billing.bill`; package `billing.calc`, pure like the rest of the calculator (G-94): BILL-02 creates the fields, BILL-06 adds `dueAmount()`, `balanceAmountAt()`, `totalLendingAmount()`, `totalPenalty()` (R10); the `billing.bill` repositories map table rows to and from it |
| `Effects` | `List<PostedInstallment> installments`, `Set<UUID> concessionIdsPosted`, `List<UUID> receiptIds`, `List<ChargePlanPosting.ReconnectPosting> reconnects`, `List<UUID> adjustmentIds` |

`Bill.dueAmount()` and `Bill.balanceAmountAt()` are methods on the aggregate (formulas R10), never stored.

### 4.2 Quirk catalogue (all default `true` in `application.yml: billing.legacy-quirks.*`; each has a unit test named in §10)

| ID | v1 behaviour (file:line) | Flag |
|---|---|---|
| Q1 | `NOT_PAID_IN_3_MONTHS` with `months < 3` **returns immediately** with `isRedBill=false` and no penalty at all; the normal `hasPenalty` branch is not evaluated (`bill.service.ts:793-827`: the `months` computation is at :801-807 and the early `return { runningBalance: balance, isRedBill: false }` is at :827; verified 2026-11-15). | `q1EarlyReturn` |
| Q2 | `endDate` for the month-gap uses `today.getDay()` (weekday 0-6) as day-of-month and `diff = |operationMonth − (todayMonth0 + 1)|` mixing 0-based and 1-based months (`bill.service.ts:154-171`). Emulated by `LegacyEndDate` with JS `Date` overflow semantics. | `q2LegacyEndDate` |
| Q3 | Operation month input is a 0-based month index; year logic per `FinancialYearUtil.getOperationYearAndMonth` (`util/financial-year-util.ts`). | `q3LegacyPeriod` |
| Q4 | Reconnect rows with status `SCHEDULE` **or `CANCELED`** are billed (`connection-disconnect-reconnect.service.ts#generateForBills`). | `q4ReconnectIncludesCanceled` |
| Q5 | `newConnectionAmount` is **assigned** (last payment wins) while loan/fund/etc. accumulate (`bill.service.ts:705-715`). | `q5NewConnectionLastWins` |
| Q6 | In the "has installment 0 SCHEDULE and no SCHEDULE down payment" case the first non-fee installment is selected **without a status check** (`loan-bill.service.ts:96-100`). | `q6SelectorNoStatusCheck` |
| Q7 | Receipt reversal: `if ((receipt.status = PostedStatus.SCHEDULE))` is an assignment, so reversed receipts always end `CANCELED`; a previously POSTED receipt also creates a `bill_adjustment` debit of its amount (`connection-receipt.service.ts:550-564`). | `q7ReverseAlwaysCanceled` |
| Q8 | Cash-interest credit leg typed `ASSETS` on `450000`; `INCOME_NEW_CONNECTION` and `INCOME_FUNDING_INTEREST` both map to `412000`; `INCOME_CASH_INTEREST` and `INCOME_NON_OPERATION` both `450000`. | `q8FixedAccountAliases` |
| Q9 | Discount is stored in `billDiscount` **and** subtracted inside `billAdjustment` (`bill.service.ts:386-390`). | — (always) |
| Q10 | "Previous bill exists" test is `Boolean(previousBill?.getDueAmount)` (method reference), i.e. any previous CLOSED bill wins over the migrated balance even when its due amount is 0. | `q10PreviousBillWins` |
| Q11 | Agent receipt subscription check throws only when `balance < 0 && balance > agent.creditLimit` (looks inverted; `connection-receipt.service.ts:224`). | `q11AgentSubscriptionCheck` |
| Q12 | Bill codes are assigned in the (unspecified) order of the connection query; v2 assigns by `premises_number` ascending within zone. Intentional, golden master compares codes by format only. | — (Deviation D3) |

### 4.3 Algorithm (numbered; implement in this order; `B` = outstanding balance)

**R1 Eligibility (planner, not calculator).** Connection `activeStatus=ACTIVE` (`BillableFilter(zone, ACTIVE, ∅)`), in the requested zone (if any), and no row in `billing.bill` with `status='OPEN' and not is_old`. If none: HTTP 400 `NO_CONNECTION_WITH_CLOSED_BILLS` (v1 status 400; D-016).

**R2 Operation period.** If the request carries explicit `operationYear` and `operationMonth` (1-12) → `new OperationPeriod(year, month)`. Otherwise `platform.api.time.FinancialPeriods.fromOperationMonth(m0, today)` with `m0` = the 0-based month index sent by the client and `today = BusinessClock.today()` (D-021; v1 `util/financial-year-util.ts:15-34`). There is no local copy of this rule in billing. Q3 (`q3LegacyPeriod=false`) is implemented as: month `m0+1`, year of `today`, no January rollback.
Examples (oracles for tests against `FinancialPeriods`): today 2026-11-18, `m0=10` → (2026, 11). `m0=9` → (2026, 10). Today 2027-01-03, `m0=11` → (2026, 12); `m0=0` → (2027, 1). Today 2026-03-10, `m0=11` → (2026, 12) (Q3 quirk: wrong year, preserved).

**R3 Penalty and running balance (`billing.calc.PenaltyRules`).** Let `T` = `TariffView.penalty()` / `TariffView.redBill()`, `O` = `snapshot.outstanding` = `BalanceQuery.outstandingLegacyCompatBatch(orgId, codes)` for the whole chunk (one statement; single-code `outstandingLegacyCompat` only in P12) (v1 `getTheOutStandingAmountOfAccount`, `bill.service.ts:773-777`; filter `isLending=false` only, legacy rows included, `createdAt DESC`; **not** the `Stream.NORMAL` balance), `B = O.balance`. Golden scenarios GM-S23 (legacy rows) and GM-S05 (equal `createdAt`) must pass.
1. `O` absent → all penalties 0, `runningBalance = 0`, `isRedBill=false`; stop (no penalties for accounts with no ledger history; `bill.service.ts:778-787`).
2. If `T.redBill.hasRedBillPenalty` **and** `T.redBill.creditLimit < B` (strict):
   a. condition `NOT_PAID_IN_3_MONTHS`: `months = (end.year − led.year)*12 − led.month0 + end.month0`, floored at 0, where `led = O.createdAt` in the business zone and `end = LegacyEndDate` (Q2). `months >= 3` → red bill: `redBillPenaltyAmount = calc(T.redBill.type, B, percentage, amount)`, `redBillOtherChargers = T.redBill.otherCharge`, `isRedBill=true`. `months < 3` → return `runningBalance=B, isRedBill=false`, no penalty (Q1).
   b. condition `NONE`: red penalty and other charge applied immediately, `isRedBill=true`.
   c. any other condition value: `isRedBill=true`, no amounts.
3. Else if `T.penalty.hasPenalty` and `T.penalty.creditLimit < B`: `penaltyAmount = calc(T.penalty.type, B, percentage, amount)`, `penaltyOtherChargers = T.penalty.otherCharge` (applied even when the type is `NONE` and `penaltyAmount` is 0).
4. Else no penalty. `runningBalance = B` in all branches with `O` present.
`calc(PERCENTAGE) = B × pct / 100` rounded `HALF_UP` to 2dp; `calc(FIXED_AMOUNT) = fixed`; **`calc(NONE or any other type) = 0.00`** (D-044: v1 `calculatePenalty`, `bill.service.ts:1045-1055`, has no `return` for these types and yields `undefined`; what v1 stored is unknown; golden case **GM-S31** `hasPenalty=true`, type NONE must be captured and the decision revisited if v1 stored anything but 0; unit test **C46** `penalty_typeNone_isZeroNotNull`). A red-bill hit never evaluates the normal penalty (return after 2a/2b).
Legacy `LegacyEndDate(today, input0)`: `d0 = today.weekday (Sunday=0..Saturday=6)`; `month0 = today.month0`; `diff = |input0 − (month0 + 1)|`; `end = JsDate(year, month0, d0)` (day 0 = last day of previous month; JS normalises overflow), then `end.setMonth(end.month0 − diff)` with JS overflow (e.g. Mar 31 → Feb 31 → Mar 3). Only `end.year` and `end.month0` are consumed. Implement `JsDate` helper in `billing.calc.legacy` with tests (C06-C08).
Corrected variant when `q2LegacyEndDate=false`: `end = last day of the bill's operation month`.

**R4 Penalty ledger lines** (only when the amount `> 0`; one balanced pair each built with `PostingPair.transfer(Leg.normal(connection), Leg.normal(AccountRef.fixed(FixedAccount.X)), amount, billCode, remark)`; `referenceId = billCode`; both lines `withPeriod(operationYear, operationMonth)`; the connection leg is `AccountRef.connection(connectionId, displayName)`):

| Component | Debit | Credit | Remark |
|---|---|---|---|
| red bill penalty | connection NORMAL | `405000` | `RED BILL PENALTY CHARGES` |
| red bill other | connection NORMAL | `415000` | `RED BILL PENALTY OTHER CHARGES` |
| penalty | connection NORMAL | `404000` | `PENALTY CHARGES` |
| penalty other | connection NORMAL | `414000` | `PENALTY OTHER CHARGES` |

**R5 Reconnect.** `connectionReconnectAmount = Σ amount` of `ChargePlanQuery.scheduledReconnectFees` rows (status SCHEDULE, and CANCELED while Q4); each is passed to `ChargePlanPosting.markPosted` as a `ReconnectPosting(reconnectId, billId)`. **No ledger line is posted in the run**: the reconnect fee is posted when the reconnect happens (P20, §7A; v1 `connection-disconnect-reconnect.service.ts:160-185`).

**R6 Scheduled receipts.** `postedReceiptAmount = Σ amount` of receipts `status='SCHEDULE'` for the connection (any `created_at`), marked `POSTED`; `lastPaidReceiptDate = date(createdAt of the newest)` or null. `created_at` is the receipt posting time; the v1 columns `postedAt`/`rescheduledAt`/`repostedAt` are dropped (D-072), so no logic may read them.

**R7 Previous due amount.** If a previous CLOSED, non-old bill exists: `previousBillDueAmount = prev.dueAmount()`, `afterDate = prev.createdAt`. Else: `previousBillDueAmount = migratedBalance.balance or 0`, `afterDate = migratedBalance.postedAt` (absent ⇒ no lower bound; A-BIL-06).

**R8 Adjustment.** `adj = Σ debit − Σ credit` over adjustments `status='SCHEDULE' and createdAt > afterDate` for the connection; `billDiscount = discount`; `billAdjustment = adj − billDiscount` (Q9). Adjustment rows are linked to the bill and set `POSTED`.

**R9 Installment sources** (`InstallmentSelector`, identical for LOAN, FUND, CONCESSION, RECOVERY, NEW_CONNECTION, MATERIAL_ISSUE). Sort installments by `installmentNumber` asc. `has0 = ∃ number==0 && SCHEDULE`; `hasDown = ∃ type==DOWN_PAYMENT && SCHEDULE`. Iterate in order, building an insertion-ordered index set:
- if `has0`: for type ∈ {DOWN_PAYMENT, SERVICE_CHARGE, DOCUMENT_CHARGE}: add if SCHEDULE; otherwise if `hasDown` → `break`; otherwise add this installment (no status check, Q6) and `break`.
- else if SCHEDULE: add and `break`.
Then add every installment with `addToBill && SCHEDULE`. The selector (`billing.calc.InstallmentSelector.select(InstallmentSource, Flags) -> List<InstallmentLine>`, `Flags` for Q6 (G-96)) is the **only** selector in the code base (D-003); it is also used by `GET /connections/{id}/next-installments` (§8) in place of inventory's removed `nextInstallments`. Each selected installment becomes a `PostedInstallment(kind, parentId, parentCode, connectionId, installmentId, type, number, amount, billId)` handed to `ChargePlanPosting.markPosted` (kinds LOAN, FUND, CONCESSION, RECOVERY, NEW_CONNECTION) or `InvoiceBillingApi.markPosted` (kind MATERIAL_ISSUE); the owners set status POSTED, `postedAt`, `billId`, `runId` and add the amount to the parent's posted amount. Ledger pair per installment (`reference` = parent code: `loanCode`, `fundCode`, `code` (concession), `recoveryCode`, `paymentCode` (new-connection payment), `invoiceCode`): Debit connection **NORMAL** (`Leg.normal(AccountRef.connection(...))`, `connection=true`), Credit connection **LENDING** (`Leg.lending(AccountRef.connectionLending(connectionId, displayName))`, `connection=false` stored per line, D-056), same amount, period = operation period, remark:

| Source | Remark prefix |
|---|---|
| LOAN | `Loan Installment (<type>)` |
| FUND | `Funding Installment (<type>)` |
| CONCESSION | `Concession Installment (<type>)` |
| RECOVERY | `Recovery Installment (<type>)` |
| NEW_CONNECTION | `New Connection Installment (<type>)` |
| MATERIAL_ISSUE | `Material Issue Installment (<type>)` |

All installments of one parent share one `tempTransactionId` in v1; in v2 they belong to the bill's single journal entry (D-BIL-02). Bill fields: `totalLoanAmount`, `totalFundAmount`, `totalConcessionAmount`, `recoveryAmount`, `invoiceAmount` accumulate; `newConnectionAmount` = last parent's amount (Q5).
Concession extra rule: when `concession.postedStatus == SCHEDULE` at selection, `billAdjAmount = concession.concessionAmount`, the concession becomes `POSTED`, and `bill.billAdjustment −= billAdjAmount`.

**R10 Due formulas (methods on `Bill`; copy exactly).**
```
totalLending   = totalLoan + totalConcession + totalFund + recovery + invoice + newConnection
totalPenalty   = redBillPenalty + redBillOther + penalty + penaltyOther + connectionReconnect
dueAmount      = previousBillDueAmount − postedReceiptAmount + connectionReconnect + redBillPenalty + redBillOther
                 + penalty + penaltyOther + totalLending + currentReadingFixedCharge + consumptionCharge + billAdjustment
balanceAmountAt= previousBillDueAmount − postedReceiptAmount + totalPenalty + totalLending + billAdjustment   (no consumption/rental)
```
**R11 Bill fields at generation.** `status=OPEN`, `isOld=false`, `consumptionCharge=0`, `currentReadingFixedCharge=0`, reading fields null, `runningBalance=B or 0`, special notes copied when enabled, `premisesNumber`, `billingZoneId` from the connection.

**R12 Bill code.** The planner reserves `ReferenceSequenceApi.nextBlock(orgId, ReferenceType.BILL_CODE, n)`; codes are the returned strings (`INV-0001`, `INV-9999`, `INV-10000`: 4-digit zero pad, no truncation). Billing has no sequence of its own.

### 4.4 Worked examples (use as unit-test oracles; all `HALF_UP`)
- **E1 normal**: prev closed bill due 1250.00; receipts 500.00 + 250.00 → `postedReceiptAmount=750.00`; no penalty, adjustments, sources. Generation: `dueAmount = 1250 − 750 = 500.00`, `balanceAmountAt=500.00`. After reading (consumption 340.00, fixed rental 120.00): due 960.00.
- **E2 penalty %**: `hasPenalty`, limit 1000, `PERCENTAGE 5`, other charge 25; B = 1250 → penalty 62.50, other 25.00; lines Dr conn 62.50 / Cr 404000, Dr conn 25.00 / Cr 414000; due = 1250 − 750 + 62.50 + 25 = 587.50.
- **E3 red bill NONE**: `hasRedBillPenalty`, limit 2000, `NONE`, `FIXED_AMOUNT 150`, other 40, B = 2400 → red 150.00 / 40.00, `isRedBill=true`; normal penalty not evaluated even if `hasPenalty` and B above its limit.
- **E4 early return (Q1)**: as E3 but condition `NOT_PAID_IN_3_MONTHS`, ledger point 2026-08-15, legacy end Oct 3 2026 → `months = 0 − 7 + 9 = 2` → no red bill, no penalty at all.
- **E4b**: ledger point 2026-07-20 → months = 3 → red penalty applies. (today Wed 2026-11-18, input0=10: diff = |10−11| = 1; end = Date(2026,10,3) → Oct 3.)
- **LegacyEndDate oracles** (C06, C08; values from v1 `bill.service.ts:154-171` run in Node, G-97): Sunday-run today Sun 2026-11-01, `input0=11`: `d0=0`, diff = 0, end = Date(2026,10,0) → **2026-10-31** (previous month). 31st-run today Sun 2026-05-31, `input0=3`: `d0=0`, diff = |3−5| = 2, end = Date(2026,4,0) = Apr 30, `setMonth(1)` → Feb 30 → **2026-03-02** (overflow rolls forward).
- **E5 loan**: installments #0 DOWN_PAYMENT 500 S, #1 INSTALLMENT 300 S, #2 INSTALLMENT 300 S → `has0=hasDown=true`; #0 selected, #1 non-fee with `hasDown` → break ⇒ post 500 only, `totalLoanAmount=500`. Next run: #0 POSTED, `has0=false` → first SCHEDULE #1 ⇒ 300. With `addToBill` on #2 the first run posts 500 + 300(#2) = 800.
- **E6 concession**: `concessionAmount 200` SCHEDULE, installment #1 INSTALLMENT 100 → `totalConcessionAmount=100`, `billAdjustment −= 200`, concession → POSTED; second run: no further reduction.
- **E7 adjustments**: debit 80, credit 30, discount 20 → `billAdjustment = 80 − 30 − 20 = 30.00`, `billDiscount=20.00`.
- **E8 reconnect**: SCHEDULE 1000.00 + CANCELED 500.00 → `connectionReconnectAmount=1500.00` while Q4.
- **E9 rounding**: B = 100.10, 5% → 5.005 → **5.01** (`HALF_UP`); B = 333.33, 2.5% → 8.33325 → 8.33.
- **E10 penalty type NONE (D-044)**: `hasPenalty`, limit 1000, type `NONE`, other charge 25, B = 1250 → `penaltyAmount = 0.00`, `penaltyOtherChargers = 25.00`; one pair Dr conn 25.00 / Cr 414000; no pair for the zero penalty (test C46).

---

## 5. Bill run (Spring Batch)

### 5.1 API and lifecycle
| Method + path | Permission | Idem | Request / response | Errors |
|---|---|---|---|---|
| `POST /bill-runs` | `BILL_FULL` (A-PRM-01: v1 `bill.controller.ts:54-57` had an empty list) | yes | body `{operationMonth, operationYear?, dateToPrint, billingZoneId?}` ⇒ `202 {runId, taskId}` (D-064) | 400 `BILL_IS_ALREADY_PROCESSING` (unique index `ux_bill_run_one_active`; v1 `bill-task.service.ts:109-115`), 400 `NO_CONNECTION_WITH_CLOSED_BILLS`, 400 `VALIDATION_ERROR` |
| `GET /bill-runs` | `BILL_READ` | no | `page`, `pageSize` ⇒ `{count,data}` | |
| `GET /bill-runs/{id}` | `BILL_READ` | no | progress `total/done/failed`, status | 404 `NOT_FOUND` |
| `GET /bill-runs/last-completed` | `BILL_READ` | no | latest run with status `COMPLETED` or `COMPLETED_WITH_ERRORS` | 404 `NOT_FOUND` |
| `POST /bill-runs/{id}/retry-failed` | `BILL_FULL` | yes | `202` | 400 `VALIDATION_ERROR` when the status is not `COMPLETED_WITH_ERRORS|FAILED` |
| `POST /bill-runs/{id}/cancel` | `BILL_FULL` | yes | `202` | 409 `RUN_HAS_CLOSED_BILLS` |

Status map to the v1 `BillTaskStatus` for the legacy field `status`: `PLANNED|PROCESSING|CANCELLING→PROCESSING`, `COMPLETED→COMPLETE`, `COMPLETED_WITH_ERRORS|FAILED|CANCELLED→ERROR`. Legacy aliases `GET /bill-task`, `GET /bill-task/last`, `GET /bill-task/{id}` (v1 `bill-task.controller.ts`) map to the same handlers (same permissions).

### 5.2 Steps
1. **Plan (one transaction, idempotent by `run_id`).** `taskId = TaskIds.next()` (retry on the unique `(org_id, task_id)` collision). Page `ConnectionQuery.pageBillable(orgId, new BillableFilter(zoneId, ActiveStatus.ACTIVE, Set.of()), cursor, 2000)` (keyset, DEV-A04) and subtract in memory the connection ids that have an OPEN, non-old row in `billing.bill` (`excludeConnectionIds` is NOT used: its 5,000 bound, DEV-A08, is too small for large orgs). Order is `(billing_zone_id, premises_number)`. Reserve codes with ONE call `ReferenceSequenceApi.nextBlock(orgId, ReferenceType.BILL_CODE, n)`; the returned strings are the bill codes (no `billing.id_sequence`, D-023). Insert `bill_run_item` rows with pre-generated `Ids.newId()` bill ids and the codes. Set `bill_run.total_items`, `code_first/last`, `request` (jsonb of the original request), status `PROCESSING`. Publish `BillRunStarted` (outbox) and `BackgroundTaskStatusChanged(taskId, WATER_BILL, PROCESSING, createdBy, payload=request, null)` (`publishLocal`). Because bill ids and codes are fixed here, any retry reuses the same ids.
2. **Partitioned step.** `Partitioner` returns one partition per `billing_zone_id` that has `PENDING` items; `TaskExecutorPartitionHandler`, grid size = `min(zones, billing.run.max-parallel=4)`; every worker thread runs inside `TenantContext.runAs(orgId, ...)` (`TenantStepListener`). Batch metadata is `platform.batch_*`. Spring Batch 6 API names are PROVISIONAL until spike S0-9 (T0-SPIKE-C). SQL is `JdbcClient` text blocks (D-081), PROVISIONAL until T0-SPIKE-C and T0-SPIKE-D.
3. **Chunk (size 200, `billing.run.chunk-size`).** Reader: keyset (`where run_id=? and billing_zone_id=? and status='PENDING' and (premises_number,id) > (?,?) order by premises_number,id limit 200`). Processor (per *chunk*, via a `ChunkProcessor` that receives the whole list) does the calls of `06-contracts.md` s4.1, each ONCE per chunk: `ConnectionQuery.getDetails`, `TariffQuery.findAll` (distinct tariff ids), `ChargePlanQuery.loadScheduled`, `ChargePlanQuery.scheduledReconnectFees`, `InvoiceBillingApi.loadScheduled`, `BalanceQuery.latestBalances` (for the balances the run needs), `BalanceQuery.migratedBalance` (only for connections without a previous CLOSED bill), `BalanceQuery.outstandingLegacyCompatBatch` (penalty input, one statement for the chunk, D-054; keeps I08 at ≤ 30 statements), previous-bill query, receipts, adjustments, discounts ⇒ `BillingSnapshot` per item ⇒ `BillCalculator.calculate` (pure). Writer (**one DB transaction per chunk**): (a) `bill` batch insert; (b) `PostingApi.postBatch` with one `PostingCommand(orgId, Book.GENERAL, "BILL:"+billId, null, createdBy, "BILL", billCode, pairs)` per bill (pairs from R4 + R9, periods via `withPeriod`; `PostedEntry.empty()` is accepted); (c) `ChargePlanPosting.markPosted(MarkPostedCommand)` and `InvoiceBillingApi.markPosted(orgId, runId, postedAt, materialIssueInstallments)`; (d) receipts → POSTED (`update … where id = any(?)`), adjustments → POSTED with `bill_id`; (e) `bill_run_item.status='DONE'`; (f) `EventPublisher.publish(BillIssued)` per bill (outbox, same transaction); (g) `bill_run.done_items += n`.
4. **Finish.** All items DONE ⇒ `COMPLETED`; any FAILED ⇒ `COMPLETED_WITH_ERRORS`; step failure after retries on infrastructure ⇒ `FAILED`. Publish `BillRunCompleted|BillRunFailed` (outbox) and `BackgroundTaskStatusChanged(SUCCESS|ERROR)`.

### 5.3 Idempotency, retry, skip
- Posting key per bill `BILL:{billId}`; bill id stable ⇒ a re-executed chunk finds `replayed=true` entries and bill rows exist (`insert … on conflict (id) do nothing`); installments/receipts already POSTED are not selected again because the **chunk is recomputed from `bill_run_item.status='PENDING'` only after verifying existing bills**: before processing, load existing `bill` rows for the chunk's `bill_id`s; those are marked DONE without recomputation.
- Retry: 3 attempts, exponential 500 ms ×2, on `TransientDataAccessException`, `CannotAcquireLockException`, `SQLState 40001/40P01`. No retry on `BusinessException`. The retry API (Framework 7 core retry vs Spring Retry) is chosen by spike S0-10; the sample `RetryTemplate` is PROVISIONAL.
- Non-transient failure of a chunk ⇒ **isolate**: the chunk transaction rolled back, then the same items are processed one by one in individual transactions; an item that still fails ⇒ `bill_run_item.status='FAILED'`, `error` truncated to 2000 chars, `failed_items++`, run continues. Config `billing.run.failure-mode=ALL_OR_NOTHING` instead fails the run and triggers cancel compensation (§5.4) — use to emulate v1.
- `POST /retry-failed`: allowed for `COMPLETED_WITH_ERRORS|FAILED`; resets FAILED items to PENDING and re-launches the job with the same run id (planner skipped because items exist).
- Crash/restart: Spring Batch job repository (`platform.batch_*`) resumes the partition; `PENDING` items continue.

### 5.4 Cancel and compensation
`POST /bill-runs/{id}/cancel` → status `CANCELLING`, `JobOperator.stop`. Pre-check (before stopping): every DONE bill of the run must still be `OPEN`, otherwise `409 RUN_HAS_CLOSED_BILLS`. After the current chunk finishes, a compensation step per DONE item (chunked 200, own transactions): `PostingApi.reverseBatch(List.of(new ReverseCommand(orgId, Book.GENERAL, billCode, "BILL", "Run cancelled", by, "REVBILL:" + billId)))`; `ChargePlanPosting.unpostByBills(orgId, billIds)` and `InvoiceBillingApi.unpostByBills(orgId, billIds)` (they also restore reconnect fees to their prior status and first-posted concessions); receipts and adjustments back to `SCHEDULE` and unlinked; bill `status='CANCELLED'`; run `CANCELLED`, `cancelled_by/at`. Bill codes are not reused. Publish `BillRunCancelled` (outbox) and `BackgroundTaskStatusChanged(ERROR)`.

### 5.5 Events, task notifications and retry handler
- Events (contract records): `BillRunStarted(runId, taskId, operationYear, operationMonth, totalItems, createdBy)`, `BillRunCompleted(… totalItems, failedItems …)`, `BillRunFailed(… error …)`, `BillRunCancelled`, per bill `BillIssued(billId, billCode, connectionId, runId, dueAmount)`, `BillClosed(billId, billCode, connectionId)`. Progress is also polled via `GET /bill-runs/{id}`.
- `BackgroundTaskStatusChanged` (platform shared-kernel event, ASYNC, outbox no) with `TaskType.WATER_BILL` is the only input of the notifications `task_notification` row (v1 `OrgNotification`).
- `WaterBillRetryHandler implements TaskRetryHandler` (`taskType() = WATER_BILL`): `retry(orgId, taskId, storedPayload, actor)` finds the run by `(org_id, task_id)`; for status `COMPLETED_WITH_ERRORS|FAILED` it behaves as `retry-failed`; for `CANCELLED` or any other status it throws `BusinessException(CONFLICT)` (A-BIL-11); it publishes `BackgroundTaskStatusChanged(PROCESSING)` with the SAME task id.

---

## 6. Meter-reading use cases (`billing.reading`)

D-002: billing calls `customers.api.MeterReadingApi` inside its own transaction; customers publishes nothing billing must react to (`MeterReadingRecorded/Reversed` are informational). There is no listener in this package. Endpoints (served by billing because they close/reopen bills and post ledger entries; spec 03 s7):

| Method + path | Permission | Idem | Request / response |
|---|---|---|---|
| `POST /meter-readings` | `CONNECTION_FULL` (A-PRM-01; v1 `meter-reading.controller.ts:38-40` empty list) | yes | `{connectionId, value:int, isEstimated, readingDate?}` ⇒ `201 {readingId, billCode?, consumption, consumptionCharge, fixedRental}` |
| `POST /meter-readings/batch` (mobile; v1 `/by-detailed-dto`) | `CONNECTION_FULL` | yes | `[{id:uuid, connectionId, value:int, isEstimated, rates?}]`, at most 200 items (DEV-A10, D-053) ⇒ `{count, data:[ids]}` = new + ignored + already-existing ids (v1 return). Client `rates` are ignored and never stored (D-CUST-04). |
| `DELETE /meter-readings/{billCode}` | `CONNECTION_FULL` | yes | body `{remark?}` ⇒ `204` |

**`RecordReadingUseCase`** (one transaction):
1. Lock the connection's OPEN, non-old bill (`select … for update`). No OPEN bill: if the connection has at least one bill of any status ⇒ 400 `NO_OPEN_BILL` (single endpoint, v1 `meter-reading.service.ts:303-313`); if it was never billed ⇒ continue and post the charges with an empty reference (v1 `referenceID = ''`). The mobile batch never raises: it **ignores** an item without an OPEN bill and returns its id in the result (v1 `ignoredMeterReadingIds`).
2. `MeterReadingApi.record(new RecordReadingCommand(orgId, connectionId, Ids.newId() (batch: the client id), value, estimated, ReadingStatus.READ, billCode or "", false, actor))`. Customers validates (`NOT_FOUND`, `METER_NOT_ACTIVE`, `NO_PREVIOUS_METER_READING_FOUND`, `INVALID_READING_DIFFERENCE`); `alreadyExisted=true` (batch replay) ⇒ skip the item, no effects.
3. With a bill: set `status=CLOSED`, `currentReading=value`, `previousReading=previousValue`, `currentReadingAt=BusinessClock.now()`, `previousReadingAt=previousAt`, `consumption`, `consumptionCharge=rates.consumptionCharge()`, `currentReadingFixedCharge=rates.fixedRental()` (v1 `meter-reading.service.ts:365-375`).
4. One `PostingCommand(orgId, GENERAL, "READING:"+readingId, null, actor, "METER_READING", billCode, pairs)` with two pairs: Dr connection NORMAL (`AccountRef.connection`) / Cr `FixedAccount.INCOME_CONSUMPTION` remark `Consumption charges` (amount `consumptionCharge`); Dr connection NORMAL / Cr `FixedAccount.INCOME_FIXED_RENTAL` remark `Fixed Rental` (amount `fixedRental`); `referenceId = billCode` (or `""`), period `withPeriod(bill.operationYear, bill.operationMonth)` when a bill exists. Zero-amount pairs are skipped by the ledger rule (`PostedEntry.empty()` is accepted).
5. With a bill: `EventPublisher.publish(BillClosed)` and `publishLocal(MeterReadingBilled)` with `bfBalance = previousBillDueAmount`, `payments = postedReceiptAmount`, `debit = totalLendingAmount + totalPenalty`, `cfBalance = totalDueBalance = dueAmount`, `billMonth = operationMonth`, readings/charges from the bill, contact fields from `ConnectionDetail`/`CustomerView`, `orgSmsName = OrgQuery.getById(orgId).smsName()` (v1 `meter-reading.service.ts:376-392`). SMS delivery never rolls back the posting.

**`ReverseReadingUseCase`** (`DELETE /meter-readings/{billCode}`, one transaction): `MeterReadingApi.reverse(orgId, billCode, remark, actor)` (REVERSED_ALREADY / NOT_FOUND from customers) → the bill with that code must be the **latest CLOSED** bill of its connection, else 409 `BILL_NOT_LATEST` (v1 `getLatestAndClosedBillAndVerify`) → `PostingApi.post` of ONE command (key `REVREAD:{readingId}`, `sourceType METER_READING`, `sourceRef billCode`) with two explicit pairs built from the CLOSED bill: Dr `FixedAccount.INCOME_CONSUMPTION` / Cr connection NORMAL (amount `consumptionCharge`) and Dr `INCOME_FIXED_RENTAL` / Cr connection NORMAL (amount `currentReadingFixedCharge`), `referenceId = "REV/" + billCode`, remarks `Meter Reading Reverse / Consumption charges` and `Meter Reading Reverse / Fixed Rental` (each + ` / <remark>` when given), lines `.withPeriod(bill.operationYear, bill.operationMonth).asReversal()` (v1 `meter-reading.service.ts:145-237`, D-055) → bill back to `OPEN`, reading fields null, `consumptionCharge = currentReadingFixedCharge = 0`.

---

## 7. Receipts, refunds, deposits and other postings

Rules for every operation: one DB transaction; `@Idempotent(required = true)` on every POST/PUT/PATCH/DELETE per `00-ARCHITECTURE.md` s5 (D-082; platform interceptor, no module-specific idempotency code; read-only POSTs excepted); codes from `ReferenceSequenceApi.next(orgId, ReferenceType.X)` (`prefix + zero-pad(n, digits)`: digits 4, `SUPPLIER_REFUND_ID` 3, `SUBSCRIPTION_RETURN_ID` 0 ⇒ `REF_AGT_SUB<n>`); posting through `PostingApi` with `sourceType` = the operation name, `sourceRef = code` and the deterministic key of §2.7 (generated from the aggregate id before posting). Remarks are built by `billing.internal.LedgerRemarks` = v1 `LedgerRemarkUtil` (`combine(...)` trims strings, drops falsy values and joins with `" / "`; `CHEQUE(ref)` = `CHEQUE(ref)` or `""`; `DATE(d, wrapper)` = ISO date (UTC `toISOString().slice(0,10)` in v1; business-date `LocalDate` in v2), wrapped as `Wrapper(date)` when a wrapper is given). Events instead of SMS calls: `publishLocal(ReceiptPosted)`, `publishLocal(AgentDepositPosted)`; a failing notification never rolls back the posting. Error codes keep their v1 status 400 (D-016).

| # | Operation (endpoint) | Permission | Debit | Credit | Rules / v1 source |
|---|---|---|---|---|---|
| P1 | Connection receipt, cash/bank (`POST /connection-receipts`, `cashAccountId` and `connectionId` present) | `@RequiresRole(AGENT, ADMIN, USER)` + `CONNECTION_RECEIPT_FULL` | cash account (`CashAccountQuery.byId`: `accountCode`, name, ASSETS, subtype `currentAssetType`) | connection NORMAL (`AccountRef.connection`) | status `SCHEDULE`; remark = `combine(customerName, description, CHEQUE(chequeReference))`; `connection-receipt.service.ts:275-316`; `created_at` is the receipt posting time and `postedAt`/`rescheduledAt`/`repostedAt` are dropped (D-072); then `publishLocal(ReceiptPosted)` (`channel` BANK for bank accounts, CASH otherwise) |
| P2 | Unrecognized receipt (`connectionId` empty) | same | cash account | `FixedAccount.LIABILITY_RECEIPT_UNRECOGNIZED` (`200000`) LIABILITY | remark = `combine(description, DATE(unrecognizedPaymentDate,'Payment Date '), CHEQUE(chequeReference))`; `:237-274`; stored with `connection_id` null |
| P3 | Agent receipt (caller role AGENT, no `cashAccountId`) — `Book.GENERAL` | same | agent liability `agent.agentCode` (LIABILITY, name = agent name) | connection NORMAL | requires `abs(BalanceQuery.balance(GENERAL, agentCode, NORMAL)) >= amount` else 400 `NO_SUFFICIENT_CREDIT_AMOUNT`; stores `agentId`, `agentCommission = agent.commission` (`PartyQuery.agentByUserId`); `:110-143,170-194`; `channel` AGENCY |
| P3b | same receipt — `Book.AGENT`, key `RECAGT:{receiptId}` | same | `agent.agentSubscriptionCode` (ASSETS) amount `agent.commission` | `AgentBookAccounts.ADMIN_ACCOUNT` (`199000`) | check Q11: throw 400 `NO_SUFFICIENT_SUBSCRIPTION_AMOUNT` when `balance < 0 && balance > agent.creditLimit`; `:196-231` |
| P4 | Receipt reversal (`POST /connection-receipts/{id}/reverse` `{remark}`) | `CONNECTION_RECEIPT_FULL`, additionally `RECEIPT_REVERSAL_AFTER_POSTED` when the receipt status is POSTED | — | — | `PostingApi.reverse(ReverseCommand(orgId, GENERAL, receiptCode, "RECEIPT", remark, by, "REVREC:{id}"))` once (skip if `reversedAt`); agent receipt: `Book.AGENT` pair Dr `199000` / Cr `agentSubscriptionCode` amount `receipt.agentCommission ?? agent.commission`, reference `REV/<code>`; if status was POSTED and the caller is AGENT ⇒ 400 `CANNOT_REVERSE_POSTED_RECEIPT`; if was POSTED ⇒ insert `bill_adjustment` (debit = amount, credit 0, `reference_id = 'REV/<code>'`); `transactionStatus=REVERSED`, `reversedAt/By/Remark`; status ⇒ `CANCELED` (Q7); already reversed (`transaction_status` REVERSED) ⇒ 400 `REVERSED_ALREADY` **[D-BIL-10, INTENTIONAL: v1 repeated the agent-commission pair and overwrote `reverseRemark/reversedBy/reversedAt`, because the guard is commented out, `connection-receipt.service.ts:476-478`, `:489-547`; flag `softwater.billing.receipt.allow-repeat-reversal=false`, true reproduces v1 (guard skipped, agent pair posted again, ledger reversal still skipped by the `reversedAt` guard, no second adjustment)]**. `:467-571` |
| P5 | Agent deposit receipt (`POST /agent-deposits`) | `AGENT_FULL` | cash account | agent liability `agent.agentCode` | 400 `NO_AGENT_FOUND_FOR_GIVEN_AGENT_ID`; `publishLocal(AgentDepositPosted)` with `balanceAfter = −(priorBalance − amount)`; reversal `POST /agent-deposits/{id}/reverse` (`AGENT_FULL`) via `reverse(...,"AGENT_DEPOSIT",...)`, `CANNOT_REVERSE_POSTED_RECEIPT` check; a second reversal of a deposit receipt (`transaction_status` REVERSED) ⇒ 400 `REVERSED_ALREADY` [D-BIL-10, INTENTIONAL, same flag as P4; v1 guard commented out at `agent-deposit-receipt.service.ts:231-232`]. `agent-deposit-receipt.service.ts:56-260` |
| P6 | Agent deposit refund (`POST /agent-deposit-refunds`) | `AGENT_FULL` | agent liability `agent.agentCode` | cash account | `agent-deposit-refund.service.ts:36-117` |
| P7 | Subscription receipt (`POST /subscription-receipts`) — `Book.AGENT` | `AGENT_FULL` | `AgentBookAccounts.CASH_OR_BANK` (`102001`, "Cash or Bank") | `agent.agentSubscriptionCode` | `subscription-receipt.service.ts:39-106` |
| P8 | Subscription refund (`POST /subscription-refunds`) — `Book.AGENT` | `AGENT_FULL` | `agent.agentSubscriptionCode` | `102001` | `subscription-refund.service.ts:33-99` |
| P9 | Voucher (`POST /vouchers`), per expense line | `EXPENSE_FULL`; reverse `POST /vouchers/{id}/reverse` `VOUCHER_REVERSAL` | expense category account (`ExpenseCategoryQuery.byId`, EXPENSE, subtype `type`), period = `expense.operationYear/Month` | cash account | one entry per voucher, shared reference `voucherCode`; `totalAmount = Σ amount`, `totalPaid = totalAmount`, discount 0; reversal 400 `REVERSED_ALREADY` if already reversed. `voucher.service.ts:50-300` |
| P10 | Supplier voucher (`POST /supplier-vouchers`), per line | `EXPENSE_FULL`; reverse `VOUCHER_REVERSAL` | supplier liability `supplierAccountCode` (`PartyQuery.supplier`) amount `paidAmount` | cash account amount `paidAmount` | extra pair when `discountReceived ≠ 0`: Dr supplier liability / Cr `FixedAccount.INCOME_DISCOUNT_RECEIVED` (`413000`) amount `discountReceived`; `amount = paid + discount`. `supplier-voucher.service.ts:86-260` |
| P11 | Supplier refund (`POST /supplier-refunds`), per detail | `EXPENSE_FULL`; reverse `VOUCHER_REVERSAL` | cash account amount `receivedAmount` | supplier liability `supplier.accountCode` | extra pair when `discountGiven ≠ 0`: Dr `FixedAccount.EXPENSE_DISCOUNT_GIVEN` (`599001`) / Cr supplier liability. `supplier-refund.service.ts:43-230` |
| P12 | Cash transfer (`POST /cash-transfers`) | `CASH_ACCOUNT_FULL` | `to.accountCode` | `from.accountCode` | pre-check: `BalanceQuery.outstandingLegacyCompat(from)` (D-004/V-029), missing = 0; `amount > balance` ⇒ 400 `NOT_ENOUGH_CASH_TO_TRANSFER`. Code `IAT-nnnn`. `cash-transfer.service.ts:27-110`. When the source account has no ledger line the balance is 0 and any `amount > 0` answers 400 `NOT_ENOUGH_CASH_TO_TRANSFER` **[D-BIL-11, INTENTIONAL: v1 raised a TypeError (500 `UNEXPECTED_ERROR`) because `latest.balance` was read on an undefined row, `cash-transfer.service.ts:49-53`]** |
| P13 | Cash interest (`POST /cash-interests`) | `CASH_ACCOUNT_FULL` | `account.accountCode` | `FixedAccount.INCOME_CASH_INTEREST` (`450000`, typed ASSETS while Q8) | code `INT_IN-nnnn`. `cash-interest.service.ts:30-110` |
| P14 | Unrecognized-receipt settlement (`POST /receipt-unrecognized`, `GET /receipt-unrecognized/balance`) | `CONNECTION_RECEIPT_FULL` (both) | `200000` LIABILITY (fixed) | connection NORMAL | **read from v1 on 2026-11-15, see below** |

Reads for the tables above: each resource below has `GET /<resource>?page&pageSize` (`{count,data}`, newest first) and `GET /<resource>/{id}` (404 `NOT_FOUND`), with this permission: `/connection-receipts` (`CONNECTION_RECEIPT_FULL`; v1 `GET connection-receipt`); `/agent-deposits`, `/agent-deposit-refunds`, `/subscription-receipts`, `/subscription-refunds` (`AGENT_READ`; v1 `GET agent-deposit-receipt`, `agent-deposit-refund`, `subscription-receipt`, `subscription-refund`); `/vouchers`, `/supplier-vouchers` (`EXPENSE_READ`; v1 `GET voucher`, `GET voucher-supplier` paged, `ledger-service/src/voucher/supplier-voucher/supplier-voucher.controller.ts:35-44`); `/fund-vouchers` (`FUND_READ`). Owners: BILL-12 (`/connection-receipts`), BILL-14 (agent deposits, refunds, subscriptions), BILL-15 (`/vouchers`, `/supplier-vouchers`), BILL-19 (`/fund-vouchers`); each owner adds its routes to test `IT-API-BILL-READS-1` (every list and by-id route: paging, tenant isolation, 404).

**P14 in detail (D-047; v1 `ledger-service/src/connection-receipt/receipt-unrecognized.service.ts:52-138`, controller `receipt-unrecognized.controller.ts:22-37`).** `POST /receipt-unrecognized` body `{receiptId, connectionId, remark?}`:
1. `code = ReferenceSequenceApi.next(orgId, UNRECOGNIZED_SETTLE_RECEIPT_ID)` (prefix `" UN/REC-"` with a leading space, 4 digits).
2. Load the connection receipt (`findOneOrFail`: 404 `NOT_FOUND`). **New in v2** (A-BIL-02, D-047): when `unrecognized_receipt_settle_code` is already set ⇒ 409 `CONFLICT` (v1 allowed settling twice). v1 does not check that the receipt was unrecognized (`connection_id` null); v2 keeps that (A-BIL-23).
3. Set on `billing.connection_receipt`: `unrecognized_receipt_settle_code = code`, `unrecognized_receipt_settle_date = now`, `unrecognized_receipt_remark = remark`, `unrecognized_receipt_settled_by = actor`, `connection_id = request.connectionId`. The receipt status is not touched (it stays `SCHEDULE`, so the next bill run of that connection consumes it, R6).
4. `cashAccount = CashAccountQuery.byId(receipt.cash_account_id)`; `accDetails = [name, accountCode, type].filter(Boolean).join(' / ')`.
5. `remark = combine("Receipt Account - " + accDetails + ",\n        \n      Settled Date – " + y + " - " + m + " - " + d + ", Remark " + (remark ?? "-"), DATE(unrecognizedPaymentDate))` — the first argument is the v1 template literal with its literal line breaks, 8 and 6 leading spaces and the en dash `–`; keep it byte-for-byte in a constant `UNRECOGNIZED_SETTLE_REMARK_TEMPLATE` (golden master compares remarks); `y/m/d` = year, month (1-12, no padding), day of month of the settle date in the business zone.
6. Post ONE pair, `hasFinancialPeriod=false` (no `withPeriod`): Dr `FixedAccount.LIABILITY_RECEIPT_UNRECOGNIZED` (`200000`, LIABILITY, fixed) amount `receipt.amount`, Cr connection NORMAL (`AccountRef.connection(connectionId, connectionId)`, v1 `accountName = connectionId`) amount `receipt.amount`; `referenceId = code`; `sourceType = "UNRECOGNIZED_SETTLE"`, `sourceRef = code`; key `UNREC:{receiptId}`.
7. `GET /receipt-unrecognized/balance` = `BalanceQuery.balance(orgId, GENERAL, "200000", Stream.NORMAL)` (v1 `getBalance(orgId, code, false, null, false)`; missing ⇒ `0.00`), returned as a Money string.
The v1 table `receipt_unrecognized` is unused (create/find code commented out at `:140-190`): v2 has no such table; the settlement columns live on `billing.connection_receipt`.

---

## 7A. Plan-creation postings (customers events → billing sync handlers)

Pattern (D-004 rows 1-6, `06-contracts.md` s4.4): customers writes the plan and calls `publishLocal(<Event>)`; the handler is `@EventListener` + `@Transactional(propagation = MANDATORY)` (so it joins the customers transaction; a posting failure rolls the plan back). Each handler builds ONE `PostingCommand(orgId, Book.GENERAL, key, null, event.actor(), sourceType, sourceRef, pairs)` with the key of §2.7, `referenceId` = the plan code, no `withPeriod` (v1 `hasFinancialPeriod` default ⇒ "now"). `Lend` = `Leg.lending(AccountRef.connectionLending(connectionId, connectionName))` (v1 `isLending=true, isConnection=false`); `Norm` = `Leg.normal(AccountRef.connection(connectionId, connectionName))`; fixed legs via `AccountRef.fixed(FixedAccount.X)`. "Service/Document" pairs exist only when the amount is `> 0`. All amounts are the event's `Money`.

| # | Event → handler | Pairs in this order (Debit / Credit, amount) | Remark | v1 source |
|---|---|---|---|---|
| P15 | `LoanCreated` → `LoanPostingHandler`; `sourceType LOAN`, `sourceRef loanCode` | (1) `serviceCharge`: Dr Lend / Cr `INCOME_SERVICE_CHARGE` (`406000`); (2) `documentCharge`: Dr Lend / Cr `INCOME_DOCUMENT_CHARGE` (`408000`); (3) `interestAmount`: Dr Lend / Cr `INCOME_LOAN_INTEREST` (`411000`); (4) `discountAmount`: Dr `EXPENSE_DISCOUNT_GIVEN` (`599001`) / Cr Lend; (5) principal `loanAmount` (always): Dr Lend / Cr cash account `CashAccountQuery.byId(currentAssetAccountId)` (ASSETS, name, normal leg, subtype null as v1) | `combine(remark, CHEQUE(chequeReference))` on every pair | `loan.service.ts:194-375` |
| P16 | `FundCreated` → `FundPostingHandler`; `FUND` | (1) `fundAmount` (always): Dr Lend / Cr `AccountRef.named(creditAccountCode, LIABILITY, creditAccountName)`; (2) `serviceCharge`: Dr Lend / Cr `406000`; (3) `documentCharge`: Dr Lend / Cr `408000` | `description` | `fund.service.ts:195-300` |
| P17 | `RecoveryCreated` → `RecoveryPostingHandler`; `RECOVERY` | (1) `charge` (always): Dr Lend / Cr `AccountRef.named(creditAccountCode, INCOME, creditAccountName)`; (2) `serviceCharge`: Dr Lend / Cr `406000`; (3) `documentCharge`: Dr Lend / Cr `408000` | `description` | `recovery.service.ts:225-335` |
| P18 | `ConcessionApproved` → `ConcessionPostingHandler`; `CONCESSION` | (1) `concessionAmount` (always): Dr Lend / Cr Norm, remark `combine('CONCESSION', description, concessionAmount, customerName)` (amount rendered as the plain decimal with 2 places, e.g. `200.00`, A-BIL-15); (2) `serviceCharge`: Dr Lend / Cr `406000`; (3) `documentCharge`: Dr Lend / Cr `408000`, remark `description` | as stated | `concession.service.ts:60-190` |
| P19 | `NewConnectionPaymentCreated` → `NewConnectionPaymentPostingHandler`; `NEW_CONNECTION_PAYMENT`, `sourceRef paymentCode` | (1) `amount` (always): Dr Lend / Cr `INCOME_NEW_CONNECTION` (`412000`, fixed); (2) `serviceCharge`: Dr Lend / Cr `406000`; (3) `documentCharge`: Dr Lend / Cr `408000` | `remark` | `connection/connection.service.ts:455-575` |
| P20 | `ConnectionReconnected` → `ReconnectFeePostingHandler`; `RECONNECT`, `sourceRef reconnectCode` | only when `fee > 0`: Dr Norm / Cr `INCOME_RECONNECTION` (`403000`) amount `fee`; `fee = 0` ⇒ no posting | `Connection Reconnection Fee` | `connection-disconnect-reconnect.service.ts:160-185` |

Tests: unit `PC-P15` … `PC-P20` (given event → exact `PostingPair` list, order, accounts, remarks, `lending` flags, zero-amount omissions); integration `IT-PLAN-1` (each event published inside a customers-style transaction → ledger lines present), `IT-PLAN-2` (a `FakePostingApi` that throws → the publishing transaction rolled back, nothing persisted), `IT-PLAN-3` (replay with the same event → `replayed=true`, no duplicate lines).

---

## 7B. Reconnect, fund voucher, credit invoice, income, balance migrator

All paths under `/v1/orgs/{orgId}`; all POSTs `@Idempotent(required = true)` per `00-ARCHITECTURE.md` s5 (D-082).

| # | Feature (endpoint) | Permission | Behaviour (v1 source) |
|---|---|---|---|
| R | **Reconnect** `POST /connections/{connectionId}/reconnect` | `CONNECTION_FULL` | `ReconnectConnectionUseCase`: `ConnectionQuery.find` (404 `NOT_FOUND`) → `balance = BalanceQuery.balance(orgId, GENERAL, connectionId, Stream.NORMAL)` (v1 `getBalance(orgId, con.id)`: isLending false, isOld false); `balance > 0` ⇒ 400 `CANNOT_RECONNECT_SINCE_BALANCE_IS_POSITIVE` with `params.balance` → `ConnectionLifecycleApi.reconnect(orgId, connectionId, actor)` (customers checks `DEACTIVATED` → 400 `CONNECTION_ALREADY_NOT_DISCONNECTED`, creates the reconnect fee row, publishes sync `ConnectionReconnected`) → P20 posts the fee. Response `ReconnectResult{reconnectId, code, fee}`. Order of checks = v1 (balance first). `connection-disconnect-reconnect.service.ts:98-190` |
| P21 | **Fund voucher** `POST /fund-vouchers/{fundCategoryId}` (`GET /fund-vouchers/{fundCategoryId}?from&to&page&pageSize`) | `FUND_FULL` (`FUND_READ` for GET) | body `{cashAccountId, paymentMethod, reason, chequeReference, amount, remark, payeeAccountNumber, payeeName}`. Code `FNVOU-nnn` (`ReferenceType.FUND_VOUCHER`, prefix `FNVOU-`, 3 digits, D-049). Stores `billing.fund_voucher` with the fund category snapshot from `PartyQuery.fundCategory(orgId, fundCategoryId)` → `FundCategoryView(id, fundCode, name)` (D-050; unknown id ⇒ 404 `NOT_FOUND`). ONE pair, reference = code: Dr `AccountRef.named(fundCategoryCode, LIABILITY, fundCategoryName)` amount / Cr cash account (`CashAccountQuery.byId`, ASSETS, subtype `currentAssetType`) amount; remark = `["Fund Voucher", payeeName, payeeAccountNumber, remark].filter(Boolean).join(" / ")` (NOT `combine`); `sourceType FUND_VOUCHER`. v1 `fund-voucher.service.ts:35-126`. Errors propagate exactly as v1 (`fund-voucher.service.ts:40` returns the transaction promise without `await`, so its `catch` at `:110` is unreachable for async failures); success returns an empty body. No difference from v1, no diff decision (D-088; A-BIL-17 withdrawn). |
| P22 | **Credit invoice** `POST /credit-invoices` | `INVOICE_FULL` | body `{connectionId, details:[{type, amountType, amount, description?}]}`; `type` ∈ NEW_CONNECTION_FEE, MATERIAL_CONNECTION, MAINTENANCE_CHARGE, OTHER_CHARGES; `amountType` ∈ LENDING_BALANCE, INSTALLMENTS_ON_THE_NEXT_BILL, CUSTOM_AMOUNT. Code `CRINV-nnn` (`ReferenceType.CREDIT_INVOICE_ID`, D-049). `total = Σ amount`. Stores `credit_invoice` + `credit_invoice_detail`. **No ledger posting** (v1 `credit-invoice.service.ts:24-69` posts nothing). v1 returns the bare code string and never stores `description` (the create call omits it); v2 returns `201 {id, code}` and stores `description` (A-BIL-16). The v1 `GET` routes are stubs and are not ported. |
| P23 | **Income** `POST /incomes` | `EXPENSE_FULL` (A-PRM-01; v1 JWT only) | body `{amount, paymentMethod, chequeReference?, cashAccountId, incomeAccountId, date:LocalDate, remark}`. Code `INC-nnnn` (`ReferenceType.INCOME_ID`). Stores `billing.income`. ONE pair, reference = code: Dr cash account (ASSETS, subtype `currentAssetType`) / Cr income account `IncomeAccountQuery.byId` — typed **ASSETS** as v1 (Q18, flag `q18IncomeLegTypedAssets`, A-BIL-14), no subtype, name = account name; remark = `combine(remark, DATE(date), CHEQUE(chequeReference))` (no wrapper on `DATE`); `sourceType INCOME`. v1 `income.service.ts:37-110`. |
| P24 | **Meter-reading-and-balance migrator** `POST /meter-reading-and-balance-migrator` | `BILL_FULL` (A-PRM-01; v1 `@RequirePermissions()` empty) | body array `[{connectionId, initialMeterReading?:int, accountBalance?}]`, at most 200 items (DEV-A10, D-053); response = array of failed records `[{connectionId, initialMeterReading, accountBalance, error}]` (v1 return). One transaction. `referenceId = "MI_BAL-nnn"` (`ReferenceType.METER_READING_AND_BALANCE_MIGRATOR`, prefix `MI_BAL-`, 3 digits, D-049) allocated lazily at the FIRST successful record (v1 reads the next id up front and advances the counter only if at least one record succeeded: a fully failed request consumes no number). Per record: (a) `ConnectionQuery.exists` false ⇒ error `Connection ID not found!`; (b) if `accountBalance` is non-zero: `balance = BalanceQuery.balance(GENERAL, connectionId, NORMAL)` (v1 `getBalance(isOld:false)`); `abs(balance) > 0` ⇒ error `Account Balance is <balance>!` and the whole record is skipped (no meter step); otherwise a pair with `abs(accountBalance)`: positive ⇒ Dr connection NORMAL (`accountName = connectionId`) / Cr `FixedAccount.EQUITY_INITIAL_BALANCE` (`301000`); negative ⇒ Dr `301000` / Cr connection NORMAL; remark `Initial Balance`; reference = `referenceId`; (c) if `initialMeterReading` is not null (0 counts): `MeterReadingApi.recordMigrated(orgId, connectionId, initialMeterReading, referenceId, actor)` (customers creates the MIGRATED baseline reading, and the water/connected meter when the connection has none, as v1 did, A-BIL-18); (d) log row `meter_reading_balance_migration_log` with `account_balance = abs(...)` when non-zero (Q15, v1 reassigns the absolute value before logging). All pairs of the request go in ONE `PostingCommand` key `MIBAL:{referenceId}` (`sourceType BALANCE_MIGRATION`); no command when there are no pairs. `meter-reading-and-balance-migrator.service.ts:38-215`. Later bill runs find the opening balance through `BalanceQuery.migratedBalance` (reference prefix `MI_BAL-`). |

Tests: `PC-P21` … `PC-P24` unit (pairs/remarks), `IT-R-1` reconnect (positive balance → 400 and no state change; zero balance → reconnected, fee posted, fee 0 → no posting), `IT-P24-1` (error strings, lazy code allocation, negative balance side), `IT-P22-1` (no ledger rows written), `IT-P21-1` (wrong cash account → rollback, voucher not stored).

---

## 7C. Operator-entry invoice adjustments (`account.OperatorEntryAdjustmentListener`)

`@EventListener` + `@Transactional(MANDATORY)` on `ledger.api.event.OperatorEntryApproved` (ledger posts and calls `publishLocal`; a failure rolls the approval back). For every `ApprovedLine` with `connection == true`, insert a `billing.bill_adjustment` row: `connection_id = line.accountCode`, `debit_amount = line.debit`, `credit_amount = line.credit`, `reference_id = line.referenceId`, `status = SCHEDULE`, `bill_id` null (v1 `operator-ledger-entry.service.ts:62-95`, `invoice-adjustment.service.ts:create`). The next bill run consumes them (R8). There is no billing event named `InvoiceAdjustmentCreated`. Tests `IT-OEA-1` (connection line creates a row), `IT-OEA-2` (non-connection lines create nothing), `IT-OEA-3` (listener failure rolls back the approval), `E2E-BILL-14`.

---

## 7D. Adapters and account listeners (`billing.account`)

- **`LedgerDirectoryAdapter implements ledger.api.spi.LedgerDirectory`**: `users(ids)` = `UserApi.displayNames` mapped to `UserSummary(id, displayName)`; `connectionNames(orgId, codes)` = `ConnectionQuery.displayNames`; `agentAccountCode(orgId, agentUserId, book)` = `PartyQuery.agentByUserId(...)` → `agentCode` for `Book.GENERAL`, `agentSubscriptionCode` for `Book.AGENT`, `Optional.empty()` when no agent. Test `IT-LDIR-1` (with `FakePartyQuery`).
- **`AccountMasterListener`** (`AccountDefined`, `AccountRenamed`, `AccountDeactivated`; sync, MANDATORY): `AccountRegistryApi.register(orgId, Book.GENERAL, AccountRef.typed(accountCode, AccountType.ofCode(ledgerAccountType), accountName, subtype), parentCode, true)` with the chart parent from the v1 chart (`ledger-service/src/chart-of-account/chart-of-account.service.ts`): CASH_ACCOUNT → `101000` (`ASSET_CASH_ACCOUNT`) when subtype `CASH_ACCOUNT`, `102000` (`ASSET_BANK_ACCOUNT`) when `BANK_ACCOUNT`; EXPENSE_CATEGORY → `501000` PRODUCTION, `502000` ADMINISTRATION, `503000` MARKETING, `504000` FINANCE, `505000` MAINTENANCE, `506000` OTHER; INCOME_ACCOUNT → `430000` OPERATION, `450000` NON_OPERATION. Rename ⇒ `rename`, deactivate ⇒ `deactivate`. **Opening balance** (v1 `current-asset-account.service.ts:66-105`): for `kind = CASH_ACCOUNT` and `openingBalance > 0`: `PostingCommand(…, key "OPENING:"+masterId, sourceType "OPENING_BALANCE", sourceRef openingReferenceId)` with one pair Dr the account (ASSETS, subtype) / Cr `FixedAccount.EQUITY_INITIAL_BALANCE`, `referenceId = openingReferenceId`, remark `"Opening Balance for " + accountName`.
- **`PartyAccountListener`** (`PartyAccountChanged`; sync, MANDATORY): `kind` → book/type/parent: `CONNECTION` → GENERAL, ASSETS, `AccountRef.connection(code, name)`, no parent; `AGENT_LIABILITY` → GENERAL, LIABILITY, parent `203000`; `SUPPLIER` → GENERAL, LIABILITY, parent `201000`; `FUND_CATEGORY` → GENERAL, LIABILITY, parent `202000`; `AGENT_SUBSCRIPTION` → `Book.AGENT`, ASSETS, no parent. `action` DEFINED/RENAMED/DEACTIVATED → `register/rename/deactivate`.
- **`IncomeCategoryAccountMap`** (`billing.internal.accounts`, D-058): the v1 second map of `libs/common/src/constants/fixed-account-type.ts` (income account type → `FixedAccount`), owned by billing; `PartyAccountListener` follows the D-068 name rules (connection name = `formatMemberName(customer)`, RENAMED on customer rename or transfer; `rename` changes `ledger.account.name` only).
- **`OrgCreatedListener`** (`OrgCreated`; sync, MANDATORY): `AccountRegistryApi.seedFixedAccounts(orgId)`.
Tests: `IT-ACC-1` (one event of each kind → registry call with the right parent), `IT-ACC-2` (opening balance posting, replay-safe), `IT-ACC-3` (cash account with `openingBalance = 0` posts nothing), `IT-ACC-4` (OrgCreated seeds).

---

## 8. Read and print APIs (shape-compatible with v1)

| Method + path | Permission | Notes |
|---|---|---|
| `GET /bills?runId&connectionId&status&operationMonth&operationYear&page&pageSize` | `BILL_READ` | `{count,data}`; each item = v1 `convertToDto` output: all bill columns (money as strings, readings as integers) plus `balanceAmountAt`, `dueAmount`, `totalLendingAmount`, `isLatestClosed` (single `row_number()` query, not a call per row) and `connection` details when `connectionId` is omitted (bulk `ConnectionQuery.getDetails`). Order `premises_number desc, created_at desc`. `pageSize` > 200 ⇒ 400 `VALIDATION_ERROR`. |
| `GET /connections/{connectionId}/bills/open` | `BILL_READ` | v1 `/last/:connectionId` (`bill.service.ts:1235-1247`: newest `OPEN`, `is_old=false`); `204 No Content` when there is none (v1 answered 200 with an empty body, A-BIL-29) |
| `POST /bills/by-billing-zones` | `BILL_READ` | body `{billingZoneIds, limit≤1500, cursor?}` ⇒ keyset `{data,nextCursor}` of OPEN bills (v1 returned all). **Read-only POST: not `@Idempotent`.** Limit up to 1,500 = DEV-A01. |
| `POST /bills/print` | `BILL_READ` | body `BillPrintDto {option PRINT_ALL|PRINT_BY_BILLING_ZONE, billingZones?, lastPrintedBillAccountNumber?, printUntilThisAccountNumber?, runId (v1 billTaskId), operationYear?, operationMonth?, billStatus?, isRedBill?, limit≤1500 (DEV-A01), cursor?}` ⇒ `{setup, data[], nextCursor}`; read-only POST: not `@Idempotent`. |
| `POST /bills/print/{billId}` | `BILL_READ` | single `{setup, data}`; read-only POST |
| `GET /bill-month-wise`, `GET /bill-month-wise/{year}/{month}/{runId}` | `BILL_READ` | v1 `getMonthWiseInsight`: grouped counts/amounts by operation month with created-by names from `UserApi.displayNames` |
| `GET /connections/{connectionId}/next-installments` | `BILL_READ` | preview of the next bill's installments: `ChargePlanQuery.loadScheduled` + `InvoiceBillingApi.loadScheduled` + `InstallmentSelector` (replaces inventory's removed `nextInstallments`) |

`setup` = `BillPrintQuery.get(orgId)` (identity). Print: ordering `premises_number asc`; range filter on premises number between the bills of the two account numbers (`from < p ≤ to`, open ends allowed); `BillPrintDataModel` fields exactly as v1 (`common/model/bill-print.model.ts`) including the numbered `CHARGE_FOR_CONSUMPTION_01..09`, `NUMBER_OF_UNIT_CONSUMED_01..09`, `TARIFF_BLOCK_01..09`, `UNIT_RATE_01..09`, `*_1` duplicates, `BANK_SLIP_*`.
Population rules (v1 `bill-get.service.ts:372-560`): `balanceAmountAt` per R10; `SURCHARGES_AND_INTEREST = penalty + redBillPenalty + penaltyOther + redBillOther + reconnect`; `INSTALLMENTS = totalLoan + totalFund`; `TOTAL_RECEIPTS_AMOUNT = totalLendingAmount` (v1 naming quirk, keep); `TOTAL_AMOUNT_DUE_GRAND_TOTAL = dueAmount.toFixed(2)` and `CHARGES_FOR_WATER_CONSUMED`, `MONTHLY_FIXED_RENTAL`, `FIXED_RENTAL_PLUS_CONSUMPTION_TOTAL` only when status ≠ OPEN; for OPEN bills `consumptionCharge`/`fixedCharge` come from the previous reading's rates; `RENTAL_PREVIOUS_MONTH` and `TOTAL_PREVIOUS_MONTH` from the previous CLOSED bill (`created_at <` run start, different run). Fetch strategy: batches of 1500 bills, connections in chunks of 2000 via `ConnectionQuery.getDetails`, readings via `ReadingQuery.latestByConnection(orgId, ids, 3)` and `ReadingQuery.byReferenceIds(orgId, closedBillCodes)`, previous bills with one `row_number()` query.

### 8.1 Discounts, special note, adjustments
| Method + path | Permission | Idem | Notes |
|---|---|---|---|
| `PUT /bill-discounts/setting` | `BILL_DISCOUNT_FULL` | yes | `{enabled}` ⇒ upsert `bill_discount_setting` (v1 `bill-discount/*`) |
| `PUT /bill-discounts/{connectionId}` | `BILL_DISCOUNT_FULL` | yes | `{discount}` ⇒ upsert; unique `(org_id, connection_id)` (D-BIL-08) |
| `GET /bill-discounts` | `BILL_DISCOUNT_READ` | no | `{setting, data}` paged |
| `PUT /bill-special-note` | `BILL_FULL` | yes | five text boxes + `enabled` (v1 `bill-special-note/*`) |
| `GET /bill-special-note` | `BILL_READ` | no | |

`bill_adjustment` rows are created only by billing code: receipt reversal (P4) and `OperatorEntryApproved` (§7C). No REST create endpoint (v1 controller methods are commented out).

---

## 8A. Read models and `withBalance` facades (`billing.report`)

Billing owns these because they need billing tables plus ledger reads (D-004 row 12, DEV-B07). v1 sources: `ledger-service/src/budget/*`, `dashboard/*`, `agent-report/*`, `p-and-l/p-and-l.controller.ts:52-83`. Permissions: v1 had NONE on budget/dashboard/p-and-l/agent-report (A-PRM-01 defaults below).

| Method + path | Permission | Behaviour |
|---|---|---|
| `GET /budget?from&to` | `LEDGER_READ` | `{receipts, otherDebits, deposits, expenseVouchers, supplierVouchers, fundVoucher, agencyRefunds}` (v1 `BudgetDto`, each money as string). `receipts`: connection receipts with `created_at` in `[from,to]`, `agent_id` null, `status ≠ CANCELED`, grouped by cash account ⇒ `{accountCode, name, amount}`. `deposits`: agent deposit receipts in range with `transaction_status ≠ 'CANCELED'` (always true: the value set is SUCCESS/REVERSED, so reversed deposits are included, v1 quirk Q17b) per agent with total > 0 ⇒ `{accountCode: agentCode, name, amount}`. `expenseVouchers`: vouchers in range ⇒ `{code: voucherCode, children: per expense category {name, accountCode, amount = Σ amount}}`. `otherDebits`: when Σ `cash_interest.amount` with `date` in range `> 0` ⇒ `[{accountCode: '', name: 'Bank Interest', amount}]`. `supplierVouchers`: supplier vouchers in range ⇒ `{code, children: GRN lines {name: "<productName>/<unitCost>*<initialQty> Qty", accountCode: GrnLine.productCode, amount: GrnLine.totalCost}}` via `GrnSummaryApi.summaries(orgId, grnIds, true)` (chunks of 500; D-052). `fundVoucher`: fund vouchers in range ⇒ `{code, children:[{name: [categoryName, reason, remark].join('\n'), accountCode: fundCategoryCode, amount}]}`. `agencyRefunds`: **always `[]`** (v1 bug Q17: `amount2` is never incremented; flag `q17BudgetAgencyRefundsEmpty`, default true). `from/to` are instants (ISO-8601); a date-only value is the start of that day in the business zone (A-BIL-19). |
| `GET /dashboard?from&to&forceRefresh=false` | `LEDGER_READ` | `ConnectionQuery.counts` ⇒ `allNumberOfConnection, pendingConnection, activeConnection, disconnectedConnection`; `pAndL = ProfitAndLossQuery.profitAndLoss(orgId, YearMonth(from), YearMonth(to), false)` mapped to `{name, isFixedAccount, type (1..5), accountCode, balance}`; `latestBillTask` = newest `bill_run` (by `created_at`) in the v1 `BillTask` legacy shape; `openBillInsight`/`closedBillInsight` = month-wise insight for the latest run's operation year/month for status OPEN / CLOSED; `readingSum/Avg/Max/Min` = `SUM/AVG/MAX/MIN(consumption)` of CLOSED bills with `consumption > 0` for the month of `closedBillInsight ?? openBillInsight` (0 when none; numbers). **Cache (Q16):** Caffeine `expireAfterWrite` 1 h keyed by org ONLY (v1 `DashboardDataStore`: `from/to` are ignored on a cache hit); `forceRefresh=true` bypasses; flag `q16DashboardCacheIgnoresRange`. |
| `GET /p-and-l/production-cost?fromYear&fromMonth&toYear&toMonth` | `P_AND_L_READ` | `{data, readingSum, readingAvg, readingMax, readingMin}`; `data = ProfitAndLossQuery.profitAndLoss(orgId, from, to, true)` (expenses only); stats over CLOSED bills with `consumption > 0` whose first-of-month `(operation_year, operation_month)` date is between the first day of `from` and the last day of `to` (v1 `getMeterReadingsStats`). The pure `GET /p-and-l` stays in ledger (spec 02). |
| `POST /agent/report/receipt` | `AGENT_READ` (A-PRM-01) | read-only POST (not `@Idempotent`). Body `{agentId[], fields[], transactionPeriod:[from,to], sortBy: transactionTime|accountNumber, type: receipt|deposit|receiptAndDeposit}` ⇒ `[ {accountNumber, receiptAmount?, depositAmount?, refNumber, dateTime, agencyName?, status, type} ]`. `receipt` rows: connection receipts in period (filter `agent_id in agentId[]` only when the array is non-empty — otherwise ALL receipts, v1 behaviour), `accountNumber = connection_id`, `receiptAmount`, `refNumber = receipt_code`, `status = transaction_status`, `agencyName` = customer display name only when `fields` contains `agencyName` (`ConnectionQuery.getDetails`). `deposit` rows: agent deposit receipts in period, `accountNumber` = the **cash account** code and `agencyName` = the cash account name (v1 behaviour), `depositAmount`. Sorted by `accountNumber` (locale compare) or `dateTime`. Bounded: the period filter plus a hard cap of 20,000 rows (400 `VALIDATION_ERROR` above; DEV-A09, D-053). |
| `GET /cash-accounts[?withBalance=true]` | `CASH_ACCOUNT_READ` | collection GET owned by billing for both variants (D-051): `CashAccountQuery.list(orgId)` (≤ 1,000 rows, DEV-A11); with `withBalance=true` adds `accountBalance = BalanceQuery.balances(orgId, GENERAL, codes, Stream.NORMAL, today)` (v1 `current-asset-account.service.ts:138-160`; missing = 0) |
| `GET /agents` | `AGENT_READ` | `PartyQuery.agents(orgId, page)` plus `balance = BalanceQuery.balance(GENERAL, agentCode, NORMAL)` per agent (v1 `agent.service.ts:161-177`, always with balance) |
| `GET /suppliers?withBalance=true` | `SUPPLIER_READ` | `PartyQuery.suppliers(orgId, page)` plus `balance` from `BalanceQuery.balances(orgId, GENERAL, supplierCodes, NORMAL, today)`; v1 sorts the whole list by balance ascending (`supplier.service.ts:91-110`) — v2 sorts the returned page |
| `POST /connection-report/connection-directory` | `CONNECTION_READ` | **Read-only POST** (not `@Idempotent`; listed in `readonly-posts.txt`). Body `ConnectionDirectoryForm`. v1 `connection-report.controller.ts:73-82`, service `connection-report.service.ts:195-331`. `redBillIssued` 1..3: billing computes the connection ids from its own `bill` rows as v1 `ledger-service/src/bill/bill-get.service.ts:78-120` (runs ordered by operation year/month desc, the last `redBillIssued` distinct months, red bills with `is_old = false`, count >= `redBillIssued`); an empty id list answers `[]` (v1 `:196-206`). Rows from `ConnectionQuery.pageReport` (`ConnectionReportFilter.onlyConnectionIds` = that id set; keyset pages of 2,000, at most 20,000 rows in total, else 400 `VALIDATION_ERROR`, DEV-A12), `address` via `GeographyQuery.postOffices/areas/states/streets`. `contactNumber` = customer `mobileNumber1`, else `mobileNumber2`, else `mobileNumber3` (v1 `:236-240`, kept). When `sortBy=accountBalance`, `greaterThanAccountBalance` is truthy or `fields` has `accountBalance`: restrict to connections that have a ledger line (`BalanceQuery.balances(orgId, GENERAL, codes, Stream.NORMAL, today)`, absent codes dropped, v1 `:262-312`), sort ascending by balance, keep balance >= `greaterThanAccountBalance`, then re-sort by premises/account number when asked. |
| `POST /connection-report/connection-balance` | `CONNECTION_READ` | **Read-only POST.** v1 `connection-report.controller.ts:84-93`, service `:44-139` (`isLending=false`, `withOld=true`). `pageReport` (cap 20,000 rows, DEV-A12) + `ReadingQuery.latestValuesAsOf(orgId, ids, asOf = body.date)` only when `fields` has `latestMeterReading` (default 0) + `BalanceQuery.balancesIncludingLegacy(orgId, codes, body.date)` only when `sortBy=accountBalance` or `fields` has `accountBalance` (missing = 0; `isOld` = the `legacy` flag). Order: DB order by account number or premises number; `accountBalance` sorts descending (v1 `b - a`). Response `ConnectionBalanceModel{id, accountNumber, premisesNumber, latestMeterReading, accountBalance, isOld, customerName}`. |
| `POST /connection-report/connection-lending-balance` | `CONNECTION_READ` | **Read-only POST.** v1 `connection-report.controller.ts:95-105` (`isLending=true`, `withOld=false`). As `connection-balance` with `BalanceQuery.balances(orgId, GENERAL, codes, Stream.LENDING, body.date)`; rows whose balance is 0 are removed (v1 `:131-136`). |
| `POST /bill-report/utility-bill?page&pageSize` | `BILL_READ` | **Read-only POST.** v1 `ledger-service/src/bill/bill-report/bill-report.controller.ts:28-44`, service `bill-report.service.ts:73-140`. Own `billing.bill` filtered by `operation_year`, `operation_month` (when given), `status in billStatus`, `is_old = false`, `run_id in billTaskId` (the v1 `billTaskId` list is `bill_run.id`, D-063), `is_red_bill` only when exactly one of `red`/`normal` is requested, and `connection_id in` the ids of `ConnectionQuery.pageReport` for the four geography/tariff filters (at most 20,000 ids, DEV-A12). Sort `consumption` / `premises_number` / `connection_id` ascending. Response `{count, data[]}`, row = `customerName` (`displayNames`), `billCode, status, readDate (current_reading_at), connectionId, type red|normal, consumption, consumptionCharge, fixedRental, totalMonthlyBill, totalPenalty, totalLending, total` (money strings with 2 decimals). v1 also spread every column of the bill entity into the row; v2 returns only the listed fields (**D-BIL-12, INTENTIONAL**). |
| `GET /connections/{id}/balances` | `CONNECTION_READ` | v1 `connection.controller.ts:125-143`, service `connection.service.ts:896-910`. `{normalBalance, lendingBalance}` from `BalanceQuery.connectionBalance`; 404 `NOT_FOUND` when `ConnectionQuery.exists` is false. Replaces v1 `GET /connections/{id}?withLendingAndNormalBalance=true`; `GET /connections/{id}` (customers) ignores the flag (DEV-B18). |
| `GET /connections/agent/{id}` | `CONNECTION_READ` (seeded to role AGENT, D-040) | v1 `connection.controller.ts:145-149`, service `connection.service.ts:~940-990`, proxy `ledger-service.proxy.impl.ts:70-76`, `ledger.service.ts:673-679`. Connection and customer through `ConnectionQuery.getDetails`, addresses through `GeographyQuery`, `runningBalance` = `BalanceQuery.outstandingLegacyCompat(orgId, id)` balance, omitted when the connection has no ledger line (v1 `latestLedgerRecord.balance` of an empty model); 404 `NOT_FOUND` when the connection does not exist. |
| `GET /billing-zones/with-open-bill-count` (task BILL-31) | `META_READ` | every billing zone of the tenant from `GeographyQuery.allBillingZones(orgId)` plus `openBillCount` = `select count(*) from billing.bill where org_id=? and billing_zone_id=? and status='OPEN' and not is_old`, computed with one grouped query (v1 `org-meta-service/src/billing-zone/billing-zone.service.ts:33-47` called the ledger proxy once per zone). Response `[{id, name, description, openBillCount}]`; test `IT-API-BILL-ZONES-1`. |
| `GET /connections/{id}/transaction-doc-count` | `CONNECTION_READ` | v1 `connection.controller.ts:219-225`, service `connection.service.ts:141-167`. Seven plain counts, no status filter: `ConnectionQuery.documentCounts` (loan, fund, recovery, concession, newConnections = 1 if a connection payment exists) + `InvoiceBillingApi.invoiceCount` + billing's own count of `connection_receipt` rows of the connection; 404 `NOT_FOUND` for an unknown id (v1 raised a TypeError at `:157`). The path segment is the v1 name `transaction-doc-count` (03 had `doc-counts`; the 03 row is deleted there). |

Rows 8-14 (the seven ledger-reading facades above, D-078, task BILL-31) are read-only: `GET` rows need no `@Idempotent`, the four POST rows are listed in `readonly-posts.txt` and are covered by `ReadOnlyPostNoWriteIT`. Contracts used: only those of `06-contracts.md` s4.10. Permissions are the A-PRM-01 defaults (A-BIL-04, A-BIL-32).

Path ownership (D-051): billing owns the collection `GET` of `/cash-accounts`, `/agents` and `/suppliers` (both variants); identity serves `POST`, `GET /{id}`, `PATCH /{id}`, `DELETE /{id}` of cash accounts, customers the other verbs of agents/suppliers. No `params = ...` mapping trick. Billing also owns `GET /connections/{id}/balances`, `GET /connections/agent/{id}`, `GET /connections/{id}/transaction-doc-count`, `POST /connection-report/*` and `POST /bill-report/utility-bill` (D-078).

---

## 9. Implementation order and coding rules

Tasks are in the Jira-ready list at the end of this file (`BILL-01..BILL-31`, with `BILL-27A/27B`); each is self-contained. Mapping from the earlier step names: B1 → BILL-01; B2-B3 → BILL-02, BILL-03; B4 → BILL-04; B5 → BILL-05; B6 → BILL-06; B7 → BILL-07; B8 → BILL-08; B9 → BILL-09; B10 → BILL-10; B11 → BILL-11; B12 → BILL-12, BILL-14; B13 → BILL-13, BILL-15, BILL-16; B14 → BILL-23; B15 → BILL-24; B16 → BILL-29. New: §7A → BILL-17, BILL-18; §7B → BILL-19..BILL-21; §7C/§7D → BILL-22; §8A → BILL-25, BILL-26, and the seven facade rows → BILL-31; mapping rows (§3) → BILL-30; B16 integration suites → BILL-27A, BILL-27B.

Order rule (`06-contracts.md` s10, rule P): `billing.calc` (BILL-02..BILL-06) starts right after T0-SPIKE-A because it has no I/O. BILL-07 onward need the contract fakes of the modules they call (`FakePostingApi`, `FakeBalanceQuery` incl. `balancesIncludingLegacy`, `FakeReferenceSequenceApi`, `FakeConnectionQuery` incl. `pageReport|documentCounts`, `FakeReadingQuery` incl. `latestValuesAsOf`, `FakeChargePlanQuery`, `FakeChargePlanPosting`, `FakeInvoiceBillingApi` incl. `invoiceCount`, `FakeMeterReadingApi`, `FakePartyQuery`, `FakeCashAccountQuery`, `FakeUserApi`, `FakeProfitAndLossQuery`, `FakeChartOfAccountQuery`, `FakeStatementQuery`, `FakePeriodApi`, `FakeGrnSummaryApi`), supplied by the tasks TF-1, TF-2, CUST-2 and TF-4 (`specs/fakes.csv`, 06 s10, D-079), listed in each card's `Prerequisites`. Never use Mockito on a contract.

Coding rules: records for DTOs, constructor injection, no field injection, no `@Autowired` on fields, no `Optional` parameters, `@Transactional` only on application services (sync event handlers: `@EventListener` + `@Transactional(MANDATORY)`), SQL via `JdbcClient` / `NamedParameterJdbcTemplate` text blocks (D-081; no JPA, jOOQ or Spring Data JDBC in billing), never `ddl-auto`. Controllers are thin. Every controller method carries `@RequiresPermission` (and `@RequiresRole` where §7 says); every state-changing method `@Idempotent(required = true)`. No `Instant.now()` outside `BusinessClock`. No PII in logs; logs carry `orgId`, `traceId`.

Quirks of the use cases (flags under `billing.legacy-quirks.*`, default `true` = v1 behaviour): Q13 none (reserved), Q14 none (reserved), **Q15** migrator logs `abs(balance)`, **Q16** dashboard cache ignores `from/to`, **Q17** budget `agencyRefunds` always empty (and Q17b reversed deposits counted), **Q18** income credit leg typed ASSETS. Calculator quirks Q1-Q12 are in §4.2.

---

## 10. Test specification

Test IDs: unit `C..`/`P..` (calculator), `PC-P..` (posting recipes), integration `I..`/`IT-..`, end-to-end `E2E-BILL-nn` (D-030). Integration tests use Testcontainers Postgres 16 only (no Redis, D-028).

### 10.1 Unit — `BillCalculatorTest` (JUnit Jupiter 6 (D-099) parameterised, AssertJ; one named test per row; oracles are §4.4)
C01 `period_inputEqualsCurrentMonth` · C02 `period_inputBeforeCurrentMonth` · C03 `period_januaryTodayDecemberInput_previousYear` · C04 `period_marchTodayInput11_legacyQuirk` · C05 `period_explicitYearMonthOverrides` · C06 `legacyEndDate_sundayFallsInPreviousMonth` · C07 `legacyEndDate_wednesdayDiff1_oct3` · C08 `legacyEndDate_marchOverflowRollsForward` ·
C09 `penalty_noOutstandingLedger_allZero` · C10 `penalty_percentage_above_limit` · C11 `penalty_fixedAmount` · C12 `penalty_balanceEqualsLimit_none` · C13 `penalty_typeNone_otherChargeStillApplied` · C14 `penalty_disabled` · C15 `red_conditionNone_percentage` · C16 `red_conditionNone_fixed_plusOther` · C17 `red_notPaid3Months_exactly3_isRed` · C18 `red_notPaid3Months_2months_earlyReturn_Q1` · C19 `red_balanceBelowRedLimit_fallsToNormalPenalty` · C20 `red_monthsNegative_floorsToZero` · C21 `red_unknownCondition_redWithoutAmounts` · C22 `penalty_rounding_halfUp_5_005_and_8_33325` ·
C23 `previous_closedBillDueUsed` · C24 `previous_closedBillZeroDue_stillWinsOverMigrated_Q10` · C25 `previous_noBill_migratedBalanceUsed` · C26 `previous_noBillNoMigrated_zero` ·
C27 `receipts_sumAndLastPaidDate` · C28 `adjustments_debitMinusCreditMinusDiscount` · C29 `discount_zero_whenDisabled` · C30 `reconnect_includesCanceled_Q4` ·
C31 `installments_no0_firstScheduledOnly` · C32 `installments_0AndDown_postsFeeTypesThenStops` · C33 `installments_0NoDown_postsFirstNonFeeEvenIfPosted_Q6` · C34 `installments_addToBill_postsExtra` · C35 `installments_allPosted_nothing` · C36 `concession_firstPosting_reducesAdjustment` · C37 `concession_secondPosting_noReduction` · C38 `newConnection_multiple_lastWins_Q5` · C39 `invoice_remarkAndReference` ·
C40 `due_formula_allComponents` · C41 `balanceAmountAt_excludesConsumption` · C42 `ledgerLines_balancedPerBill` · C43 `zeroAmountComponents_noLines` · C44 `specialNotes_copiedWhenEnabled` · C45 `billCode_format_pad4_and_5digits`.
Flag-off variants (each Q with `false`): C18b, C33b, C38b, C30b, C06b, C04b must show the corrected behaviour.
Property tests (jqwik, 1000 tries): **P1** lines always balanced; **P2** `dueAmount` equals the recomputation from persisted columns; **P3** with Q6 off the selector never selects a non-SCHEDULE installment; **P4** `calculate` is deterministic (same snapshot ⇒ equal result).

C46 `penalty_typeNone_isZeroNotNull` (D-044, golden GM-S31).
Property tests also run with the corrected quirk flags. Name of the test class: `BillCalculatorTest`, `PenaltyRulesTest`, `InstallmentSelectorTest`, `LegacyEndDateTest`, `BillCalculatorPropertiesTest`.

### 10.1b Unit — posting recipes (`PostingRecipesTest`, table-driven, one row per recipe; given inputs → exact `PostingPair` list: order, account codes/types/names/subtypes, `lending` flags, amounts, referenceId, remark, periods)
`PC-P01` connection receipt cash · `PC-P02` unrecognized receipt · `PC-P03` agent receipt (GENERAL) · `PC-P03b` agent receipt (AGENT book) · `PC-P04` receipt reversal incl. adjustment row · `PC-P05` agent deposit · `PC-P06` agent deposit refund · `PC-P07` subscription receipt · `PC-P08` subscription refund · `PC-P09` voucher · `PC-P10` supplier voucher with and without discount · `PC-P11` supplier refund with and without discount · `PC-P12` cash transfer · `PC-P13` cash interest · `PC-P14` unrecognized settlement (remark template byte-for-byte, en dash, line breaks) · `PC-P15` loan (all five pair kinds, zero omissions) · `PC-P16` fund · `PC-P17` recovery · `PC-P18` concession · `PC-P19` new-connection payment · `PC-P20` reconnect fee (fee 0 ⇒ none) · `PC-P21` fund voucher (remark join) · `PC-P23` income (ASSETS credit leg, remark `combine`) · `PC-P24` migrator (positive and negative balance, `abs`). Plus `PC-READ-1` reading entry (two pairs, empty reference when no bill), `PC-READ-2` reading reversal command, `PC-ACC-1` opening-balance pair.

### 10.2 Integration (Testcontainers Postgres 16; `src/integrationTest`)
- **I01 FullRun**: seed 1,000 connections in 3 zones with mixed tariffs, loans, funds, concessions, recoveries, receipts, adjustments; run; assert bill count, unique contiguous codes by premises order, ledger lines sum D = C, per-connection ledger balance = expected, sources POSTED, run `COMPLETED`.
- **I02 RestartAfterFailure**: `FailingPostingApi` throws at chunk 3 (non-transient) with `ALL_OR_NOTHING=false` ⇒ chunk isolation marks 1 poisoned item FAILED; second scenario stops the job mid-chunk ⇒ restart resumes; final DB state equals a clean run (normalised snapshots).
- **I03 IdempotentRerun**: execute the same chunk twice ⇒ ledger entries counted by `idempotency_key` == bills; no extra rows anywhere.
- **I04 ConcurrentReceipts**: 50 threads post receipts to the same connection while a run executes ⇒ no deadlock exceptions escape, receipt codes unique, ledger balance = Σ, each receipt consumed by exactly one run or left SCHEDULE.
- **I05 SingleActiveRun**: second `POST /bill-runs` ⇒ 400 `BILL_IS_ALREADY_PROCESSING`.
- **I06 CancelMidRun**: cancel after 2 chunks ⇒ reversals posted, sources back to SCHEDULE (`unpostByBills`), bills CANCELLED, run CANCELLED; cancel with a CLOSED bill ⇒ 409 `RUN_HAS_CLOSED_BILLS`.
- **I07 Rls**: with `app.org_id`=A, queries for org B return 0 rows on every billing table (list from `pg_tables where schemaname='billing'`, 23 tables); empty context returns 0 rows without error.
- **I08 NPlusOneGuard**: datasource-proxy counts ≤ 30 statements per 200-bill chunk (JDBC batches count once; `outstandingLegacyCompatBatch` is one statement).
- **I09 Migrations**: Flyway migrate on an empty DB and on a migrated copy (`billing` history table has versions 1-3); `schema-check` clean.
- **I10 ReadingUseCases**: `POST /meter-readings` ⇒ bill CLOSED, two pairs posted, due includes charges, `BillClosed` + `MeterReadingBilled` published; no open bill but billed before ⇒ 400 `NO_OPEN_BILL`; never billed ⇒ posted with empty reference; reversal ⇒ reopened, `ReverseCommand` issued; reverse on non-latest ⇒ 409 `BILL_NOT_LATEST`; mobile batch ignores items without an open bill and replays by reading id.
- **I11 PostingTable**: table-driven over §7 rows P1-P13 and §7B P21-P24 asserting exact accounts, sides, amounts, remarks, references against a real ledger.
- **I12 Outbox**: exactly one `BillIssued` per bill and one `BillRunCompleted`, even after retries.
- **I13 PrintParity**: fixtures from the golden master (§11) ⇒ print DTO fields equal for 50 sampled bills (numeric tolerance 0.00).
- **I14 AgentRules**: insufficient agent credit ⇒ 400 `NO_SUFFICIENT_CREDIT_AMOUNT`; Q11 matrix on subscription balance/creditLimit; agent cannot reverse POSTED receipt.
- **I15 Discounts**: set the org setting; set a discount per connection; list; a duplicate for `(org_id, connection_id)` is an update (unique index); discount disabled ⇒ 0 in the next run (C29).
- **I16 SpecialNote**: `PUT/GET /bill-special-note`; notes copied into bills only when enabled.
- **IT-P14**: settle an unrecognized receipt ⇒ settlement columns set, one pair Dr `200000` / Cr connection, remark exact; `GET /receipt-unrecognized/balance` reflects it. **IT-P14-double**: second settlement of the same receipt ⇒ 409 `CONFLICT`, nothing written.
- **IT-P4-double** (D-BIL-10): reverse a connection receipt twice ⇒ second call 400 `REVERSED_ALREADY`, nothing written; the same for an agent deposit receipt; with `softwater.billing.receipt.allow-repeat-reversal=true` the second call posts the agent-commission pair again, leaves the ledger reversal untouched and overwrites `reverseRemark/reversedBy/reversedAt` (v1 parity). **IT-P12-nobalance** (D-BIL-11): source cash account without ledger line, amount > 0 ⇒ 400 `NOT_ENOUGH_CASH_TO_TRANSFER`, nothing written. **IT-P21-2** (D-088): unknown fund category ⇒ 404, ledger failure ⇒ error propagated and nothing stored, success ⇒ empty body.
- **IT-REP-1..7** (BILL-31, ledger-reading facades): **IT-REP-1** connection-directory with the red-bill filter (`redBillIssued` 1..3; empty id list ⇒ `[]`). **IT-REP-2** directory sorted/filtered by balance drops connections without a ledger line. **IT-REP-3** connection-balance sorts descending, missing balance = 0, `isOld` = legacy flag, `latestMeterReading` only when requested. **IT-REP-4** connection-lending-balance removes zero balances. **IT-REP-5** utility-bill filters (`red`/`normal`, status, run, geography ids) and paging, only the documented fields (D-BIL-12). **IT-REP-6** 21,000 matching connections ⇒ 400 `VALIDATION_ERROR` (DEV-A12). **IT-REP-7** `/connections/{id}/balances`, `/connections/agent/{id}` (`runningBalance` omitted when no ledger line) and `/connections/{id}/transaction-doc-count` (seven counts), unknown id ⇒ 404 `NOT_FOUND`.
- **IT-OEA-1..3**: operator-entry adjustments (§7C). **IT-PLAN-1..3**: plan-creation handlers (§7A). **IT-R-1, IT-P21-1, IT-P22-1, IT-P24-1**: §7B. **IT-ACC-1..4, IT-LDIR-1**: §7D.
- **IT-IDEM-BILL-1** replay of `POST /connection-receipts` with the same `Idempotency-Key` and body ⇒ same response, one receipt, one ledger entry. **IT-IDEM-BILL-2** same key, different body ⇒ 409 `IDEMPOTENCY_KEY_REUSED`. **IT-IDEM-BILL-3** missing header on any state-changing endpoint ⇒ 400 `VALIDATION_ERROR`.
- **IT-SEC-BILL-nn** (one per endpoint row of §5.1, §6, §7, §7B, §8, §8.1, §8A including the seven facade rows, generated from the annotation scan and `/v3/api-docs`): no token ⇒ 401, token without the row's permission ⇒ 403, token with it ⇒ 2xx; path org mismatch ⇒ 403 `FORBIDDEN_ORG`; foreign resource id ⇒ 404 `NOT_FOUND`.

### 10.3 End-to-end (`src/e2eTest`, full app container, real HTTP, JWT from test issuer)
| ID | Scenario |
|---|---|
| E2E-BILL-01 | (was E01) monthly cycle: seed org ⇒ create run ⇒ poll ⇒ list bills ⇒ print ⇒ record readings via `POST /meter-readings` ⇒ bills CLOSED ⇒ receipt ⇒ next run reflects `postedReceiptAmount` |
| E2E-BILL-02 | (E02) three-month escalation: penalty then red bill |
| E2E-BILL-03 | (E03) receipt reversal ⇒ next bill adjustment |
| E2E-BILL-04 | (E04) agent: deposit ⇒ agent receipt ⇒ commission ⇒ reversal |
| E2E-BILL-05 | (E05) security: no token 401, wrong role/permission 403, org A token on org B path 403 `FORBIDDEN_ORG`, foreign id 404 |
| E2E-BILL-06 | (E06) cancel run |
| E2E-BILL-07 | (E07) validation: problem+json codes (`code`, `known`, `params`, `timestamp`) |
| E2E-BILL-08 | (E08) pagination limit: `pageSize=201` ⇒ 400 `VALIDATION_ERROR` |
| E2E-BILL-09 | (E09) concurrent bill-run create ⇒ exactly one 202, the other 400 `BILL_IS_ALREADY_PROCESSING` |
| E2E-BILL-10 | observer role (`Role.OBSERVER`, A-IDN-02) can call every `*_READ` endpoint of billing and none of the state-changing ones |
| E2E-BILL-11 | create a loan/fund/recovery/concession/new-connection payment through the customers API ⇒ ledger lines (P15-P19) exist; a ledger failure rolls the plan back |
| E2E-BILL-12 | disconnect ⇒ reconnect with positive balance ⇒ 400 `CANNOT_RECONNECT_SINCE_BALANCE_IS_POSITIVE`; pay ⇒ reconnect ⇒ fee posted ⇒ next bill carries the fee |
| E2E-BILL-13 | unrecognized receipt ⇒ settle against a connection ⇒ balance of `200000` drops ⇒ next bill consumes the receipt; second settle ⇒ 409 |
| E2E-BILL-14 | operator entry approved (ledger API) ⇒ bill adjustment row ⇒ next bill `billAdjustment` |
| E2E-BILL-15 | balance migrator (D-046 E06) ⇒ opening balance ⇒ first bill uses `migratedBalance` |
| E2E-BILL-16 | fund voucher (D-046 E20) and income ⇒ budget report lists them |

## 11. Golden-master hooks (capture from v1, replay in v2)

Capture runs on an **isolated restored copy** of production data so the run is the only writer. Per scenario (org, zone, operation month): record `maxLedgerId` before; run v1 `POST :orgId/bill`; after completion capture:

```sql
-- bills (key: orgId, connectionId, operationYear, operationMonth)
select b.billCode, b.connectionId, b.isRedBill, b.status, b.dateToPrint, b.premisesNumber, b.billingZoneId,
       b.previousBillDueAmount, b.runningBalance, b.billAdjustment, b.billDiscount, b.postedReceiptAmount,
       b.lastPaidReceiptDate, b.connectionReconnectAmount, b.redBillPenaltyAmount, b.redBillOtherChargers,
       b.penaltyAmount, b.penaltyOtherChargers, b.totalLoanAmount, b.totalFundAmount, b.totalConcessionAmount,
       b.recoveryAmount, b.invoiceAmount, b.newConnectionAmount, b.consumptionCharge, b.currentReadingFixedCharge,
       b.SPECIAL_NOTE_RENTAL_BOX, b.SPECIAL_NOTE_TOTAL_BOX, b.SPECIAL_NOTE_CURRENT_READING_BOX,
       b.SPECIAL_NOTE_PREVIOUS_READING_BOX, b.SPECIAL_NOTE_CONSUMED_THIS_MONTH_BOX
from bill b where b.taskId = :taskId order by b.premisesNumber, b.connectionId;
-- ledger lines created by the run (normalised; ignore id, transactionId, createdAt, balance, other, tempTransactionId)
select accountCode, accountType, isLending, isConnection, isReverse, isFixedAccount, debitAmount, creditAmount,
       remark, referenceID, financialYear, financialPeriod
from ledger where orgId = :orgId and id > :maxLedgerIdBefore order by accountCode, isLending, remark, debitAmount, creditAmount;
-- final balance per connection after run
select accountCode, isLending, balance from ledger l join (select accountCode ac, isLending il, max(id) mid
  from ledger where orgId = :orgId group by accountCode, isLending) m on l.id = m.mid;
-- side effects
select id, status, postedAt, billId, billTaskId from loan_installment/fund_installment/concession_installment/recovery_installment/connection_payment_installment/invoice_installment where billTaskId = :taskId;
select id, postedAmount, postedStatus from loan/fund/concession/recovery/connection_payment/invoice where id in (…);
select id, status from connection_receipt where connectionId in (…); select id,status,billId from bill_adjustment; select id,status,billId from connection_reconnect;
```
Derived fields captured by calling the v1 entity methods in the capture script: `getDueAmount()`, `getTotalLendingAmount()`, `getTotalPenalty()`, `balanceAmountAt`. Replay in v2 with the same inputs (restored into v2 via the migrator, spec 07) and diff to 0.00; bill code compared by pattern `^INV-\d{4,}$` and set equality. Mandatory scenario coverage: red bill with each condition, `NOT_PAID_IN_3_MONTHS` months = 2 and 3, penalty percentage and fixed, connection without ledger history, connection with migrated balance only (`MI_BAL-`, `CMIG-`), loans with installment 0 + down payment, concession first/second posting, addToBill flag, multiple new-connection payments, CANCELED reconnect, receipt reversal then next bill, discount enabled, special notes enabled, run on a Sunday and on the 31st (Q2), run in January for December period (Q3).

Additional mandatory scenarios (use-case postings): GM-S31 (penalty type NONE), GM-S23 (outstanding with legacy `isOld` rows), GM-S05 (equal `createdAt` in the outstanding query), unrecognized-receipt settlement (remark text and balance of `200000`), loan/fund/recovery/concession/new-connection creation postings, reconnect with fee and with fee 0, `MI_BAL-` migrator (positive and negative balance), income, fund voucher, reading reversal (A-BIL-13 difference reported, not hidden).

Diff-decision scenarios (registered in §Deviations): receipt reversed twice (D-BIL-10: v1 repeats the agent pair, v2 answers 400), cash transfer from an account without ledger lines (D-BIL-11: v1 500, v2 400), `POST /bill-report/utility-bill` row fields (D-BIL-12). Fund voucher failure is NOT a difference (D-088).

---

## 12. Performance targets and measurement

One statement of the targets (D-043): **50,000 bills in ≤ 6 minutes on the reference runner (4 vCPU, Postgres 16, `shared_buffers=512MB`, JVM `-Xmx1g`, heap ≤ 1 GB)** is the SLO hypothesis; the CI gate is **10,000 bills in ≤ 2 minutes**. Both are hypotheses until the v1 baseline exists (`perf/results/v1-baseline.json` on the same dataset: 100k connections, ~30 % with a source, 60 % with receipts).

| Metric | Target |
|---|---|
| Bill run, 50,000 bills, 4 partitions | ≤ 6 min (SLO hypothesis); 10,000 bills ≤ 2 min (CI gate) |
| 200-bill chunk | p95 ≤ 2.5 s; ≤ 30 SQL statements |
| Receipt posting (P1) | p95 ≤ 150 ms at 100 req/s, 0 deadlocks |
| `GET /bills` page of 200 on a 500k-row table | p95 ≤ 200 ms |
| Print chunk of 1,500 | p95 ≤ 5 s |
| `GET /dashboard` cold / cached | p95 ≤ 1 s / ≤ 50 ms |

Measure: Micrometer timers `billing.run.duration`, `billing.chunk.duration`, `billing.chunk.statements`, `billing.receipt.post`, `billing.plan.posting{kind}`; JUnit tag `perf` (`BillRunPerformanceIT`, nightly CI) writes `perf/results/<date>.json`; k6 script `perf/receipts.js` (drives real receipt and bill-run endpoints, D-046). A regression of > 20 % against the stored baseline fails the nightly job.

---

## 13. Acceptance checklist

Reading aid only: the binding acceptance of the release is the numbered command list of BILL-29; item mapping: checklist 1-2 -> BILL-29 (1), 3 -> (2), 4 -> (3), 5 -> (4), 6 -> (5), 7 -> (6), 8 -> (7), 9 -> `OpenApiSnapshotTest` (BILL-29 (1)), 10 -> HG-3 (9).

- [ ] §4.3 R1-R12 implemented; every Qn has a flag, a unit test with flag on and off.
- [ ] C01-C46, PC-P01..PC-P24 and P1-P4 green; I01-I16, IT-* and E2E-BILL-01..16 green in CI.
- [ ] `ModularityTests`, `AllowedEdgesTest` and `ArchitectureTests` green; billing imports only `platform::api`, `identity::api|events`, `ledger::api|events`, `customers::api|events`, `inventory::api` (P04-17).
- [ ] Golden-master diff clean or every diff has a decision-log entry.
- [ ] No endpoint returns an unbounded list; every state-changing endpoint carries `@Idempotent(required = true)`; every endpoint has a permission (`IT-SEC-BILL-*`).
- [ ] RLS on all 23 `billing` tables verified by I07; `schema-check` green; no `ddl-auto`; no `billing.id_sequence`.
- [ ] Metrics, traces, audit entries exist for run start/finish/cancel, receipt post/reverse, settlement, plan postings.
- [ ] Performance targets measured and recorded.
- [ ] OpenAPI generated; error codes only from `ErrorCode` (v1 codes keep status 400): `NO_CONNECTION_WITH_CLOSED_BILLS`, `BILL_IS_ALREADY_PROCESSING`, `NO_SUFFICIENT_CREDIT_AMOUNT`, `NO_SUFFICIENT_SUBSCRIPTION_AMOUNT`, `NOT_ENOUGH_CASH_TO_TRANSFER`, `CANNOT_REVERSE_POSTED_RECEIPT`, `REVERSED_ALREADY`, `NO_AGENT_FOUND_FOR_GIVEN_AGENT_ID`, `NO_OPEN_BILL`, `CANNOT_RECONNECT_SINCE_BALANCE_IS_POSITIVE`; new `RUN_HAS_CLOSED_BILLS` 409, `BILL_NOT_LATEST` 409, `CONFLICT` 409.
- [ ] No STOP-AND-ASK item of `## Assumptions and unknowns` is open for shipped behaviour.

---

## Deviations

Approved deviations of `00-ARCHITECTURE.md` s9 that this spec relies on: **DEV-A01** (print / by-billing-zones keyset limit ≤ 1,500), **DEV-A04** (internal keyset limit ≤ 2,000: planner `pageBillable`), **DEV-A09** (agent report ≤ 20,000 rows), **DEV-A10** (batch/migrator arrays ≤ 200), **DEV-A11** (cash-account list ≤ 1,000), **DEV-A12** (connection-report facades and `onlyConnectionIds` ≤ 20,000 rows/ids, D-078), **DEV-B04** (sync same-transaction events: P15-P20, account listeners, operator-entry listener), **DEV-B05** (edge billing → inventory), **DEV-B06** (`connection_id` text), **DEV-B07** (budget/dashboard/agent report/production cost in billing), **DEV-B08** (`LedgerDirectory` SPI implemented here), **DEV-B09** (sequences in ledger), **DEV-B10** (chunk-transactional bill run = D-BIL-04 below), **DEV-B12/B13** (platform schemas, per-module Flyway), **DEV-B16** (fund voucher, credit invoice, migrator, reconnect, reading entry, `withBalance` listings and the ledger-reading connection facades live in billing, D-078), **DEV-B18** (`withLendingAndNormalBalance` becomes `GET /connections/{id}/balances`). Withdrawn ids: D-BIL-01 (old D1, registered as DEV-B05), D-BIL-06 (old D6: the reading flow is billing → `MeterReadingApi`, not a customers event).

Billing-local behavioural deviations (namespace `D-BIL-nn`, D-084; each has a `registry:` entry in `golden-master/decisions/diff-decisions.yml`, checked by `node tools/check-diff-decisions.js`, owner TM-09):
- **D-BIL-02** One journal entry per bill (all components, all installment sources) instead of v1's separate pairs with separate `tempTransactionId` groups. Golden master compares lines, not entry grouping.
- **D-BIL-03** Bill codes assigned by `(zone, premises_number)` order in the planner with a contiguous block from `ReferenceSequenceApi.nextBlock`; v1 order was query-dependent (Q12).
- **D-BIL-04** Run is chunk-transactional with isolate/retry/cancel-compensation instead of v1's single all-or-nothing three-database transaction; `failure-mode=ALL_OR_NOTHING` emulates v1.
- **D-BIL-05** v1 admin repair endpoints (`reset-previous-bill-due-amount`, `reset-bill-adj`, `reset-bill-all`) are not ported; replaced by reconciliation queries in `tools/`.
- **D-BIL-07** `Idempotency-Key` per `00-ARCHITECTURE.md` s5 (D-082; v1 had no idempotency) and resource routes are plural and verb-explicit (`/connection-receipts`, `POST …/{id}/reverse` instead of v1 `DELETE /connection-receipt/:id?remark=`): front-end change required (A-GLB-02).
- **D-BIL-08** `bill_discount` is unique per `(org, connection)`; v1 allowed duplicates (last write won in the map).
- **D-BIL-09** A second settlement of an unrecognized receipt is rejected with 409 `CONFLICT` (A-BIL-02). (The old fund-voucher part is withdrawn: v1 already propagated errors, D-088.) Reading reversal keeps the v1 explicit counter-pairs (D-055), so there is no deviation there.
- **D-BIL-10** A second reversal of a connection receipt or agent deposit receipt answers 400 `REVERSED_ALREADY`; v1 had the guard commented out and repeated the agent-commission pair (D-087; flag `softwater.billing.receipt.allow-repeat-reversal=false`; §7 P4, P5; A-BIL-30).
- **D-BIL-11** Cash transfer from a source account without ledger lines answers 400 `NOT_ENOUGH_CASH_TO_TRANSFER`; v1 failed with a TypeError, 500 (D-089; §7 P12; A-BIL-31).
- **D-BIL-12** `POST /bill-report/utility-bill` rows carry only the documented fields; v1 spread the whole bill entity into each row (D-078; §8A).
- **D-BIL-13** v1 `POST /:orgId/expense` (`expense.controller.ts`, `ExpenseService.create`) is not ported: v2 creates `billing.expense` rows only as voucher lines (§7 P9, `POST /vouchers`). The v1 route does not work: `CreateExpenseDto` has no `voucherId`, `cashAccountCode`, `paymentMethod`, `paidAmount` or `operationYear`, all NOT NULL in `expense.entity.ts`, and the service deletes `expenseCategoryId` before saving, so the insert fails or stores a row without a voucher. Migration rows of that kind are handled by A-MIG-21 (07).

Registry seeds (copied by TM-09 into `registry:`; `GM-D-nnnn` ids are assigned by BILL-28/TM-09 when the diff is first observed, `not-observable` entries need none):

```yaml
- {specId: D-BIL-02, kind: not-observable, decisions: [], rationale: "one journal entry per bill; golden master compares lines, not entry grouping"}
- {specId: D-BIL-03, kind: intentional, decisions: [GM-D-nnnn], rationale: "bill codes in (zone, premises_number) order from one nextBlock"}
- {specId: D-BIL-04, kind: intentional, decisions: [GM-D-nnnn], rationale: "chunk-transactional run; failure-mode=ALL_OR_NOTHING emulates v1"}
- {specId: D-BIL-05, kind: intentional, decisions: [GM-D-nnnn], rationale: "v1 admin repair endpoints not ported"}
- {specId: D-BIL-07, kind: intentional, decisions: [GM-D-nnnn], rationale: "Idempotency-Key per 00 s5 (D-082); plural verb-explicit routes"}
- {specId: D-BIL-08, kind: intentional, decisions: [GM-D-nnnn], rationale: "bill_discount unique per (org, connection)"}
- {specId: D-BIL-09, kind: intentional, decisions: [GM-D-nnnn], rationale: "second unrecognized-receipt settlement rejected (D-047)"}
- {specId: D-BIL-10, kind: intentional, decisions: [GM-D-nnnn], rationale: "second receipt/deposit reversal rejected (D-087)"}
- {specId: D-BIL-11, kind: intentional, decisions: [GM-D-nnnn], rationale: "cash transfer without source ledger line -> 400 instead of 500 (D-089)"}
- {specId: D-BIL-12, kind: intentional, decisions: [GM-D-nnnn], rationale: "utility-bill rows only documented fields (D-078)"}
- {specId: D-BIL-13, kind: intentional, decisions: [], rationale: "v1 POST /expense not ported; broken in v1; expenses only as voucher lines (P9)"}
```

---

## Assumptions and unknowns

Columns follow `00-ARCHITECTURE.md` s10 plus the explicit STOP-AND-ASK flag. Marker `ASSUMED-DEFAULT`: implement the default behind a named property or isolated class and name a test after the id. Marker `STOP-AND-ASK` (flag **yes**): the implementer must not guess; stop the task and raise it to the architect.

| Id | Unverified fact / unknown | Why unverified (evidence) | Default | STOP-AND-ASK? / Marker | Owner | Affected tasks |
|---|---|---|---|---|---|---|
| A-BIL-01 | Penalty type NONE stores `0.00` (D-044) | v1 `calculatePenalty` returns `undefined` (`bill.service.ts:1045-1055`); stored value unknown | `0.00` (test `C46`, golden GM-S31) | no / ASSUMED-DEFAULT | finance | BILL-04 |
| A-BIL-02 | Second settlement of an unrecognized receipt is rejected (D-047) | v1 has no guard (`receipt-unrecognized.service.ts:52-138`, read 2026-11-15) | 409 `CONFLICT` (`IT-P14-double`) | no / ASSUMED-DEFAULT | finance | BILL-13 |
| A-BIL-03 | Recipes P6, P8, P9 (line level) and P11 match v1 line by line; P5, P7, P12, P13 and the P10 discount account were compared with v1 in round 2 (99-verification-report-2b s3) and are exact | P6, P8, P9 (line level), P11 not yet compared (R2B-019) | spec as written | **yes** for P6, P8, P9, P11 on any mismatch found while coding / STOP-AND-ASK; P5, P7, P10, P12, P13 CONFIRMED | engineering | BILL-14, 15, 16 |
| A-BIL-04 | Permissions for endpoints whose v1 permission list was empty (A-PRM-01): bills/runs `BILL_FULL`/`BILL_READ`, readings and reconnect `CONNECTION_FULL`, income `EXPENSE_FULL`, migrator `BILL_FULL`, unrecognized settle `CONNECTION_RECEIPT_FULL`, fund voucher `FUND_FULL`, credit invoice `INVOICE_FULL`, budget/dashboard `LEDGER_READ`, production cost `P_AND_L_READ`, agent report `AGENT_READ`, the five connection facades of §8A `CONNECTION_READ`, utility-bill report `BILL_READ` (D-078) | v1 `@RequirePermissions()` empty on those controllers (D-040) | as listed; identity seed grants them to every role that reaches the screen today | no / ASSUMED-DEFAULT | product | all endpoint tasks |
| A-BIL-05 | Q4 (CANCELED reconnects billed), Q7 (reversal always CANCELED), Q10, Q11, Q5, Q6 are intended | look like v1 bugs | all flags `true` (v1) until golden-master evidence | no / ASSUMED-DEFAULT | finance | BILL-05, 06, 12 |
| A-BIL-06 | Adjustments when there is no previous bill and no migrated balance: no lower bound on `created_at` | v1 `MoreThan(undefined)` behaviour unverified | no lower bound (golden scenario must settle it) | no / ASSUMED-DEFAULT | engineering | BILL-06, 08 |
| A-BIL-07 | The ledger stores the `connection` flag per line (lending leg `AccountRef.connectionLending`, normal leg `AccountRef.connection`) | CONFIRMED by D-056 | as stated | no / CONFIRMED | ledger | BILL-05, 08, 17 |
| A-BIL-08 | Agent-book subscription accounts have no chart parent | v1 chart (`chart-of-account.service.ts`) lists only GENERAL accounts | `register(..., Book.AGENT, ref, null, true)` | no / ASSUMED-DEFAULT | engineering | BILL-22 |
| A-BIL-09 | Balance stream for agent-credit check, agent/supplier/cash `withBalance`, unrecognized balance = `Stream.NORMAL` | verified for reconnect/migrator/unrecognized (`ledger.service.ts:293-300` defaults); agent-credit call parameters not re-read | `Stream.NORMAL` | no / ASSUMED-DEFAULT | engineering | BILL-12, 13, 26 |
| A-BIL-10 | `ReceiptChannel` mapping: AGENCY for agent receipts, BANK when the cash account is `BANK_ACCOUNT`, CASH otherwise | v1 SMS gates (`sms_settings`) not re-read | as stated | no / ASSUMED-DEFAULT | product | BILL-12 |
| A-BIL-11 | `TaskRetryHandler(WATER_BILL)` semantics: retry only `COMPLETED_WITH_ERRORS|FAILED`; others `CONFLICT` | v1 bill-task retry not located | as stated | no / ASSUMED-DEFAULT | product | BILL-09 |
| A-BIL-12 | `MeterReadingApi.record` accepts `referenceId = ""` for a never-billed connection | contract javadoc says referenceId is a bill code or complaint id | pass `""` (v1) | no / ASSUMED-DEFAULT | customers | BILL-11 |
| A-BIL-13 | Reading reversal posts explicit reversing lines (`PostingLine.asReversal()`, bill period, v1 remarks) | CONFIRMED by D-055 (`meter-reading.service.ts:145-237`) | as stated | no / CONFIRMED | finance | BILL-11 |
| A-BIL-14 | Income credit leg typed ASSETS (v1) | `income.service.ts` types the income account ASSETS; registry says INCOME | ASSETS, flag `q18IncomeLegTypedAssets` | no / ASSUMED-DEFAULT | finance | BILL-20 |
| A-BIL-15 | Concession remark renders `concessionAmount` as `200.00` (MySQL decimal string) | v1 interpolates the decimal string | `Money.amount().toPlainString()` | no / ASSUMED-DEFAULT | engineering | BILL-17 |
| A-BIL-16 | Credit invoice: response `{id, code}` (v1 bare code string); `description` stored (v1 dropped it) | `credit-invoice.service.ts:24-69` | as stated | no / ASSUMED-DEFAULT | front-end | BILL-20 |
| A-BIL-17 | WITHDRAWN (D-088): fund voucher errors propagate exactly as v1 (`fund-voucher.service.ts:40` returns the transaction promise without `await`; the `catch` at `:110` is unreachable for async failures); no difference | — | — | withdrawn | — | BILL-19 |
| A-BIL-18 | `MeterReadingApi.recordMigrated` also creates the water meter + connected meter when the connection has none (v1 did) | contract javadoc: "creates a MIGRATED reading as baseline" | customers does it | no / ASSUMED-DEFAULT | customers | BILL-21 |
| A-BIL-19 | Budget/dashboard `from/to`: ISO instants; date-only = start of that day in `Asia/Colombo` (v1: `new Date(str)` = UTC midnight) | v1 controllers take raw `Date` | as stated | no / ASSUMED-DEFAULT | engineering | BILL-25, 26 |
| A-BIL-20 | Mobile reading batch and migrator accept at most 200 items (DEV-A10, D-053); agent report ≤ 20,000 rows (DEV-A09) | real v1 batch sizes not measured | cap as stated; raise the number rather than remove the bound | no / ASSUMED-DEFAULT | front-end / ops | BILL-11, 21, 25 |
| A-BIL-21 | Mobile batch item carries `connectionId` (v1 `connectedMeterId`) | `RecordReadingCommand` takes a connection id; no connected-meter lookup contract | `connectionId` (front-end change) | no / ASSUMED-DEFAULT | front-end | BILL-11 |
| A-BIL-22 | Penalty input through `outstandingLegacyCompatBatch` (one statement per chunk, ≤ 2,000 codes) | CONFIRMED by D-054 | as stated | no / CONFIRMED | ledger | BILL-08 |
| A-BIL-23 | Settling a receipt that was never unrecognized (has a connection) is allowed | v1 has no such check | allowed (parity) | no / ASSUMED-DEFAULT | finance | BILL-13 |
| A-BIL-24 | Codes `FNVOU-`, `CRINV-`, `MI_BAL-` (3 digits) come from `ReferenceType.FUND_VOUCHER / CREDIT_INVOICE_ID / METER_READING_AND_BALANCE_MIGRATOR` | CONFIRMED by D-049; migration copies the counters (07 row 30) | as stated | no / CONFIRMED | architect | BILL-19, 20, 21 |
| A-BIL-25 | Fund category lookup = `PartyQuery.fundCategory(orgId, id)` | CONFIRMED by D-050 | as stated | no / CONFIRMED | architect | BILL-19 |
| A-BIL-26 | Cash-account collection GET is billing's (`CashAccountQuery.list` + balances); identity serves the other verbs | CONFIRMED by D-051 | as stated | no / CONFIRMED | architect | BILL-26 |
| A-BIL-27 | Budget supplier-voucher lines use `GrnLine.productCode` and `GrnLine.totalCost` | CONFIRMED by D-052 | as stated | no / CONFIRMED | inventory | BILL-25 |
| A-BIL-28 | Front end accepts the v2 reversal routes (`POST …/{id}/reverse`) instead of `DELETE /connection-receipt/:id?remark=` | v1 `connection-receipt.controller.ts:88-100` | v2 routes | no / ASSUMED-DEFAULT | front-end | BILL-12, 15 |
| A-BIL-29 | `GET /connections/{id}/bills/open` answers 204 when there is no open bill | v1 returns 200 with an empty body | 204 | no / ASSUMED-DEFAULT | front-end | BILL-23 |
| A-BIL-30 | A second reversal of a connection receipt or agent deposit receipt is rejected (D-BIL-10) | D-087; v1 guard commented out (`connection-receipt.service.ts:476-478`, `agent-deposit-receipt.service.ts:231-232`, verified 2026-11-16) | 400 `REVERSED_ALREADY`; flag `softwater.billing.receipt.allow-repeat-reversal=false` | no / DEFAULT-NEEDS-HUMAN | finance | BILL-12, BILL-14 |
| A-BIL-31 | Cash transfer from an account without ledger lines answers 400 (D-BIL-11) | D-089; v1 `cash-transfer.service.ts:49-53` reads `latest.balance` without null check (verified 2026-11-16) | 400 `NOT_ENOUGH_CASH_TO_TRANSFER` | no / DEFAULT-NEEDS-HUMAN | finance | BILL-16 |
| A-BIL-32 | Ledger-reading facades: 20,000-row cap (DEV-A12), permissions `CONNECTION_READ`/`BILL_READ` (A-PRM-01), directory `contactNumber` fallback mobileNumber1/2/3, `/connections/{id}/balances` replacing `withLendingAndNormalBalance` (DEV-B18), utility-bill fields only (D-BIL-12) | D-078 open items (06-resolutions G.8) | as stated | no / DEFAULT-NEEDS-HUMAN | product, ops, front-end | BILL-31 |
| A-BIL-33 | BILL-28 needs the anonymised v1 MySQL snapshot EXT-1 (06 s11 A-EXT-01); EXT ids are not task ids, so `specs/task-dag.csv` lists only BILL-06, TM-04, TM-05 | D-092 | tier 2 until EXT-1 exists | **yes** (task cannot start without it) / STOP-AND-ASK | ops | BILL-28 |
| A-BIL-34 | The billing rows of `schema/mapping/*.csv` (293 per 99-verification-report-2a R2A-003) are complete and correct for the 23 billing tables | rows were generated, not verified column by column against v1 entities | rows as committed | no / ASSUMED-DEFAULT | engineering | BILL-30 |
| A-GLB-01, A-GLB-02, A-GLB-03 | strings for money; `Idempotency-Key` on all state-changing calls; Boot 4 API details (retry API, Batch 6 classes, Jackson 3) | seed list `06-contracts.md` s11 | strings; required; spike result | A-GLB-03: **yes** until S0 passes / STOP-AND-ASK | front-end / tech lead | all |
| A-IDN-02 | OBSERVER semantics (all READ permissions) used by `E2E-BILL-10` | 01 Q5 | v1: all READ | no / ASSUMED-DEFAULT | product | BILL-27B |

---

## Jira-ready task list (SOFTWATER-ERP; "days" = focused implementer days)

Paths: `B/` = `app/src/main/java/com/softwater/billing/`, `BT/` = `app/src/test/java/com/softwater/billing/`, `BI/` = `app/src/integrationTest/java/com/softwater/billing/`, `BE/` = `app/src/e2eTest/java/com/softwater/billing/`, `S/` = `schema/billing/`. Each task is done only when its acceptance criteria and the repo-wide Definition of Done (`00-ARCHITECTURE.md` s8) hold. Ids, estimates and prerequisites equal `specs/task-dag.csv` (D-091; regenerated by `node specs/task-dag.js`). Total: **32 tasks, 66.5 days** (round 3: BILL-27 split into BILL-27A 2.5 d and BILL-27B 3.5 d; new BILL-30 1.5 d and BILL-31 3 d; was 29 tasks, 62 days). External input: BILL-28 also needs EXT-1 (tier 2 until it exists, D-092, A-BIL-33).

| # | Task | Days | Depends on (= `specs/task-dag.csv`) |
|---|---|---|---|
| BILL-01 | Schema, RLS, module skeleton | 2 | PI-02, T0-SPIKE-B |
| BILL-02 | Value types, quirk flags, posting support | 2 | T0-SPIKE-A |
| BILL-03 | Legacy period and end-date emulation | 2 | BILL-02 |
| BILL-04 | `PenaltyRules` (R3, R4) | 2 | BILL-02, BILL-03 |
| BILL-05 | `InstallmentSelector` (R9) | 2 | BILL-02 |
| BILL-06 | `Bill` aggregate and `BillCalculator` | 2 | BILL-04, BILL-05, PI-01 |
| BILL-07 | Run planner and run API | 2 | BILL-01, BILL-02, CUST-2, PI-07, TF-1, TF-2 |
| BILL-08 | Spring Batch pipeline | 4 | BILL-06, BILL-07, CUST-2, T0-SPIKE-C, T0-SPIKE-D, T0-SPIKE-E, TF-1, TF-2, TF-4, PI-06 |
| BILL-09 | Retry, isolate, retry-failed, events, retry handler | 2 | BILL-08, T0-SPIKE-C, TF-1 |
| BILL-10 | Cancel and compensation | 3 | BILL-08, CUST-2, T0-SPIKE-C, TF-1, TF-4 |
| BILL-11 | Meter-reading use cases | 2 | BILL-01, BILL-02, CUST-2, TF-1, TF-2, PI-06, PI-07 |
| BILL-12 | Connection receipts P1-P4 and reversal | 3 | BILL-01, BILL-02, CUST-2, TF-1, TF-2, PI-07 |
| BILL-13 | Unrecognized-receipt settlement P14 | 1 | BILL-12, TF-1 |
| BILL-14 | Agent deposits and subscriptions P5-P8 | 2 | BILL-01, BILL-02, CUST-2, TF-1, TF-2, PI-07 |
| BILL-15 | Vouchers, supplier vouchers, supplier refunds P9-P11 | 2 | BILL-01, BILL-02, CUST-2, TF-1, TF-2, PI-07 |
| BILL-16 | Cash transfer and cash interest P12-P13 | 1 | BILL-01, BILL-02, CUST-2, TF-1, TF-2, PI-07 |
| BILL-17 | Plan-creation handlers P15-P19 | 2 | BILL-02, CUST-2, TF-1, TF-2 |
| BILL-18 | Reconnect use case and P20 | 1 | BILL-17, CUST-2, TF-1, TF-2, PI-07 |
| BILL-19 | Fund voucher P21 | 1 | BILL-01, BILL-02, CUST-2, TF-1, TF-2, PI-07 |
| BILL-20 | Credit invoice P22 and income P23 | 1 | BILL-01, BILL-02, CUST-2, TF-1, TF-2, PI-07 |
| BILL-21 | Balance migrator P24 | 1 | BILL-01, BILL-02, CUST-2, TF-1, TF-2, PI-07 |
| BILL-22 | Account listeners, `LedgerDirectoryAdapter`, operator-entry adjustments | 2 | BILL-01, BILL-02, CUST-2, TF-1, TF-2 |
| BILL-23 | Read, print and month-wise APIs | 3 | BILL-01, BILL-06, CUST-2, TF-1, TF-2, PI-07 |
| BILL-24 | Discounts, special notes, next-installments | 1 | BILL-01, BILL-05, CUST-2, TF-1, TF-2, TF-4, PI-07 |
| BILL-25 | Budget, production cost, agent report | 2 | BILL-12, BILL-14, BILL-15, BILL-16, BILL-19, TF-1, TF-2, TF-4, PI-07 |
| BILL-26 | Dashboard and `withBalance` facades | 1 | BILL-23, CUST-2, TF-1, TF-2 |
| BILL-27A | Smoke integration and E2E | 2.5 | BILL-07, BILL-08, BILL-09, BILL-10, BILL-11, BILL-12, BILL-23, CUST-7, CUST-11, INV-7, LG-4, LG-5, LG-7, PI-10, T0-SPIKE-E, PI-16 |
| BILL-27B | Remaining integration and E2E suites | 3.5 | BILL-13, BILL-14, BILL-15, BILL-16, BILL-17, BILL-18, BILL-19, BILL-20, BILL-21, BILL-22, BILL-23, BILL-24, BILL-25, BILL-26, BILL-27A, BILL-31, CUST-13, INV-6, LG-6, LG-8, PI-16 |
| BILL-28 | Golden-master capture and replay (billing part) | 4 | BILL-06, TM-04, TM-05, BILL-23 |
| BILL-29 | Observability, performance harness, acceptance sign-off | 3 | BILL-27B, BILL-28, TM-01 |
| BILL-30 | Billing mapping rows | 1.5 | BILL-01, PI-02 |
| BILL-31 | Ledger-reading facades | 3 | BILL-01, CUST-2, PI-07, TF-1, TF-2, TF-4, T0-SPIKE-E |

Critical path inside billing: T0-SPIKE-A → BILL-02 → 03 → 04 → 06 → 08 → 10 → 27A → 27B → 29 = 24 d of billing work (R3-013; BILL-27A also waits for BILL-23, LG-4/5/7, CUST-7/11, INV-7, PI-10; BILL-27B for CUST-13, LG-6, LG-8, INV-6, BILL-31). Program critical path and totals: `06-resolutions.md` G.6 (46 working days, 338 ideal days of which 04 = 66.5).

### BILL-01 — Schema, RLS, module skeleton (2 d)
- **Prerequisites:** T0-SPIKE-B, PI-02 (= `specs/task-dag.csv`). Platform helpers `platform.enable_tenant_rls/grant_app` (PI-02). Contract symbols: none.
- **Create/modify:** `S/V1__billing_schema.sql`, `S/V2__billing_plan_postings.sql`, `S/V3__billing_rls.sql` (already written; verify only); make the existing `B/package-info.java` (stub from T0-SPIKE-A, `@ApplicationModule` from PI-01) equal `@ApplicationModule(allowedDependencies = {"platform::api","identity::api","identity::events","ledger::api","ledger::events","customers::api","customers::events","inventory::api"})`; `B/api/package-info.java` (`@NamedInterface("api")`) and `B/api/event/package-info.java` (`@NamedInterface("events")`), both created by T0-SPIKE-B (D-098); `B/internal/BillingProperties.java` (`@ConfigurationProperties("billing")`: `run.chunk-size=200`, `run.max-parallel=4`, `run.failure-mode`, `legacy-quirks.*`); verify that `billing` is in `schema/modules.txt`, which `ModuleCatalog.ORDER` reads (PI-02), (last but one before notifications).
- **Behaviour:** `ModuleFlywayRunner` migrates `billing` after `inventory`; history table `billing.flyway_schema_history`.
- **Touches:** tables: all 23 of §3.
- **Acceptance:** `./gradlew :app:integrationTest --tests '*BillingFlywayIT'` migrates an empty DB and a re-run is a no-op; `tools/ci/check-schema.sh` passes (no `billing.id_sequence`, every table `org_id uuid not null` + RLS, `grant_app` in V1 and V2); `ModularityTests` and `AllowedEdgesTest` pass with the edge list above; `./gradlew :app:integrationTest --tests '*BillingFlywayIT.tableCountIs24'` exits 0 (asserts `select count(*) from pg_tables where schemaname='billing'` = 24, 23 + history).
- **Tests:** `BillingFlywayIT`, `BillingRlsIT` (I07: tables from `pg_tables`; empty context returns 0 rows, no exception), `SchemaCheckTest`.
- **Out of scope:** any Java business code; seed data.
- **Spec:** §3, §9.

### BILL-02 — Value types, quirk flags, posting support (2 d)
- **Prerequisites:** T0-SPIKE-A (= `specs/task-dag.csv`).
- **Create:** `B/calc/Flags.java` (pure record of Q1-Q11 booleans, `defaults()` all `true`; BILL-01's `BillingProperties` binds `billing.legacy-quirks.*` and builds it, G-95), `B/calc/BillingSnapshot.java`, `BillResult.java`, `Bill.java` (fields only, G-94), `Effects.java`, `PreviousBill.java`, `ScheduledReceipt.java`, `ScheduledAdjustment.java`, `SpecialNotes.java` (§4.1); `B/internal/LedgerRemarks.java` (`combine`, `cheque`, `date` per §7 rules), `B/internal/AccountRefs.java` (`connection(id,name)`, `lendingLeg(id,name)`, `cash(CashAccountView)`, `fixed(FixedAccount)`), `B/internal/PostingKeys.java` (the key formats of §2.7), `B/internal/Pairs.java` (helpers around `PostingPair.transfer` and `withPeriod`).
- **Behaviour:** pure, no Spring in `billing.calc`; `LedgerRemarks.combine` trims strings, drops null/blank/zero-numeric values, joins with `" / "`; `date(d, wrapper)` returns `wrapper(yyyy-MM-dd)` or the bare date.
- **Acceptance:** `billing.calc` has no import outside `java.*`, `com.softwater.platform.api.*`, `com.softwater.ledger.api.*`, `com.softwater.customers.api.*`, `com.softwater.identity.api.*` (ArchUnit rule `calcIsPure`); `./gradlew test --tests '*QuirkFlagsDefaultTest'` exits 0 (every Q1-Q11 flag of `Flags` defaults to `true`).
- **Tests:** `LedgerRemarksTest` (≥ 12 cases incl. blank/zero/whitespace), `PostingKeysTest` (each format), `ArchitectureTests.calcIsPure`, `QuirkFlagsDefaultTest`.
- **Out of scope:** calculator algorithms. **Spec:** §2.7, §4.1, §7.

### BILL-03 — Legacy period and end-date emulation (2 d)
- **Prerequisites:** BILL-02 (= `specs/task-dag.csv`). `FinancialPeriods` (platform).
- **Create:** `B/calc/legacy/JsDate.java` (JS `Date(year, month0, day)` overflow semantics, `setMonth` overflow), `B/calc/legacy/LegacyEndDate.java`, `B/calc/PeriodResolver.java` (explicit year+month, else `FinancialPeriods.fromOperationMonth`, Q3 flag).
- **Behaviour:** R2 and the `LegacyEndDate` paragraph of R3 including the corrected variant (`q2LegacyEndDate=false` ⇒ last day of the operation month).
- **Acceptance:** `./gradlew test --tests '*PeriodResolverTest' --tests '*LegacyEndDateTest'` exits 0 (C01-C08, C04b, C06b incl. the Sunday-run and 31st-run oracles of §4.4).
- **Tests:** `PeriodResolverTest` (C01-C05), `LegacyEndDateTest` (C06-C08).
- **Out of scope:** penalty maths. **Spec:** §4.2 Q2/Q3, §4.3 R2.

### BILL-04 — `PenaltyRules` (R3, R4) (2 d)
- **Prerequisites:** BILL-02, BILL-03 (= `specs/task-dag.csv`). Contracts `customers.api.PenaltyRules/RedBillRules/PenaltyType/RedBillCondition`, `ledger.api.BalanceQuery.OutstandingPoint`.
- **Create:** `B/calc/PenaltyRules.java` (`PenaltyResult evaluate(TariffView, Optional<OutstandingPoint>, LegacyEndDate legacyEnd, Flags)` with `legacyEnd` the BILL-03 value computed by the caller, and the R4 pair builder `List<PostingPair> pairs(PenaltyResult, ...)` as a method of the same class, no extra class; D-098), `B/calc/PenaltyResult.java` (amounts, `runningBalance`, `isRedBill`).
- **Behaviour:** exactly R3 steps 1-4 and the R4 table; `calc(NONE or other) = 0.00`; Q1 early return behind `q1EarlyReturn`.
- **Acceptance:** `./gradlew test --tests '*PenaltyRulesTest'` exits 0 (C09-C22, C18b, C46 and oracles E2, E3, E4, E4b, E9, E10); `./gradlew test --tests '*ArchitectureTests'` exits 0 including rule `noDoubleInBillingCalc` (no `double`/`float` field, parameter or return type in `billing.calc`).
- **Tests:** `PenaltyRulesTest` (C09-C22, C18b, C46).
- **Out of scope:** reading `outstanding` from the ledger (BILL-08). **Spec:** §4.2 Q1/Q2, §4.3 R3-R4, §4.4.

### BILL-05 — `InstallmentSelector` (R9) (2 d)
- **Prerequisites:** BILL-02 (= `specs/task-dag.csv`). Contracts `platform.api.installment.*`.
- **Create:** `B/calc/InstallmentSelector.java` (`select(InstallmentSource, Flags) -> List<InstallmentLine>`), `B/calc/InstallmentPostingRules.java` (remark prefix per `InstallmentKind` table, pair builder Dr connection NORMAL / Cr connection LENDING, concession extra rule; package-private `Result calculate(BillingSnapshot)` with nested record `Result` of the six installment totals, the bill-adjustment delta, the posting pairs, `List<PostedInstallment> installments` and `Set<UUID> concessionIdsPosted`, which `BillCalculator` (BILL-06) folds into `Bill`, `BillResult.pairs` and `Effects`, G-98).
- **Behaviour:** R9 verbatim incl. Q6 (`q6SelectorNoStatusCheck`) and Q5; the only selector in the code base.
- **Acceptance:** `./gradlew test --tests '*InstallmentSelectorTest' --tests '*BillCalculatorPropertiesTest'` exits 0 (C31-C39, C33b, C38b, oracles E5, E6; property P3 with tries = 1000).
- **Tests:** `InstallmentSelectorTest`, `BillCalculatorPropertiesTest.p3`.
- **Out of scope:** state changes in customers/inventory (their `markPosted`). **Spec:** §4.3 R9.

### BILL-06 — `Bill` aggregate and `BillCalculator` (2 d)
- **Prerequisites:** PI-01, BILL-04, BILL-05 (= `specs/task-dag.csv`).
- **Modify:** `B/calc/Bill.java` (created by BILL-02 with the columns of `billing.bill`, G-94; add `dueAmount()`, `balanceAmountAt()`, `totalLendingAmount()`, `totalPenalty()`). **Create:** `B/calc/BillCalculator.java` (`BillResult calculate(BillingSnapshot)`; R5-R8, R10, R11).
- **Behaviour:** R5-R8, R10-R11; adjustments `createdAt > afterDate`; Q4, Q10; zero components produce no pairs; all pairs balanced.
- **Acceptance:** `./gradlew test --tests '*BillCalculatorTest' --tests '*BillTest' --tests '*BillCalculatorPropertiesTest'` exits 0 (C23-C30, C30b, C40-C45, oracles E1, E7, E8; P1, P2, P4); `./gradlew jacocoTestCoverageVerification` exits 0 with 90 % line / 85 % branch on `billing.calc` (gates configured by PI-01). The `billing.calc` mutation gate is BILL-29's (the PIT configuration arrives with TM-01, D-098).
- **Tests:** `BillCalculatorTest`, `BillTest`, `BillCalculatorPropertiesTest`.
- **Out of scope:** persistence. **Spec:** §4.3, §4.4.

### BILL-07 — Run planner and run API (2 d)
- **Prerequisites:** BILL-01, BILL-02, CUST-2, PI-07, TF-1, TF-2 (= `specs/task-dag.csv`). Fakes `FakeConnectionQuery` (CUST-2), `FakeReferenceSequenceApi` (TF-2); platform `Idempotent` (PI-07).
- **Create:** `B/run/BillRunController.java` (§5.1 endpoints), `B/run/RunPlanner.java`, `B/run/BillRunRepository.java`, `B/run/BillRunItemRepository.java`, `B/run/RunStatusMapper.java` (v1 status map).
- **Behaviour:** §5.2 step 1; `POST /bill-runs` ⇒ 202 `{runId, taskId}`; one active run per org via `ux_bill_run_one_active`; `BILL_IS_ALREADY_PROCESSING` and `NO_CONNECTION_WITH_CLOSED_BILLS` (400); publishes `BillRunStarted` and `BackgroundTaskStatusChanged(PROCESSING)`.
- **Touches:** `POST/GET /bill-runs…`, tables `bill_run`, `bill_run_item`, events `BillRunStarted`.
- **Acceptance:** `./gradlew test integrationTest --tests '*RunPlannerTest' --tests '*BillRunControllerIT' --tests '*PlanIdempotencyIT'` exits 0; these assert: I05; planning twice with the same run id inserts nothing; codes are contiguous and equal the `nextBlock` strings; items ordered by zone then premises number; a connection with an OPEN bill is not planned.
- **Tests:** `RunPlannerTest`, `BillRunControllerIT` (I05), `PlanIdempotencyIT`.
- **Out of scope:** processing items (BILL-08). **Spec:** §4.3 R1/R12, §5.1, §5.2.

### BILL-08 — Spring Batch pipeline (4 d)
- **Prerequisites:** PI-06, BILL-06, BILL-07, CUST-2, T0-SPIKE-C, T0-SPIKE-D, T0-SPIKE-E, TF-1, TF-2, TF-4 (= `specs/task-dag.csv`). Fakes `FakePostingApi`, `FakeBalanceQuery` (TF-2), `FakeChargePlanQuery`, `FakeChargePlanPosting` (CUST-2), `FakeInvoiceBillingApi` (TF-4); Batch 6 names per S0-9 (T0-SPIKE-C), JDBC per T0-SPIKE-D, `QueryCountAssert` for I08 from T0-SPIKE-E (R3-004).
- **Create:** `B/run/batch/BillRunJobConfig.java`, `ZonePartitioner.java`, `PendingItemReader.java` (keyset), `ChunkSnapshotLoader.java` (the bulk calls of §5.2 step 3), `BillChunkProcessor.java`, `BillChunkWriter.java`, `TenantStepListener` wiring.
- **Behaviour:** §5.2 steps 2-4 and §5.3 first bullet; one DB transaction per chunk of 200; existing bills of the chunk are detected and marked DONE without recomputation; `PostingApi.postBatch` with key `BILL:{billId}`; `markPosted` on customers and inventory; receipts/adjustments POSTED; `BillIssued` per bill; run status at the end.
- **Touches:** tables `bill`, `bill_run_item`, `bill_run`, `connection_receipt`, `bill_adjustment`, events `BillIssued`, `BillRunCompleted`.
- **Acceptance:** `./gradlew test integrationTest --tests '*BillChunkProcessorTest' --tests '*BillRunJobIT' --tests '*IdempotentRerunIT' --tests '*NPlusOneGuardIT' --tests '*BillRunOutboxIT'` exits 0 (I01, I03, I08 with `QueryCountAssert` ≤ 30 statements per chunk, I12; re-executed chunk adds no rows). `BillRunPerformanceIT` belongs to BILL-29 (D-098).
- **Tests:** `BillChunkProcessorTest`, `BillRunJobIT` (I01), `IdempotentRerunIT` (I03), `NPlusOneGuardIT` (I08), `BillRunOutboxIT` (I12).
- **Out of scope:** retry/isolate (BILL-09), cancel (BILL-10), report endpoints. **Spec:** §4.3, §5.2, §5.3.

### BILL-09 — Retry, isolate, retry-failed, events, retry handler (2 d)
- **Prerequisites:** BILL-08, T0-SPIKE-C, TF-1 (= `specs/task-dag.csv`). Retry API per S0-10 (T0-SPIKE-C); `FakeTaskRetryHandler` (TF-1).
- **Create:** `B/run/ChunkRetryPolicy.java`, `B/run/IsolatingChunkExecutor.java`, `B/run/RetryFailedService.java`, `B/run/WaterBillRetryHandler.java` (`implements TaskRetryHandler`), `B/run/RunNotifier.java` (BillRun* events, `BackgroundTaskStatusChanged`).
- **Behaviour:** §5.3 (retry on transient SQL states, isolate poisoned items; `failure-mode=ALL_OR_NOTHING` is BILL-10's, D-098), `POST /bill-runs/{id}/retry-failed`, §5.5.
- **Acceptance:** `./gradlew test integrationTest --tests '*IsolatingChunkExecutorTest' --tests '*RestartAfterFailureIT' --tests '*WaterBillRetryHandlerTest'` exits 0 (I02, I03; poisoned item FAILED with `error` ≤ 2,000 chars; `retry-failed` completes the run; the retry handler reuses the task id).
- **Tests:** `IsolatingChunkExecutorTest`, `RestartAfterFailureIT` (I02), `WaterBillRetryHandlerTest`.
- **Out of scope:** cancel. **Spec:** §5.3, §5.5.

### BILL-10 — Cancel and compensation (3 d)
- **Prerequisites:** BILL-08, CUST-2, T0-SPIKE-C, TF-1, TF-4 (= `specs/task-dag.csv`). Fakes `FakeChargePlanPosting` (CUST-2), `FakeInvoiceBillingApi` (TF-4).
- **Create:** `B/run/CancelRunService.java`, `B/run/CompensationStep.java`.
- **Behaviour:** §5.4: pre-check `RUN_HAS_CLOSED_BILLS`, `JobOperator.stop`, per chunk `reverseBatch` with `REVBILL:{billId}`, `unpostByBills` on both owners, receipts/adjustments back to `SCHEDULE`, bills `CANCELLED`, run `CANCELLED`, `BillRunCancelled`. Also implements `failure-mode=ALL_OR_NOTHING`: the first non-transient chunk failure sets the run FAILED and runs the cancel compensation (§5.3; D-098).
- **Touches:** `POST /bill-runs/{id}/cancel`; tables `bill`, `connection_receipt`, `bill_adjustment`, `bill_run`.
- **Acceptance:** `./gradlew test integrationTest --tests '*CancelRunServiceTest' --tests '*CancelMidRunIT'` exits 0 (I06; a second cancel is a no-op; `CancelMidRunIT` asserts one reverse command per DONE bill on the posting fake). `E2E-BILL-06` runs against the real modules in BILL-27A and asserts the ledger net of 0.00 per account (R3-001, D-098).
- **Tests:** `CancelRunServiceTest`, `CancelMidRunIT` (I06).
- **Out of scope:** per-bill reversal (no such v1 endpoint). **Spec:** §5.4.

### BILL-11 — Meter-reading use cases (2 d)
- **Prerequisites:** PI-06, PI-07, BILL-01, BILL-02, CUST-2, TF-1, TF-2 (= `specs/task-dag.csv`). Fakes `FakeMeterReadingApi` (CUST-2), `FakePostingApi` (TF-2); contract `MeterReadingApi`.
- **Create:** `B/reading/MeterReadingController.java` (3 endpoints of §6), `RecordReadingUseCase.java`, `RecordReadingBatchUseCase.java`, `ReverseReadingUseCase.java`, `MeterReadingBilledMapper.java`.
- **Behaviour:** §6 exactly (open-bill lookup with `for update`, `NO_OPEN_BILL` rule, bill close, one `PostingCommand` key `READING:{readingId}`, `BillClosed` + `MeterReadingBilled` (`publishLocal`); reversal with `BILL_NOT_LATEST`; batch cap 200, ignored/already-existing ids).
- **Touches:** `POST /meter-readings`, `POST /meter-readings/batch`, `DELETE /meter-readings/{billCode}`; table `bill`; events `BillClosed`, `MeterReadingBilled`.
- **Acceptance:** `./gradlew test integrationTest --tests '*RecordReadingUseCaseTest' --tests '*ReadingUseCasesIT'` exits 0 (I10, `PC-READ-1/2`; client `rates` never persisted; batch replay by reading id writes nothing).
- **Tests:** `RecordReadingUseCaseTest`, `ReadingUseCasesIT` (I10).
- **Out of scope:** tariff maths (customers); SMS delivery. **Spec:** §6, A-BIL-12, A-BIL-20, A-BIL-21.

### BILL-12 — Connection receipts P1-P4 and reversal (3 d)
- **Prerequisites:** PI-07, BILL-01, BILL-02, CUST-2, TF-1, TF-2 (= `specs/task-dag.csv`). Fakes `FakePostingApi`, `FakeReferenceSequenceApi`, `FakeBalanceQuery` (TF-2), `FakeCashAccountQuery` (TF-1), `FakePartyQuery` (CUST-2).
- **Create:** (flag `softwater.billing.receipt.allow-repeat-reversal`, default false, bound in `BillingProperties`, D-087) `B/receipt/ConnectionReceiptController.java`, `ReceiptService.java`, `ReceiptReversalService.java`, `ReceiptRepository.java`, `ReceiptPostedMapper.java`.
- **Behaviour:** §7 rows P1, P2, P3, P3b, P4 (Q7, Q11 behind flags), `publishLocal(ReceiptPosted)`; role AGENT/ADMIN/USER + `CONNECTION_RECEIPT_FULL`; reverse additionally `RECEIPT_REVERSAL_AFTER_POSTED` when POSTED; creates `bill_adjustment` on reversal of a POSTED receipt.
- **Touches:** `POST/GET /connection-receipts`, `POST /connection-receipts/{id}/reverse`; tables `connection_receipt`, `bill_adjustment`; events `ReceiptPosted`.
- **Acceptance:** `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*ConcurrentReceiptsIT' --tests '*AgentRulesIT' --tests '*ReceiptIdempotencyIT' --tests '*ReceiptReversalIT'` exits 0 (`PC-P01..PC-P04`, I04, I14 incl. 400 `NO_SUFFICIENT_CREDIT_AMOUNT`, `IT-IDEM-BILL-1..3`, `IT-P4-double` with the flag false and true, code format `REC-0001`).
- **Tests:** `PostingRecipesTest` rows, `ConcurrentReceiptsIT`, `AgentRulesIT`, `ReceiptIdempotencyIT`.
- **Out of scope:** settlement (BILL-13). **Spec:** §7 P1-P4, A-BIL-03, A-BIL-09, A-BIL-10, A-BIL-28.

### BILL-13 — Unrecognized-receipt settlement P14 (1 d)
- **Prerequisites:** BILL-12, TF-1 (= `specs/task-dag.csv`). Fakes as BILL-12.
- **Create:** `B/receipt/UnrecognizedReceiptController.java`, `UnrecognizedSettlementService.java`, `UnrecognizedRemark.java` (template constant).
- **Behaviour:** §7 "P14 in detail" steps 1-7, 409 `CONFLICT` on the second settle.
- **Touches:** `POST /receipt-unrecognized`, `GET /receipt-unrecognized/balance`; table `connection_receipt`.
- **Acceptance:** `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*UnrecognizedSettlementIT'` exits 0 (`PC-P14` remark byte-for-byte, `IT-P14`, `IT-P14-double`). `E2E-BILL-13` is acceptance of BILL-27B (R3-001).
- **Tests:** as listed. **Out of scope:** a separate receipt_unrecognized table. **Spec:** §7 P14, D-047, A-BIL-02, A-BIL-23.

### BILL-14 — Agent deposits and subscriptions P5-P8 (2 d)
- **Prerequisites:** PI-07, BILL-01, BILL-02, CUST-2, TF-1, TF-2 (= `specs/task-dag.csv`). Fakes as BILL-12.
- **Create:** `B/agent/AgentDepositController.java`, `AgentDepositService.java`, `AgentRefundService.java`, `SubscriptionService.java`, repositories.
- **Behaviour:** §7 rows P5-P8; `AgentDepositPosted` `publishLocal` with `balanceAfter`; reversal of a deposit.
- **Touches:** `POST/GET /agent-deposits`, `POST /agent-deposits/{id}/reverse`, `/agent-deposit-refunds`, `/subscription-receipts`, `/subscription-refunds`; tables `agent_deposit_*`, `subscription_*`.
- **Acceptance:** `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*PostingTableIT'` exits 0 (`PC-P05..PC-P08`, I11 rows P5-P8, deposit part of `IT-P4-double`). `E2E-BILL-04` is acceptance of BILL-27B (R3-001).
- **Tests:** as listed. **Out of scope:** agent master CRUD (customers). **Spec:** §7 P5-P8, A-BIL-03.

### BILL-15 — Vouchers, supplier vouchers, supplier refunds P9-P11 (2 d)
- **Prerequisites:** PI-07, BILL-01, BILL-02, CUST-2, TF-1, TF-2 (= `specs/task-dag.csv`). Fakes `FakeExpenseCategoryQuery`, `FakeCashAccountQuery` (TF-1), `FakePartyQuery` (CUST-2), `FakePostingApi` (TF-2).
- **Create:** `B/payout/VoucherController.java`, `VoucherService.java`, `SupplierVoucherService.java`, `SupplierRefundService.java`, repositories.
- **Behaviour:** §7 rows P9-P11, reversal (`VOUCHER_REVERSAL`, `REVERSED_ALREADY` 400).
- **Touches:** `/vouchers`, `/supplier-vouchers`, `/supplier-refunds` (+ `POST …/{id}/reverse`); tables `voucher`, `expense`, `supplier_refund(_detail)`.
- **Acceptance:** `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*PostingTableIT'` exits 0 (`PC-P09..PC-P11`, I11 rows P9-P11, voucher reversal twice ⇒ 400 `REVERSED_ALREADY`).
- **Tests:** as listed. **Out of scope:** GRN data (inventory). **Spec:** §7 P9-P11, A-BIL-03.

### BILL-16 — Cash transfer and cash interest P12-P13 (1 d)
- **Prerequisites:** PI-07, BILL-01, BILL-02, CUST-2, TF-1, TF-2 (= `specs/task-dag.csv`). Fakes `FakeBalanceQuery`, `FakePostingApi` (TF-2), `FakeCashAccountQuery` (TF-1).
- **Create:** `B/payout/CashTransferController.java`, `CashTransferService.java`, `CashInterestService.java`.
- **Behaviour:** §7 rows P12 (uses `outstandingLegacyCompat`), P13 (Q8 typing).
- **Touches:** `/cash-transfers`, `/cash-interests`; tables `cash_transfer`, `cash_interest`.
- **Acceptance:** `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*CashTransferIT'` exits 0 (`PC-P12`, `PC-P13`, insufficient cash ⇒ 400 `NOT_ENOUGH_CASH_TO_TRANSFER`, `IT-P12-nobalance` (D-BIL-11), codes `IAT-0001`, `INT_IN-0001`).
- **Tests:** as listed. **Out of scope:** cash-account CRUD (identity). **Spec:** §7 P12-P13.

### BILL-17 — Plan-creation handlers P15-P19 (2 d)
- **Prerequisites:** BILL-02, CUST-2, TF-1, TF-2 (= `specs/task-dag.csv`). Customers event records (contracts); fakes `FakePostingApi` (TF-2), `FakeCashAccountQuery` (TF-1).
- **Create:** `B/plan/LoanPostingHandler.java`, `FundPostingHandler.java`, `RecoveryPostingHandler.java`, `ConcessionPostingHandler.java`, `NewConnectionPaymentPostingHandler.java` (each `@EventListener` + `@Transactional(propagation = MANDATORY)`).
- **Behaviour:** §7A table P15-P19 exactly (pair order, remarks, zero omission, key `PLAN:{kind}:{id}`).
- **Touches:** events `LoanCreated`, `FundCreated`, `RecoveryCreated`, `ConcessionApproved`, `NewConnectionPaymentCreated` (consumed).
- **Acceptance:** `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*PlanPostingHandlersIT' --tests '*ArchitectureTests'` exits 0 (`PC-P15..PC-P19`, `IT-PLAN-1..3`, rule `syncEventsMustNotBeAsync`). `E2E-BILL-11` (needs CUST-10A/10B/11) is acceptance of BILL-27B (R3-001).
- **Tests:** as listed. **Out of scope:** installment schedules (customers). **Spec:** §7A, §2.7.

### BILL-18 — Reconnect use case and P20 (1 d)
- **Prerequisites:** PI-07, BILL-17, CUST-2, TF-1, TF-2 (= `specs/task-dag.csv`). Fakes `FakeConnectionLifecycleApi` (CUST-2), `FakeBalanceQuery` (TF-2).
- **Create:** `B/plan/ReconnectConnectionUseCase.java`, `ReconnectController.java`, `ReconnectFeePostingHandler.java`.
- **Behaviour:** §7B row R and §7A P20.
- **Touches:** `POST /connections/{id}/reconnect`; event `ConnectionReconnected` (consumed).
- **Acceptance:** `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*ReconnectIT'` exits 0 (`PC-P20`, `IT-R-1` incl. balance check before status check). `E2E-BILL-12` is acceptance of BILL-27B (R3-001).
- **Tests:** as listed. **Out of scope:** disconnect (customers). **Spec:** §7B R, §7A P20.

### BILL-19 — Fund voucher P21 (1 d)
- **Prerequisites:** PI-07, BILL-01, BILL-02, CUST-2, TF-1, TF-2 (= `specs/task-dag.csv`). `ReferenceType.FUND_VOUCHER`, `PartyQuery.fundCategory` (D-049, D-050); fakes `FakePartyQuery` (CUST-2), `FakeCashAccountQuery` (TF-1).
- **Create:** `B/plan/FundVoucherController.java`, `FundVoucherService.java`, `FundVoucherRepository.java`.
- **Behaviour:** §7B row P21.
- **Touches:** `POST/GET /fund-vouchers/{fundCategoryId}`; table `fund_voucher`.
- **Acceptance:** `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*FundVoucherIT'` exits 0 (`PC-P21`, `IT-P21-1`, `IT-P21-2` (errors propagate, empty success body, D-088)). `E2E-BILL-16` is acceptance of BILL-27B (R3-001).
- **Tests:** as listed. **Out of scope:** fund category CRUD (customers). **Spec:** §7B P21.

### BILL-20 — Credit invoice P22 and income P23 (1 d)
- **Prerequisites:** PI-07, BILL-01, BILL-02, CUST-2, TF-1, TF-2 (= `specs/task-dag.csv`). `ReferenceType.CREDIT_INVOICE_ID` and `INCOME_ID` (D-049); `FakeIncomeAccountQuery` (TF-1).
- **Create:** `B/plan/CreditInvoiceController.java`, `CreditInvoiceService.java`, `B/payout/IncomeController.java`, `IncomeService.java`.
- **Behaviour:** §7B rows P22, P23 (Q18 flag).
- **Touches:** `POST /credit-invoices`, `POST /incomes`; tables `credit_invoice(_detail)`, `income`.
- **Acceptance:** `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*CreditInvoiceIT' --tests '*IncomeIT'` exits 0 (`PC-P22`, `PC-P23` exact income pair incl. ASSETS typing under Q18, `IT-P22-1` zero ledger rows).
- **Tests:** as listed. **Out of scope:** income account CRUD (identity). **Spec:** §7B P22-P23.

### BILL-21 — Balance migrator P24 (1 d)
- **Prerequisites:** PI-07, BILL-01, BILL-02, CUST-2, TF-1, TF-2 (= `specs/task-dag.csv`). `ReferenceType.METER_READING_AND_BALANCE_MIGRATOR` (D-049); fakes `FakeMeterReadingApi` (CUST-2), `FakeBalanceQuery` (TF-2).
- **Create:** `B/plan/MeterReadingBalanceMigratorController.java`, `MeterReadingBalanceMigratorService.java`.
- **Behaviour:** §7B row P24 (lazy code allocation, error strings, one `PostingCommand` key `MIBAL:{referenceId}`, log rows with `abs`).
- **Touches:** `POST /meter-reading-and-balance-migrator`; table `meter_reading_balance_migration_log`.
- **Acceptance:** `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*BalanceMigratorIT'` exits 0 (`PC-P24`, `IT-P24-1`). `E2E-BILL-15` is acceptance of BILL-27B (R3-001).
- **Tests:** as listed. **Out of scope:** the bulk cutover migration (`tools/migrate`). **Spec:** §7B P24.

### BILL-22 — Account listeners, `LedgerDirectoryAdapter`, operator-entry adjustments (2 d)
- **Prerequisites:** BILL-01, BILL-02, CUST-2, TF-1, TF-2 (= `specs/task-dag.csv`). Fakes `FakeAccountRegistryApi` (TF-2), `FakeUserApi` (TF-1), `FakeConnectionQuery`, `FakePartyQuery` (CUST-2).
- **Create:** `B/account/LedgerDirectoryAdapter.java`, `AccountMasterListener.java`, `PartyAccountListener.java`, `OrgCreatedListener.java`, `OperatorEntryAdjustmentListener.java`.
- **Behaviour:** §7C and §7D (chart parent table, opening balance key `OPENING:{masterId}`).
- **Touches:** events `AccountDefined/Renamed/Deactivated`, `PartyAccountChanged`, `OrgCreated`, `OperatorEntryApproved` (consumed); table `bill_adjustment`.
- **Acceptance:** `./gradlew test integrationTest --tests '*AccountListenersIT' --tests '*LedgerDirectoryAdapterIT' --tests '*OperatorEntryAdjustmentIT' --tests '*PostingRecipesTest'` exits 0 (`IT-ACC-1..4`, `IT-LDIR-1`, `IT-OEA-1..3`, `PC-ACC-1`). `E2E-BILL-14` (needs LG-8) is acceptance of BILL-27B (R3-001).
- **Tests:** as listed. **Out of scope:** account master CRUD (identity). **Spec:** §7C, §7D.

### BILL-23 — Read, print and month-wise APIs (3 d)
- **Prerequisites:** PI-07, BILL-01, BILL-06, CUST-2, TF-1, TF-2 (= `specs/task-dag.csv`). Fakes `FakeConnectionQuery`, `FakeReadingQuery` (CUST-2), `FakeBillPrintQuery` (TF-1).
- **Create:** `B/bill/BillController.java`, `BillQueryService.java`, `BillPrintService.java`, `BillPrintDataModel.java`, `BillMonthWiseService.java`.
- **Behaviour:** §8 table and rules (bulk fetch, `row_number()` queries, DEV-A01 limit 1,500, read-only POSTs not `@Idempotent`).
- **Touches:** `GET /bills`, `GET /connections/{id}/bills/open`, `POST /bills/by-billing-zones`, `POST /bills/print`, `POST /bills/print/{billId}`, `GET /bill-month-wise…`.
- **Acceptance:** `./gradlew test --tests '*BillPrintServiceTest'` exits 0 (`PrintParityIT`, I13 on 50 golden bills, is BILL-28's and `PrintPerformanceIT` is BILL-29's, D-098; `E2E-BILL-01` print step and `E2E-BILL-08` are acceptance of BILL-27A, R3-001).
- **Tests:** `BillPrintServiceTest`.
- **Out of scope:** layout storage (identity). **Spec:** §8, A-BIL-29.

### BILL-24 — Discounts, special notes, next-installments (1 d)
- **Prerequisites:** PI-07, BILL-01, BILL-05, CUST-2, TF-1, TF-2, TF-4 (= `specs/task-dag.csv`). Fakes `FakeChargePlanQuery` (CUST-2), `FakeInvoiceBillingApi` (TF-4).
- **Create:** `B/adjust/BillDiscountController.java`, `BillDiscountService.java`, `BillSpecialNoteController.java`, `BillSpecialNoteService.java`; `B/bill/NextInstallmentsController.java`.
- **Behaviour:** §8.1; next-installments uses `InstallmentSelector`.
- **Touches:** `PUT/GET /bill-discounts…`, `PUT/GET /bill-special-note`, `GET /connections/{id}/next-installments`; tables `bill_discount_setting`, `bill_discount`, `bill_special_note`.
- **Acceptance:** `./gradlew integrationTest --tests '*BillDiscountIT' --tests '*SpecialNoteIT' --tests '*NextInstallmentsIT'` exits 0 (I15, I16, next-installments equals `InstallmentSelector` output).
- **Tests:** as listed. **Out of scope:** user-created adjustments (none in v1). **Spec:** §8.1.

### BILL-25 — Budget, production cost, agent report (2 d)
- **Prerequisites:** PI-07, BILL-12, BILL-14, BILL-15, BILL-16, BILL-19, TF-1, TF-2, TF-4 (= `specs/task-dag.csv`). Own tables of BILL-12/14/15/16/19; fakes `FakeProfitAndLossQuery` (owner TF-2), `FakeGrnSummaryApi` (owner TF-4).
- **Create:** `B/report/BudgetController.java`, `BudgetService.java`, `ProductionCostController.java`, `AgentReceiptReportController.java`, `AgentReceiptReportService.java`.
- **Behaviour:** §8A rows budget, production cost, agent report (Q17, Q17b flags, 20,000-row cap).
- **Touches:** `GET /budget`, `GET /p-and-l/production-cost`, `POST /agent/report/receipt`.
- **Acceptance:** `./gradlew integrationTest --tests '*BudgetServiceIT' --tests '*ProductionCostIT' --tests '*AgentReportIT'` exits 0 (every budget section incl. `agencyRefunds` empty under Q17; empty `agentId[]` returns all receipts; 20,001 rows ⇒ 400 `VALIDATION_ERROR`).
- **Tests:** as listed. **Out of scope:** pure `GET /p-and-l` (ledger). **Spec:** §8A, A-BIL-19, A-BIL-27.

### BILL-26 — Dashboard and `withBalance` facades (1 d)
- **Prerequisites:** BILL-23, CUST-2, TF-1, TF-2 (= `specs/task-dag.csv`). `CashAccountQuery.list`, `PartyQuery.agents/suppliers`, `BalanceQuery.balances` (D-051); fakes `FakeCashAccountQuery` (TF-1), `FakePartyQuery` (CUST-2), `FakeBalanceQuery`, `FakeProfitAndLossQuery`, `FakeChartOfAccountQuery` (TF-2).
- **Create:** `B/report/DashboardController.java`, `DashboardService.java`, `DashboardCache.java` (Caffeine 1 h per org), `B/report/WithBalanceFacadeControllers.java`.
- **Behaviour:** §8A rows dashboard (Q16), `GET /agents`, `GET /suppliers?withBalance`, `GET /cash-accounts?withBalance`.
- **Touches:** `GET /dashboard`, the three facades.
- **Acceptance:** `./gradlew test integrationTest --tests '*DashboardServiceIT' --tests '*WithBalanceFacadesTest'` exits 0 (cache hit ignores a changed range under Q16, `forceRefresh` bypasses; facades against fakes: missing balance = 0, supplier page sorted by balance).
- **Tests:** as listed. **Out of scope:** the underlying list CRUD (identity/customers). **Spec:** §8A.

### BILL-27A — Smoke integration and E2E (2.5 d)
- **Prerequisites:** PI-16, BILL-07, BILL-08, BILL-09, BILL-10, BILL-11, BILL-12, BILL-23, CUST-7, CUST-11, INV-7, LG-4, LG-5, LG-7, PI-10, T0-SPIKE-E (= `specs/task-dag.csv`; real ledger, customers and inventory tasks rather than their full E2E suites, D-091).
- **Create:** `BI/smoke/BillingSmokeIT.java` (runs I01-I05 end to end against the real modules: I01 FullRun, I02 RestartAfterFailure, I03 IdempotentRerun, I04 ConcurrentReceipts, I05 SingleActiveRun; reuses or completes the classes started by BILL-07..BILL-12), `BE/smoke/BillingSmokeE2E.java` (`E2E-BILL-01` monthly cycle incl. the print step of BILL-23, `E2E-BILL-03` receipt reversal ⇒ next bill adjustment, `E2E-BILL-06` cancel run, `E2E-BILL-08` pagination limit; these scenarios need only tier-1 tasks and moved here from BILL-10 and BILL-23, R3-001), `testFixtures` data builders (`BillingFixtures`: org, zones, connections, tariffs, plans, receipts).
- **Behaviour:** no production code; the suites prove the bill run, receipts and cancel work against real ledger, customers and inventory implementations (no fakes in `integrationTest`/`e2eTest`). Data access as §3 (D-081).
- **Acceptance:** `./gradlew integrationTest e2eTest --tests '*Smoke*'` exits 0; `./gradlew integrationTest --tests '*BillingSmokeIT'` asserts the I01 invariants (ledger debit = credit, contiguous codes, run COMPLETED) and is tagged with ids I01-I05; `BillingSmokeE2E` methods are tagged `E2E-BILL-01`, `E2E-BILL-03`, `E2E-BILL-06`, `E2E-BILL-08`.
- **Tests:** `BillingSmokeIT`, `BillingSmokeE2E`. **Out of scope:** remaining suites (BILL-27B), perf, golden master. **Spec:** §10.2 I01-I05, §10.3.

### BILL-27B — Remaining integration and E2E suites (3.5 d)
- **Prerequisites:** PI-16, BILL-13, BILL-14, BILL-15, BILL-16, BILL-17, BILL-18, BILL-19, BILL-20, BILL-21, BILL-22, BILL-23, BILL-24, BILL-25, BILL-26, BILL-27A, BILL-31, CUST-13, INV-6, LG-6, LG-8 (= `specs/task-dag.csv`; CUST-13 brings CUST-10A/10B/11 for `E2E-BILL-11`, LG-8 the operator-entry approval for `E2E-BILL-14`).
- **Create:** `BI/BillingMigrationsIT.java` (I09, the only §10.2 integration id no earlier task creates; the other §10.2 classes come from BILL-01, -08, -10..-22, -24, -31 and only get missing id tags here; I13 is BILL-28's; D-098), the `IT-SEC-BILL` generator `BI/security/EndpointPermissionMatrixIT.java` (every row of §5.1, §6, §7, §7B, §8, §8.1, §8A incl. the seven facade rows), `BE/*E2E` classes for `E2E-BILL-02`, `-04`, `-05`, `-07`, `-09..-16` (`EscalationE2E` -02, `BillingSecurityE2E` -05, `ProblemJsonE2E` -07, `ConcurrentRunCreateE2E` -09, `ObserverRoleE2E` -10, `AgentFlowE2E` -04, `PlanPostingE2E` -11, `ReconnectE2E` -12, `UnrecognizedReceiptE2E` -13, `OperatorEntryE2E` -14, `BalanceMigratorE2E` -15, `FundVoucherIncomeE2E` -16, moved here from BILL-13/14/17/18/19/21/22, R3-001), the `SpecCoverageTest` binding of billing ids.
- **Behaviour:** no production code.
- **Acceptance:** `./gradlew integrationTest e2eTest` exits 0 and the `BE/*E2E` methods are tagged `E2E-BILL-02`, `-04`, `-05`, `-07`, `-09`, `-10`, `-11`, `-12`, `-13`, `-14`, `-15`, `-16`; `./gradlew test --tests '*OpenApiPermissionCoverageTest'` exits 0 (every operation of `/v3/api-docs` under billing paths has a permission); `./gradlew test --tests '*SpecCoverageTest'` exits 0 for the ids of §10.2 (except I13, BILL-28) and §10.3 (each id present and the tagged method contains an assertion call).
- **Tests:** as listed. **Out of scope:** perf and golden master. **Spec:** §10, A-IDN-02.

### BILL-28 — Golden-master capture and replay, billing part (4 d)
- **Prerequisites:** BILL-23, BILL-06, TM-04, TM-05 (= `specs/task-dag.csv`). External input EXT-1 (06 s11 A-EXT-01; tier 2 until it exists, D-092, A-BIL-33); `golden-master/` framework (TM-04, TM-05); capture scripts may start earlier.
- **Create:** `golden-master/billing/capture-*.ts` (v1 side, SQL of §11 plus the additional scenarios), `golden-master/billing/replay/*` (v2 side), expected-diff decisions file.
- **Acceptance:** (1) `node golden-master/tools/validate-scenarios.js` exits 0 with the billing scenarios of §11 present (scripts of TM-05); (2) `./gradlew test --tests '*BillingReplayDiffTest'` exits 0: each captured scenario replayed in v2 differs from its `expected/*.json` by 0.00, or every difference carries a `GM-D-nnnn` id (incl. GM-S31); (3) `node tools/check-diff-decisions.js --spec 04` exits 0 (D-BIL-02..12 registry entries present; owner TM-09). Until EXT-1 exists the task is tier 2 (A-BIL-33).
- **Out of scope:** cutover tooling (D-046). **Spec:** §11.

### BILL-29 — Observability, performance harness, acceptance sign-off (3 d)
- **Prerequisites:** BILL-27B, BILL-28, TM-01 (= `specs/task-dag.csv`). `tools/ci/check-perf-baseline.sh` (TM-01).
- **Create:** Micrometer timers/counters of §12, spans on run/chunk/receipt/settlement, `AuditLog.record` calls (run start/finish/cancel, receipt post/reverse, settlement, plan postings, reading reversal), `perf/receipts.js`, `BillRunPerformanceIT`, `perf/results/*`.
- **Acceptance:** (1) `./gradlew test integrationTest e2eTest` exits 0 including `BillingSpecCoverageTest` (every id C01-C46, PC-P01..PC-P24, P1-P4, I01-I16, IT-*, E2E-BILL-01..16 exists and the tagged method contains an assertion call); (2) `./gradlew test --tests '*ModularityTests' --tests '*AllowedEdgesTest' --tests '*ArchitectureTests'` exits 0; (3) `node tools/check-diff-decisions.js --spec 04` exits 0; (4) `IdempotencyCoverageTest`, `EndpointPermissionMatrixIT` and `UnboundedListArchTest` exit 0; (5) `bash tools/ci/check-schema.sh` exits 0 and `grep -rn "ddl-auto" app/src/main/resources` prints only `validate` or `none`; `BillingRlsIT` (I07) exits 0; (6) `AuditAndMetricsIT` exits 0 (meters of §12, spans on run/chunk/receipt/settlement, AuditLog actions for run start/finish/cancel, receipt post/reverse, settlement, plan postings, reading reversal); (7) `bash tools/ci/check-perf-baseline.sh billing` exits 0 (p95 within the §12 targets and within 120 % of `specs/perf-baseline-billing.json`) and the nightly job fails on > 20 % regression; (8) `BillingLogScanTest` exits 0 (no PII patterns in captured logs of E2E-BILL-01..16); (9) `test -f docs/signoff/HG-3.md` (human gate HG-3: STOP-AND-ASK rows answered or deferred; perf baseline; tech lead and finance lead). The §13 checklist is a reading aid mapped onto these numbers.
- **Out of scope:** feature work. **Spec:** §12, §13.


### BILL-30 — Billing mapping rows (1.5 d)
- **Prerequisites:** BILL-01, PI-02 (= `specs/task-dag.csv`). Read first: `schema/mapping/v1-to-v2.csv`, `not-migrated.csv`, `generated-columns.csv`, `schema/mapping/v1-entities.csv`, `schema/billing/V1..V3`, v1 entities under `$V1_REPO/src/ledger-service/src/**/*.entity.ts` and `$V1_REPO/src/connection-service/src/fund-category/fund-voucher/*.entity.ts`.
- **Create/modify:** the rows targeting `billing.*` in `schema/mapping/v1-to-v2.csv`, `schema/mapping/not-migrated.csv`, `schema/mapping/generated-columns.csv` (293 rows exist per R2A-003; the task verifies them column by column against the v1 entities and the billing DDL, and adds/fixes rows). Notes for the receipt rows (R6, P1): `created_at is the receipt posting time; postedAt/rescheduledAt/repostedAt are dropped (D-072)`; `bill_task.id` → `bill_run.id`, `bill_run.task_id` is new (D-063); no `receipt_unrecognized` rows (D-047, not-migrated).
- **Behaviour:** owns the billing part of the mapping; any later billing DDL change updates these rows in the same pull request (`MappingCoversSchemaIT`, TM-06A).
- **Acceptance:** `bash tools/validate-mapping.sh` prints `MAPPING VALIDATION: PASS` and exits 0 (rule M3 of that script proves every non-generated billing column of `schema/billing/V1..V2` is covered).
- **Tests:** `tools/validate-mapping.sh`. **Out of scope:** the migration engine (TM-06A/B), other modules' rows. **Spec:** §3, §4.3 R6, §7 P1, D-072, D-073, A-BIL-34.

### BILL-31 — Ledger-reading facades (3 d)
- **Prerequisites:** T0-SPIKE-E, BILL-01, CUST-2, PI-07, TF-1, TF-2, TF-4 (= `specs/task-dag.csv`). Contracts (06 s4.10, D-078): `ConnectionQuery.pageReport|getDetails|displayNames|exists|documentCounts`, `ReadingQuery.latestValuesAsOf`, `GeographyQuery.postOffices|areas|states|streets`, `BalanceQuery.balances|balancesIncludingLegacy|connectionBalance|outstandingLegacyCompat`, `InvoiceBillingApi.invoiceCount`; fakes `FakeConnectionQuery`, `FakeReadingQuery` (CUST-2), `FakeBalanceQuery` (TF-2), `FakeInvoiceBillingApi` (TF-4), `FakeGeographyQuery` (TF-1); read-only POST registry `readonly-posts.txt` (PI-07).
- **Create:** `B/report/ConnectionReportController.java` (three `POST /connection-report/*`), `ConnectionReportService.java` (red-bill id computation from own `bill`/`bill_run`, keyset loop over `pageReport` with the 20,000 cap), `BillReportService.java` + controller method `POST /bill-report/utility-bill`, `ConnectionBalanceController.java` (`GET /connections/{id}/balances`), `AgentConnectionController.java` (`GET /connections/agent/{id}`), `DocCountController.java` (`GET /connections/{id}/transaction-doc-count`); the four POST paths appended to `app/src/test/resources/readonly-posts.txt`.
- **Behaviour:** §8A rows 8-14 exactly (v1 sources cited there); SQL via `JdbcClient` (D-081); no write in any handler; permissions `CONNECTION_READ` / `BILL_READ` (A-BIL-32).
- **Touches:** tables `bill`, `bill_run`, `connection_receipt` (read only).
- **Acceptance:** `./gradlew test integrationTest --tests '*ConnectionReport*' --tests '*BillReport*' --tests '*DocCount*' --tests '*ConnectionBalance*' --tests '*AgentConnection*'` exits 0 with tests tagged `IT-REP-1`..`IT-REP-7` (§10.2) and the facade rows of `IT-SEC-BILL-nn`; `./gradlew integrationTest --tests '*ReadOnlyPostNoWriteIT'` exits 0 for the four POST paths; `./gradlew test --tests '*IdempotencyCoverageTest'` exits 0.
- **Tests:** `ConnectionReportServiceTest` (against fakes), `ConnectionReportIT`, `BillReportIT`, `DocCountIT`, `ConnectionBalanceIT`, `AgentConnectionIT`. **Out of scope:** `GET /connections/{id}` (customers), connection CRUD. **Spec:** §8A, §2, D-078, DEV-A12, DEV-B16, DEV-B18, A-BIL-32.
---

## Reconciliation log

Source: `06-reconciliation-patches.md` "Patches for 04-billing.md" and its coverage table; findings of `99-verification-report.md` that name 04.

| Patch item | Finding(s) | Status | Location |
|---|---|---|---|
| P04-1 | V-001 | APPLIED | §2.1, §4.1, §4.3 R3/R4/R9, §5.2, §5.4 (Java block deleted; `Book`, `PostingPair.Leg`, `latestBalances`, `migratedBalance(…, postedBefore)`, `FixedAccount`, `AgentBookAccounts`) |
| P04-2 | V-029 | APPLIED | §2.1, §4.3 R3, §5.2 step 3, §7 P12; `outstandingLegacyCompatBatch` (D-054); GM-S23/GM-S05/GM-S31 |
| P04-3 | V-002 | APPLIED | §2.2, §5.2, §6 (no listener; `RecordReadingUseCase`, mobile batch ignores client rates) |
| P04-4 | V-003 | APPLIED | §2.2/§2.3, §4.3 R9, §5.2 step 3, §5.4, §8 (`next-installments`) |
| P04-5 | V-004 | APPLIED | §7A P15-P20 (v1 facts re-read for every remark and pair order) |
| P04-6 | V-004, V-025 | APPLIED | §7B reconnect, P21 (`PartyQuery.fundCategory`, `ReferenceType.FUND_VOUCHER`), P22, P24 (D-049/D-050) |
| P04-7 | V-004 | APPLIED | §7 P14 detail (v1 re-read 2026-11-15: facts match D-047; inference text and OQ6 removed) |
| P04-8 | V-005 | APPLIED | §7C, §7D (incl. `IncomeCategoryAccountMap`), §8A (cash collection GET owned by billing, D-051; `GrnLine.productCode/totalCost`, D-052) |
| P04-9 | V-006 | APPLIED | §2.4 |
| P04-10 | V-007, V-010, V-047 | APPLIED | §3 and `schema/billing/V1..V3` (no RLS loop, no `batch` schema, new tables, settlement columns, no `receipt_unrecognized`) |
| P04-11 | V-026 | APPLIED | §2.1, §3, §4.3 R12, §5.2 step 1 (`ReferenceSequenceApi`, no `id_sequence`) |
| P04-12 | V-016 | APPLIED | header paragraph, §5.1, §6, §7, §7B, §8.1 (`@Idempotent(required=true)`, deterministic keys §2.7) |
| P04-13 | V-017, V-038 | APPLIED | Permission column in §5.1, §6, §7, §7B, §8, §8.1, §8A; A-BIL-04 (A-PRM-01); `IT-SEC-BILL-nn` |
| P04-14 | V-013, V-028 | APPLIED | header, §8, §8A (`page/pageSize`, `{count,data}`, DEV-A01), `PAGE_SIZE_TOO_LARGE` deleted |
| P04-15 | V-014, V-015 | APPLIED | §5.1, §7, §13 (v1 codes 400, `RUN_HAS_CLOSED_BILLS`/`BILL_NOT_LATEST` 409), `E2E-BILL-05` |
| P04-16 | V-019 | APPLIED | §2.6, §5.5, §6, §7 (contract events, `publishLocal` for PII, `TaskRetryHandler`, `BackgroundTaskStatusChanged`) |
| P04-17 | V-009 | APPLIED | BILL-01 package-info |
| P04-18 | V-011, V-030 | APPLIED | §4.3 R2 (`FinancialPeriods`), PROVISIONAL tags on Batch/retry (§5.2, §5.3) |
| P04-19 | V-043 | APPLIED with correction | §4.2 Q1: v1 re-read; the early `return` IS at `bill.service.ts:827` (months at :801-807); the verifier's "827 is wrong" did not reproduce |
| P04-20 | V-045 | APPLIED | §3, §5.1 (`ux_bill_run_one_active (org_id)`, `bill-task.service.ts:109-115`) |
| P04-21 | V-046 | APPLIED | §4.3 R3, §4.4 E10, test C46, GM-S31, A-BIL-01 |
| P04-22 | V-032 | APPLIED | §3 (`integer` readings), §6 (`int`) |
| P04-23 | V-035 | APPLIED | §10 (I15, I16, PC-P05..PC-P13, IT-OEA-1..3, IT-P14, IT-IDEM-BILL-1..3, E2E-BILL-10) |
| P04-24 | V-024 | APPLIED | §10.3 (`E2E-BILL-01..16`) |
| P04-25 | V-040 (D-043) | APPLIED | §12 |
| P04-26 | V-031 | APPLIED | task list: BILL-02..06 depend on T0 only; BILL-07+ use fakes; tasks added for §7A, §7B, §7C/§7D, §8A; no dependency on the inventory implementation |
| P04-27 | — | APPLIED | `## Assumptions and unknowns` (A-BIL-01..29) |

Findings touching 04 and judged not applicable: V-018 (AGENT zero amounts, ledger side; billing posts agent-book commission pairs and tolerates zero amounts), V-033 (ledger reject switch, no billing change), V-041 (Redis: only the Redis container was removed from 04's tests), V-012 (D-014: strings, applied by the header rule).

### Round 3 (2026-11-16; `06-resolutions.md` Part G.7.4, `99-verification-report-2a/2b.md`)

| Item | Finding / decision | Status | Location |
|---|---|---|---|
| G.7.4-1 seven facade rows, path ownership, DEV-A12 | R2A-001, D-078 | APPLIED | §8A rows 8-14, path-ownership paragraph, §1 `report` row, §2 contracts, Deviations |
| G.7.4-2 BILL-31 card | R2A-001, D-078 | APPLIED | BILL-31, §10.2 IT-REP-1..7 |
| G.7.4-3 BILL-30 card, D-072 note | R2A-003, D-073, D-072 | APPLIED | BILL-30, §4.3 R6, §7 P1 |
| G.7.4-4 P4 second reversal | R2B-007, D-087 | APPLIED (v1 re-read: `connection-receipt.service.ts:476-478`, `agent-deposit-receipt.service.ts:231-232`) | §7 P4, P5, D-BIL-10, A-BIL-30, IT-P4-double |
| G.7.4-5 P12 | R2B-012, D-089 | APPLIED (v1 `cash-transfer.service.ts:49-53` re-read) | §7 P12, D-BIL-11, A-BIL-31, IT-P12-nobalance |
| G.7.4-6 P21, A-BIL-17 | R2B-011, D-088 | APPLIED (v1 `fund-voucher.service.ts:40,110` re-read) | §7B P21, A-BIL-17 withdrawn, IT-P21-2 |
| G.7.4-7 Deviation ids and registry seeds | R2A-006/007, D-084 | APPLIED | `## Deviations` (D-BIL-02..12, seeds; D-BIL-01/06 withdrawn) |
| G.7.4-8 A-BIL-03 narrowed | R2B-019 | APPLIED | A-BIL-03 |
| G.7.4-9 BILL-27A/27B, BILL-28/29 prerequisites | R2B-006, D-091 | APPLIED; BILL-28 EXT-1 kept out of the CSV list (not a task id), recorded as external input (A-BIL-33) | task table, cards |
| G.7.4-10 fakes and owners | R2A-013, D-079 | APPLIED | §9 order rule, every card's `Prerequisites` |
| G.7.4-11 JdbcClient, PROVISIONAL | R2B-005, D-081 | APPLIED | §3 data-access paragraph, §5.2, §9 coding rules |
| G.7.4-12 §13 pointer | R2B-009, D-083 | APPLIED | §13 |
| BILL-29 acceptance (G.3.2) and other non-mechanical items | R2B-009, D-083 | APPLIED | BILL-03..BILL-26, BILL-28, BILL-29 acceptance lines are commands or named tests; HG-3 |
| Common (a)-(e) of G.7: task ids, totals, idempotency wording, `$V1_REPO`, registry | D-082, D-085, D-086, D-091 | APPLIED (v1 paths stay relative to `$V1_REPO/src`; header line 4 unchanged in substance) | header, task table (32 tasks, 66.5 d = CSV), §7, §7B |
| New contract methods | D-078 | APPLIED | §2.1-§2.4 (`balancesIncludingLegacy`, `pageReport`, `documentCounts`, `latestValuesAsOf`, `invoiceCount`) |
| Schema SQL | — | NOT-APPLICABLE (no change to `schema/billing`) | — |

## Requests to architect

Round 3 (answered in round 4: EXT ids stay out of the CSV, D-097): (1) `specs/task-dag.csv` BILL-28 lacks the external input EXT-1 (EXT ids are not tasks); recorded in the card and A-BIL-33 only. (2) `FakeGeographyQuery` (TF-1) is needed by BILL-31 but its CSV prerequisites already include TF-1, no change. Earlier requests: none open. Resolved by `06-resolutions.md` (2026-11-16): R-1 → D-049 (`ReferenceType` members), R-2 → D-050 (`PartyQuery.fundCategory`), R-3 → D-051 (`CashAccountQuery.list`, billing owns the collection GET), R-4 → D-052 (`GrnLine.productCode/totalCost`), R-5 → D-053 (DEV-A09/A10/A11), R-6 → D-054 (`outstandingLegacyCompatBatch`), R-7 → D-055 (explicit reversing lines via `PostingLine.asReversal()`), A-BIL-07 → D-056, `bill_run.task_id` comment → D-063, `POST /bill-runs` answer → D-064.
