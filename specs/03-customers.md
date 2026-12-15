# 03 - `customers` module specification

> **Superseded in 3.0 (v2 design, kept for reference).** The customer master is spec 12; CUST cards follow
> `specs/sw3-task-disposition.csv`. Statements here about billing's `InstallmentSelector` (D-003) are superseded by
> spec 15 §4.6 (`InstalmentBilling`). Do not build 3.0 work from this file.

Status: reconciled (patch list `06-reconciliation-patches.md` items P03-1..P03-22 applied; round 3 of `06-resolutions.md` Part G.7.3 applied). Conforms to `00-ARCHITECTURE.md`, `06-contracts.md`,
`00-DECISIONS.md`. Package root `com.softwater.customers`, Postgres schema `customers`, one Flyway instance (`db/migration/customers`, plain integer
versions V1..V5, copied from `schema/customers/`). v1 source of truth: `softwater-backend/src/connection-service/src/**` and the
customer/agent/employee/supplier parts of `softwater-backend/src/auth-user-service/src/**`. v1 quirks are marked **[QUIRK]** and reproduced by default
(behaviour-equal first); a v2 fix sits behind a named policy switch and a row in the diff-decision log (`07-testing-and-migration.md`).

---------------------------------------------------------------------------------------------------

## 1. Scope and v1 mapping

### 1.1 What this module owns
Customers (members), agents, employees, suppliers (profile only), connections (premises) and lifecycle, beneficiaries, connection documents, water
meters / connected meters / meter readings and reading rate rows, tariffs and tariff rates, reconnect fees, charge plans (new-connection payment, loan,
fund, concession, recovery) and their installments (**data and state only**, selection is billing's, D-003), committee members, customer-serving logs,
per-org id stores.

### 1.2 What this module does NOT own
| v1 item | Goes to | Where specified |
|---|---|---|
| `fund_voucher`, `credit-invoice` (+details), `meter-reading-and-balance-migrator` (+log) | billing | 04 s7B |
| Every ledger posting for loans, funds, recoveries, concessions, new-connection payment, reconnect fee (`ledgerProxy.createLedgerRecord`) | billing, via SYNC events of s4.4 | 04 s7A |
| Installment due-selection (loan-bill/fund-bill/recovery-bill/concession-bill/connection-payment-bill services) | billing `InstallmentSelector` (R9, tests C31-C39) | 04 R9 |
| Reconnect use case (balance check, then `ConnectionLifecycleApi.reconnect`) and `POST /connections/{id}/reconnect` | billing `ReconnectConnectionUseCase` | 04 s7B |
| Meter reading entry/batch/reversal endpoints (close or reopen bill, ledger pairs, SMS) | billing, calls `MeterReadingApi` | 04 s8A |
| `agents/suppliers withBalance=true` | billing facades | 04 s8A |
| `POST /connection-report/*` (3 routes), `POST /bill-report/utility-bill`, `GET /connections/{id}/balances` (replaces `withLendingAndNormalBalance`), `GET /connections/agent/{id}`, `GET /connections/{id}/transaction-doc-count` | billing facades (read-only), which call `ConnectionQuery.pageReport`, `documentCounts`, `ReadingQuery.latestValuesAsOf` of this module | 04 s8A, D-078, DEV-A12, DEV-B16, DEV-B18 |
| `users` table, IdP, roles | identity | 01 |
| Geography and org names for bill printing | identity `GeographyQuery`, called by billing | 01 |

`customer.user_id`, `agent.user_id`, `employee.user_id`, `supplier.user_id` are plain `uuid` columns (no FK across schemas).

### 1.3 v1 -> v2 class map (`com.softwater.customers.internal.*`)
| v1 | v2 |
|---|---|
| `connection/connection.service.ts`, `connection.repo.ts` | `connection.ConnectionService`, `ConnectionRepository`, `PremisesNumberShifter`, `ConnectionSearchSpec` |
| `connection-id-store/*`, `customer-id-store/*`, `connection-common-id-store/*`, `auth-service-id-store/*` | `ids.EntityIdStore`, `ids.CodeAllocator`, `ids.CodeType`, `ids.LegacyCodeFormatter` |
| `connection-disconnect-reconnect/*` | `connection.ConnectionLifecycleService` (implements `ConnectionLifecycleApi`) |
| `connected-meter/*`, `water-meter/*` | `metering.MeterService` |
| `meter-reading/*`, `meter-reading-rate/*` | `metering.MeterReadingService` (implements `MeterReadingApi`, `ComplaintMeterApi`), `metering.calc.TariffCalculator`, `metering.ReadingQueryRepository` (implements `ReadingQuery`) |
| `tariff/*`, `tariff-rate/*` | `tariff.TariffService` (implements `TariffQuery`), `tariff.TariffRateValidator` |
| `loan/*`, `fund/*`, `fund-category/*`, `concession/*`, `recovery/*`, `connection-payment/*` | `plans.PlanService`, `plans.PlanFactory`, `plans.InstallmentSplitter`, `plans.PlanJobRunner`, `plans.ChargePlanService` (implements `ChargePlanQuery`, `ChargePlanPosting`) |
| `beneficiaries/*`, `committee-member/*`, `customer-serving-log/*`, `connection-documents/*`, `connection-log/*` | `connection.BeneficiaryService`, `people.CommitteeMemberService`, `connection.ServingLogService`, `connection.DocumentService`, `connection.ConnectionAuditListener` |
| `auth-user-service/customer/*`, `customer-log/*` | `people.CustomerService`, `people.NicConverter`, `people.CustomerAuditService` |
| `auth-user-service/agent/*`, `employee/*`, `supplier/*` | `people.AgentService`, `EmployeeService`, `SupplierService`, `people.PartyQueryService` (implements `PartyQuery`), `people.AgentPrincipalEnricher` (implements `PrincipalEnricher`) |
| (new) | `connection.ConnectionSelectionService` (implements `ConnectionSelectionApi`), `connection.GeographyGuardImpl` (implements `identity.api.GeographyReferenceGuard`), `connection.ConnectionQueryService` (implements `ConnectionQuery`) |

---------------------------------------------------------------------------------------------------

## 2. Data model (SQL files are the single source of truth)

Conventions: `org_id uuid not null` on every table; ids `uuid` v7 (`Ids.newId()`) except `connection.id` (text business key, DEV-B06); enums are `text` + `check`;
money `numeric(20,2)`; meter readings and bands `integer` (D-015, v1 `meter-reading.entity.ts:30-31`); audit columns on master tables:
`created_at, updated_at, deleted_at, created_by, updated_by` (v1 `WithCreatedUpdatedDeletedDateWrapper` has the first three; the user columns are v2 and nullable
where v1 had none); no soft delete on `meter_reading`, `plan_installment`, logs; no FK to other schemas; RLS only through `call platform.enable_tenant_rls`.

### 2.1 Migration files
| File | Purpose | Tables |
|---|---|---|
| [`V1__customers_ids_people.sql`](../schema/customers/V1__customers_ids_people.sql) | schema, id stores, people | `customer_id_store`, `connection_id_store`, `common_id_store`, `customer`, `customer_log`, `agent`, `employee`, `supplier`, `committee_member` |
| [`V2__customers_tariff_connection.sql`](../schema/customers/V2__customers_tariff_connection.sql) | tariffs (no versions, D-032), connections and satellites, committee FK | `tariff`, `tariff_rate`, `connection`, `connection_log`, `beneficiary`, `connection_document`, `connection_document_log`, `customer_serving_log` |
| [`V3__customers_metering.sql`](../schema/customers/V3__customers_metering.sql) | meters, readings (integer), reconnect fees | `water_meter`, `connected_meter`, `meter_reading`, `meter_reading_rate`, `connection_reconnect` |
| [`V4__customers_plans.sql`](../schema/customers/V4__customers_plans.sql) | plan headers + single `plan_installment` table (DEV-B15) | `fund_category`, `loan`, `fund`, `concession`, `recovery`, `connection_payment`, `plan_installment` |
| [`V5__customers_rls.sql`](../schema/customers/V5__customers_rls.sql) | `enable_tenant_rls` for all 29 tables, `grant_app` | (all) |

Column decisions not obvious from the files:
- `tariff`: no `version`/`effective_from`; `unique (org_id, name)` named `unique_name_org_id` as v1 `tariff.entity.ts:18` (D-032). Percentages `numeric(9,4)` because `PenaltyRules.percentage` is a `BigDecimal` (v1 `int`, lossless widening).
- `connection_reconnect.prior_status` (new) + `bill_run_id` (replaces v1 `bill_task_id`; holds `MarkPostedCommand.runId` = `billing.bill_run.id`; v1 `billTaskId` is a uuid, `bill-task.entity.ts:13`, copied unchanged, D-063). `plan_installment.bill_run_id` likewise.
- `current_posted_installment` columns of v1 headers are dropped (A-CUS-03).
- Indexes kept from v1: `idx_connected_meter_connection_active`, `idx_meter_reading_meter_created`, `idx_meter_reading_reference`, `bill_optimizing_index`, tariff unique. New: `ux_connected_meter_one_active` (one active meter), `ix_meter_reading_conn_latest`, `ix_connection_billable (org_id, billing_zone_id, active_status, premises_number, id)`, `ix_pi_bill`, `ix_reconnect_bill`, per-geography indexes for `GeographyReferenceGuard`, `ix_*_open` partial indexes.
- `v1 note`: installment `addToBill*` columns are real and drive "add to this bill" (billing R9 rule); customers stores them, billing interprets them.

### 2.2 v1 triggers and DB-side logic -> v2
| v1 mechanism | v2 replacement | Test |
|---|---|---|
| `onCreateConnection` AFTER INSERT trigger -> `connection_log` `created` (`createdBy = NEW.updatedBy`) | `ConnectionAuditListener`: plain `@EventListener` + `@Transactional(MANDATORY)` on `ConnectionCreated` (runs inline in the publisher's transaction, `EventPublisher.publish`) | `ConnectionAuditIT.createWritesCreatedRow` |
| `onUpdateConnection` trigger -> `edited` row for every update, including bulk `premisesNumber + 1` shifts | same listener on `ConnectionUpdated`; `PremisesNumberShifter` publishes one `ConnectionUpdated` per shifted id; batch insert | `ConnectionAuditIT.shiftWritesOneEditedRowPerShiftedConnection` |
| MySQL `uuid()` | app-generated UUID v7 | n/a |

---------------------------------------------------------------------------------------------------

## 3. Id and code generation (`internal.ids`)

### 3.1 Entity ids (customer `cus_id`, connection `id`)
`"<prefix><next_id>"` with no padding (v1 `ConnectionIdStoreService.getNextId`). Prefix set per org by an admin (`PUT /customer-id-store`, `PUT /connection-id-store`);
missing store -> `CUSTOMER_ID_MUST_BE_SETUP_BY_ADMIN` / `CONNECTION_ID_MUST_BE_SETUP_BY_ADMIN` (400, v1 status). Duplicate prefix -> `ID_ALREADY_EXISTED` (400).
**[QUIRK]** v1 reads `nextId`, creates the entity, then increments separately (race => duplicate ids). v2 allocates atomically inside the business transaction:
`update customers.connection_id_store set next_id = next_id + :n, updated_at = now() where org_id = :org returning next_id - :n`, giving block `[start, start+n)`;
a rollback releases the numbers (gaps are not allowed for customer/connection ids).

### 3.2 Typed codes (`CodeAllocator`, v1 `ConnectionServiceCommonIdStoreRepository`)
Rows in `common_id_store` are created lazily with `next_id = 1`.
| CodeType | prefix | digits string |
|---|---|---|
| LOAN_ID | `LO-` | `0000` |
| CONNECTION_PAYMENT_ID / CONNECTION_PAYMENT_CODE | `CONC-` | `0000` / `000` |
| FUND_ID | `FU-` | `0000` |
| RECOVERY_CODE | `RECV-` | `0000` |
| FUND_CATEGORY_ID | `202` | `000` |
| RECONNECT_CONNECTION | `RECON-` | `000` |
| CONCESSION_ID | `CON-` | `000` |
| SUPPLIER_ID / AGENT_ID / AGENT_SUBSCRIPTION_CODE | `201` / `203` / `101` | `000` |

The codes FUND_VOUCHER (`FNVOU-`), CREDIT_INVOICE_ID (`CRINV-`) and METER_READING_AND_BALANCE_MIGRATOR (`MI_BAL-`) are allocated by billing through `ledger.api.ReferenceSequenceApi` (D-049), not by this module.

**Legacy format** (`LegacyCodeFormatter.format(prefix, digits, nextId)`):
```
if (nextId < 10^len(digits) - 1)  return prefix + (digits + nextId).slice(-3)   // ALWAYS last 3 chars
else                              return prefix + nextId
```
**[QUIRK]** `slice(-3)` for `0000` types: `LO-` with `nextId=1234` yields `LO-234`. Golden examples: `LOAN_ID,7 -> LO-007`; `LOAN_ID,123 -> LO-123`; `LOAN_ID,1234 -> LO-234` (legacy bug);
`FUND_CATEGORY_ID,5 -> 202005`; `CONCESSION_ID,999 -> CON-999`; `CONCESSION_ID,1000 -> CON-1000`.
Policy `CodeFormatPolicy { LEGACY, PAD3_NO_TRUNCATE }` (property `customers.ids.format-policy`, default `PAD3_NO_TRUNCATE` = `prefix + leftPad(nextId, 3, '0')`, identical to legacy below 1000). D-CUST-01.
**Bulk allocation**: allocate `n` consecutive numbers with the same `update ... returning`; the i-th plan (ordered by `premises_number asc`) gets `start + i`.

### 3.3 NIC conversion (`people.NicConverter`, v1 `CustomerService.generateNewAndOldNIC`)
Applied only when `salutation != 'none'`; otherwise `nic = newNic = input`.
```
trim(nic)
len == 10: newNic = "19" + nic[0..5) + "0" + nic[5..9)         -> nic unchanged
len == 12: newNic = nic; nic = newNic[0]=='1' ? newNic[2..7) + newNic[8..12) + "V" : null
other:     newNic = "" (nic unchanged)
```
`"853261234V" -> nic "853261234V", newNic "198532601234"`; `"198532601234" -> "853261234V" / "198532601234"`; `"200512345678" -> null / "200512345678"`; `"12345" -> "12345" / ""`.
Duplicate NIC (`ALREADY_EXISTS_NIC`, 400): `customer.nic` equal in the org, ignoring the same customer on update, skipped when empty.
**[QUIRK]** v1 sets `signature` image status from `references.profilePicture`; v2 uses `references.signature` (D-CUST-02).

---------------------------------------------------------------------------------------------------

## 4. Public API (contracts are the definition)

All types live in `contracts/src/main/java/com/softwater/customers/api/**` (and `api/event`); this spec holds behaviour only. Collections are limited to 2,000 ids (C-6, DEV-A04),
larger -> `IllegalArgumentException("chunk too large")`. Every method joins the caller's transaction (C-5) and runs under RLS. Shared types: `platform.api.installment.*`
(`InstallmentSource`, `InstallmentLine`, `PostedInstallment`, `PostedStatus`, `InstallmentType`, `InstallmentKind`), `platform.api.paging.KeysetPage|PageRequest|PageResponse`.

### 4.1 Interfaces and implementers
| Contract (`customers.api`) | Implemented by | Notes |
|---|---|---|
| `ConnectionQuery` (`find`, `exists`, `getDetails`, `displayNames`, `contactDetails`, `pageBillable`, `counts`, `pageReport`, `documentCounts`) | `ConnectionQueryService` | `getDetails` <= 4 statements; `displayNames` = v1 `formatMemberName(customer)`; `contactDetails` returns `ConnectionContact` (D-065): `contactNumber` = customer user's `mobileNumber1` via ONE `UserApi.findAll` call per chunk, other numbers from the connection, missing ids omitted; `pageBillable` keyset `(premises_number, id)`, cursor opaque base64, limit 1..2000 (DEV-A04), bad cursor -> `VALIDATION_ERROR`; `pageReport` and `documentCounts` s5.9 (D-078) |
| `TariffQuery` (`find(orgId, tariffId)`, `findAll`) | `TariffService` | no `asOf` (D-032); `findAll` 2 statements |
| `ReadingQuery` (`latestByConnection`, `byReferenceIds`, `latestValuesAsOf`) | `ReadingQueryRepository` | LATERAL, s6; `latestValuesAsOf` s5.9 |
| `ChargePlanQuery` (`loadScheduled`, `scheduledReconnectFees`) | `ChargePlanService` | s5.4 |
| `ChargePlanPosting` (`markPosted`, `unpostByBills`) | `ChargePlanService` | s5.4, propagation MANDATORY |
| `PartyQuery` (customer(s), agentByCode, agentByUserId, supplier(s), paged agents/suppliers, `fundCategory`, `fundCategories` -> `FundCategoryView(id, fundCode, name)`, D-050) | `PartyQueryService` | |
| `MeterReadingApi` (`record`, `preview`, `reverse`, `recordMigrated`) | `MeterReadingService` | s5.2 |
| `ConnectionLifecycleApi` (`disconnect`, `reconnect`) | `ConnectionLifecycleService` | s5.3; no `consumeReconnectFees` (billing uses `markPosted`) |
| `ConnectionSelectionApi` (`resolve`) | `ConnectionSelectionService` | s5.7 |
| `ComplaintMeterApi` | `MeterReadingService` | s5.2.3 |
| SPI `identity.api.GeographyReferenceGuard` | `GeographyGuardImpl` | `exists (select 1 from customers.connection where org_id=? and <col>=? and deleted_at is null)`; column by Kind: POST_OFFICE post_office_id, AREA area_id, STATE state_id, STREET street_id, GN_DIVISION gn_division_id, BILLING_ZONE billing_zone_id, VALVE valve_id |
| SPI `platform.api.security.PrincipalEnricher` | `AgentPrincipalEnricher` | `supports(Role.AGENT)`; keys `agentCode`, `agentSubscriptionCode`, `serviceCharge` (money string); v1 `auth.controller.ts:40-56` |
| SPI `platform.api.task.TaskRetryHandler` (FUND, LOAN, RECOVERY) | `PlanJobRunner` (three beans) | re-submits stored payload with the SAME taskId, publishes `BackgroundTaskStatusChanged(PROCESSING)` |

`MeterReadingApi.record` is called by billing in billing's transaction (D-002). Customers never calls billing or ledger.
Test doubles: the ten `Fake<Interface>` of this table's contracts live in `app/src/testFixtures/java/com/softwater/customers/testfixtures/`, owner task CUST-2; `FakeConformanceTest` (TF-1) keeps them in step with the contracts (D-079).

### 4.2 Events published (contract records; delivery per `06-contracts.md` s5)
Event ids `Ids.newId()`, `occurredAt = BusinessClock.now()`. SYNC = `EventPublisher.publishLocal` inside the creating transaction; billing handles with `@EventListener` + `@Transactional(MANDATORY)`; a billing failure rolls the plan back. ASYNC outbox = `EventPublisher.publish`.
| Event | Delivery | Published when | Billing/consumer action (v1 reference, specified in 04 s7A) |
|---|---|---|---|
| `NewConnectionPaymentCreated` | SYNC | `ConnectionService.create` with a connection payment | Dr connection(lending) / Cr INCOME_NEW_CONNECTION; service/doc pairs when > 0 (`createConnectionPayment`) |
| `LoanCreated` | SYNC | per loan in `PlanService.createLoans` | `loan.service.ts:194-375` |
| `FundCreated` | SYNC | per fund | `fund.service.ts:211-300`; `creditAccountCode/Name` = fund category `fund_code`/`name` |
| `RecoveryCreated` | SYNC | per recovery | `recovery.service.ts:225-330`; `creditAccountCode/Name` resolved via identity `IncomeAccountQuery` from `variable_income_account_id` |
| `ConcessionApproved` | SYNC | `approveConcession(APPROVED)` | `concession.service.ts` approve block |
| `ConnectionReconnected` | SYNC | `ConnectionLifecycleApi.reconnect` | Dr connection / Cr INCOME_RECONNECTION when fee > 0 |
| `PartyAccountChanged` | SYNC | connection created; connection's customer renamed or connection transferred (RENAMED, name = `formatMemberName`); agent created (kinds `AGENT_LIABILITY` code `agentCode` and `AGENT_SUBSCRIPTION` code `agentSubscriptionCode`), renamed, deactivated; supplier created/renamed (`SUPPLIER`, code `account_code`); fund category created (`FUND_CATEGORY`, code `fund_code`, name `name`) | billing `PartyAccountListener` -> `AccountRegistryApi` (A-CUS-10) |
| `ConnectionCreated`, `ConnectionUpdated`, `ConnectionStatusChanged`, `CustomerCreated`, `CustomerUpdated`, `MeterInstalled`, `TariffChanged` | ASYNC, outbox | after the respective write | no consumer in v2.0 (Phase 8) except the internal audit listener |
| `MeterReadingRecorded`, `MeterReadingReversed` | ASYNC, outbox, **informational** | in `record` / `reverse`; billing does not consume them | none |
`InstallmentsPosted` is removed. `schemaVersion` comes from `DomainEvent` (default 1); contract test `CustomersEventContractTest` (C11) builds each record with full payloads.

---------------------------------------------------------------------------------------------------

## 5. Domain rules and pure calculations

### 5.1 Tariff and consumption calculation - `metering.calc.TariffCalculator` (pure, no I/O)
`RateBreakdown calculate(List<TariffRateView> rates, int readingDifference, boolean strictLegacy)`; faithful port of `MeterReadingService.calculateAmountForReading`:
1. `rates` sorted by `from` ascending (copy). Empty -> `NO_TARIFF_RATES` (422).
2. `readingDifference < 0` -> `INVALID_READING_DIFFERENCE` (422; v1 threw a generic `Error`).
3. **Zero special case**: `diff == 0` and `rates[0].to == 0 && rates[0].from == 0` -> `consumption = 0`, `fixedRental = rates[0].rental`, one row `{FIXED_RENTAL, difference 0, from 0, to 0, charge 0, amount = rental}`.
4. If `rates[0]` is the `(0,0)` band (diff > 0) drop it.
5. For each band `b` in order: **full band** if `b.to < diff`: `units = (b.to - b.from) + 1`, `consumption += units*charge`, row `{CONSUMPTION, difference units, amount units*charge, charge, from, to}` (no rental). **Current band** if `b.to >= diff && b.from <= diff`: `units = (diff - b.from) + 1`, `consumption += units*charge`, `fixedRental = b.rental`; rows `CONSUMPTION` (only if units > 0) then `FIXED_RENTAL {difference units, amount rental, charge, from, to}`. Else skip.
6. Result `consumption` (units) = `readingDifference`.

**[QUIRKS]** (default `strictLegacy = true`, property `customers.tariff.math-policy=LEGACY`): Q1 above-top-band units are not billed and `fixedRental = 0`; Q2 a non-special band with `from = 0` charges one extra unit (and 1 unit at diff 0); Q3 overlapping or gapped bands are not validated in v1.
`CORRECTED` (D-CUST-03) is not implemented until the decision exists (A-CUS-01).

Worked examples (`TariffCalculatorTest`), `R1 = [(0,0,rental 100,charge 0), (1,10,150,20), (11,20,150,30), (21,999,200,45)]`:
| # | diff | consumption | fixedRental | rows |
|---|---|---|---|---|
| T1 | 0 | 0.00 | 100.00 | FIXED_RENTAL 0 100.00 0 0-0 |
| T2 | 5 | 100.00 | 150.00 | CONSUMPTION 5 100.00 20 1-10; FIXED_RENTAL 5 150.00 20 1-10 |
| T3 | 10 | 200.00 | 150.00 | CONSUMPTION 10 200.00 20 1-10; FIXED_RENTAL 10 150.00 20 1-10 |
| T4 | 15 | 350.00 | 150.00 | CONS 10 200.00 20 1-10; CONS 5 150.00 30 11-20; FIXED_RENTAL 5 150.00 30 11-20 |
| T5 | 25 | 725.00 | 200.00 | CONS 10 200 (1-10); CONS 10 300 (11-20); CONS 5 225.00 45 21-999; FIXED_RENTAL 5 200.00 45 21-999 |
| T6 | -1 | throws `INVALID_READING_DIFFERENCE` | | |
`R2 = [(0,0,100,0),(1,10,150,20)]`, diff 15 -> **T7** 200.00 / fixedRental 0.00 / CONS 10 200.00 20 1-10 (Q1). `R3 = [(0,10,120,15)]`: diff 0 -> **T8** 15.00 (Q2) / 120.00; diff 3 -> **T9** 60.00 / 120.00.
jqwik: monotone non-decreasing up to the top band for contiguous bands from 1; sum of CONSUMPTION rows equals `consumption charge`; zero or one FIXED_RENTAL row.

### 5.2 Meter readings - `metering.MeterReadingService`
**5.2.1 `record`** (evidence: v1 `MeterReadingService.create` + `getConsumptionAmount`; `value` is `int`, D-015). Order of checks, each with a stable code:
1. Connection exists in org and has a tariff -> else `NOT_FOUND`.
2. Active connected meter -> else `METER_NOT_ACTIVE` (400).
3. Latest reading of that meter: newest by `created_at desc, id desc` with `status <> 'REVERSED'` (INSTALLED, REPLACED, REPAIRED, UNINSTALLED, REINSTALLED, MIGRATED count as baselines) -> none: `NO_PREVIOUS_METER_READING_FOUND` (400).
4. `diff = value - latest.value`; `diff < 0` -> `INVALID_READING_DIFFERENCE` (422).
5. Tariff of the connection now (`BusinessClock`), `TariffCalculator.calculate(rates, diff, strictLegacy)`.
6. Insert `meter_reading` (status as requested, default `READ`) and rate rows exactly as calculated; publish `MeterReadingRecorded`; return `RecordedReading`.
7. Idempotent on `readingId`: if it already exists return the stored result with `alreadyExisted = true`, no writes (mobile retry, v1 `createByDto`).
Billing (not this module) enforces open-bill rules (`NO_OPEN_BILL`), closes the bill, posts ledger pairs, applies the mobile-batch rule: client-supplied `rates` are ignored and recomputed, `READING_RATE_MISMATCH` warning metric (D-CUST-04).

**5.2.2 `preview`** (D-031, v1 `meter-reading.service.ts:931-1000`): returns `consumptionCharge`, `fixedRental`, `consumption`; the `rates` list contains rows **only for the zero-difference special case**. Throws `NO_PREVIOUS_METER_READING_FOUND` / `METER_NOT_ACTIVE` / `INVALID_READING_DIFFERENCE`. A richer preview is a later product decision (A-CUS-11).

**5.2.3 `reverse(orgId, billCode, remark, actor)`**: reading with `reference_id = billCode` (newest if several), set `status = REVERSED`, `reference_id = 'REV/' + billCode`, `reversed_at/by`, `reverse_remark`; publish `MeterReadingReversed`. Already reversed -> `REVERSED_ALREADY` (400); none -> `NOT_FOUND`.
`recordMigrated`: inserts a `MIGRATED` reading as baseline (value = initialReading, `reference_id` given).
`ComplaintMeterApi.addMeterForComplaint`: `installMeter` (s5.3) with status `REPLACED` and `reference_id = complaintId`. `recordReadingForComplaint`: reading status `REPAIRED`, `is_initial = true`, `reference_id = complaintId` (v1 `addMeterReadingByTheComplaint`), no rate rows. Same transaction as the inventory caller.

### 5.3 Connection and meter lifecycle - `ConnectionLifecycleService`, `MeterService`
```
            installMeter                      disconnect                       reconnect (billing checks balance<=0 first)
 PENDING ----------------> ACTIVE ---------------------> DEACTIVATED --------------------------------> ACTIVE
                          ^  | installMeter(replace)             | installMeter -> ACTIVE (v1 quirk: reactivates)
                          +--+
```
- **Create** connection: status `PENDING`; tariff must exist (`TARIFF_NOT_FOUND`, 404); premises shifting (s5.6); beneficiaries; documents; connection payment; events (`ConnectionCreated`, `PartyAccountChanged`).
- **installMeter** (v1 `createMeterWithReading`), one transaction: deactivate current active connected meter (its water meter status is **not** changed, QUIRK), new `water_meter ACTIVE`, `connection.active_status = ACTIVE` unconditionally (QUIRK: also reactivates DEACTIVATED), new `connected_meter`, reading `{value=initReading, estimated=false, status INSTALLED}` or `REPLACED` with `reference_id = complaintId`; publish `MeterInstalled`, `ConnectionStatusChanged` when changed.
- **disconnect**: already `DEACTIVATED` -> `CONNECTION_ALREADY_DISCONNECTED` (400); no active meter -> `METER_NOT_FOUND` (400); then connection `DEACTIVATED`, connected meter `is_active=false`, water meter `UNINSTALLED` (v1 did not await; v2 does), reading `{UNINSTALLED, value = latest non-REVERSED value}`.
- **reconnect** (`ConnectionLifecycleApi.reconnect`; billing checks the balance first, v1 order): connection must be `DEACTIVATED` else `CONNECTION_ALREADY_NOT_DISCONNECTED` (400); connection `ACTIVE`; reactivate the connected meter with `max(updated_at)`, water meter `ACTIVE`, reading `{REINSTALLED, latest value}`; allocate `RECON-xxx`; insert `connection_reconnect {amount = tariff.reconnect_price, status SCHEDULE}`; `publishLocal(ConnectionReconnected)` (fee may be 0).
- **transfer** to another customer: same customer -> `SAME_CUSTOMER` (409); customer not visible (non-existent or other tenant under RLS) -> `CUSTOMER_NOT_FOUND` (404); connection not `ACTIVE` -> `CONNECTION_NOT_ACTIVE` (409). Sets `cus_id`, `updated_by`; publishes `ConnectionUpdated`, `PartyAccountChanged(RENAMED)`.
- **new-connection payment** (inside create): only when `tariff.connection_payment > 0` and `OrgQuery.getSettings(orgId).mustChargeForNewConnections()`. `net_amount = connection_payment + service_charge + document_charge` (**[QUIRK/BUG-RISK]** v1 added a decimal returned as a string; golden hook G7; v2 uses `BigDecimal.add`). Installments via `InstallmentSplitter`. Code `CONC-xxx` (CONNECTION_PAYMENT_ID).

### 5.4 Charge plans - creation maths, data exposure and state changes
**Creation maths (pure, `plans.InstallmentSplitter.split(PlanInput)`)**: rows in `seq` order: `SERVICE_CHARGE #0` (if service > 0), `DOCUMENT_CHARGE #0` (if doc > 0), `DOWN_PAYMENT #0` (if down > 0), then `INSTALLMENT #1..#n`.
| Kind | header maths | per-installment `a` |
|---|---|---|
| LOAN | `discount = loanAmount - recoveredAmount(input)`; `recovered = loanAmount - discount`; `interest = (interestPercentage != null) ? n * (recovered * interestPercentage / 100) : prior`; `gross = recovered + interest`; `net = gross + doc + service` | `(gross - down) / n` |
| FUND | `net = fundAmount + doc + service` | `fundAmount / n` **[QUIRK Q4: down payment NOT subtracted]** |
| CONCESSION | `net = concessionAmount + doc + service` (starts `PENDING`) | `(concessionAmount - down) / n` |
| RECOVERY | `net = charge + doc + service` | `(charge - down) / n` |
| NEW_CONNECTION | `net = amount + service + doc` | `(amount - down) / n` |
- **[QUIRK Q5] rounding**: v1 stored an unrounded double rounded by MySQL to 2 dp per installment. `RemainderPolicy { LEGACY_ROUND_EACH (default), LAST_ABSORBS_REMAINDER }` (D-CUST-05); legacy `a = HALF_UP(x, 2)` for all n.
- **[QUIRK Q6] `n = 0`**: v1 divides by zero. v2: `n >= 1` when `(base - down) > 0`; `n = 0` allowed only when `base == down`; otherwise `INVALID_INSTALLMENT_COUNT` (422), D-CUST-06.
- **L1**: loan 10000, recovered 10000, 2 %, n 10, service 250, doc 150, down 1000 -> interest 2000.00, gross 12000.00, net 12400.00, `a` 1100.00; rows SERVICE 250 #0, DOCUMENT 150 #0, DOWN 1000 #0, INSTALLMENT 1100 #1..#10 (sum 12400.00).
- **F1** (Q4): fund 12000, n 12, down 2000 -> net 12000.00, rows DOWN 2000 + 12 x 1000 (total scheduled 14000 > net); a plan settles when `posted >= net`, leaving #11, #12 SCHEDULE.
- **R1** (Q5): recovery 10000, n 3, down 0 -> `a` 3333.33 x3 (sum 9999.99 < net). v2 `settled` for the unsettled-plan filter stays `posted_amount < net_amount` (what billing expects); D-CUST-07 (also settle when no SCHEDULE rows remain) is a product decision, not implemented (A-CUS-12).

**Selection is NOT here.** The due-installment algorithm, its examples S1-S6 and tests were deleted from this spec (D-003). They live once in `billing.calc.InstallmentSelector` (04 R9, tests C31-C39); the S-examples are inputs to those tests (S1 -> C32, S2 -> C31, S3 -> C33 family, S4 -> C34, S5 -> C35, S6 -> C33).

**`ChargePlanQuery.loadScheduled(orgId, connectionIds)`**: for kinds NEW_CONNECTION, LOAN, FUND, CONCESSION, RECOVERY return one `InstallmentSource` per unsettled parent (`posted_amount < net_amount`, concessions additionally `status = 'APPROVED'`, soft-deleted excluded) with ALL its installments as `InstallmentLine(id, number, type, amount, status, addToBill)` ordered `installment_number asc, seq asc`. `parentCode` = loan_code / fund_code / code / recovery_code / connection_payment.code; `parentStatus` = `concession.posted_status` (CONCESSION only, null otherwise); `parentAdjustmentAmount` = `concession_amount` for CONCESSION, `Money.ZERO` otherwise. Statements: one per kind + one installments select (<= 7).
**`scheduledReconnectFees`**: reconnect rows with status SCHEDULE or CANCELED (v1 `generateForBills`, CANCELED re-posted, QUIRK), grouped by connection id; one statement.
**`ChargePlanPosting.markPosted(cmd)`** (MANDATORY propagation; throws `IllegalStateException` if no transaction; `PostedInstallment.kind` MATERIAL_ISSUE -> `VALIDATION_ERROR`):
1. Batch `update plan_installment set status='POSTED', posted_at=cmd.postedAt, bill_id=?, bill_run_id=cmd.runId, reposted_at = case when status='POSTED' then cmd.postedAt else reposted_at end, updated_at=now()` for the listed installment ids, **without a status precondition** (quirk Q6/Q7: v1 selection can re-post a POSTED installment).
2. For each parent: `posted_amount += sum(amount)` of its listed installments, one `update <header> ... from (values ...)` per header table (kind -> `connection_payment|loan|fund|concession|recovery`).
3. Concessions in `concessionIdsPosted`: `posted_status = 'POSTED'` (SCHEDULE -> POSTED).
4. Reconnect fees in `reconnects`: `prior_status = case when status <> 'POSTED' then status else prior_status end`, `status = 'POSTED'`, `posted_at`, `bill_id`, `bill_run_id`.
5. Statements <= 8 regardless of size. `current_posted_installment` does not exist.
**`unpostByBills(orgId, billIds)`**: installments with `bill_id in billIds` and `status = 'POSTED'` -> `SCHEDULE`, clear `posted_at/bill_id/bill_run_id`, parent `posted_amount -= sum(amount)`; concessions with `posted_status='POSTED'` and no remaining POSTED installment -> `SCHEDULE`; reconnect rows with `bill_id in billIds` -> `status = prior_status` (default `SCHEDULE` when null), clear `posted_at/bill_id/bill_run_id/prior_status`. Idempotent (a second call finds nothing).

### 5.5 Tariffs
- CRUD, unique `(org_id, name)` -> `DUPLICATE_TARIFF_NAME` (400, v1 status). v1 updates tariffs and rates in place (`deletedTariffRates` soft-deleted); v2 does the same. **No versioning** (D-032; DEV-7 withdrawn); `TariffChanged` is published on every update.
- Rate validation (new, D-CUST-10, new saves only, never migrated data): `from <= to`, sorted, no overlap, a first `(0,0)` band must carry the zero-consumption rental. Violation -> `VALIDATION_ERROR`.
- `findAllWithBillDetails(withConnectionCount)`: counts per status in one grouped query. Open/closed bill counts are composed by the billing facade, not here.

### 5.6 Premises numbers - `connection.PremisesNumberShifter`
Per-org ordering key; on create/update to premises number `N`, shift a contiguous run starting at `N`:
```
rows := select id, premises_number from connection where org_id=? and premises_number >= N order by premises_number asc
for idx, el in rows:
    if el.premises == N && el.id != currentId: push
    else if idx > 0 && el.premises == rows[idx-1].premises (after previous was incremented): push
    else break
    el.premises += 1
update connection set premises_number = premises_number + 1, updated_by = ? where id = any(list)
```
Example: existing 5,6,7,9; new at 6 -> [6,7,9]: 6->7, 7->8, 9 stops. Result 5, 6(new), 7, 8, 9. **[QUIRK]** v1 did not `await` the shift; v2 runs it first in the same transaction under `select ... for update` of the affected rows, one update statement, and publishes `ConnectionUpdated` per shifted id.

### 5.7 Connection search and selection - `ConnectionSearchSpec`, `ConnectionSelectionApi`
Fields: `specificConnections[]`, `exceptConnections[]`, `categories[]` (**tariff ids**, v1 `connection.repo.ts:188-193`), `includeDisconnectedConnection` (default false => status in ACTIVE, PENDING), `primaryConnectionsOnly` (=> `is_default`), `allConnection` (true => the three list filters are ignored). An empty present list matches nothing (v1 pushes `''`). Order `premises_number asc, id asc` for REST; `ConnectionSelectionApi.resolve` returns `ConnectionRef`s ordered by connection id ascending, capped at 20,000 (DEV-A07; more -> `VALIDATION_ERROR`), 1 statement.
**[QUIRK]** v1 applied `take` only when `skip` was truthy, so page 1 returned everything. v2 paginates (`page`, `pageSize` <= 200); the REST search endpoints do not accept `all` (A-CUS-09). Internal bulk plan creation resolves with the same spec up to `customers.plans.max-connections-per-run` = 20,000 (A-CUS-07). D-CUST-11.

### 5.8 Customers, agents, suppliers, employees
- Create customer (multipart: JSON + optional files `nicFront`, `nicRear`, `profilePicture`, `signatures`): allocate `cus_id` (s3.1); `UserApi.create(new CreateUser(orgId, Role.USER, name, email, mobileNumber1, ..., roleId = null, sendInvite = false))` -> `user_id` (D-093: customers hold no `user_role` and so no permission; A-CUS-13) (`EMAIL_ALREADY_EXIST` 400); NIC conversion + duplicate check; files via `platform.api.files.FileStorage.put` (key `<field>_<cusId>_<uuid>`); insert; `customer_log {created, image statuses ADDED}`; publish `CustomerCreated`. Images are served as signed URLs, TTL from `FileStorage.signedUrl` property `softwater.storage.signed-url-ttl` (default PT15M, A-OPS-01).
- Update customer: `customer_log {edited}`; image replace -> `UPDATED`, delete -> `REMOVED`; `CustomerUpdated`; if the display name changed -> `PartyAccountChanged(RENAMED)` for each connection of the customer (set-based).
- Customer search (`/customers/search?keyword=`): `value = cusId | name(+surname) | nic | newNic` skipping empty parts; case-insensitive contains on cusId, name, surname, nic, newNic; limit 50.
- Agent create: allocate `agentCode` (`203nnn`) and `agentSubscriptionCode` (`101nnn`); supplier `accountCode` (`201nnn`); user via `UserApi.create`; `agent.status` default `ACTIVE`; balances are not stored here.
- Employee: CRUD with `job_title` enum. Committee member: CRUD, `COMMITTEE_MEMBER_ALREADY_EXISTS` (400) for same org+nic+position.
- **Agent/supplier/employee extra rules in v1 `agent.service.ts`, `supplier.service.ts`, `employee.service.ts` were read at outline level only: STOP-AND-ASK A-CUS-02 before CUST-12.**

### 5.9 Concession approval and report-facade queries
**Concession approval** (`PlanService.approveConcession`, v1 `concession.service.ts:50-70`, `:56-58`, `:192-194`):
- **[D-CUST-13, INTENTIONAL, D-090]** current status `APPROVED` -> 400 `ALREADY_APPROVED` for both an approve and a reject request, evaluated before the posting region (v1 had no state check: a second approval posted the ledger again and a reject after approve left the postings). `REJECTED` and `PENDING` concessions may be approved.
- **[QUIRK, D-CUST-14, D-088]** v1 awaited the approve transaction and swallowed every exception (`:192-194`). While `softwater.customers.concession.approve-swallows-errors=true` (default) v2 rolls the transaction back (status unchanged, the SYNC `ConcessionApproved` posting undone), logs ERROR, increments `concession_approve_swallowed_total` and answers 200 with an empty body; with `false` the error propagates (5xx). The `ALREADY_APPROVED` check is outside the swallowing region and always propagates.

**Report-facade queries (D-078; served to billing, which owns the routes)**
- `ConnectionQuery.pageReport(orgId, ConnectionReportFilter, cursor, limit)`: keyset `(premises_number asc, id asc)`, limit 1..2,000 (DEV-A04), opaque base64 cursor, never OFFSET, 1 statement for connections plus customers plus `UserApi.findAll` once per page. Filter dimensions `valveIds`, `tariffIds`, `billingZoneIds`, `gnDivisionIds`, `statuses`, `createdFrom`+`createdTo` (applied only when both are non-null, v1 `Between`); an empty set means no restriction on that dimension; `onlyConnectionIds` (<= 20,000, DEV-A12) null = no restriction, non-null empty = matches nothing. Row: `customerName` = `formatMemberName`; `contactNumber` = customer user `mobileNumber1`, else `mobileNumber2`, else `mobileNumber3`; `nicNumber` = `new_nic`, else `nic`; `createdAt` = `connection.created_at`; soft-deleted connections excluded. Tests `IT-CONN-RPT-1..3`.
- `ConnectionQuery.documentCounts(orgId, connectionId)`: v1 `connection.service.ts:141-167` without invoices and receipts: `loanCount`, `fundCount`, `recoveryCount`, `concessionCount` are plain counts without status filter; `newConnectionsCount` is 1 when the connection has a `connection_payment` row, else 0; unknown id gives zeros (the billing facade calls `exists` first and answers 404). One statement. Test `IT-DOC-CNT-1`.
- `ReadingQuery.latestValuesAsOf(orgId, connectionIds, asOf)`: v1 `meter-reading.repo.ts:367-381` `getLatestMeterReadingsByConnectionIds`: value of the newest reading per connection with `created_at <= asOf` (`asOf` null = no limit); **reversed readings are NOT excluded** (v1 quirk, D-078); ties on `created_at` resolved by `id desc` (v1 subquery was ambiguous); connections without readings absent; <= 2,000 ids; one statement (`select distinct on (connection_id) ... order by connection_id, created_at desc, id desc`). Test `IT-RDG-ASOF-1`.

---------------------------------------------------------------------------------------------------

## 6. Bulk/query design rules (performance contract)
1. No method of s4 issues a statement per id; tests enforce statement counts (s9.2).
2. `pageBillable`: keyset on `(premises_number, id)`, limit <= 2,000 (DEV-A04), never OFFSET; uses `ix_connection_billable`.
3. `latestByConnection` uses LATERAL:
```sql
select r.* from unnest(:ids::text[]) as c(id)
cross join lateral (
  select * from customers.meter_reading mr
  where mr.connection_id = c.id and mr.status <> 'REVERSED'
  order by mr.created_at desc, mr.id desc limit :n) r;
```
(index `ix_meter_reading_conn_latest`), then one `select ... where meter_reading_id = any(:ids)` for rates and one for meter serials.
4. `loadScheduled`: five header selects on the partial `ix_*_open` indexes + one installment select `where plan_kind = ? and plan_id = any(?)`.
5. `markPosted`: batch `update plan_installment ... where id = any(?)` and one `update <header> set posted_amount = posted_amount + v.amt from (values ...) v` per header table.
6. Never load all readings of a connection (v1 `getConnectionsByIds` joined every historical reading).
7. `pageReport` is 1 statement per page plus one `UserApi.findAll` call; `documentCounts` and `latestValuesAsOf` are 1 statement each.

---------------------------------------------------------------------------------------------------

## 7. REST API
Base `/v1/orgs/{orgId}`; `orgId` must equal the tenant of the JWT, else 403 `FORBIDDEN_ORG`; resource id of another tenant -> 404 `NOT_FOUND` (customer for transfer: `CUSTOMER_NOT_FOUND`). JSON unless stated; errors RFC 7807 (`code`, `known`, `params`, `timestamp`).
Money in JSON: strings with 2 decimals (input accepts string or number). Lists: `page` (1-based), `pageSize` (default 20, max 200), response `{count, data}`. Idempotency per 00 s5 (D-082): every POST/PUT/PATCH/DELETE handler is `@Idempotent(required=true)` (header `Idempotency-Key`; missing -> 400 `VALIDATION_ERROR`) except the read-only POSTs listed in `app/src/test/resources/readonly-posts.txt` (`/connections/search/count`, `/connections/search/data`, `/connections/with-latest-readings`); the `501` route is a DELETE and is annotated too. The last column is the test id: `IT-API-CUST-nn` in class `CustomersApiIT` (one display name per row) or an `E2E-CUST-nn` scenario. Permissions: R = `*_READ`, F = `*_FULL`; where v1 used an empty `@RequirePermissions()` the mapping below is the default-deny choice (A-PRM-01).
| Method & path | Permission | Idem | Body / query -> response | Errors / notes | Test id |
|---|---|---|---|---|---|
| `PUT /customer-id-store`, `PUT /connection-id-store` | `META_FULL` | yes | `{prefix, nextId}` -> store | `ID_ALREADY_EXISTED` | `IT-API-CUST-01` |
| `GET /customer-id-store`, `GET /connection-id-store` (task CUST-3) | `META_READ` | - | -> `{prefix, nextId}` of the tenant's store, or 404 `NOT_FOUND` when the admin has not set it up. v1 `GET :orgId/customer-id-store` and `GET :orgId/connection-id-store` (`getByOrgId`, `connection-service/src/connection-id-store/connection-id-store.service.ts:28-30`) | 404 `NOT_FOUND` | `IT-API-CUST-51` |
| `POST /customers` (multipart) | `CUSTOMER_FULL` | yes | `CreateCustomerRequest{salutation*,name*,surname,nic,mobileNumber1,email}` + files -> `201 CustomerResponse` | `ALREADY_EXISTS_NIC`, `CUSTOMER_ID_MUST_BE_SETUP_BY_ADMIN`, `EMAIL_ALREADY_EXIST` | `IT-API-CUST-02` |
| `GET /customers?keyword&page&pageSize` | `CUSTOMER_READ` | - | `{count,data[CustomerResponse]}` (signed urls) | | `IT-API-CUST-03` |
| `GET /customers/{cusId}` | `CUSTOMER_READ` | - | | `NOT_FOUND` | `IT-API-CUST-04` |
| `PATCH /customers/{cusId}`; `PUT /customers/{cusId}/images/{kind}` (kind = nicFront, nicRear, profilePicture or signature); `DELETE /customers/{cusId}/images/{kind}` | `CUSTOMER_FULL` | yes | | | `IT-API-CUST-05` |
| `GET /customers/search?keyword` | `CUSTOMER_READ` | - | `[{id,cusId,value}]` (limit 50) | | `IT-API-CUST-06` |
| `POST /connections` (multipart: part `connection` + `documents[]`) | `CUSTOMER_FULL` | yes | `CreateConnectionRequest{tariffId*,cusId*,mobileNumber1,mobileNumber2,fixedLineNumber,postOfficeId,areaId,stateId,streetId,houseNumber,houseName,valveId*,gnDivisionId*,billingZoneId*,premisesNumber*,isDefault*,beneficiaries[],noOfInstallments,documentCharge,serviceCharge,downPaymentAmount,remark}` -> `201 {id}` | `TARIFF_NOT_FOUND`; `beneficiaries` real JSON array (legacy JSON string accepted one release) | `IT-API-CUST-07` |
| `GET /connections?valveId&tariffId&billingZoneId&gnDivisionId&page&pageSize` | `CONNECTION_READ` | - | `{count,data[{id,cusId}]}` | | `IT-API-CUST-08` |
| `GET /connections/{id}` (`?withInstallments=true`) | `CONNECTION_READ` | - | `ConnectionResponse` (beneficiaries, tariff, documents with signed urls, optional payment + installments) | `NOT_FOUND`; the v1 flag `withLendingAndNormalBalance` is ignored here; `GET /connections/{id}/balances` is served by billing (DEV-B18) | `IT-API-CUST-09` |
| `PATCH /connections/{id}` | `CUSTOMER_FULL` | yes | `UpdateConnectionRequest` (create fields minus payment) -> `{id}` | `TARIFF_NOT_FOUND` | `IT-API-CUST-10` |
| `PATCH /connections/{id}/mobile-number` | `CUSTOMER_FULL` | yes | `{mobileNumber}` | | `IT-API-CUST-11` |
| `POST /connections/{id}/transfer/{cusId}` | `CUSTOMER_FULL` | yes | -> connection | `SAME_CUSTOMER`, `CUSTOMER_NOT_FOUND`, `CONNECTION_NOT_ACTIVE` | `IT-API-CUST-12` |
| `GET /connections/counts` | `CONNECTION_READ` | - | `{allNumberOfConnection,pendingConnection,activeConnection,disconnectedConnection}` | one grouped query | `IT-API-CUST-13` |
| `POST /connections/search/count`, `POST /connections/search/data?page&pageSize` | `CONNECTION_READ` | no (read-only POST) | `OptionSearchConnectionDto` (s5.7) | listed in `readonly-posts.txt`; carries no `@Idempotent` (00 s5) | `IT-API-CUST-14` |
| `POST /connections/with-latest-readings` (mobile, task CUST-7, D-098) | `CONNECTION_READ` | no (read-only POST) | `{connectionIds[<=2000]}` (DEV-A06) -> connections + customer name/picture + active meter + latest 1 reading | uses `getDetails`+`latestByConnection`; >2000 -> `VALIDATION_ERROR`; listed in `readonly-posts.txt` | `IT-API-CUST-15` |
| `GET /connections/{id}/transaction-doc-count` | `CONNECTION_READ` | - | **served by billing** (04 s8A, D-078) | this module provides `ConnectionQuery.documentCounts` (`{loanCount,fundCount,recoveryCount,concessionCount,newConnectionsCount}`, s5.9); billing adds receipts and invoices | `IT-API-CUST-16` |
| `POST /connections/{id}/meters` | `CONNECTION_FULL` | yes | `{waterMeter{serialNumber*,initReading*}, replaceReference?}` -> `201 {connectedMeterId, waterMeterId}` | s5.3 | `IT-API-CUST-17` |
| `GET /connections/{id}/meters`, `/meters/active` | `CONNECTION_READ` | - | | | `IT-API-CUST-18` |
| `GET /connections/{id}/readings?page&pageSize` | `CONNECTION_READ` | - | `{latest, count, data[]}` newest first | | `IT-API-CUST-19` |
| `GET /connections/{id}/readings/latest`, `/latest-three` | `CONNECTION_READ` | - | `ReadingView` / list | | `IT-API-CUST-20` |
| `GET /connections/{id}/readings/consumption?reading=` | `CONNECTION_READ` | - | `RateBreakdown` (preview, D-031) | `METER_NOT_ACTIVE`, `NO_PREVIOUS_METER_READING_FOUND`, `INVALID_READING_DIFFERENCE` | `IT-API-CUST-21` |
| `GET /meters?page&pageSize` (task CUST-7) | `CONNECTION_READ` | - | `{count, data:[WaterMeterView{id, serialNumber, initReading, createdAt}]}` ordered by `created_at desc, id desc`, all `customers.water_meter` rows of the tenant. v1 `GET :orgId/water-meter` (`connection-service/src/water-meter/water-meter.controller.ts:27-31`, `water-meter.service.ts:19-21`) returned every row unpaged (DEV-B19) | - | `IT-API-CUST-45` |
| `POST /meters/by-ids` (mobile, task CUST-7) | `CONNECTION_READ` | no (read-only POST, `readonly-posts.txt`) | `{ids[1..2000]}` -> `[WaterMeterView]` of this tenant only; unknown or foreign ids are omitted, no error. v1 `POST :orgId/water-meter/byIds` (`water-meter.controller.ts:33-37`, `water-meter.repo.ts:18-22`) | 400 `VALIDATION_ERROR` when `ids` is empty or has more than 2,000 entries | `IT-API-CUST-46` |
| `GET /connections/ids?cursor&limit` (task CUST-6) | `CONNECTION_READ` | - | keyset page `{data:[connectionId], nextCursor}` ordered by `id asc`, `limit` 1..2,000 (default 2,000), opaque cursor. v1 `GET :orgId/connection/all/only-id` (`connection.controller.ts:118-122`, `connection.service.ts:199-205`) returned every id unpaged (DEV-B19) | 400 `VALIDATION_ERROR` for `limit` outside 1..2,000 or a malformed cursor | `IT-API-CUST-47` |
| `PATCH /connections/{id}/contact-numbers` (task CUST-6) | `CONNECTION_FULL` | yes (D-082) | `{mobileNumber}` -> 204; sets `customers.connection.mobile_number1` only and publishes no event. v1 `PATCH :orgId/connection/update-mobile-number/:id` -> `ConnectionService.updatePhoneNumber` (`connection.service.ts:1211-1224`) wrote only `mobileNumber1`; the v1 DTO field `fixedLine` (`ledger-service/src/connection-receipt/dto/update-contact-numbers.dto.ts`) was ignored and is not accepted (unknown property -> 400) | 404 `NOT_FOUND`, 400 `VALIDATION_ERROR` | `IT-API-CUST-48` |
| `POST /connections/{id}/disconnect` | `CONNECTION_FULL` | yes | `204` | `CONNECTION_ALREADY_DISCONNECTED`, `METER_NOT_FOUND` | `IT-API-CUST-22` |
| `POST /connections/{id}/reconnect` | `CONNECTION_FULL` | yes | **served by billing** (04 s7B) | `CANNOT_RECONNECT_SINCE_BALANCE_IS_POSITIVE`, `CONNECTION_ALREADY_NOT_DISCONNECTED` | `IT-API-CUST-23` |
| `POST /meter-readings`, `/meter-readings/batch`, `DELETE /meter-readings/{billCode}` | - | - | **served by billing** (04 s8A), call `MeterReadingApi` | | `IT-API-CUST-24` |
| `GET /connections/{id}/balances`, `GET /connections/agent/{id}`, `POST /connection-report/*`, `POST /bill-report/utility-bill` | - | - | **served by billing** (04 s8A, D-078, DEV-A12, DEV-B16, DEV-B18); call `ConnectionQuery.pageReport`, `documentCounts`, `ReadingQuery.latestValuesAsOf` (s5.9) | | `IT-API-CUST-25` |
| `POST /tariffs`, `PATCH /tariffs/{id}`, `DELETE /tariffs/{id}` | `TARIFF_FULL` | yes | `TariffRequest{name*,hasPenalty,penaltyType,penaltyCreditLimit,penaltyPercentage,penaltyAmount,penaltyOtherCharge,reconnectPrice,hasRedBillPenalty,redBillPenaltyCondition,redBillPenaltyType,redBillPenaltyCreditLimit,redBillPenaltyPercentage,redBillPenaltyAmount,redBillPenaltyOtherCharge,connectionPayment,tariffRates[{from,to,rental,charge}],deletedTariffRates[]}` | `DUPLICATE_TARIFF_NAME` | `IT-API-CUST-26` |
| `GET /tariffs`, `GET /tariffs/{id}` (`?withConnectionCount=true`) | `TARIFF_READ` | - | paged | | `IT-API-CUST-27` |
| `POST /loans` | `LOAN_FULL` | yes | `CreateLoanRequest{connectionSearchOptions*,currentAssetAccountId*,paymentMethod*,chequeReferenceNumber,loanAmount*,recoveredAmount*,noOfInstallments*,interestPercentage*,documentCharge,serviceCharge,downPaymentAmount*,remark}` -> `202 {taskId}` | async job (A-CUS-06); one loan per matched connection; `INVALID_INSTALLMENT_COUNT` is recorded as task ERROR | `IT-API-CUST-28` |
| `GET /loans?connectionId&status&page&pageSize`, `GET /loans/{id}` | `LOAN_READ` | - | | | `IT-API-CUST-29` |
| `POST /funds` | `FUND_FULL` | yes | `{connectionSearchOptions*,fundCategoryId*,description,fundAmount*,noOfInstallments*,downPaymentAmount,serviceCharge,documentCharge}` -> `202 {taskId}` | | `IT-API-CUST-30` |
| `GET /funds`, `GET /funds/{id}` | `FUND_READ` | - | | | `IT-API-CUST-31` |
| `POST /fund-categories` | `FUND_FULL` | yes | `{name*,description}`; `fund_code` from FUND_CATEGORY_ID | publishes `PartyAccountChanged` | `IT-API-CUST-32` |
| `GET /fund-categories` | `FUND_READ` | - | | | `IT-API-CUST-33` |
| `GET /fund-categories/{id}`, `PATCH /fund-categories/{id}` (task CUST-10A) | `FUND_READ` / `FUND_FULL` | PATCH yes | PATCH body `{name, description}` (the `fund_code` is never changed) -> 204, publishes `PartyAccountChanged` when `name` changes; GET -> `FundCategoryView`. v1 `fund-category.service.ts:57-61` (`findOneOrFail` scoped to the org) and `:69-75` (`update`) | 404 `NOT_FOUND` | `IT-API-CUST-52` |
| `POST /concessions` | `CONCESSION_FULL` | yes | single connection `{connectionId*,concessionAmount*,noOfInstallments*,downPaymentAmount,serviceCharge,documentCharge,description}` -> 201 | | `IT-API-CUST-34` |
| `POST /concessions/{id}/approve` | `CONCESSION_APPROVE` | yes | `{status}` = APPROVED or REJECTED | **[QUIRK, D-CUST-14]** v1 swallowed every error of the approve transaction (`concession.service.ts:56-58`, `:192-194`): v2 rolls back, logs ERROR, counts `concession_approve_swallowed_total` and answers 200 with an empty body while `softwater.customers.concession.approve-swallows-errors=true`. **[D-CUST-13]** current status APPROVED -> 400 `ALREADY_APPROVED` for approve and reject (v1 had no check); REJECTED/PENDING may be approved (s5.9) | `IT-API-CUST-35` |
| `GET /concessions`, `GET /concessions/{id}` | `CONCESSION_READ` | - | | | `IT-API-CUST-36` |
| `POST /recoveries` | `RECOVERY_FULL` | yes | `{connectionSearchOptions*,incomeAccountType,variableIncomeAccountId,variableIncomeAccountCode,description,charge*,noOfInstallments*,downPaymentAmount,serviceCharge,documentCharge}` -> `202 {taskId}` | | `IT-API-CUST-37` |
| `GET /recoveries`, `GET /recoveries/{id}` | `RECOVERY_READ` | - | | | `IT-API-CUST-38` |
| `POST /plans/{kind}/installments/{installmentId}/add-to-bill` with `kind` in `new-connection`, `loan`, `fund`, `recovery`, `concession` (task CUST-11) | `CONNECTION_FULL` for `new-connection`, else `LOAN_FULL`, `FUND_FULL`, `RECOVERY_FULL`, `CONCESSION_FULL` | yes | no body -> 204; on the `customers.plan_installment` row of that kind: `add_to_bill = true`, `add_to_bill_by = principal user id`, `add_to_bill_at = now (Clock)`. v1: five controllers `POST :orgId/<kind>-installment/:installmentId/bills` all delegate to `SuperInstallmentService.addToBill` (`libs/common/src/services/super-installment.service.ts:13-31`); one v2 path replaces them (DEV-B20) | 409 `INSTALLMENT_NOT_SCHEDULED` when status is not `SCHEDULE`; 409 `INSTALLMENT_ALREADY_ADDED` when `add_to_bill` is already true; 404 `NOT_FOUND` for an unknown id or an id of another kind or tenant (v1 answered 400 BadRequest for the first two; same codes as `IT-API-INV-30`) | `IT-API-CUST-49` |
| `GET /connections/{id}/new-connection-payments/total-lending` (task CUST-11) | `CONNECTION_READ` | - | `{amount}` (money string) = sum of `amount` of the connection's `NEW_CONNECTION` plan installments whose status is not `POSTED`. v1 `GET :orgId/connection-payment-installment/total-lending/:connectionId` (`connection-payment-installment.service.ts:23-36`, repo `connection-payment-installment.repo.ts:14-26`) | 404 `NOT_FOUND` for an unknown connection | `IT-API-CUST-50` |
| `POST/PATCH/DELETE /beneficiaries` | `CUSTOMER_FULL` | yes | CRUD from entity fields | | `IT-API-CUST-39` |
| `POST/PATCH/DELETE /serving-logs` | `CUSTOMER_FULL` | yes | CRUD from entity fields | | `IT-API-CUST-40` |
| `POST/DELETE /connections/{id}/documents` | `CUSTOMER_FULL` | yes | multipart upload / delete | writes `connection_document_log` CREATED/DELETED | `IT-API-CUST-41` |
| `GET /beneficiaries`, `/serving-logs`, `/connections/{id}/documents` | `CUSTOMER_READ` | - | paged | | `IT-API-CUST-42` |
| `POST/PATCH/DELETE /committee-members` | `COMMITTEE_MEMBER_FULL` | yes | | `COMMITTEE_MEMBER_ALREADY_EXISTS`; GET = `COMMITTEE_MEMBER_READ` | `IT-API-CUST-43` |
| `POST /agents`, `PATCH /agents/{id}`, `POST /suppliers`, `PATCH /suppliers/{id}`, `POST /employees`, `PATCH /employees/{id}` (task CUST-12) | `AGENT_FULL`, `SUPPLIER_FULL`, `EMPLOYEE_FULL` | yes | fields of the v1 entities (`auth-user-service/src/{agent,supplier,employee}/dto/*`) | `?withBalance=true` lists are served by the billing facade (04 s8A) | `IT-API-CUST-44` |
| `GET /agents/{id}`, `GET /suppliers/{id}`, `GET /employees/{id}` (task CUST-12) | `AGENT_READ`, `SUPPLIER_READ`, `EMPLOYEE_READ` | - | one party of the tenant (v1 `agent.controller.ts:31-34`, `supplier.controller.ts:31-34`, `employee.controller.ts:21-24`) | 404 `NOT_FOUND` | `IT-API-CUST-53` |
| `DELETE /agents/{id}`, `DELETE /suppliers/{id}` (task CUST-12) | `AGENT_FULL`, `SUPPLIER_FULL` | yes | soft delete (`deleted_at = now`), 204 (v1 `agent.service.ts:225-227`, `supplier.service.ts:165-167` `softDelete`). `DELETE /employees/{id}` is not provided: v1 `employee.service.ts:122-124` is a scaffold stub | 404 `NOT_FOUND` | `IT-API-CUST-54` |
| `DELETE /connections/{id}` | - | yes (D-082: verb decides) | **not implemented**: `501 NOT_IMPLEMENTED` | v1 returned a text | `E2E-CUST-14` |

Error statuses are those of `ErrorCode` (v1 codes keep 400; `NOT_FOUND` 404; new codes: `INVALID_READING_DIFFERENCE` 422, `TARIFF_NOT_FOUND` 404, `SAME_CUSTOMER` 409, `CUSTOMER_NOT_FOUND` 404, `CONNECTION_NOT_ACTIVE` 409, `INVALID_INSTALLMENT_COUNT` 422, `NO_TARIFF_RATES` 422, `NOT_IMPLEMENTED` 501). `ORG_MISMATCH` does not exist.
**Background plan jobs** (A-CUS-06, v1 `loan-producer`/`loan-consumer` Bull queues): `POST /loans|funds|recoveries` allocate `taskId = TaskIds.next()`, publish `BackgroundTaskStatusChanged(PROCESSING, taskType LOAN|FUND|RECOVERY, payload = request)` and run the job in an in-process executor under `TenantContext.runAs(orgId)`; the whole job is ONE transaction (a posting failure rolls every plan back); success -> `SUCCESS`; failure -> rollback, then `ERROR` with message in a new transaction. Retry = `TaskRetryHandler.retry` with the same taskId.

---------------------------------------------------------------------------------------------------

## 8. Implementation order
Tasks CUST-1..CUST-19 (section "Jira-ready task list") are the PRs, in the order of their prerequisites. Step C1..C13 of the previous draft map to CUST-1, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 15, 16. Order and dependencies are those of `specs/task-dag.csv`.

---------------------------------------------------------------------------------------------------

## 9. Test specification
Test IDs of black-box tests are `E2E-CUST-nn`; endpoint tests are `IT-API-CUST-nn` (class `CustomersApiIT`, one display name per s7 row); contract `FakeXxx` doubles are in `app/src/testFixtures/java/com/softwater/customers/testfixtures/` (owner CUST-2, D-079).

### 9.1 Unit (JUnit Jupiter 6 (D-099) + AssertJ + jqwik; no Spring, <= 1 s per class)
| Class | Cases |
|---|---|
| `TariffCalculatorTest` | T1..T9 table-driven; negative diff; empty list -> `NO_TARIFF_RATES`; jqwik properties; `CORRECTED` policy `@Disabled("D-CUST-03")` |
| `InstallmentSplitterTest` | L1, F1, R1; n=0 rules; both `RemainderPolicy` values; 20 random plans: `sum(rows) == net` for LOAN/CONCESSION/RECOVERY/NEW_CONNECTION under `LAST_ABSORBS_REMAINDER` |
| `LegacyCodeFormatterTest` | all s3.2 examples plus 998/999/1000 and 9998/9999/10000 for both digit lengths, both policies |
| `NicConverterTest` | four examples, `salutation=none`, whitespace, null |
| `PremisesNumberShifterTest` | example s5.6; free number; update to nearby number; run ends at gap |
| `LifecycleStateMachineTest` | every transition of s5.3 including forbidden |
| `ConnectionSearchSpecTest` | empty list matches nothing; `allConnection`; default excludes DEACTIVATED; categories are tariff ids |
| `CustomersEventContractTest` (C11) | each event built with full payload, `eventType()` = simple class name, `schemaVersion()` = 1 |
| `A_CUS_01_strictLegacyDefaultTest`, `A_CUS_03_currentPostedInstallmentColumnAbsentTest` | one test per ASSUMED-DEFAULT id (A-CUS-nn) |

### 9.2 Integration (`src/integrationTest`, Testcontainers Postgres 16)
- Base `PostgresIT` runs the per-module Flyway runner as `softwater_owner`, connects as `softwater_app`.
- `RlsCoverageIT`: every table in schema `customers` (discovered from `information_schema`) has `force row level security` and policy `tenant_isolation`; insert as org A, read as org B -> 0 rows; wrong `org_id` insert fails; empty context -> 0 rows without error.
- `SchemaIT`: V1..V5 apply on an empty DB; `ux_connected_meter_one_active` rejects a second active meter; `unique_name_org_id` rejects duplicate tariff name; no column `version`/`effective_from` on `tariff`.
- `ConnectionPageBillableIT`: 5,000 connections across 3 zones with duplicate premises numbers, walk with limit 700, no gaps/duplicates, stable order, `excludeConnectionIds` honoured, bad cursor -> `VALIDATION_ERROR`.
- `QueryCountIT` (datasource-proxy): `getDetails(2000)` <= 4; `pageReport` = 1 per page; `documentCounts` = 1; `latestValuesAsOf(2000)` = 1; `latestByConnection(2000,3)` <= 3; `loadScheduled(2000)` <= 7; `markPosted` (6,000 installments) <= 8; `TariffQuery.findAll(100)` <= 2; `counts` = 1; same SQL text never > 3 times.
- `ChargePlanPostingIT`: `markPosted` sets installments POSTED without precondition (already POSTED row re-posted, `reposted_at` set, header amount counted again), concession SCHEDULE->POSTED, reconnect SCHEDULE/CANCELED->POSTED with `prior_status`; `unpostByBills` restores installments, header `posted_amount`, concession status and reconnect prior status; second `unpostByBills` is a no-op; without a transaction -> exception.
- `MeterReadingIT`: validation order; idempotency (10 threads same `readingId` -> 1 row); `reverse` -> `REV/<billCode>`, `REVERSED_ALREADY`; two concurrent `installMeter` -> one active meter.
- `PlanAtomicityIT`: a stub listener throwing on `LoanCreated` leaves no `loan`, `plan_installment`, id-store increment, and the task ends ERROR.
- `ConnectionAuditIT`: create/update/shift write the expected `connection_log` rows.
- `IT-RECON-FEE-1`: `markPosted` with `ReconnectPosting` moves SCHEDULE/CANCELED fees to POSTED; `unpostByBills` restores `prior_status` (D-070); reconnect fees are released only through `ChargePlanPosting`.
- `IT-CONTACT-1..2`: `ConnectionQuery.contactDetails` (CUST-19).
- `IT-CONN-RPT-1..3`, `IT-DOC-CNT-1`: `pageReport` (all filters; empty set and empty `onlyConnectionIds`; keyset paging with limit 2,000) and `documentCounts` (five counts, `newConnectionsCount` 0/1) (CUST-6). `IT-RDG-ASOF-1`: `latestValuesAsOf` (CUST-7).
- `ConcessionApproveIT` (CUST-10B): `reapproveRejected`, `rejectedMayBeApproved`, `swallowedFailureReturns200EmptyBody`, `flagFalseRethrows` (D-CUST-13, D-CUST-14).
- `GeographyGuardIT`: `isReferenced` true/false for all seven kinds; soft-deleted connections ignored.
- `PrincipalEnricherIT`: agent principal gets `agentCode`, `agentSubscriptionCode`, `serviceCharge`.
- `IT-IDEM-CUST-1..4`: (1) `POST /connections` replay with same key returns stored response, one `ConnectionCreated` outbox row; (2) `POST /loans` replay -> same `taskId`, one `LoanCreated`; (3) `POST /connections/{id}/disconnect` replay -> single transition; (4) `POST /concessions/{id}/approve` replay -> one `ConcessionApproved`; a different key afterwards -> `ALREADY_APPROVED`. Also: missing key -> 400 `VALIDATION_ERROR`; same key different body -> 409 `IDEMPOTENCY_KEY_REUSED`.
- `SecurityIT`: every endpoint of s7 (read-only POSTs included) without token -> 401; wrong permission -> 403; path org mismatch -> 403 `FORBIDDEN_ORG`; other tenant's id -> 404.

### 9.3 End-to-end (`src/e2eTest`, full app, REST Assured; a profile-`e2e`-only `TestHooksController` in the e2eTest source set calls `MeterReadingApi` and `ChargePlanPosting`; billing is replaced by a stub listener)
| ID | Scenario -> expected |
|---|---|
| E2E-CUST-01 | Admin sets id prefixes; create customer; tariff (R1); create connection with beneficiaries, one document, connection payment (org setting on, `connection_payment` 5000, n 5, down 1000) -> `C...` ids, PENDING, installments DOWN 1000 + 5 x 800, `NewConnectionPaymentCreated` and `PartyAccountChanged` observed by the stub |
| E2E-CUST-02 | Install meter (init 100) -> ACTIVE, reading INSTALLED; readings via hook: 105 (100/150), 120 (350/150) |
| E2E-CUST-03 | Disconnect -> DEACTIVATED, UNINSTALLED reading; again -> 400 `CONNECTION_ALREADY_DISCONNECTED`; reconnect (hook calls `ConnectionLifecycleApi` after stub says balance 0) -> ACTIVE, REINSTALLED, `RECON-001` fee = tariff.reconnect_price, `ConnectionReconnected` observed |
| E2E-CUST-04 | Bulk loan on `{categories:[tariff], primaryConnectionsOnly:true}` for 3 connections -> `202 {taskId}`, task SUCCESS, loans `LO-001..LO-003` ordered by premises, installments per L1; `loadScheduled` returns them; `markPosted` of all installments -> `posted_amount` 12,400.00, parent leaves `loadScheduled` |
| E2E-CUST-05 | Concession: create (PENDING) not in `loadScheduled`; approve -> in `loadScheduled`; reject path; re-approve -> 400 `ALREADY_APPROVED`; forced posting failure -> 200 empty body, status unchanged; flag `approve-swallows-errors=false` -> 5xx |
| E2E-CUST-06 | Customer lifecycle: NIC `853261234V` -> `newNic 198532601234`; duplicate NIC 400; image add/update/remove writes `customer_log`; search returns `C... | name | nic | newNic` |
| E2E-CUST-07 | Tenant isolation: org B JWT cannot see/modify org A connection, plan, tariff, reading (all 404); path org mismatch 403 `FORBIDDEN_ORG` |
| E2E-CUST-08 | Mobile: `with-latest-readings` for 1,500 ids within the s9.5 budget and <= 4 SQL statements (header `X-Query-Count`, written by `QueryCountHeaderFilter`, profile `e2e` only, built in CUST-17) |
| E2E-CUST-09 | Charge-plan posting/unposting: markPosted installments + reconnect fee for a bill id, then `unpostByBills` -> state identical to before |
| E2E-CUST-10 | Idempotency replay on connection create and loan create (IT-IDEM-CUST-1/2 through HTTP) |
| E2E-CUST-11 | Premises-number shifting: create at an occupied number -> run shifts, `connection_log` has one `edited` row per shifted id; gap ends the run |
| E2E-CUST-12 | Transfer: same customer 409; foreign-org customer 404 `CUSTOMER_NOT_FOUND`; inactive connection 409; success updates `cus_id` and emits `PartyAccountChanged(RENAMED)` |
| E2E-CUST-13 | OBSERVER role (A-IDN-02): can GET customers, connections, tariffs, loans (200); every POST/PATCH/DELETE -> 403 |
| E2E-CUST-14 | `DELETE /connections/{id}` with an `Idempotency-Key` -> `501 NOT_IMPLEMENTED`; without the key -> 400 `VALIDATION_ERROR` |

### 9.4 Golden-master hooks (anonymised v1 MySQL `connection_service`; replay in `golden-master/customers`; diff categories `BUG_V2 | BUG_V1 | INTENTIONAL`)
| ID | Extract | Replay | Diff rule |
|---|---|---|---|
| G1 reading rates | 5,000 `READ` readings with rate rows and tariff rates at reading date | `TariffCalculator.calculate` | rows and totals identical to the cent; mismatches grouped Q1/Q2/other |
| G2 plan headers | `loan`, `fund`, `concession`, `recovery`, `connection_payment` + children | `InstallmentSplitter` | `net_amount`, `interest_amount`, installment count/types/amounts identical; Q4/Q5 classified |
| G3 posting history | installments by `billTaskId` / `postedAt` | feeds billing's InstallmentSelector tests (C31-C39) | cross-module hook owned by 04; customers supplies the extract |
| G4 id formats | all id-store rows, every code | `CodeAllocator` | all codes match `LEGACY`; truncation collisions reported |
| G5 NIC | `customer.nic, newNic, salutation` | `NicConverter` | 100 % identical |
| G6 lifecycle | `connection`, `connection_log`, `connected_meter`, `meter_reading` | invariant checker | <= 1 active meter per connection; ACTIVE implies active meter; violations = data-quality report |
| G7 connection payment net | amount/service/document/net | BigDecimal sum | string-concatenated v1 rows -> D-CUST-12 |
| G8 premises order | `premises_number` per org | duplicates/gaps report | shifter keeps relative order |
| G9 latest reading | 2,000 random connections, v1 `getLatestReadingsForConnections` | `latestByConnection` | identical ids/order |

### 9.5 Performance targets (CI: 4 vCPU / 16 GB, Postgres 16 Testcontainers; dataset `perf-50k`: 50,000 connections in 10 zones, 50,000 active meters, 600,000 readings, 60,000 open plans, 400,000 installments)
| Operation | Budget (p95, 20 warm runs) | Max statements |
|---|---|---|
| `pageBillable` full walk, limit 2000 (25 pages) | 3.0 s, <= 150 ms/page | 1 per page |
| `getDetails(2000)` | 250 ms | 4 |
| `latestByConnection(2000,3)` | 300 ms | 3 |
| `loadScheduled(2000)` | 300 ms | 7 |
| `markPosted` (2,000 connections, ~6,000 installments) | 1.5 s | 8 |
| fetch + mark for 50k connections (25 chunks) | 45 s | <= 25 x (4+3+7+8) |
| `MeterReadingApi.record` single | 40 ms | <= 8 |
| `TariffCalculator.calculate` | 5 microseconds (JMH) | 0 |
The `Max statements` column is asserted as a hard failure through `QueryCountAssert` (deterministic, CUST-16); the time column is informational and is checked only through `bash tools/ci/check-perf-baseline.sh customers-tariff` (JMH, 120 % of `specs/perf-baseline-customers.json`, runner label `perf`). Capture a v1 baseline first (G-PERF-0); budgets change only through a logged decision.

---------------------------------------------------------------------------------------------------

## 10. Observability and audit
Metrics (Micrometer): `customers.reading.recorded`, `customers.reading.rate_mismatch`, `customers.plan.created{kind}`, `customers.installments.posted{kind}` (counted in `markPosted`), `customers.markposted.duration`, `customers.ids.allocated{type}`, `concession_approve_swallowed_total` (D-CUST-14). Spans: `markPosted`, `record`, `pageBillable`. Audit: `connection_log`, `customer_log`, `connection_document_log` (kept) plus `AuditLog.record(...)` (platform) for tariff changes, concession approval, disconnect/reconnect, reading reversal, id-store changes. Logs: no NIC/phone/name; include `orgId`, `traceId`.

---------------------------------------------------------------------------------------------------

## 11. Acceptance checklist
Reading aid; each item is mapped to commands and is closed by the task acceptance of section "Jira-ready task list" (D-083).
- [ ] Migrations V1..V5 applied by the per-module Flyway runner only; all 29 tables have RLS; `plan_installment` replaces five v1 installment tables; tariff has no version columns: `./gradlew integrationTest --tests '*SchemaIT' --tests '*RlsCoverageIT'`, `bash tools/ci/check-schema.sh`, `bash tools/validate-schema.sh` (CUST-1).
- [ ] `customers` imports only `platform::api`, `identity::api`, `identity::events`; SYNC events handled in billing with MANDATORY: `./gradlew test --tests '*ModularityTests' --tests '*AllowedEdgesTest' --tests '*ArchitectureTests'` exits 0.
- [ ] `TariffCalculator`, `InstallmentSplitter`, `LegacyCodeFormatter`, `NicConverter`, `PremisesNumberShifter` are I/O-free with every QUIRK covered; no selection algorithm in this module: `./gradlew test` unit classes of s9.1 and `ArchitectureTests`.
- [ ] All contract interfaces of s4.1 (including `pageReport`, `documentCounts`, `latestValuesAsOf`) implemented with the exact signatures of `contracts/`; fakes in `testFixtures`: `bash contracts/compile.sh` prints `javac OK`, `./gradlew test --tests '*FakeConformanceTest' --tests '*CustomersFakesTest'` exits 0; `./gradlew integrationTest --tests '*QueryCountIT'` exits 0.
- [ ] Every REST endpoint of s7 exists with a permission, `@Idempotent(required=true)` unless listed in `readonly-posts.txt`, OpenAPI documentation and a test id: `./gradlew test integrationTest --tests '*CustomersApiIT' --tests '*SecurityIT' --tests '*OpenApiSnapshotTest' --tests '*IdempotencyCoverageTest'` exits 0 (CUST-13).
- [ ] Lists are bounded (`page`/`pageSize` <= 200) except DEV-A04 (internal bulk/keyset <= 2,000), DEV-A06 (`with-latest-readings`), DEV-A07 (selection <= 20,000), DEV-A08 (`excludeConnectionIds` <= 5,000), DEV-A12 (`onlyConnectionIds` <= 20,000): `UnboundedListArchTest` exits 0.
- [ ] Golden masters G1..G9: `./gradlew test --tests '*GoldenMasterG*'` exits 0 and `node tools/check-diff-decisions.js --spec 03` exits 0 (CUST-15); performance: `./gradlew integrationTest --tests 'Perf*IT'` exits 0 (CUST-16); no money in `double`/`float`, no `Instant.now()` in domain code, no TODO without a Jira key: ArchUnit rules of `ArchitectureTests`.
- [ ] Assumptions: one test per ASSUMED-DEFAULT id (`./gradlew test --tests 'A_CUS_*'` exits 0); A-CUS-02 answered before CUST-12 starts (CUST-12 is tier 2 until then).

---------------------------------------------------------------------------------------------------

## Deviations
Structural deviations are registered in `00-ARCHITECTURE.md` s9 (this spec's former local `DEV-1,2,3,5,6` became **DEV-B15** (was DEV-1, one `plan_installment` table), **DEV-B16** (was DEV-2, billing owns fund voucher, credit invoice, balance migrator, reconnect use case, reading entry, `withBalance` listings and the ledger-reading connection facades), **DEV-B04** (was DEV-3, SYNC events via `publishLocal`), **DEV-B06** (was DEV-5, text `connection.id`), **DEV-B17** (was DEV-6, default-deny permissions, A-PRM-01)); a spec may not invent `DEV-n` ids (D-084). Also relied on here: DEV-A04, DEV-A06, DEV-A07, DEV-A08, DEV-A12, DEV-B18. Withdrawn: ~~DEV-4~~ (Flyway ranges), ~~DEV-7~~ (tariff versioning, D-032).

Behavioural deviations (namespace `D-CUST-nn`, D-084). Every id has a `registry:` seed `{specId: 03, kind, decisions, rationale}` in `golden-master/decisions/diff-decisions.yml` (`decisions` ids `GM-D-nnnn` are assigned when TM-09 loads the golden-master diffs; the seed is created by CUST-15):
| ID | Behaviour | registry `kind` | Rationale |
|---|---|---|---|
| D-CUST-01 | `CodeFormatPolicy` default `PAD3_NO_TRUNCATE` (legacy `slice(-3)` truncation behind `LEGACY`) | intentional | s3.2; identical below 1000 |
| D-CUST-02 | signature image status taken from `references.signature` (v1 used `profilePicture`) | intentional | s3.3 |
| D-CUST-03 | `CORRECTED` tariff math policy reserved, not implemented | quirk-kept | s5.1, A-CUS-01 |
| D-CUST-04 | mobile batch ignores client rates and recomputes (billing applies; `READING_RATE_MISMATCH` metric) | intentional | s5.2.1 |
| D-CUST-05 | `RemainderPolicy` default `LEGACY_ROUND_EACH` | quirk-kept | s5.4, A-CUS-05 |
| D-CUST-06 | `n = 0` installments rejected with `INVALID_INSTALLMENT_COUNT` unless `base == down` (v1 divided by zero) | intentional | s5.4 |
| D-CUST-07 | plan with rounding remainder stays unsettled (settle-on-no-SCHEDULE not implemented) | quirk-kept | s5.4, A-CUS-12 |
| D-CUST-08 | re-posting a POSTED installment allowed (handled by billing's selector) | quirk-kept | s5.4, A-CUS-05 |
| ~~D-CUST-09~~ | withdrawn id (gap kept, R2A-007) | n/a | |
| D-CUST-10 | tariff rate validation on new saves (`from <= to`, sorted, no overlap) | intentional | s5.5 |
| D-CUST-11 | connection search paginates (v1 returned everything on page 1) | intentional | s5.7, A-CUS-09 |
| D-CUST-12 | connection payment `net_amount` by `BigDecimal.add` (v1 concatenated strings) | intentional | s5.3, golden hook G7 |
| D-CUST-13 | re-approval or reject-after-approve of a concession -> 400 `ALREADY_APPROVED` (v1 had no check, R2B-013, D-090) | intentional | s5.9 |
| D-CUST-14 | concession approve swallows errors after rollback, 200 empty body, flag `softwater.customers.concession.approve-swallows-errors` (D-088) | quirk-kept | s5.9 |

## Assumptions and unknowns
| ID | Assumption / unknown | Default | Evidence | STOP-AND-ASK |
|---|---|---|---|---|
| A-CUS-01 | Tariff quirks Q1/Q2 are wanted (03 OQ-2) | `strictLegacy=true`; test `A_CUS_01_strictLegacyDefaultTest` | v1 `calculateAmountForReading`; G1 will quantify | no |
| A-CUS-02 | Agent/supplier/employee rules beyond s5.8 (v1 `agent.service.ts`, `supplier.service.ts`, `employee.service.ts` read at outline level only; 03 OQ-6) | none: implementer reads those v1 files before CUST-12 and records findings; CUST-12 is tier 2 until answered | verifier report s8 | **yes** (rules not in this spec) |
| A-CUS-03 | v1 `current_posted_installment` columns are unused (03 OQ-7) | columns dropped; test `A_CUS_03_currentPostedInstallmentColumnAbsentTest` | v1 bill posting never maintains them (`loan-bill.service.ts:67-110`) | no |
| A-CUS-04 | Fund Q4 (down payment not subtracted) is the intended business rule (OQ-4) | legacy kept | G2/G3 | no |
| A-CUS-05 | Remainder policy / Q7 re-post decisions (D-CUST-05, D-CUST-08) need sign-off after golden masters | `LEGACY_ROUND_EACH`; Q7 handled by billing | OQ-3 | no |
| A-CUS-06 | Bulk loan/fund/recovery creation stays an asynchronous task (`202 {taskId}`) as in v1 Bull queues; one transaction per task | in-process executor | v1 `loan-producer.service.ts:36-50`, `loan-consumer.service.ts` | no (front end must poll task notifications) |
| A-CUS-07 | Bulk plan creation matches at most 20,000 connections per run | `customers.plans.max-connections-per-run=20000`; test `A_CUS_07_maxConnectionsPerRun` | v1 unbounded; DEV-A07 analogy | no |
| A-CUS-08 | `bill_run_id` holds `runId` = `billing.bill_run.id`; v1 `billTaskId` is already a uuid and is copied unchanged (CONFIRMED, D-063) | `bill_run_id` | `bill-task.entity.ts:13`; 06-resolutions | no |
| A-CUS-09 | Front end does not rely on `all=true` for `POST /connections/search/data` | REST ignores `all`, pages | D-017; no approved DEV | no (front end to confirm) |
| A-CUS-10 | Ledger account name of a connection = `formatMemberName(customer)`; renamed when the customer name changes or the connection is transferred (CONFIRMED, D-068; `rename` updates `account.name` only) | as stated; test `A_CUS_10_connectionAccountRename` | D-068 | no |
| A-CUS-11 | Reading preview returns rate rows only for zero difference | D-031 parity | `meter-reading.service.ts:931-1000` | no (product, D-031) |
| A-CUS-12 | A plan with rounding remainder (R1) stays "unsettled" and is re-selected every run | legacy (D-CUST-07 not implemented) | v1 `getNotSettled*` | no |
| A-PRM-01 | Permission for v1 endpoints with empty permission lists (POST readings, loans, funds, recoveries, id-store) | CONNECTION_FULL, LOAN_FULL, FUND_FULL, RECOVERY_FULL, META_FULL | D-040 | no |
| A-OPS-01 | Signed-URL TTL and storage provider | PT15M, Firebase via `FileStorage` | D-035 | no |
| A-IDN-02 | OBSERVER = all READ permissions | test E2E-CUST-13 | 01 Q5 | no |
| A-CUS-13 | customers receive no login role | `Role.USER`, no `user_role` (D-093) | `role.const.ts:6-11`; v1 customer code sets no role | no (ASSUMED-DEFAULT, product) |
| A-CUS-14 | Concession re-approval is rejected (D-CUST-13) | 400 `ALREADY_APPROVED` | D-090; `concession.service.ts:66-69` | no (DEFAULT-NEEDS-HUMAN, finance) |
| A-CUS-15 | Concession approve keeps the error-swallowing quirk (D-CUST-14) | flag `softwater.customers.concession.approve-swallows-errors=true` | D-088; `concession.service.ts:56-58`, `:192-194` | no (DEFAULT-NEEDS-HUMAN, finance) |
| A-CUS-16 | Report-facade queries keep v1 semantics: `mobileNumber1/2/3` fallback, `latestValuesAsOf` includes reversed readings, report cap 20,000 (DEV-A12) | as stated | D-078; `meter-reading.repo.ts:367-381` | no (DEFAULT-NEEDS-HUMAN, product) |
| A-GLB-03 | Boot 4 / Modulith / Jackson 3 API details | spike result | 06 s9 | yes until T0-SPIKE-A..E pass |

## Jira-ready task list
Person-days = 1 engineer including tests. Task ids, estimates and prerequisites equal `specs/task-dag.csv` (D-091; on conflict the CSV wins). Rule P (`06-contracts.md` s10): a task may call another module only through its merged implementation or its `Fake<Interface>` (owners in `specs/fakes.csv`). Acceptance items follow `00-ARCHITECTURE.md` s8a (D-083): a command with an exit code or a named test. SQL files exist already under `schema/customers/`. "Contracts" = `contracts/src/main/java/com/softwater/...`. v1 paths are relative to `$V1_REPO/src` (D-086).

| Task | Title | Days | Prerequisites (CSV) | Earliest finish day |
|---|---|---|---|---|
| CUST-1 | Module skeleton, Flyway wiring, RLS harness | 2 | PI-02, PI-04, T0-SPIKE-B | 10.5 |
| CUST-2 | Customers contract fakes | 3 | T0-SPIKE-A, TF-1 | 11 |
| CUST-3 | Id stores and code allocation | 2 | CUST-1, PI-07, TF-1 | 13.5 |
| CUST-4 | Customers, NIC, files, audit, search | 3 | CUST-3, TF-1, PI-06 | 16.5 |
| CUST-5 | Tariff domain and calculator | 3 | CUST-1, TF-1, PI-06, PI-07, T0-SPIKE-E | 14.5 |
| CUST-6 | Connection aggregate, ConnectionQuery, GeographyReferenceGuard | 4.5 | CUST-3, CUST-4, CUST-5, TF-1, PI-06, T0-SPIKE-E | 21 |
| CUST-7 | Metering and lifecycle | 4.5 | CUST-5, CUST-6, TF-1, PI-06, T0-SPIKE-E | 25.5 |
| CUST-8 | ConnectionSelectionApi | 1.5 | CUST-6, TF-1, T0-SPIKE-E | 22.5 |
| CUST-9 | ComplaintMeterApi | 1 | CUST-7, TF-1 | 26.5 |
| CUST-10A | Charge plans: loans, funds, fund categories, recoveries | 3 | CUST-3, CUST-6, TF-1, PI-06 | 24 |
| CUST-10B | Concessions, plan background jobs, retry handlers | 3 | CUST-10A, TF-1, PI-06 | 27 |
| CUST-11 | ChargePlanQuery and ChargePlanPosting | 3 | CUST-10B, TF-1, T0-SPIKE-E | 30 |
| CUST-12 | Parties, PartyQuery, PrincipalEnricher | 4 | CUST-4, CUST-6, TF-1 | 25 |
| CUST-13 | REST completion, OpenAPI, error mapping, idempotency | 3 | CUST-3, CUST-4, CUST-5, CUST-6, CUST-7, CUST-8, CUST-9, CUST-10A, CUST-10B, CUST-11, CUST-12, PI-10, TF-1 | 33 |
| CUST-14 | Billing contract stubs and contract tests | 1 | CUST-10B, TF-1 | 28 |
| CUST-15 | Golden-master extractors, replay, migration mapping | 5 | CUST-5, CUST-10B, TF-1, TM-03, TM-04, TM-06A | 32 |
| CUST-16 | Performance suite and N+1 guards | 3 | CUST-7, CUST-11, T0-SPIKE-E, TF-1, TM-01 | 33 |
| CUST-17 | E2E suite E2E-CUST-01..14 | 3 | CUST-13, CUST-14, T0-SPIKE-E, TF-1 | 36 |
| CUST-18 | PartyQuery fund-category lookup | 0.5 | CUST-10A, TF-1, CUST-12, T0-SPIKE-E | 25.5 |
| CUST-19 | ConnectionQuery.contactDetails | 0.5 | CUST-6, TF-1, T0-SPIKE-E | 21.5 |

Fake ownership (D-079): the ten customers fakes are owned by CUST-2; platform and identity fakes used here (`FakeUserApi`, `FakeOrgQuery`, `FakeIncomeAccountQuery`, `FakeCashAccountQuery`, `FakeFileStorage`, `FakeAuditLog`, `FakeEventPublisher`, `FakeTenantContext`, `MutableBusinessClock`) are owned by TF-1, hence TF-1 in every CUST-3..CUST-19 prerequisite list.

**CUST-1 Module skeleton, Flyway wiring, RLS harness (2 d)**
- Prerequisites: T0-SPIKE-B, PI-02, PI-04 (platform `ModuleFlywayRunner`, `TenantContext`, `Ids`). Contracts: `platform.api.tenant.TenantContext`.
- Files (the root `package-info.java` stub exists from T0-SPIKE-A with `@ApplicationModule` from PI-01, and the `api`/`api/event` ones from T0-SPIKE-B; this task makes them equal the values given, D-098): `app/src/main/java/com/softwater/customers/package-info.java` (`@ApplicationModule(allowedDependencies={"platform::api","identity::api","identity::events"})`), `.../customers/api/package-info.java` (`@NamedInterface("api")`), `.../api/event/package-info.java` (`@NamedInterface("events")`), empty `internal/{ids,people,connection,metering,tariff,plans}` packages, `src/integrationTest/.../customers/PostgresIT.java`, `RlsCoverageIT.java`, `SchemaIT.java`.
- Behaviour: module migrates V1..V5 through the runner; no code beyond wiring.
- Touches: all 29 tables. Acceptance: (1) `./gradlew integrationTest --tests '*SchemaIT' --tests '*RlsCoverageIT'` exits 0; (2) `./gradlew test --tests '*ModularityTests' --tests '*AllowedEdgesTest'` exits 0; (3) `bash tools/ci/check-schema.sh` exits 0 and `bash tools/validate-schema.sh` prints `SCHEMA VALIDATION: PASS`.
- Tests: `RlsCoverageIT.everyTableForcedRlsAndIsolated`, `SchemaIT.migratesEmptyDb`, `SchemaIT.oneActiveMeterConstraint`, `SchemaIT.noTariffVersionColumns`. Out of scope: any business logic. Spec: s2.

**CUST-2 Customers contract fakes (3 d)**
- Prerequisites: T0-SPIKE-A, TF-1. Contracts: all `customers.api` interfaces (including `ConnectionQuery.pageReport|documentCounts` and `ReadingQuery.latestValuesAsOf`).
- Files: `app/src/testFixtures/java/com/softwater/customers/testfixtures/{FakeMeterReadingApi,FakeChargePlanQuery,FakeChargePlanPosting,FakeConnectionQuery,FakeTariffQuery,FakeReadingQuery,FakePartyQuery,FakeConnectionLifecycleApi,FakeConnectionSelectionApi,FakeComplaintMeterApi}.java`, `CustomersFakesTest.java`.
- Behaviour: in-memory scripted implementations; `FakeChargePlanPosting` records `MarkPostedCommand` and `unpostByBills` calls; `FakeMeterReadingApi` returns scripted `RecordedReading`s, idempotent on `readingId`; `FakeConnectionQuery.pageReport` pages a scripted list by keyset; `FakeReadingQuery.latestValuesAsOf` filters scripted readings by `asOf`.
- Acceptance: (1) `./gradlew test --tests '*FakeConformanceTest'` exits 0 for the customers package (each fake implements every abstract method, lives in `com.softwater.customers.testfixtures`, is listed in `specs/fakes.csv`); (2) `./gradlew test --tests '*CustomersFakesTest'` exits 0 (scripted returns, recorded `MarkPostedCommand` and `unpostByBills` calls). Out of scope: real persistence. Spec: s4.1, 06 s10.

**CUST-3 Id stores and code allocation (2 d)**
- Prerequisites: CUST-1, PI-07, TF-1. Contracts: `ErrorCode.CUSTOMER_ID_MUST_BE_SETUP_BY_ADMIN`, `CONNECTION_ID_MUST_BE_SETUP_BY_ADMIN`, `ID_ALREADY_EXISTED`.
- Files: `internal/ids/{EntityIdStore,CodeAllocator,CodeType,LegacyCodeFormatter,CodeFormatPolicy}.java`, `internal/web/IdStoreController.java`.
- Behaviour: s3.1, s3.2; endpoints `PUT /customer-id-store`, `PUT /connection-id-store` (`META_FULL`, `@Idempotent`) and their reads `GET /customer-id-store`, `GET /connection-id-store` (`META_READ`, `IT-API-CUST-51`); atomic block allocation inside the caller's transaction. Tables: `customer_id_store`, `connection_id_store`, `common_id_store`.
- Acceptance: (1) `./gradlew test --tests '*LegacyCodeFormatterTest'` exits 0 (all s3.2 examples, both policies); (2) `./gradlew integrationTest --tests '*CodeAllocatorConcurrencyIT'` exits 0 (50 threads allocate 1,000 ids: no duplicate, no gap; rollback releases numbers); (3) `./gradlew integrationTest --tests '*IdStoreControllerIT'` exits 0 (missing store -> 400 codes).
- Out of scope: customer creation. Spec: s3.

**CUST-4 Customers, NIC, files, audit, search (3 d)**
- Prerequisites: PI-06, CUST-3, TF-1; `identity.api.UserApi.create` via `FakeUserApi` (TF-1); `platform.api.files.FileStorage` via `FakeFileStorage`, `AuditLog` via `FakeAuditLog` (TF-1). Contracts: `UserApi`, `CustomerCreated`, `CustomerUpdated`, `PartyAccountChanged`.
- Files: `internal/people/{NicConverter,CustomerService,CustomerAuditService,CustomerRepository}.java`, `internal/web/CustomerController.java`.
- Behaviour: s5.8 customer parts (user created with `Role.USER`, no role assignment, D-093), s3.3; endpoints `POST/GET/PATCH /customers`, image PUT/DELETE, `GET /customers/search`. Tables: `customer`, `customer_log`, `customer_id_store`.
- Acceptance: (1) `./gradlew test --tests '*NicConverterTest'` exits 0; (2) `./gradlew integrationTest --tests '*CustomerServiceIT'` exits 0 and the class asserts: duplicate NIC -> 400 `ALREADY_EXISTS_NIC`; image add/update/remove writes `customer_log` ADDED/UPDATED/REMOVED (signature uses its own status); search limit 50; `CustomerCreated` outbox row count 1; `PartyAccountChanged(RENAMED)` once per connection on name change; `UserApi.create` called with `Role.USER`, `roleId = null`, `sendInvite = false` (`CustomerServiceIT.createsUserWithRoleUserNoRole`); (3) `./gradlew integrationTest --tests '*CustomerControllerIT'` exits 0.
- Tests also: `E2E-CUST-06` (CUST-17). Out of scope: agents, connections. Spec: s3.3, s5.8, s7.

**CUST-5 Tariff domain and calculator (3 d)**
- Prerequisites: PI-06, PI-07, T0-SPIKE-E, CUST-1, TF-1. Contracts: `TariffQuery`, `TariffView`, `TariffRateView`, `PenaltyRules`, `RedBillRules`, `RateBreakdown`, `ReadingRateView`, `TariffChanged`, `ErrorCode.NO_TARIFF_RATES|INVALID_READING_DIFFERENCE|DUPLICATE_TARIFF_NAME`.
- Files: `internal/metering/calc/TariffCalculator.java`, `internal/tariff/{TariffService,TariffRateValidator,TariffRepository}.java`, `internal/web/TariffController.java` (the JMH `TariffCalculatorBench` is created by CUST-16, D-098).
- Behaviour: s5.1, s5.5; `TariffQuery.find(orgId, tariffId)` and `findAll` (2 statements); endpoints `/tariffs` CRUD (`TARIFF_FULL/READ`, `@Idempotent`), `?withConnectionCount=true` grouped.
- Acceptance: (1) `./gradlew test --tests '*TariffCalculatorTest'` exits 0 (T1..T9, negative diff, empty list, jqwik properties); (2) `./gradlew integrationTest --tests '*TariffServiceIT'` exits 0 (`DUPLICATE_TARIFF_NAME` 400; in-place update publishes `TariffChanged`); (3) `./gradlew integrationTest --tests '*TariffQueryCountIT'` exits 0 (`findAll(100)` <= 2 statements). The JMH baseline check belongs to CUST-16.
- Out of scope: versioning (D-032). Spec: s5.1, s5.5.

**CUST-6 Connection aggregate, ConnectionQuery, GeographyReferenceGuard (4.5 d)**
- Prerequisites: PI-06, T0-SPIKE-E, CUST-3, CUST-4, CUST-5, TF-1; `OrgQuery.getSettings` via `FakeOrgQuery` (TF-1). Contracts: `ConnectionQuery` (incl. `pageReport`, `documentCounts`), `ConnectionView`, `ConnectionDetail`, `BillableConnection`, `BillableFilter`, `ConnectionCounts`, `ConnectionReportFilter`, `ConnectionReportRow`, `ConnectionDocCounts`, `KeysetPage`, `GeographyReferenceGuard`, `ConnectionCreated|Updated|StatusChanged`, `NewConnectionPaymentCreated`, `PartyAccountChanged`.
- Files: `internal/connection/{ConnectionService,ConnectionRepository,PremisesNumberShifter,ConnectionSearchSpec,BeneficiaryService,DocumentService,ConnectionAuditListener,ConnectionQueryService,GeographyGuardImpl}.java`, `internal/plans/InstallmentSplitter.java` (needed for the connection payment; plan work continues in CUST-10A), `internal/web/ConnectionController.java`.
- Behaviour: s5.3 (create, transfer, new-connection payment), s5.6, s5.7 search spec, s5.9 `pageReport` and `documentCounts`, s4.1 query semantics; endpoints of s7 for `/connections*` except meters/readings/disconnect/reconnect and the billing-served routes. Includes `GET /connections/ids` (keyset, DEV-B19) and `PATCH /connections/{id}/contact-numbers` (writes `mobile_number1` only), tests `IT-API-CUST-47`, `IT-API-CUST-48`. Tables: `connection`, `connection_log`, `beneficiary`, `connection_document(_log)`, `connection_payment`, `plan_installment`.
- Acceptance: (1) `./gradlew test --tests '*PremisesNumberShifterTest' --tests '*ConnectionSearchSpecTest'` exits 0; (2) `./gradlew integrationTest --tests '*ConnectionAuditIT' --tests '*ConnectionPageBillableIT' --tests '*GeographyGuardIT'` exits 0 (one `edited` log row per shifted id; 5,000-row walk; `isReferenced` true when a live connection uses the id); (3) `./gradlew integrationTest --tests '*QueryCountIT'` exits 0 for `getDetails(2000)` <= 4 statements and `pageReport` = 1 statement per page; (4) `./gradlew integrationTest --tests '*ConnectionReportIT' --tests '*DocCountIT'` exits 0: `IT-CONN-RPT-1` (every filter dimension), `IT-CONN-RPT-2` (empty set matches nothing; non-null empty `onlyConnectionIds` returns no row), `IT-CONN-RPT-3` (keyset paging, 2,000 limit, bad cursor -> `VALIDATION_ERROR`), `IT-DOC-CNT-1` (five counts; `newConnectionsCount` 0 and 1); (5) `./gradlew integrationTest --tests '*ConnectionServiceIT'` exits 0 (`NewConnectionPaymentCreated` is published via `publishLocal`; `paymentEventFailureRollsBack`).
- Tests also: `E2E-CUST-01`, `E2E-CUST-11`, `E2E-CUST-12` (CUST-17). Out of scope: meters, plans other than the connection payment. Spec: s5.3, s5.6, s5.7, s5.9.

**CUST-7 Metering and lifecycle: MeterReadingApi, ReadingQuery, ConnectionLifecycleApi (4.5 d)**
- Prerequisites: PI-06, T0-SPIKE-E, CUST-5, CUST-6, TF-1. Contracts: `MeterReadingApi`, `ReadingQuery` (incl. `latestValuesAsOf`), `ConnectionLifecycleApi`, `ReadingView`, `ReadingStatus`, `MeterInstalled`, `MeterReadingRecorded|Reversed`, `ConnectionReconnected`, `ErrorCode.METER_NOT_FOUND|METER_NOT_ACTIVE|NO_PREVIOUS_METER_READING_FOUND|REVERSED_ALREADY|CONNECTION_ALREADY_DISCONNECTED|CONNECTION_ALREADY_NOT_DISCONNECTED`.
- Files: `internal/metering/{MeterService,MeterReadingService,ReadingQueryRepository}.java`, `internal/connection/ConnectionLifecycleService.java`, `internal/web/{MeterController,ReadingController}.java`.
- Behaviour: s5.2, s5.3, s5.9 `latestValuesAsOf`, s6 item 3; endpoints `/connections/{id}/meters*`, `/readings*`, `/readings/consumption`, `disconnect`. Also `GET /meters` (page, DEV-B19) and `POST /meters/by-ids` (read-only POST, tenant-filtered), tests `IT-API-CUST-45`, `IT-API-CUST-46`. `value` is `int`. Tables: `water_meter`, `connected_meter`, `meter_reading`, `meter_reading_rate`, `connection_reconnect`.
- Acceptance: (1) `./gradlew test --tests '*LifecycleStateMachineTest'` exits 0; (2) `./gradlew integrationTest --tests '*MeterReadingIT'` exits 0 (validation order; idempotent on `readingId` with 10 threads -> 1 row; `reverse` sets `REV/<billCode>` and `REVERSED_ALREADY`; `preview` returns rate rows only for the zero-difference case; reconnect inserts a SCHEDULE fee and publishes `ConnectionReconnected` via `publishLocal`); (3) `./gradlew integrationTest --tests '*ReadingQueryIT'` exits 0 (`latestByConnection(2000,3)` <= 3 statements; `IT-RDG-ASOF-1`: value of the newest reading with `created_at <= asOf`, reversed readings included, `asOf` null = no limit, connections without readings absent, 1 statement).
- Tests also: `E2E-CUST-02`, `E2E-CUST-03` (CUST-17). Out of scope: bill closing and ledger pairs (billing). Spec: s5.2, s5.3, s5.9.

**CUST-8 ConnectionSelectionApi (1.5 d)**
- Prerequisites: T0-SPIKE-E, CUST-6, TF-1. Contracts: `ConnectionSelectionApi` (`ConnectionSearchOptions`, `ConnectionRef`).
- Files: `internal/connection/ConnectionSelectionService.java`.
- Behaviour: s5.7, v1 `connection-service/src/connection/connection.repo.ts:162-193`; `categories` are tariff ids; order by connection id asc; cap 20,000 -> `VALIDATION_ERROR`; 1 statement.
- Acceptance: `./gradlew integrationTest --tests '*ConnectionSelectionServiceIT'` exits 0 (six cases: empty present list matches nothing; `allConnection` ignores the three filters; disconnected excluded by default; `primaryConnectionsOnly` -> `is_default`; cap 20,000; 1 statement) and `./gradlew test --tests '*ConnectionSearchSpecTest'` exits 0. Out of scope: REST. Spec: s5.7.

**CUST-9 ComplaintMeterApi (1 d)**
- Prerequisites: CUST-7, TF-1. Contracts: `ComplaintMeterApi`, `MeterChangeResult`.
- Files: `internal/metering/ComplaintMeterAdapter.java` (delegates to `MeterService`/`MeterReadingService`).
- Behaviour: s5.2 (`addMeterForComplaint` status REPLACED with `reference_id = complaintId`; `recordReadingForComplaint` REPAIRED, `is_initial=true`); joins caller's transaction.
- Acceptance: `./gradlew integrationTest --tests '*ComplaintMeterIT'` exits 0 with `replaceMeter`, `repairReading` (readings are ints) and `rollsBackWithCaller` (a rolled-back caller leaves nothing). Out of scope: complaint workflow (inventory). Spec: s5.2.

**CUST-10A Charge plans: loans, funds, fund categories, recoveries (3 d)**
- Prerequisites: PI-06, CUST-3, CUST-6, TF-1; `IncomeAccountQuery`, `CashAccountQuery` via `FakeIncomeAccountQuery`, `FakeCashAccountQuery` (TF-1). Contracts: `LoanCreated`, `FundCreated`, `RecoveryCreated`, `PartyAccountChanged`, `PaymentMethod`, `IncomeAccountQuery`, `CashAccountQuery`, `ErrorCode.INVALID_INSTALLMENT_COUNT`.
- Files: `internal/plans/{PlanService,PlanFactory,InstallmentSplitter,PlanRepository}.java`, `internal/web/{LoanController,FundController,FundCategoryController,RecoveryController}.java`.
- Behaviour: s5.4 creation maths for loans, funds and recoveries (synchronous single-connection creation); endpoints for loans, funds, fund-categories, recoveries. Bulk id allocation in `premises_number` order. Tables: `loan`, `fund`, `fund_category`, `recovery`, `plan_installment`, `common_id_store`.
- Acceptance: (1) `./gradlew test --tests '*InstallmentSplitterTest'` exits 0 (L1, F1, R1, n=0 rules, both `RemainderPolicy` values); (2) `./gradlew integrationTest --tests '*PlanServiceIT' --tests '*PlanAtomicityIT'` exits 0 (each plan publishes its SYNC event via `publishLocal`; a throwing listener leaves no `loan`, `plan_installment` or id-store increment).
- Tests also: `IT-IDEM-CUST-2` (CUST-13), `E2E-CUST-04` (CUST-17). Out of scope: concessions, background jobs (CUST-10B); due-selection and ledger posting (billing). Spec: s5.4, s7.

**CUST-10B Concessions, plan background jobs, retry handlers (3 d)**
- Prerequisites: PI-06, CUST-10A, TF-1. Contracts: `ConcessionApproved`, `BackgroundTaskStatusChanged`, `TaskRetryHandler`, `TaskIds`, `ErrorCode.ALREADY_APPROVED`.
- Files: `internal/plans/PlanJobRunner.java`, `internal/plans/ConcessionService.java`, `internal/web/ConcessionController.java`.
- Behaviour: s5.4 concession creation and approval (D-CUST-13, D-CUST-14), s7 background jobs (bulk plan creation for many connections) and their `TaskRetryHandler` beans; endpoints for concessions (+approve). Tables: `concession`, `connection_payment`, `plan_installment`, `common_id_store`.
- Acceptance: (1) `./gradlew integrationTest --tests '*PlanJobRetryIT'` exits 0 (a throwing listener ends the task ERROR and leaves no plan rows; `TaskRetryHandler` beans for FUND, LOAN, RECOVERY re-run with the same taskId; the PENDING-concession case of `loadScheduled` is CUST-11's, D-098); (2) `./gradlew integrationTest --tests '*ConcessionApproveIT'` exits 0 with `reapproveRejected` (APPROVED -> approve or reject gives 400 `ALREADY_APPROVED`, D-CUST-13), `rejectedMayBeApproved`, `swallowedFailureReturns200EmptyBody` (flag true: forced posting failure rolls back, status unchanged, `concession_approve_swallowed_total` = 1, ERROR log, 200 empty body, D-CUST-14), `flagFalseRethrows` (5xx).
- Tests also: `IT-IDEM-CUST-4` (CUST-13), `E2E-CUST-05` (CUST-17). Out of scope: loan, fund and recovery maths (CUST-10A); due-selection and ledger posting (billing). Spec: s5.4, s7.

**CUST-11 ChargePlanQuery and ChargePlanPosting (3 d)**
- Prerequisites: T0-SPIKE-E, CUST-10B, TF-1. Contracts: `ChargePlanQuery`, `ChargePlanPosting`, `platform.api.installment.*`.
- Files: `internal/plans/ChargePlanService.java`, `internal/plans/ChargePlanRepository.java`.
- Behaviour: s5.4 `loadScheduled`, `scheduledReconnectFees`, `markPosted`, `unpostByBills` (MANDATORY propagation), s6 items 4-5. Endpoints (s7): `POST /plans/{kind}/installments/{installmentId}/add-to-bill` for the five kinds (DEV-B20; v1 `SuperInstallmentService.addToBill`) and `GET /connections/{id}/new-connection-payments/total-lending`, tests `IT-API-CUST-49`, `IT-API-CUST-50`; file `internal/web/PlanInstallmentController.java`. Tables: all plan tables, `connection_reconnect`.
- Acceptance: (1) `./gradlew integrationTest --tests '*ChargePlanQueryIT' --tests '*ChargePlanPostingIT'` exits 0 (all cases of s9.2); (2) `./gradlew integrationTest --tests '*QueryCountIT'` exits 0 (`loadScheduled(2000)` <= 7, `markPosted` (6,000 installments) <= 8 statements).
- Tests also: `E2E-CUST-09` (CUST-17). Out of scope: selection (04 R9). Spec: s5.4.

**CUST-12 Parties: agents, suppliers, employees, committee, serving logs, PartyQuery, PrincipalEnricher (4 d)**
- Preconditions: **A-CUS-02 answered (STOP-AND-ASK); until then this task is tier 2.**
- Prerequisites: CUST-4, CUST-6, TF-1; `UserApi` via `FakeUserApi` (TF-1). Contracts: `PartyQuery`, `PrincipalEnricher`, `PartyAccountKind`, `UserApi`, `PageRequest`, `PageResponse`.
- Files: `internal/people/{AgentService,SupplierService,EmployeeService,CommitteeMemberService,PartyQueryService,AgentPrincipalEnricher}.java`, `internal/connection/ServingLogService.java`, `internal/web/{Agent,Supplier,Employee,CommitteeMember,ServingLog}Controller.java`.
- Behaviour: s5.8; `PartyAccountChanged` for agent (two kinds) and supplier; enricher keys `agentCode`, `agentSubscriptionCode`, `serviceCharge`.
- Acceptance: `./gradlew integrationTest --tests '*PartyServiceIT' --tests '*PartyQueryIT' --tests '*PrincipalEnricherIT' --tests '*CommitteeMemberIT'` exits 0, asserting codes `203nnn`, `101nnn`, `201nnn`; duplicate committee member 400; paged `PartyQuery.agents/suppliers` return `{count,data}`; agent principal carries the three enricher keys. Out of scope: balances. Spec: s5.8.

**CUST-13 REST completion, OpenAPI, error mapping, idempotency (3 d)**
- Prerequisites: CUST-3, CUST-4, CUST-5, CUST-6, CUST-7, CUST-8, CUST-9, CUST-10A, CUST-10B, CUST-11, CUST-12, PI-10, TF-1. Contracts: `Idempotent`, `RequiresPermission`, `ErrorCode`.
- Files: `internal/web/*` (annotations on every handler), `internal/web/ProblemMapper` registrations, OpenAPI snapshot `app/src/test/resources/openapi/customers.json`, the read-only POST rows of this module in `app/src/test/resources/readonly-posts.txt` (connection search count/data, with-latest-readings).
- Behaviour: s7 table complete with one `IT-API-CUST-nn` test per row; `DELETE /connections/{id}` -> 501; idempotency per 00 s5 (D-082).
- Acceptance: (1) `./gradlew integrationTest --tests '*CustomersApiIT' --tests '*SecurityIT'` exits 0 (`IT-API-CUST-01..` one display name per s7 row; `SecurityIT`: 401 without token, 403 wrong permission, 403 `FORBIDDEN_ORG`, 404 other tenant); (2) `./gradlew test --tests '*OpenApiSnapshotTest' --tests '*IdempotencyCoverageTest'` exits 0 (includes ArchUnit `customersMutationsAreIdempotent`); (3) `./gradlew integrationTest --tests '*ReadOnlyPostNoWriteIT' --tests '*IdemCustIT'` exits 0 (`IT-IDEM-CUST-1..4`).
- Tests also: `E2E-CUST-07`, `E2E-CUST-10`, `E2E-CUST-13`, `E2E-CUST-14` (CUST-17). Out of scope: billing-served routes. Spec: s7.

**CUST-14 Billing contract stubs and contract tests (1 d)**
- Prerequisites: CUST-10B, TF-1 (event records only; the producers of CUST-10A and CUST-10B). Files: `src/test/java/.../BillingContractStub.java`, `CustomersEventContractTest.java`.
- Behaviour: stub `@EventListener` + MANDATORY for the six SYNC events and `PartyAccountChanged`; asserts payloads carry every field of the s4.2 table.
- Acceptance: `./gradlew test --tests '*CustomersEventContractTest'` exits 0, including `stubThrowingRollsBackProducer`. Out of scope: real billing. Spec: s4.2.

**CUST-15 Golden-master extractors, replay and migration mapping (5 d)**
- Preconditions: External input EXT-1 (D-092; owner role ops) must exist; until `docs/inputs/EXT-1.md` is committed this task is tier 2.
- Prerequisites: CUST-5, CUST-10B, TF-1, TM-03, TM-04, TM-06A. Files: `golden-master/customers/{g1..g9}/*`, customers rows in `schema/mapping/v1-to-v2.csv`, `not-migrated.csv`, `generated-columns.csv`; no `tools/migrate-customers`.
- Behaviour: s9.4; mapping: the five v1 tables `loan_installment`, `fund_installment`, `concession_installment`, `recovery_installment`, `connection_payment_installment` -> `plan_installment`; no tariff version column; `billTaskId` -> `bill_run_id` (A-CUS-08); dropped `current_posted_installment`.
- Acceptance: (1) `bash tools/validate-mapping.sh` prints `MAPPING VALIDATION: PASS` (exit 0); (2) `./gradlew integrationTest --tests '*MappingCoversSchemaIT'` exits 0 (job `mapping-validate`; every table of `customers.yml` exists in the migrated schema, check-schema rule 8); (3) `./gradlew test --tests '*GoldenMasterG*'` exits 0 on the fixtures; (4) `node tools/check-diff-decisions.js --spec 03` exits 0 (every D-CUST id has a registry entry). Out of scope: running against production data. Spec: s9.4.

**CUST-16 Performance suite and N+1 guards (3 d)**
- Prerequisites: CUST-7, CUST-11, T0-SPIKE-E, TF-1, TM-01. Files: `src/integrationTest/.../Perf*IT.java`, `NoRepeatedSqlIT.java`, uses `QueryCountAssert` (spike E, `FIX/testsupport/`). Behaviour: s9.5 budgets on `perf-50k`; metrics of s10 exist.
- Acceptance: (1) `./gradlew integrationTest --tests 'Perf*IT'` exits 0: the budgets of s9.5 are asserted as STATEMENT COUNTS through `QueryCountAssert` (deterministic); a missed budget fails the test (no "decision logged" path); (2) `NoRepeatedSqlIT`: `QueryCountAssert.assertNoRepeatedSql(3)` exits 0 for the five flows; (3) `bash tools/ci/check-perf-baseline.sh customers-tariff` exits 0 (JMH `TariffCalculatorBench` mean within 120 % of `specs/perf-baseline-customers.json` on the runner label `perf`; on shared runners the item is report-only and not part of acceptance). The absolute 5-microsecond figure and the millisecond columns of s9.5 are informational.
- Tests: `PerfPageBillableIT`, `PerfGetDetailsIT`, `PerfLatestReadingsIT`, `PerfLoadScheduledIT`, `PerfMarkPostedIT`. Out of scope: v1 baseline capture (G-PERF-0 by 07). Spec: s9.5, s10.

**CUST-17 E2E suite E2E-CUST-01..14 (3 d)**
- Prerequisites: CUST-13, CUST-14, T0-SPIKE-E, TF-1. Files: `src/e2eTest/java/.../customers/E2eCust01..14.java`, `TestHooksController` (profile `e2e` only), `QueryCountHeaderFilter` (profile `e2e`; writes header `X-Query-Count` using `QueryCountAssert` of spike E; needed by E2E-CUST-08).
- Acceptance: `./gradlew e2eTest --tests '*E2eCust*'` exits 0 (all 14 scenarios of s9.3). Out of scope: billing scenarios. Spec: s9.3.

**CUST-18 PartyQuery fund-category lookup (0.5 d)**
- Prerequisites: T0-SPIKE-E, CUST-12, CUST-10A, TF-1 (CUST-12 brings T0-SPIKE-E transitively). Contracts: `PartyQuery.FundCategoryView`, `fundCategory`, `fundCategories`.
- Files: `internal/people/PartyQueryService.java` (add methods), `PartyQueryIT`.
- Behaviour: set-based lookup on `fund_category` (soft-deleted excluded, missing ids omitted); `fundCategories` is 1 statement.
- Acceptance: `./gradlew integrationTest --tests '*PartyQueryIT'` exits 0 with `fundCategoryFound` (unknown id gives empty Optional) and `fundCategoriesOneStatement` (`fundCategories(100)` = 1 statement). Out of scope: fund category CRUD (CUST-10A). Spec: s4.1.

**CUST-19 ConnectionQuery.contactDetails (0.5 d)**
- Prerequisites: T0-SPIKE-E, CUST-6, TF-1; `UserApi.findAll` via `FakeUserApi` (TF-1). Contracts: `ConnectionQuery.contactDetails`, `ConnectionContact`.
- Files: `internal/connection/ConnectionQueryService.java` (add method).
- Behaviour: one connection+customer statement and one `UserApi.findAll` call per chunk (<= 2,000 ids); `contactNumber` = customer user's `mobileNumber1`.
- Acceptance: `./gradlew integrationTest --tests '*ContactDetailsIT'` exits 0 with `IT-CONTACT-1` (values correct, missing ids omitted) and `IT-CONTACT-2` (one `UserApi.findAll` call and <= 2 statements for 2,000 ids). Out of scope: SMS. Spec: s4.1.

Total = 2 + 3 + 2 + 3 + 3 + 4.5 + 4.5 + 1.5 + 1 + 3 + 3 + 3 + 4 + 3 + 1 + 5 + 3 + 3 + 0.5 + 0.5 = **53.5 person-days** (CUST-1..CUST-19; equals the spec 03 total of `specs/task-dag.csv`). Critical path inside the module: CUST-1 (2) -> 3 (2) -> 4 (3) -> 6 (4.5) -> 10A (3) -> 10B (3) -> 11 (3) -> 13 (3) -> 17 (3) = 26.5 working days (R2A-008, R2B-014); the earliest finish of CUST-17 counted from T0-SPIKE-A is day 35 (CSV, the chain starts behind PI-07 for CUST-3).

## Reconciliation log
| Finding / patch | Status | Location |
|---|---|---|
| V-002 / P03-1 | APPLIED | s4 (Java blocks deleted, contracts referenced; `InstallmentPostingApi`, `ConnectionCommands`, `OpenPlan`, local `KeysetPage` removed) |
| V-003 / P03-2 | APPLIED | s5.4 (selection and S1-S6 deleted, pointer to 04 R9/C31-C39; `markPosted`/`unpostByBills` incl. `prior_status`; `InstallmentsPosted` removed) |
| V-002, V-004 / P03-3 | APPLIED | s4.2 (contract events, `publishLocal`, `PartyAccountChanged`, informational reading events), Deviations DEV-3 |
| V-004 / P03-4 | APPLIED | s1.2 (04 s7A/7B/8A), DEV-2 |
| V-032 / P03-5 | APPLIED | s2 intro, s5.2, V3 (`integer`), evidence line `meter-reading.entity.ts:30-31` |
| V-034 / P03-6 | APPLIED | s5.5, V2 (no versions), DEV-7 withdrawn; `valid_from` mapping removal is in 07 (resolved, 06-resolutions) |
| V-044 / P03-7 | APPLIED | s5.2.2 |
| V-007, V-010 / P03-8 | APPLIED | s2.1, `schema/customers/V1..V5`, `enable_tenant_rls` only; DEV-4 and `softwater_migrator` removed |
| V-039 / P03-9 | APPLIED | `schema/customers/V1..V4` (audit columns written out; `customer.deleted_at`; `customer_log.org_id not null`) |
| V-011 / P03-10 | APPLIED | s4.1, s5.8 (`platform.api.money.Money`, UUID, `UserApi.create`, `OrgQuery.getSettings`, `AuditLog`, `FileStorage`); `PrincipalEnricher` and `GeographyReferenceGuard` implementations in CUST-6, CUST-12 |
| V-013 / P03-11 | APPLIED | s7 (page/pageSize), DEV-A06, DEV-A04 |
| V-014, V-015 / P03-12 | APPLIED | s3.1, s5.3, s7 (v1 statuses 400, `FORBIDDEN_ORG`, 404 for foreign ids) |
| V-016 / P03-13 | APPLIED | s7 Idem column, s9.2 IT-IDEM-CUST-1..4, CUST-13 |
| V-019 / P03-14 | APPLIED | s4.2 (`schemaVersion`), `CustomersEventContractTest` |
| V-022 / P03-15 | PARTIAL | CUST-15 (`tools/migrate-customers` removed, mapping file requirements); 07 rows 23-27 are patched in 07 (P07-4), not here |
| V-009 / P03-16 | APPLIED | s11, CUST-1 (`allowedDependencies`) |
| V-041, V-028 / P03-17 | APPLIED | s11, s7, A-CUS-07 (no Redis in this spec; bulk limits cite DEV-A04/A06/A07/A08) |
| V-035 / P03-18 | APPLIED | s9.3 E2E-CUST-11/12/13 |
| V-024 / P03-19 | PARTIAL | s9.3: E1..E10 became 01..10 for scenarios 01-05, 06 (old E8), 07 (old E9), 08 (old E10); old E6/E7 became 11/12 per P03-18; 09/10 are new |
| V-040 / P03-20 | APPLIED | Jira list (total 50.5, critical path 21 days) |
| P03-21 | APPLIED | Assumptions table (A-CUS-01..03, A-PRM-01, A-OPS-01; A-CUS-02 STOP-AND-ASK) |
| P03-22 | APPLIED | CUST-8 (1.5 d), CUST-9 (1 d) |
| Follow-up 06-resolutions s3.3 items 1-7 | APPLIED | V1 check (3 types removed), s3.2, s2.1/A-CUS-08, s4.1 (`fundCategory(ies)`, `contactDetails`), s7 (202 kept), CUST-18/CUST-19, IT-RECON-FEE-1, Requests none open |
| G1-G10 (global) | APPLIED | G1 contracts referenced, G2 SQL files, G3-G5, G6, G7, G8, G9, G10 |

### Round 3 (06-resolutions Part G.7.3 and verifier reports 2a/2b)
| Finding | Status | Location |
|---|---|---|
| R2A-001 (orphan ledger-reading routes now owned by billing, D-078) | APPLIED | s1.2 (new row), s4.1, s5.9, s7 (balances/report row, `transaction-doc-count` row, `GET /connections/{id}` note), CUST-6, DEV-B16, DEV-B18, A-CUS-16 |
| R2A-005 (`Role.CUSTOMER`, D-093) | APPLIED | s5.8, CUST-4, A-CUS-13 |
| R2A-006, R2A-007 (deviation ids, D-084) | APPLIED | Deviations: DEV-B15/B16/B04/B06/B17, D-CUST-01..08, 10..14 with registry seeds (decision ids `GM-D-nnnn` assigned at TM-09), D-CUST-09 withdrawn |
| R2A-008, R2B-014 (critical path) | APPLIED | task list footer: 26.5 days inside the module, day 35 in the CSV |
| R2B-013, D-090, D-088 (concession re-approval and swallow) | APPLIED | s5.9, s7 approve row, E2E-CUST-05, CUST-10B, D-CUST-13, D-CUST-14, A-CUS-14, A-CUS-15 |
| R2B-016 (test ids) | APPLIED | s7 `Test id` column on every row, E2E-CUST-14 (501), `QueryCountHeaderFilter` in CUST-17 |
| R2B-009 (D-083 acceptance) | APPLIED | CUST-1..CUST-19 acceptance as commands or named tests; CUST-16 per G.3.2; s11 rewritten; s9.5 note |
| R2A-013 and fakes (D-079) | APPLIED | CUST-2 (3 d, `testfixtures` package, prerequisites T0-SPIKE-A, TF-1), s4.1, s9 intro, FakeUserApi/FakeOrgQuery references |
| ReadingQuery.latestValuesAsOf, ConnectionQuery.pageReport/documentCounts | APPLIED | s4.1, s5.9, s6 item 7, s9.2, CUST-6, CUST-7 (tests IT-CONN-RPT-1..3, IT-DOC-CNT-1, IT-RDG-ASOF-1) |
| G.7.3 items 5 and 10 (prerequisites per CSV, CUST-15 `etc.` removed) | APPLIED | task table equals `task-dag.csv` (no difference); CUST-15 lists the five v1 installment tables and EXT-1 precondition |
| D-082 idempotency wording | APPLIED | s7 intro, read-only POST rows, `DELETE /connections/{id}` annotated (verb decides); CUST-13 owns the `readonly-posts.txt` rows (PI-07 seeds the file) |
| G.7.3 item 11 (Requests to architect) | APPLIED | section below |

Differences from `task-dag.csv`: none (round 4: CUST-17 card and table row list T0-SPIKE-E as the CSV does, R3-002; CUST-10 is split into CUST-10A and CUST-10B, R3-011).

## Requests to architect
None open; see `06-resolutions.md` Parts F and G.
