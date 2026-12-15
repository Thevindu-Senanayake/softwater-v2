# 06 - Resolutions of the "Requests to architect" (2026-11-16)

Authority: `00-DECISIONS.md` D-049..D-071, `06-contracts.md`, `contracts/` (now 166 files, `javac --release 21 -Xlint:all,-serial` clean, also with `-Werror`). Specs 01-05 and 07 and `schema/` are edited by the patchers, not by the architect. Everything marked "V1 edit" is allowed directly in the first migration file because nothing has been released (the immutability rule of Flyway applies from the first merge to main of the cutover branch).

## 1. Contract changes made (all in `contracts/`)

| Change | File | Decision |
|---|---|---|
| `ReferenceType` + `FUND_VOUCHER("FNVOU-",3)`, `CREDIT_INVOICE_ID("CRINV-",3)`, `METER_READING_AND_BALANCE_MIGRATOR("MI_BAL-",3)` (19 members) | `ledger/api/ReferenceType.java` | D-049 |
| `PartyQuery` + `FundCategoryView`, `fundCategory`, `fundCategories` | `customers/api/PartyQuery.java` | D-050 |
| `CashAccountQuery.list(UUID orgId)` | `identity/api/CashAccountQuery.java` | D-051 |
| `GrnLine` + `productCode` (after `productId`), `Money totalCost` (after `unitCost`) | `inventory/api/GrnSummaryApi.java` | D-052 |
| `BalanceQuery.outstandingLegacyCompatBatch(UUID, Collection<String>)` | `ledger/api/BalanceQuery.java` | D-054 |
| `PostingLine` + component `boolean reverse` (last), `asReversal()` | `ledger/api/PostingLine.java` | D-055 |
| `AccountRef.connectionLending(id, name)` | `ledger/api/AccountRef.java` | D-056 |
| `ComplaintMetadataQuery.supportiveData(UUID, Collection<Integer>, Collection<UUID>, Collection<UUID>)`; `SupportiveData.categoryNames` is `Map<Integer,String>`; `Complaint*.categoryId` is `int` | `identity/api/ComplaintMetadataQuery.java`, `inventory/api/event/Complaint*.java` | D-069 |
| New `ConnectionContact`; `ConnectionQuery.contactDetails(UUID, Collection<String>)` | `customers/api/ConnectionContact.java`, `ConnectionQuery.java` | D-065 |

No change: `ApprovedLine` (D-057), `PostedEntry.empty()` (D-062), `ReverseCommand` (D-055), `ConnectionLifecycleApi` (D-070), `PartyAccountChanged` (D-068), `OrgResolver` (D-066).

## 2. Request table

| Spec | Request | Decision | Resolution |
|---|---|---|---|
| 01 | 1 register `restrict_app`, `app_restriction`, extended `grant_app` | D-059 | Registered in `06-contracts.md` s6.3 (done); 01 only cites it |
| 01 | 2 check-schema reads `rls-exceptions.txt`; exempt `migration` | D-060 | Rules 3-4 rewritten in 06 s6.5 (done); script implemented by PI-02 |
| 01 | 3 owner of `GET /cash-accounts` with `withBalance` | D-051 | Billing owns the collection GET (both variants); identity maps all other verbs |
| 01 | 4 complaint category UUID vs integer | D-069 | Integer ids; UUID/`legacy_id` withdrawn; contract changed |
| 01 | 5 ownership of `ModuleFlywayRunner`, `check-schema.sh`, `01-roles.sql` | D-060 | Confirmed: spec 01 PI-02; 07 references only |
| 01 | 6 no change | - | Acknowledged |
| 02 | R-02-1 rule 3 scope | D-060 | Whole-module scan; RLS in `V4__ledger_rls.sql` stays |
| 02 | R-02-2 `forbid_change()` signature | D-059 | No args, any schema, SQLSTATE 42501 |
| 02 | R-02-3 LedgerDirectory fake | D-061 | Ledger ships `FakeLedgerDirectory`; billing none |
| 02 | R-02-4 fakes list | D-061 | List in 06 s10 |
| 02 | R-02-5 `entryId` 0 | D-062 | Confirmed |
| 02 | R-02-6 income map owner | D-058 | Billing |
| 02 | R-02-7 `ApprovedLine` period | D-057 | Not needed (v1 evidence); unchanged |
| 03 | R-1 FUND_VOUCHER, MI_BAL, CREDIT_INVOICE codes | D-049 | `ReferenceType` members; ledger sequences; types removed from customers V1 check |
| 03 | R-2 07 mapping `billTaskId` | D-063 | v1 `bill_task.id` is uuid = `bill_run.id`; direct copy; wrong "via task_id" text corrected |
| 03 | R-3 `bill_run_id` | D-063 | Confirmed (column holds `runId`) |
| 03 | R-4 `PartyAccountChanged.accountName` | D-068 | Confirmed; `rename` updates `account.name` only |
| 03 | R-5 reconnect fees | D-070 | Confirmed, no contract change |
| 03 (note) | 202 `{taskId}` for loans/funds/recoveries | D-064 | Confirmed (v1 producers) |
| 04 | R-1 ReferenceType members | D-049 | Added |
| 04 | R-2 fund category lookup | D-050 | `PartyQuery.fundCategory` |
| 04 | R-3 cash list + path | D-051 | `CashAccountQuery.list`; billing owns collection GET |
| 04 | R-4 `GrnLine` | D-052 | `productCode`, `totalCost` added |
| 04 | R-5 unbounded lists | D-053 | DEV-A09, A10, A11 registered |
| 04 | R-6 batch outstanding | D-054 | `outstandingLegacyCompatBatch` |
| 04 | R-7 reading reversal; A-BIL-07 | D-055, D-056 | explicit reversing lines via `PostingLine.asReversal()`; per-line `is_connection` |
| 05 | R-1 category id type | D-069 | `int` in contract |
| 05 | R-2 `runAsPlatform` allow-list, org enumeration | D-066 | Allow-list extended; jobs self-enumerate under platform scope |
| 05 | R-3 `rls-exceptions.txt` entries | D-060 | Already added by the lead; no further action |
| 05 | R-4 `E2E-NOTIF` prefix | D-071 | Confirmed |
| 05 | R-5 contact number | D-065 | `ConnectionContact` + `contactDetails` |
| echoed | ApprovedLine period fields; PostedEntry.empty; Fake* classes; income map; platform.forbid_change; ModuleFlywayRunner/check-schema ownership; runAsPlatform allow-list; ReverseCommand period/remark | D-057, D-062, D-061, D-058, D-059, D-060, D-066, D-055 | see above |
| echoed | `GET /cash-accounts` withBalance owner; CashAccountQuery list; GrnLine product code; agent report arrays; outstanding batch; ReferenceType members; fund-category lookup | D-051, D-051, D-052, D-053, D-054, D-049, D-050 | see above |

Found by the architect while resolving (not requested):
- F-1 `schema/billing/V1` comment "v1 BillTask id" and spec 03 A-CUS-08 are wrong (D-063).
- F-2 `schema/inventory/V1` names the run column `bill_task_id` while customers/billing use `bill_run_id`: rename (D-063).
- F-3 04 s8A line 416 maps the billing facade with `params = "withBalance=true"` on the same path; two controllers on one GET are fragile: replaced by D-051 (billing owns the whole collection GET).
- F-4 `journal_line` has no `is_connection` column although the flag is per line in v1 (D-056).
- F-5 01 line 122/271/944 state `identity.complaint_category.id uuid`; 05 claims 01's DDL is integer: both were wrong about each other; D-069 makes it integer.

## 3. Follow-up edits for the patchers

### 3.1 Spec 01 + schema/platform, schema/identity
1. `01` s5.9 (cash-accounts table, l.643): delete the row `GET /v1/orgs/{orgId}/cash-accounts`; add note "the collection GET is served by billing (04 s8A, D-051); identity serves `POST`, `GET /{id}`, `PATCH /{id}`, `DELETE /{id}`". l.632 sentence about the listing with balance: replace with the same text. Delete A-IDN-08 (l.1176) and request 3.
2. `01` s1.4/l.122, l.262-271, l.626, l.944, A-IDN-05 (l.1173) and request 4: complaint category id is `integer` (v1 `complaint-category.entity.ts:6`), no `legacy_id`; `GET /v1/complaint-all` returns integer ids; I-DB-011 "3 rows with ids 1..3"; delete A-IDN-05.
3. `schema/identity/V1__identity_baseline.sql` lines 239-245 and 263: comment -> "v1 complaint_category.id is an integer (increment); kept"; `create table identity.complaint_category (id integer primary key, name text not null ...)` without `legacy_id`; keep `call platform.restrict_app('identity.complaint_category','READ_ONLY')`.
4. `schema/identity/V2__identity_seed_reference.sql` line 7: `insert into identity.complaint_category (id, name) values (1, ...), (2, ...), (3, ...)` (the same three names, ids 1..3 = old `legacy_id` values).
5. `01` s2.3 / API table (l.198): `ComplaintMetadataQuery.supportiveData(orgId, Collection<Integer> categoryIds, Collection<UUID> solutionIds, Collection<UUID> workOrderActionIds)`; `CashAccountQuery` row: add `list(orgId)`; `I-CMP-002` uses integer category ids; add test I-ACC-00x "`CashAccountQuery.list` returns accounts ordered by code".
6. `01` s4.3 item 5 and ARCH rule: replace the allow-list by the list in `06-contracts.md` s8a (adds `ModuleFlywayRunner` and the three inventory/notifications jobs).
7. `01` s6 PI-02: state ownership of `ModuleFlywayRunner`, `ModuleCatalog`, `tools/ci/check-schema.sh` (rules of 06 s6.5 incl. whole-module scan, last-migration `grant_app`, exemptions, `rls-exceptions.txt` format) and `docker/postgres/init/01-roles.sql`; add job `schema-validate` (runs the lead's `tools/validate-schema.sh`). Delete requests 1, 2, 5, 6; replace the `## Requests to architect` section by "none open; see 06-resolutions.md".
8. `01` DEV register mention: add DEV-A09..A11 (cash/expense/income lists <= 1,000 rows, DEV-A11) to the `@AllowUnbounded` list for those three GETs where applicable (cash GET is billing's).

### 3.2 Spec 02 + schema/ledger
1. `schema/ledger/V1__ledger_core.sql` `ledger.journal_line` (after `is_fixed`, l.92): add `is_connection boolean not null default false` -- D-056. `ledger.account.is_connection` (l.15) stays the first-registration flag. Operator-entry line table already has `is_connection`.
2. `02` s4.1/s5.2: `PostingLine.reverse` component and `asReversal()`: stored as `is_reverse`; no reversal marker, no `LEDGER_ALREADY_REVERSED` for lines posted with `asReversal()`; stream key unchanged (`is_reverse` not part of the key); the `check_pairs_balanced` trigger treats them as normal lines. Tests: U-POST-REVLINE (flag stored), I-POST-REVLINE-2 (balance continues the same stream). `journal_line.is_connection := line.account.connection()`; new test U-POST-CONN-FLAG (lending leg false, normal leg true, same account row).
3. `02` s4.3: `outstandingLegacyCompatBatch` (one statement, <= 2,000 codes, same ordering rule `created_at desc, id desc` per code via `distinct on`); add I-QRY-11 (batch equals N single calls) and the statement-count assertion 1.
4. `02` s4.5: list the 19 `ReferenceType` members (add FUND_VOUCHER, CREDIT_INVOICE_ID, METER_READING_AND_BALANCE_MIGRATOR with digits 3); `U-SEQ-5` formats `FNVOU-007`, `CRINV-1000` (no truncation), `MI_BAL-001`; migration copies the three counters from v1 `connection_common_id_store` (07 mapping row 30 changes). Replace "16 types" everywhere by 19.
5. `02` s4.7: `OperatorEntryApproved`/`ApprovedLine` final (D-057), note the v1 source lines `operator-ledger-entry.service.ts:79-100`; delete R-02-7.
6. `02` testFixtures: ship `FakePostingApi`, `FakeBalanceQuery`, `FakeReferenceSequenceApi`, `FakeAccountRegistryApi`, `FakeLedgerDirectory` (rename `StubLedgerDirectory`) in `com.softwater.ledger.testfixtures`; update L5 file list (l.613).
7. `02` s6 DDL notes: rule 3 whole-module scan (A-LED-11 closed); `platform.forbid_change()` contract (D-059). Replace `## Requests to architect` by "none open".

### 3.3 Spec 03 + schema/customers
1. `schema/customers/V1__customers_ids_people.sql` `common_id_store.type` check (l.38-43): remove `'CREDIT_INVOICE_ID'`, `'FUND_VOUCHER'`, `'METER_READING_AND_BALANCE_MIGRATOR'`.
2. `03` s3 id-store table (l.99-103): delete the rows FUND_VOUCHER, CREDIT_INVOICE_ID, METER_READING_AND_BALANCE_MIGRATOR; add note "these three codes are allocated by billing through `ledger.api.ReferenceSequenceApi` (D-049)".
3. `03` l.68, A-CUS-08 (l.482), CUST-mapping (l.591): `bill_run_id` holds `MarkPostedCommand.runId` = `billing.bill_run.id`; v1 `billTaskId` (uuid, `bill-task.entity.ts:13`) is copied unchanged; delete "via billing.bill_run.task_id" and "numeric task id string".
4. `03` s4 query list: add `PartyQuery.fundCategory/fundCategories` (FundCategoryView) and implement in CUST-x (fund category already owned); add `ConnectionQuery.contactDetails` and `ConnectionContact` (customer user's `mobileNumber1` via `UserApi.findAll`, one call per chunk) with test IT-CONTACT-1..2; add tasks (0.5 d each) to the Jira list.
5. `03` s7 endpoints: keep `202 {taskId}` (D-064); add the `TaskRetryHandler` registrations for FUND, LOAN, RECOVERY and the `BackgroundTaskStatusChanged` publications to CUST tasks if missing.
6. `03` requests R-1..R-5: replace by "none open"; keep assumptions A-CUS-10 as CONFIRMED (D-068). Open question about `accountName` closes.
7. `03` s5.3: reconnect fees released/posted only via `ChargePlanPosting` (D-070): add test IT-RECON-FEE-1 (markPosted with `ReconnectPosting`, unpostByBills restores `prior_status`).

### 3.4 Spec 04 + schema/billing
1. `schema/billing/V1__billing_schema.sql` l.12: comment -> `-- notification task id: TaskIds.next(), published in BillRun* events; NEW in v2 (v1 bill_task.id is a uuid and becomes bill_run.id)`.
2. `04` R-1/A-BIL-24/BILL-19..21: delete "blocked on R-1"; use `ReferenceType.FUND_VOUCHER`, `CREDIT_INVOICE_ID`, `METER_READING_AND_BALANCE_MIGRATOR` via `ReferenceSequenceApi` (no billing table); migration copies counters (07 row 30).
3. `04` P21: fund category via `PartyQuery.fundCategory(orgId, fundCategoryId)` -> `FundCategoryView(id, fundCode, name)`; delete R-2.
4. `04` s8A (l.412, l.416, BILL-26 l.862): `GET /v1/orgs/{o}/cash-accounts` collection is owned by billing for both variants (D-051): handler = `CashAccountQuery.list` (+ `accountBalance` via `BalanceQuery.balances(orgId, GENERAL, codes, Stream.NORMAL, today)` when `withBalance=true`), permission `CASH_ACCOUNT_READ`; delete the "params = withBalance=true" mapping trick and the sentence "identity/customers own the plain GET /cash-accounts"; identity owns only POST, GET /{id}, PATCH, DELETE. Keep `/agents` and `/suppliers` facades the same way: billing owns the collection GET (uses `PartyQuery.agents/suppliers(orgId, PageRequest)`), customers owns the other verbs; confirm with 03 that it does not map the collection GET (03 R-list update).
5. `04` A-BIL-27/R-4: use `GrnLine.productCode` and `GrnLine.totalCost`; delete the fallback.
6. `04` R-5: register DEV-A09/A10/A11 (cap numbers of D-053) in the endpoint rows (`POST /agent/report/receipt`: 400 `VALIDATION_ERROR` above 20,000 rows; mobile batch and migrator: 200 items); mark A-BIL-28? as ASSUMED-DEFAULT with owner front-end/ops.
7. `04` s4.3/R3, s5.2 step 3, I08: use `BalanceQuery.outstandingLegacyCompatBatch` for the whole chunk (one statement); budget I08 back to <= 30 statements; delete R-6.
8. `04` s6 reading reversal (A-BIL-13, R-7): replace `ReverseCommand` use by two explicit `PostingPair`s built from the CLOSED bill fields: Dr `FixedAccount.INCOME_CONSUMPTION` / Cr connection NORMAL and Dr `INCOME_FIXED_RENTAL` / Cr connection NORMAL, `referenceId = "REV/" + billCode`, remarks `Meter Reading Reverse / Consumption charges` and `Meter Reading Reverse / Fixed Rental` (+ ` / <remark>`), `.withPeriod(bill.operationYear, bill.operationMonth)`, `.asReversal()`, key `REVREAD:{readingId}`, `sourceType=METER_READING` (v1 `meter-reading.service.ts:145-237`). Delete the diff-decision default and R-7.
9. `04` A-BIL-07 and every `AccountRef.named(connectionId, ASSETS, ...)` for the lending leg (R9 l.190, s7A l.327): use `AccountRef.connectionLending(connectionId, displayName)`; the normal leg `AccountRef.connection(...)`; A-BIL-07 becomes CONFIRMED (ledger stores the flag per line, D-056).
10. `04` s7D: add `IncomeCategoryAccountMap` (D-058; v1 `fixed-account-type.ts` second map) and confirm for 02 R-02-6; `PartyAccountListener` rules of D-068; `AccountMasterListener` unchanged.
11. `04` s5.1: `POST /bill-runs` -> `202 {runId, taskId}` (D-064); `TaskRetryHandler` for `WATER_BILL`.
12. `04` requests R-1..R-7: replace by "none open".

### 3.5 Spec 05 + schema/inventory + schema/notifications
1. `05` 0.3 (`ComplaintMetadataQuery` row, l.56), A-INV-08 (l.811), R-1: category ids are `Integer`/`int` (D-069); inventory publishes the `Complaint*` events again (remove "publishes no Complaint* events"); `complaint.category_id` is `integer`.
2. `schema/inventory/V1__inventory_schema.sql` l.227: `category_id text not null` -> `category_id integer not null`; comment: v1 stores the integer as a string (`complaint.entity.ts:29-30`), migration casts. l.319-335: rename `bill_task_id` to `bill_run_id` (and the comment); update 05 R-INV-21, R-INV-22 notes (l.191, 194, 255, 280, 674, 891: `bill_task_id` -> `bill_run_id`).
3. `05` GrnSummary rows / `GrnSummaryApi` description: `GrnLine(stockBatchId, productId, productCode, productName, quantityOnHand, initialQty, unitCost, totalCost, expiryDate)`; the query joins the product code; add test IT-INV-GRN-SUM-2 (code and total cost present).
4. `05` complaint contact (A7 and R-5): use `ConnectionQuery.contactDetails` (one call) and delete the three-call chain; `Complaint*` events fill `customerName`, `mobileNumber1/2` from `ConnectionContact`.
5. `05` N1/N3: DeliveryDispatcher, DeliveryRetentionJob, StockReconciliationJob use `runAsPlatform` only to enumerate/claim (`select distinct org_id`, `for update skip locked`) and `runAs(orgId)` for each write (06 s8a); add ArchUnit expectation; delete R-2 and A-INV-09 text "no org list".
6. `05` request R-3 (rls-exceptions) and R-4: close ("done by lead"; `E2E-NOTIF-nn` confirmed). Replace section by "none open".
7. `05` A-INV-08 closes; INV-8 and NOT-4/E6 unblocked.

### 3.6 Spec 07
1. s3.2/s3.4 row 30: counters FUND_VOUCHER, CREDIT_INVOICE_ID, METER_READING_AND_BALANCE_MIGRATOR go to `ledger.reference_sequence` (types `FUND_VOUCHER`, `CREDIT_INVOICE_ID`, `METER_READING_AND_BALANCE_MIGRATOR`), the rest to `customers.common_id_store`.
2. s3.4 rows 23-27, 31-32: v1 `billTaskId` and `bill.taskId` are copied unchanged into `*.bill_run_id` / `billing.bill.run_id`; `bill_task.id` -> `billing.bill_run.id`; `billing.bill_run.task_id` = fresh `TaskIds.next()` per run (unique per org); delete the `valid_from` and `current_posted_installment` mapping.
3. Complaint mapping: category id integer unchanged (no mapping rule); `inventory.complaint.category_id` cast text -> integer.
4. Add `mapping` rules for `receipt_unrecognized` empty check and the cash-account `withBalance` golden case GM-S38 (response field `accountBalance`).
5. CI references: job `schema-validate` (lead's `tools/validate-schema.sh`) and the owner of `check-schema.sh` (01 PI-02).

### 3.7 `00-ARCHITECTURE.md` / `06-contracts.md` (architect, done in this pass)
- 00 s9: DEV-A09..A11 added; DEV-B01 allow-list reference to 06 s8a. 06 s6.3/6.5/8a/10 updated. Decisions D-049..D-071 added.

## 4. Coherence check (grep over specs 01-05, 07 for changed symbols)

Stale references the patchers must fix (all covered by the lists above; line numbers as of 2026-11-16):
- `GrnLine` without product code: 04 l.605, 928.
- `supportiveData` / category UUID: 01 l.122, 198, 262, 271, 626, 944, 1062, 1173, 1300; 05 l.56, 811, 897, 1008; `schema/identity/V1` l.239-245; `schema/identity/V2` l.7.
- `bill_task_id`: 03 l.68, 634; 05 l.191, 194, 255, 280, 281, 673, 674, 891; `schema/inventory/V1` l.319, 335. `via billing.bill_run.task_id`: 03 l.482, 633.
- Billing codes: 03 l.99-103 (id store rows) and `schema/customers/V1` l.38-43; 04 l.99, 349, 350, 352, 602, 819, 925-926 (blocked-on text); 07 l.637 (`meter_reading_and_balance_migrator_log` row mentions only `MI_BAL-`, fine) and 07 row 30 (types list).
- `cash-accounts` ownership: 01 l.632, 643, 1176, 1299; 04 l.412, 416, 862.
- `outstandingLegacyCompat` single calls in chunks: 04 l.49 and I08; 02 l.189, 391, 614 (add the batch method).
- `E2E-NOT-`: only in 05 l.641, 997, 1011 (explanations); nothing to change besides the closing note.
- `StubLedgerDirectory`: 02 l.212, 391, 613, 724 -> `FakeLedgerDirectory`.
- Reading reversal via reverse-by-reference: 04 s6 (A-BIL-13, R-7) -> explicit lines.
- Lending leg `AccountRef.named(...)`: 04 l.190, 327, 585 -> `AccountRef.connectionLending`.
- "16 types" of `ReferenceType`: 02 s4.5/LG-7/U-SEQ and 04 R12 -> 19.
- Nothing in 07 references `ConnectionContactQuery`, `ReverseCommand` period fields or `GrnLine`.


---

## Part F - spec 07 requests (2026-11-17)

Decisions D-072..D-076 in `00-DECISIONS.md`; `06-contracts.md` s6.5 rule 8 and `00-ARCHITECTURE.md` (repo layout, CI jobs, DoD, DEV-B14, spec index) were updated by the architect. `contracts/` unchanged (166 files, javac clean).

| Spec | Request | Decision | Resolution |
|---|---|---|---|
| 07 | R-07-1 receipt dates | D-072 | Dropped: v1 never writes `posted_at`, `rescheduled_at`, `reposted_at` on receipts (`connection-receipt.entity.ts:81-88`, no writer in `ledger-service/src`); keep in `not-migrated.csv` with a NULL-check rule |
| 07 | R-07-2 CSV mapping, job `mapping-validate` | D-073 | Rule 8 rewritten; job added |
| 07 | R-07-3 reload mode | D-074 | Registered as DEV-B14 with guards (DEFAULT-NEEDS-HUMAN) |
| 07 | R-07-4 owner of s5 / TM-15 | D-075 | `08-delivery-plan.md` owns TM-15 and shadow/cutover |

### F.1 Spec 07 + schema/mapping
1. `schema/mapping/not-migrated.csv`: for the three `connection_receipt` rows (`postedAt`, `rescheduledAt`, `repostedAt`) set the reason to `never written by v1 (connection-receipt.entity.ts:81-88; no writer in ledger-service/src); migrate verify rule R-RCPT-NULLDATES fails with anomaly RECEIPT_DATE_NOT_NULL if any row is not NULL`.
2. `07` s3.7 (`migrate verify`): add rule R-RCPT-NULLDATES: count of v1 `connection_receipt` rows with a non-null date among the three columns must be 0 (ERROR anomaly `RECEIPT_DATE_NOT_NULL`, blocks the run). Delete request R-07-1 and close A-MIG-15 (GM-S16 and E15 stay without these fields).
3. `07` D6 / s3.8: cite DEV-B14 and list the six guards of D-074 verbatim; add tests `ReloadModeGuardIT` (refused for `SHADOW`/`CUTOVER`/`ROLLED_BACK`, rolled back when verify fails, audit row written, triggers re-enabled after commit) and ArchUnit rule `noDisableTriggerOutsideMigrate`.
4. `07` D-039 job list: `contracts-javac`, `schema-check`, `schema-validate`, `mapping-validate`, `brief-lint`.
5. `07` s5 header: state "owned by 08-delivery-plan.md (D-075); this section is the contract 08 must satisfy; TM-15 belongs to 08". Replace the four requests by "none open".

### F.2 Specs 01, 02, 03, 05 (mapping task retargeting)
1. `01` PI-17, `02` LG-12, `03` CUST-15, `05` INV-9 and C5: replace `tools/migrate/mapping/<module>.yml`, `gen-mapping` and `MappingCoversSchemaTest` by "rows for this module's tables in `schema/mapping/v1-to-v2.csv`, `not-migrated.csv`, `generated-columns.csv`; acceptance: `tools/validate-mapping.sh` passes and `MappingCoversSchemaIT` is green (job `mapping-validate`)".
2. `04` billing: add the same acceptance line to the migration task (receipt dates dropped, D-072) and note in R6/P1 that `created_at` is the receipt posting time.

### F.3 Spec 04 + schema/billing
No SQL change: `schema/billing/V1__billing_schema.sql` stays without `posted_at`, `rescheduled_at`, `reposted_at` on `connection_receipt` (D-072).

### F.4 Stale references to fix
`06-reconciliation-patches.md` P07-2/P07-3 text mentions `tools/migrate/gen-mapping` and `MappingCoversSchemaTest` (superseded; leave as history, `06-resolutions.md` Part F is authoritative). Specs 01-05 sections listed in F.2 contain the YAML names.


---

## Part G - Round-2 verification resolutions (2026-11-16)

Authority: `00-DECISIONS.md` D-077..D-094 (Part G there), `00-ARCHITECTURE.md` (s2, s5 idempotency, s8a, s9 DEV-A12 and DEV-B15..B18), `06-contracts.md` (s4.10, s6.5 rule 4, s9 spikes, s10 fakes, s11 A-EXT-nn), `contracts/` (169 files, `bash contracts/compile.sh` prints `javac OK (169 files)`, also clean with `-Werror`), `specs/task-dag.csv` and `specs/fakes.csv` (generated by `node specs/task-dag.js`). The patchers edit specs 01-05, 07, `schema/` and `tools/`; the architect did not. Line numbers below are as of 2026-11-16 before any patch; a patcher locates by the quoted text when lines moved. "Old -> new" means: replace the old text by the new text; where only a location is given, add the new text there.

### G.0 Findings and where they are resolved

| Finding | Decision | Deliverable |
|---|---|---|
| R2A-001 | D-078 | 06 s4.10; contracts (5 additions); DEV-A12, DEV-B16, DEV-B18; BILL-31; edits G.7 (03, 04) |
| R2A-002, R2B-017 | F.1 items 1-5 of Part F (D-072..D-075) | edits G.7 (07) |
| R2A-003 | D-073 | BILL-30; edits G.7 (04) |
| R2A-004 | D-077 | 06 s6.5 rule 4; 00 s6 |
| R2A-005 | D-093 | edit G.7 (03) |
| R2A-006, R2A-007 | D-084 | 00 s9; edits G.7 (03, 04, 02, 05, 07) |
| R2A-008, R2B-014 | D-091 | edits G.7 (03, 02) |
| R2A-009, R2A-010, R2A-011 | D-085 | 06 header, 00 s9; edits G.7 (01, 02, 05, 07) |
| R2A-012 | D-085 | `contracts/.../BalanceQuery.java` (2,000) |
| R2A-013, R2B-001, R2B-010, R2B-015 | D-079 | 06 s10; TF-1, TF-2, CUST-2, TF-4; `specs/fakes.csv` |
| R2A-014 | D-082 | 00 s5; `Idempotent` javadoc; edits G.7 |
| R2A-015, R2B-002 | not an architect edit | `08-delivery-plan.md` and `jira/` are written by the lead from `specs/task-dag.csv`; D-038/D-046 unchanged |
| R2B-003 | D-091 | `specs/task-dag.csv` |
| R2B-004 | D-080 | 06 s9; cards G.2 |
| R2B-005 | D-081 | 00 s2; edits G.7 (01, 02, 04) |
| R2B-006 | D-091 | splits BILL-27A/B, TM-06A/B, TM-11A/B in the CSV; brief authoring remains a lead task |
| R2B-007, R2B-011, R2B-012, R2B-013 | D-087..D-090 | edits G.7 (04, 03) |
| R2B-008 | D-092 | 06 s11 A-EXT-01..06; edits G.7 (07 and the dependent cards) |
| R2B-009 | D-083 | 00 s8a; rewrites G.3 |
| R2B-016 | this part | edits G.7 (03, 05, 01) |
| R2B-018 | D-086 | G.5 text for `09` |
| R2B-019 | this part | edit G.7 (04) A-BIL-03 |

### G.1 Contract changes made in this part (all in `contracts/`, javac clean)

| Change | File | Decision |
|---|---|---|
| `BalanceQuery.latestBalances`: bound 5,000 -> 2,000 keys | `ledger/api/BalanceQuery.java` | D-085 (R2A-012) |
| `BalanceQuery.balancesIncludingLegacy(UUID, Set<String>, LocalDate)` + record `BalanceWithLegacy(Money balance, boolean legacy)` | `ledger/api/BalanceQuery.java` | D-078 |
| `ConnectionQuery.pageReport(UUID, ConnectionReportFilter, String cursor, int limit)` -> `KeysetPage<ConnectionReportRow>`; `documentCounts(UUID, String)` -> `ConnectionDocCounts` | `customers/api/ConnectionQuery.java` + 3 new records | D-078 |
| `ReadingQuery.latestValuesAsOf(UUID, Collection<String>, Instant)` | `customers/api/ReadingQuery.java` | D-078 |
| `InvoiceBillingApi.invoiceCount(UUID, String)` | `inventory/api/InvoiceBillingApi.java` | D-078 |
| `Idempotent` javadoc states the D-082 rule | `platform/api/idempotency/Idempotent.java` | D-082 |

### G.2 Fakes, spikes, and the new cards

#### G.2.1 Fake assignment (machine copy `specs/fakes.csv`, 42 fakes)

| Fake | Interface | Owner task | Spec that adds the card text |
|---|---|---|---|
| `FakeEventPublisher`, `FakeTenantContext`, `MutableBusinessClock`, `FakeFileStorage`, `FakeSecretCipher`, `FakeAuditLog`, `FakePrincipalLoader`, `FakeOrgResolver`, `FakePrincipalEnricher`, `FakeTaskRetryHandler`, `FakeExternalEventSink` | platform contracts | TF-1 | 01 |
| `FakeOrgQuery`, `FakeUserApi`, `FakeRoleQuery`, `FakeGeographyQuery`, `FakeBillPrintQuery`, `FakeCashAccountQuery`, `FakeExpenseCategoryQuery`, `FakeIncomeAccountQuery`, `FakeComplaintMetadataQuery`, `FakeGeographyReferenceGuard` | identity contracts | TF-1 | 01 |
| `FakePostingApi`, `FakeBalanceQuery`, `FakeStatementQuery`, `FakePeriodApi`, `FakeReferenceSequenceApi`, `FakeAccountRegistryApi`, `FakeChartOfAccountQuery`, `FakeProfitAndLossQuery`, `FakeLedgerDirectory` | ledger contracts and SPI | TF-2 | 02 |
| `FakeConnectionQuery`, `FakeTariffQuery`, `FakeReadingQuery`, `FakeChargePlanQuery`, `FakeChargePlanPosting`, `FakePartyQuery`, `FakeMeterReadingApi`, `FakeConnectionLifecycleApi`, `FakeConnectionSelectionApi`, `FakeComplaintMeterApi` | customers contracts | CUST-2 (3 d, prerequisites TF-1, T0-SPIKE-A) | 03 |
| `FakeInvoiceBillingApi`, `FakeGrnSummaryApi` | inventory contracts | TF-4 | 05 |
| `FakeIdentityProvider` (port `IdentityProviderPort`), `FakeSmsSender`, `FakeEmailSender` (ports `SmsSender`, `EmailSender`) | module-internal ports, not contracts | PI-12 and NOT-3 respectively (stay inside their module; no cross-module consumer) | 01, 05 |

Fakes that existed in cards and move: `FakeFileStorage` (PI-18 -> TF-1), `FakeSecretCipher` (PI-19 -> TF-1), `FakePostingApi` (LG-3), `FakeBalanceQuery` (LG-5), `FakeReferenceSequenceApi` (LG-7), `FakeAccountRegistryApi` (LG-2), `FakeLedgerDirectory` (LG-5) -> TF-2; `FakeInvoiceBillingApi` (INV-7) -> TF-4. The real-implementation task keeps the fake in sync (same pull request when a contract changes, `FakeConformanceTest`).

Cards that consume fakes list the owner in `Prerequisites` (rule P2): every BILL-07..BILL-26 lists TF-1, TF-2, CUST-2 (BILL-08, BILL-10, BILL-24, BILL-25 also TF-4); INV-2..INV-9, NOT-1..NOT-6, LG-2..LG-14, CUST-3..CUST-19 list TF-1; INV-4, INV-5, INV-6 list TF-2 and CUST-2; LG-2 lists TF-2; TM-01 lists TF-1. The exact lists are the `prerequisites` column of `specs/task-dag.csv`.

#### G.2.2 Spike cards (replace the `T0-SPIKE` card of 01 section 6; 01 section 11 table gets five rows)

Common to the five cards: Create/append only `docs/boot4-spike.md` rows of your criteria; create the named test classes; pin versions in `gradle/libs.versions.toml` with the pin date; a criterion that fails is not "fixed" in the spike: the doc row names the replacement and the spec sections to change, and the task is `WAIVED` only through a new decision id. Mechanical gate of each card: `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=<letter>` exits 0 (reads `docs/boot4-spike.md`: every row of the spike's criteria is `PASS` or `WAIVED D-nnn` with the id present in `00-DECISIONS.md`, and every named test class exists).

- **T0-SPIKE-A - Build, Boot 4, Jackson 3, Security 7, OpenAPI, test stack (1.5 d).** Prerequisites: none (`bash contracts/compile.sh` exits 0). Create: the Gradle skeleton (`settings.gradle.kts`, `app`, project `:contracts`), 7 module stubs `MAIN/<m>/package-info.java`, `Boot4SpikeReportTest`, `SchemaRulesSpikeTest` (rules 1-6 of 06 s6.5), `JacksonMoneySpikeTest`, `SecuritySpikeIT`, `OpenApiSpikeIT`, `MockBeanReplacementSpikeTest`, `RestAssuredSpikeIT`, `WireMockSpikeIT`, `JqwikSpikeTest`, `ArchUnitSpikeTest`, WireMock JWKS fixture, `docs/boot4-spike.md`. Criteria: S0-1, S0-2, S0-6, S0-11, S0-12, S0-13 (06 s9). Acceptance: the gate command with `-Dspike=A`; `./gradlew build` exits 0; `bash contracts/compile.sh` exits 0. Out of scope: any business endpoint. Spec: 01 s4.1, s4.4, s4.7, s4.12; 06 s9.
- **T0-SPIKE-B - Modulith and events (1 d).** Prerequisites: T0-SPIKE-A. Create: `app/src/test/resources/allowed-edges.csv` (copy of 00 s4), `ModularityTests`, `ModularityNegativeTest`, `AllowedEdgesTest`, `ModulithEventsSpikeIT`, `@NamedInterface` `package-info.java` files for the `platform.api.*` packages and `<m>.api`, `<m>.api.event`. Criteria: S0-4, S0-5, S0-8. Acceptance: gate with `-Dspike=B`; `./gradlew test --tests '*ModularityTests' --tests '*AllowedEdgesTest'` exits 0 and `ModularityNegativeTest` passes (it asserts that `verify()` throws). Out of scope: module code. Spec: 01 s2.1, s4.8; 05 I1.
- **T0-SPIKE-C - Batch, retry, Testcontainers (1.5 d).** Prerequisites: T0-SPIKE-A. Create: `BatchTenantSpikeIT`, `BatchControlSpikeIT`, `RetrySpikeTest`, `TestcontainersSpikeIT`, `FIX/testsupport/PostgresTestContainer.java` (singleton container initialised with `docker/postgres/init/01-roles.sql`; this replaces the 1.x snippet of 07 s1.5). Criteria: S0-9, S0-10, S0-14, S0-15. Acceptance: gate with `-Dspike=C`. Out of scope: the bill-run job (BILL-08). Spec: 04 s5.2, s5.3; 02 s5.1; 07 s1.4, s1.5.
- **T0-SPIKE-D - Hibernate, JDBC, Flyway, ddl validate (1.5 d).** Prerequisites: T0-SPIKE-A. Create: `FlywaySpikeIT`, `TenantRunAsSpikeIT` (prototype `TenantAwareDataSource` and the transaction wrapper in `MAIN/platform/internal/tenant/`; PI-04 hardens them), `HibernateConverterSpikeIT`, `JdbcClientSpikeIT`, `JpaPropertiesSpikeIT`, sample entities under `IT/spike/`. Criteria: S0-3, S0-7, S0-16, S0-17, S0-18. Acceptance: gate with `-Dspike=D`. Out of scope: platform tables beyond `schema/platform/V1..V4`. Spec: 01 s3.0, s3.3, s4.3, s4.7; 02 s5.1; 06 s8.
- **T0-SPIKE-E - Observability, datasource-proxy, build plugins (1 d).** Prerequisites: T0-SPIKE-A. Create: `ObservabilitySpikeIT`, `QueryCountSpikeIT`, `FIX/testsupport/QueryCountAssert.java`, pitest and test-retry wiring in `app/testing-layers.gradle.kts` (07 TM-01 extends it). Criteria: S0-19, S0-20, S0-21. Acceptance: gate with `-Dspike=E`; `./gradlew pitest` exits 0 on the sample class. Out of scope: SLOs (07). Spec: 01 s4.11; 03 s9.5; 04 I08; 07 s1.3.

Spike gating of existing tasks (also in the CSV): PI-01 and every pure-Java task wait for A; PI-02, PI-04, PI-09, LG-3, LG-5, LG-7, BILL-08 wait for D; PI-06 and TM-02 for B; PI-08, CUST-16, BILL-27A for E; TM-01 for C and E; LG-6, LG-8, BILL-08, BILL-09, BILL-10 for C.

#### G.2.3 New and changed fake-owner cards

- **TF-1 - Platform and identity contract fakes (3.5 d)** (spec 01). Prerequisites: PI-01, T0-SPIKE-A. Create under `app/src/testFixtures/java/com/softwater/platform/testfixtures/`: `FakeEventPublisher` (lists `published()` and `local()` events, optional failure injection for SYNC rollback tests), `FakeTenantContext`, `MutableBusinessClock`, `FakeFileStorage`, `FakeSecretCipher`, `FakeAuditLog`, `FakePrincipalLoader`, `FakeOrgResolver`, `FakePrincipalEnricher`, `FakeTaskRetryHandler`, `FakeExternalEventSink`, `TestPrincipals`, `FakeConformanceTest`; under `.../identity/testfixtures/`: `FakeOrgQuery`, `FakeUserApi`, `FakeRoleQuery`, `FakeGeographyQuery`, `FakeBillPrintQuery`, `FakeCashAccountQuery`, `FakeExpenseCategoryQuery`, `FakeIncomeAccountQuery`, `FakeComplaintMetadataQuery`, `FakeGeographyReferenceGuard`. Behaviour: each fake implements every method of its contract (in-memory; scripted returns; records calls); `MutableBusinessClock` has `set(Instant)`, `advance(Duration)`, `asClock()`, zone `Asia/Colombo`. Acceptance: `./gradlew test --tests '*FakeConformanceTest'` exits 0 (every `Fake*` class in the source set implements all abstract methods of its interface, lives in package `com.softwater.<m>.testfixtures` of the defining module, and appears in `specs/fakes.csv`; the test fails for a missing or unlisted fake); `./gradlew test --tests '*MutableBusinessClockTest'` exits 0 (U-CLOCK-001 of 01 s9: 2026-12-31T20:00Z is 2027-01-01 in Asia/Colombo). Tests: `FakeConformanceTest`, `MutableBusinessClockTest`, `FakeEventPublisherTest`, `FakeUserApiTest`. Out of scope: ledger, customers, inventory fakes (TF-2, CUST-2, TF-4). Spec: 06 s10.
- **TF-2 - Ledger contract fakes (3 d)** (spec 02, section 12 card). Prerequisites: TF-1. Create under `.../ledger/testfixtures/`: the nine fakes of G.2.1. Behaviour: `FakePostingApi` assigns increasing entry ids, honours `idempotencyKey` (same key and payload -> same `PostedEntry`; same key, other payload -> `LEDGER_IDEMPOTENCY_CONFLICT`), records `PostingCommand`s in order, supports `post`, `postBatch`, `reverse`, `reverseBatch` and exposes `commands()`; `FakeBalanceQuery` serves scripted balances for all methods including `balancesIncludingLegacy` and `outstandingLegacyCompatBatch`; `FakeLedgerDirectory` is scripted. Acceptance: `FakeConformanceTest` exits 0 for the ledger package; `./gradlew test --tests '*FakePostingApiTest'` exits 0 (idempotent replay, conflict, batch order). Out of scope: real posting (LG-3). Spec: 06 s10; 02 s4.
- **CUST-2 - Customers contract fakes (3 d)** (spec 03; was "Test fakes 1 d"). Prerequisites: TF-1, T0-SPIKE-A. Files: `app/src/testFixtures/java/com/softwater/customers/testfixtures/` (was `.../customers/fakes/`): the ten fakes of G.2.1 including `FakeConnectionQuery.pageReport|documentCounts` and `FakeReadingQuery.latestValuesAsOf`. Acceptance: `FakeConformanceTest` exits 0; `./gradlew test --tests '*CustomersFakesTest'` exits 0 (scripted returns, recorded `MarkPostedCommand` and `unpostByBills` calls). Spec: 06 s10.
- **TF-4 - Inventory contract fakes (1 d)** (spec 05). Prerequisites: TF-1. Files `.../inventory/testfixtures/{FakeInvoiceBillingApi,FakeGrnSummaryApi}.java`. Acceptance: `FakeConformanceTest` exits 0; `./gradlew test --tests '*InventoryFakesTest'` exits 0. Spec: 06 s10.

### G.3 Acceptance rewrites and human gates (D-083)

#### G.3.1 Human gates (the only non-command acceptance items)

A gate is satisfied when `docs/signoff/HG-n.md` exists on `main` containing: the gate id, the approver role, a line `Approved: <role> <ISO date>` and the artefact references listed below. `test -f docs/signoff/HG-n.md` is the mechanical check; a task whose only open item is a gate is "machine-done" and dependents start (the gate does not block the DAG), but the release candidate checklist lists all gates.

| Gate | Task | What the approver confirms | Approver role |
|---|---|---|---|
| HG-1 | LG-14 | the first stored perf baseline `specs/perf-baseline-ledger.json` (committed in its own commit) is representative of the CI runner | tech lead |
| HG-2 | PI-16 | every finding of `99-verification-report*.md` that names spec 01 is closed by a commit or deferred by a decision id (the report lists the ids) | tech lead |
| HG-3 | BILL-29 | the STOP-AND-ASK rows of 04 `## Assumptions and unknowns` are each answered or deferred with owner and date; baseline `specs/perf-baseline-billing.json` | tech lead and finance lead |
| HG-4 | TM-05 | finance sign-off of scenarios GM-S03, GM-S04, GM-S05, GM-S12, GM-S18, GM-S31, GM-S36 (seven ids, one line each: `<scenario> Approved: finance <ISO date>`) | finance lead |
| HG-5 | TM-13 | every entry added to `security/accepted-risks.yml` in the release | tech lead |
| HG-6 | TM-14 | the restore drill was executed in the staging environment of EXT-5 and RTO/RPO are in `docs/restore-drill-<date>.md` | ops lead |
| HG-7 | TM-15 (08) | go/no-go checklist of 07 s5.4 | product owner and tech lead |

#### G.3.2 Exact rewrites

- **LG-14 (02).** Old: `Acceptance: PF targets met or baseline file records the measured value; E2E-LEDG-01..08 green; gauges 0.` New: `Acceptance: (1) bash tools/ci/check-perf-baseline.sh ledger exits 0: for each of PF-1..PF-6 the p95 measured by LedgerPerfIT is at most the target of the PF table in 02 s9.4 AND at most 120 % of the value in specs/perf-baseline-ledger.json (script exit 3 when the file is absent: the first accepted run is committed alone as commit "perf-baseline-ledger", gate HG-1); (2) ./gradlew e2eTest --tests '*LedgerE2E' exits 0 (E2E-LEDG-01..08); (3) ./gradlew integrationTest --tests '*BalanceDriftJobIT' exits 0 and the test asserts gauge ledger_balance_drift_rows = 0 after a seeded run; (4) test -f docs/signoff/HG-1.md.` Prerequisites add PI-07, TM-01 (owner of `check-perf-baseline.sh`).
- **PI-16 (01).** Old: `... performance targets P-001..P-008 met on the CI runner; ... no open finding of 99-verification-report.md for this spec.` New: `... (a) bash tools/ci/check-perf-baseline.sh identity exits 0 (P-001..P-008, p95 within the target and within 120 % of specs/perf-baseline-identity.json); (b) SpecCoverageTest exits 0: every ID of section 7 and of the task cards appears as @Tag/@DisplayName of a test method AND that method contains at least one call into org.assertj, org.junit.jupiter.api.Assertions or RestAssured then() (bytecode scan); (c) ./gradlew pitest -Pmutation.targetClasses='com.softwater.identity.internal.application.*' exits 0 with mutationThreshold 60; (d) E2E-PLAT-02 route walk (as before); (e) test -f docs/signoff/HG-2.md.`
- **BILL-29 (04).** Old: `Acceptance: §13 checklist fully ticked; nightly job fails on > 20 % regression; no PII in logs (log-scan test).` New: `Acceptance: (1) ./gradlew test integrationTest e2eTest exits 0 including BillingSpecCoverageTest (every id C01-C46, PC-P01..PC-P24, P1-P4, I01-I16, IT-*, E2E-BILL-01..16 exists and asserts); (2) ./gradlew test --tests '*ModularityTests' --tests '*AllowedEdgesTest' --tests '*ArchitectureTests' exits 0; (3) node tools/check-diff-decisions.js --spec 04 exits 0 and gm-diff reports 0 undecided diffs (when TM-09 is not merged this item is listed in HG-3 instead); (4) IdempotencyCoverageTest, EndpointPermissionMatrixIT and UnboundedListArchTest exit 0; (5) bash tools/ci/check-schema.sh exits 0 and grep -rn "ddl-auto" app/src/main/resources prints only validate or none; BillingRlsIT (I07) exits 0; (6) AuditAndMetricsIT exits 0 (asserts the meters of §12, spans on run/chunk/receipt/settlement and AuditLog actions for run start/finish/cancel, receipt post/reverse, settlement, plan postings, reading reversal); (7) bash tools/ci/check-perf-baseline.sh billing exits 0 (120 % rule) and the nightly job fails on > 20 % regression; (8) BillingLogScanTest exits 0 (no PII patterns in captured logs of E2E-BILL-01..16); (9) test -f docs/signoff/HG-3.md.` The §13 checklist stays as a reading aid; each item maps to the numbers above (items 1-2 -> 1, 3 -> 2, 4 -> 3, 5 -> 4, 6 -> 5, 7 -> 6, 8 -> 7, 9 -> `OpenApiSnapshotTest`, 10 -> HG-3).
- **TM-05 (07).** Old acceptance line -> `Acceptance: (1) node golden-master/tools/validate-scenarios.js exits 0: directories GM-S01..GM-S39 and golden-master/notifications/GM-NOT-1..5.txt exist, each scenario.yml names its allowed causes, every expected/*.json validates against its schema; (2) npm test --prefix golden-master -- scenario-schema.test.ts exits 0; (3) node golden-master/tools/check-signoff.js HG-4 exits 0 (all seven scenario ids of HG-4 appear in docs/signoff/HG-4.md with role finance and an ISO date).` Preconditions line 1: `EXT-1 and EXT-2 (06 s11 A-EXT-01, A-EXT-02) exist; until then the task is tier 2.`
- **TM-13 (07).** Old: `scanners run and are green or listed in accepted-risks.yml.` New: `(1) ./gradlew securityTest exits 0 (AuthzMatrixSecurityTest fails when an operation is missing in authz-matrix.csv); (2) trivy fs --severity HIGH,CRITICAL --exit-code 1 --ignorefile security/.trivyignore . exits 0; ./gradlew dependencyCheckAnalyze exits 0 with failBuildOnCVSS=7; the zap-baseline run with -c security/zap-ignore.tsv exits 0; (3) node security/check-accepted-risks.js exits 0: every entry of accepted-risks.yml, .trivyignore and zap-ignore.tsv has id, reason, approver role and an expiry date in the future and at most 90 days away, and the id sets of the three files are equal; (4) test -f docs/signoff/HG-5.md when accepted-risks.yml changed in the release.`
- **LG-10 (02).** Old: `Acceptance: all ids U-* and P-1..P-8 present as @Tag; SpecCoverageTest reports none missing; jacoco 90 % line / 85 % branch on ledger.internal.posting|balance.` New: `Acceptance: (1) SpecCoverageTest exits 0 (ids present as @Tag AND each tagged method contains an assertion call, bytecode scan); (2) ./gradlew jacocoTestCoverageVerification exits 0 with 90 % line / 85 % branch on ledger.internal.posting and ledger.internal.balance; (3) ./gradlew pitest -Pmutation.targetClasses='com.softwater.ledger.internal.posting.*,com.softwater.ledger.internal.balance.*' exits 0 with mutationThreshold 70; (4) ./gradlew test --tests '*LedgerInvariantsProperties' exits 0 (P-1..P-8 with tries = 1000).`
- **CUST-16 (03).** Old: `Acceptance: budgets met or decision logged; same SQL text never > 3 times.` New: `Acceptance: (1) ./gradlew integrationTest --tests 'Perf*IT' exits 0: the budgets of s9.5 are asserted as STATEMENT COUNTS through QueryCountAssert (deterministic), a missed budget fails the test (no "decision logged" path); (2) NoRepeatedSqlIT: QueryCountAssert.assertNoRepeatedSql(3) exits 0 for the five flows; (3) bash tools/ci/check-perf-baseline.sh customers-tariff exits 0 (JMH TariffCalculatorBench mean within 120 % of specs/perf-baseline-customers.json on the runner label perf; on shared runners the item is report-only and not part of acceptance). The absolute 5-microsecond figure is informational.` Prerequisites add TM-01, T0-SPIKE-E.
- **LG-9 (02) golden master versus LG-13.** Old acceptance (1): `tree for [1..5] equals the golden JSON golden-master/ledger/chart-*.json`. New: `(1) ChartMatchesV1FixedAccountsTest exits 0: the tree for [1..5] equals app/src/test/resources/ledger/chart-expected/chart-1..5.json, files committed by this task whose header comments cite the v1 sources read (libs/common/src/constants/fixed-account-type.ts and ledger-service/src/chart-of-account/*, with line numbers)`. LG-13 captures `golden-master/ledger/chart-*.json` later; `gm-diff` (TM-09, G-LED chart cases) compares them to v2 and any difference becomes a diff decision. No LG-9 -> LG-13 edge.

### G.4 Requests to the lead (tools and CI; the architect may not edit `tools/`)

1. `tools/lint-briefs.js`: (a) reject the forbidden phrases of 00 s8a and of `09` s3 in acceptance items; (b) check `depends_on` equals the `prerequisites` column of `specs/task-dag.csv` for the same id; (c) for every `Fake[A-Z]\w+` token in a brief, require the owner task of `specs/fakes.csv` in `depends_on` (rule P2/P3); (d) check `V1_REPO` guidance: a brief that cites a v1 file lists `$V1_REPO/src/<file>` under `Read first`.
2. `tools/ci/check-schema.sh`: implement rules 1-7 of 06 s6.5 with rule 4 as reworded (D-077); `tools/validate-schema.sh` needs no change.
3. New scripts and owners: `tools/ci/check-perf-baseline.sh <suite>` (TM-01), `tools/check-diff-decisions.js` registry check (rules 5-6 by TM-09; no `scripts/` wrapper, R3-004), `golden-master/tools/validate-scenarios.js` and `check-signoff.js` (TM-05), `security/check-accepted-risks.js` (TM-13), `IdempotencyCoverageTest` and `ReadOnlyPostNoWriteIT` (PI-07), `FakeConformanceTest` (TF-1), `Boot4SpikeReportTest` (T0-SPIKE-A).
4. Write `08-delivery-plan.md` and `jira/epics.yml` from `specs/task-dag.csv`: tier 1 = tasks needed for the 2026-12-31 candidate chosen by the lead from the CSV; the CSV already contains the new early tasks (T0-SPIKE-A..E, TF-1, TF-2, TF-4, CUST-2 re-estimated).

### G.5 Text for `09-task-brief-template.md` (lead applies)

In section 2, item 2 (`## Read first`), append: `The v1 repository is read-only reference material. Its location is the environment variable V1_REPO (default: the sibling folder ../softwater-backend of this repository); every v1 path cited in a spec or brief is relative to $V1_REPO/src. A brief that cites a v1 file lists it as $V1_REPO/src/<path>:<line range> under Read first. If $V1_REPO/src does not exist the implementer stops and reports it; the v1 repository is never modified.` In the standard block of section 11 add the bullet: `- v1 files are read from $V1_REPO/src only; never copy v1 code, only its behaviour.` In section 1 front matter, add the optional field `human_gates: [HG-1]` (ids of 06-resolutions Part G.3.1) and `external_inputs: [EXT-1]` (ids of D-092); `tier: 2` is mandatory when `external_inputs` is non-empty. Section 4 (sprint purposes) is replaced by the outline the lead derives from the CSV (R2B-002).

### G.6 Task graph

`node specs/task-dag.js` (from the repository root) regenerates `specs/task-dag.csv` and `specs/fakes.csv`. Result of this run (round 4, after R3-001/004/011/012: CUST-10 split into CUST-10A/10B and 12 new edges): 127 tasks, 338 ideal days (01 41.5, 02 52.5, 03 53.5, 04 66.5, 05 44.5, 07 79.5; was 317), earliest-finish critical path 46 working days with unlimited workers (T0-SPIKE-A -> PI-01 -> PI-02 -> PI-04 -> PI-05 -> PI-07 -> CUST-3 -> CUST-4 -> CUST-6 -> CUST-10A -> CUST-10B -> CUST-11 -> CUST-13 -> CUST-17 -> INV-9 -> NOT-6 -> TM-11B; verifier 2b computed 35 with declared edges and 59 with the undeclared ones). Differences from the spec task tables, which the patchers copy into their own tables:

- New tasks: T0-SPIKE-A (1.5), -B (1), -C (1.5), -D (1.5), -E (1); TF-1 (3.5, 01), TF-2 (3, 02), TF-4 (1, 05); BILL-30 billing mapping rows (1.5); BILL-31 ledger-reading facades (3).
- Re-estimated: CUST-2 1 -> 3; CUST-6 4 -> 4.5; CUST-7 4 -> 4.5; LG-5 4 -> 4.5; INV-7 2.5 -> 3; TM-01 4 -> 4.5.
- Split: BILL-27 (6) -> BILL-27A smoke (2.5: E2E-BILL-01, -03, -06 and I01-I05) and BILL-27B rest (3.5); TM-06 (9) -> TM-06A engine, CSV reader, transforms, ids, `MappingCoversSchemaIT` (5) and TM-06B anomalies, dry-run, reload guards, `MigrationSafetyIT`, `ReloadModeGuardIT` (4); TM-11 (9) -> TM-11A harness and E01-E21 (5) and TM-11B E22-E42 (4).
- Relaxed: LG-1, BILL-01, INV-1, NOT-1 need only PI-02; CUST-1 needs PI-02, PI-04.
- The 44 undeclared prerequisites of 2b section 1.4 are in the CSV; fake-motivated ones are expressed through TF-1/TF-2/CUST-2/TF-4 instead of the late implementation tasks (LG-3, LG-5, LG-7, INV-7, PI-12, PI-14, PI-20).
- BILL-27A/27B depend on real ledger, customers and inventory tasks (LG-4, LG-5, LG-7, CUST-7, CUST-11, INV-7, PI-10; 27B adds CUST-13, LG-6, INV-6, BILL-31) rather than on the full E2E suites of those modules, which verifier 2b suggested; this keeps BILL-27B off the end of the chain. DEFAULT-NEEDS-HUMAN (tech lead).

### G.7 Per-spec follow-up edits (old -> new)

Common to every spec 01-05 and 07: (a) replace every prose prerequisite (`T0`, `T0-SPIKE`, "platform skeleton", "fakes", "modules merged") by task ids and make each card's `Prerequisites` equal the `prerequisites` column of `specs/task-dag.csv`; (b) the Jira table totals and critical path are those of G.6; (c) idempotency wording is replaced by "per 00 s5 (D-082)"; (d) every v1 path stays relative to `$V1_REPO/src` (G.5); (e) behavioural deviation ids follow D-084 and each gets a `registry:` seed (`{specId, kind, decisions, rationale}`) listed in the spec's `## Deviations` section.

#### G.7.1 Spec 01 (platform and identity)

1. Header (l.11) `(T0-SPIKE, PI-01..PI-20)` -> `(T0-SPIKE-A..E, TF-1, PI-01..PI-20)`; s4.1 text (l.290) `task **T0-SPIKE**` -> `tasks **T0-SPIKE-A..E** (06 s9)`; every other `T0-SPIKE` in the file (A-GLB-03, A-PLT-01/02/04, reconciliation log) -> `T0-SPIKE-A..E`, naming the single spike letter where the row is specific (A-PLT-01 -> B, A-PLT-02 -> C, A-PLT-04 -> A/B/C).
2. s4.1 capability table (l.304): add row `| JDBC (spring-boot-starter-jdbc: JdbcClient, NamedParameterJdbcTemplate) | ledger, billing (D-081; verified by S0-17) |`; change the first row to `... Spring Data JPA ... | platform, identity, customers, inventory, notifications`.
3. s4.1/s4.11: mark property names of Micrometer/OTLP/structured logs and `spring.jpa.open-in-view`, `hibernate.jdbc.time_zone`, second-level cache (l.279) PROVISIONAL (spikes E and D); `ddl-auto=validate` claim (s3.3, PI-09) PROVISIONAL (S0-16).
4. Replace card `T0-SPIKE` (l.665-690) by the five cards of Part G.2.2; PI-01 prerequisite (l.692) `T0-SPIKE` -> `T0-SPIKE-A`.
5. New card `TF-1` (G.2.3) after PI-01; in PI-18 (l.860-863) acceptance `FakeFileStorage is published in testFixtures` -> `I-FILE-001..003 pass; FakeFileStorage (owner TF-1) passes the same cases`; in PI-19 (l.867) same for `FakeSecretCipher`; l.178-179 `(PI-18)`/`(PI-19)` -> `(TF-1)`; l.105 likewise.
6. `MutableClock` -> `MutableBusinessClock` (l.447, l.906 U-CLOCK-001, l.1078 I-FILE-003). l.447: `(system UTC in prod; MutableBusinessClock in testFixtures, owner TF-1)`.
7. Idempotency (l.16, l.466-473, l.524, l.540): delete the local applicability sentences; write `Applicability: 00 s5 (D-082): every POST/PUT/PATCH/DELETE handler except the read-only POSTs of app/src/test/resources/readonly-posts.txt and /v1/auth/login*.` PI-07 gains `IdempotencyCoverageTest` and `ReadOnlyPostNoWriteIT` (acceptance: both exit 0 under `./gradlew test integrationTest`) and creates `readonly-posts.txt` (seeded with the read-only POSTs of specs 03, 04, 05: connection search count/data, with-latest-readings, bills/by-billing-zones, bills/print, bills/print/{billId}, agent/report/receipt, connection-report x3, bill-report/utility-bill).
8. PI-02: prerequisites `PI-01, T0-SPIKE-D`; behaviour: `tools/ci/check-schema.sh` implements 06 s6.5 rules 1-7 with rule 4 as reworded (D-077). PI-04: add T0-SPIKE-D. PI-06: add T0-SPIKE-B. PI-08: add T0-SPIKE-E. PI-09: add T0-SPIKE-D. PI-03: prerequisites `PI-01` (Jackson part of spike A).
9. PI-16: acceptance per G.3.2 (HG-2). PI-17: add prerequisite TM-06A and retarget per Part F.2 item 1 if not yet applied.
10. Section 11 table (l.1199-1222): replace row `T0-SPIKE` by the five spike rows (1.5, 1, 1.5, 1.5, 1), add row `TF-1 | Platform and identity contract fakes | 3.5 | PI-01, T0-SPIKE-A | - | 06 s10`; prerequisites per CSV; total 41.5; critical path sentence replaced by "see specs/task-dag.csv".
11. s5/s9: add a "Test id" column to the endpoint rows of s5 that lack one (R2B-016): use `IT-API-IDEN-nn` (one per row, class `IdentityApiIT`).
12. Delete `## Requests to architect` content (replace by `none open; see 06-resolutions.md`). Close A-GLB-03 only when all five spikes are green.

#### G.7.2 Spec 02 (ledger)

1. s5.1 (l.233): `NamedParameterJdbcTemplate / jOOQ batch` -> `JdbcClient / NamedParameterJdbcTemplate with SQL text blocks and batchUpdate (D-081); no jOOQ, no code generation`. L3 (l.389): `repositories (jOOQ or JDBC)` -> `JdbcClient repositories`; delete `FakePostingApi` from L3 and LG-3 files; L5 (l.391, l.613) delete `FakeLedgerDirectory wiring` and the testFixtures list (moved to TF-2); LG-2 files (l.586): delete `FakeAccountRegistryApi in testFixtures`; l.212: `hand-written FakeLedgerDirectory` -> `FakeLedgerDirectory (TF-2)`.
2. `latestBalances (<= 5,000 keys ...)` (l.121, l.189, l.614) -> `<= 2,000 keys`. LG-5 (4.5 d): add `balancesIncludingLegacy` (v1 `ledger-service/src/ledger/ledger.service.ts:128-188` with isLending=false, isOld=null: balance of the newest line of the code, legacy flag of the newest line, `before` = end of asOf) and tests `I-QRY-12` (legacy flag from the newest line), `I-QRY-13` (asOf excludes later lines), `FakeBalanceQuery` updated in TF-2.
3. New card `TF-2` (G.2.3) in s12 before LG-1; LG-2 prerequisites add TF-2.
4. Prerequisites per CSV: LG-1 `PI-02` (l.576 `T0, PI-01..PI-06` -> `PI-02`); LG-3 add T0-SPIKE-D, TF-1; LG-4 add PI-07, TF-1; LG-5 add T0-SPIKE-D; LG-6 add PI-07, PI-10, T0-SPIKE-C (retry API of S0-10); LG-7 add T0-SPIKE-D; LG-8 add PI-07, T0-SPIKE-C; LG-9 add PI-07; LG-12 `tools/migrate skeleton from spec 07 (X-tasks)` (l.668) -> `TM-06A`; LG-13 add TM-03, TM-04; LG-14 add PI-07, TM-01.
5. LG-9 acceptance (1) per G.3.2 (fixtures `chart-expected`); LG-10 and LG-14 acceptance per G.3.2; LG-14 prerequisite list stays LG-6, LG-9, LG-11.
6. Critical path sentence (l.573, s12 header): `LG-1 -> LG-2 -> LG-3 -> LG-5 -> LG-6 -> LG-11 -> LG-14 = 25 d` (LG-11 was omitted); total 49 -> 52.5 (TF-2 3, LG-5 +0.5).
7. Idempotency wording -> 00 s5. Deviations `D-L2..D-L15`: add registry seeds (D-084).
8. LG-6: error `ALREADY_APPROVED` remains ledger's; note that customers also raises it (06 s7 row 30).

#### G.7.3 Spec 03 (customers)

1. l.279 `Role.CUSTOMER` -> `Role.USER` and `roleId = null, sendInvite = false` (D-093); add assumption `A-CUS-13 | customers receive no login role | Role.USER, no user_role | ASSUMED-DEFAULT | product`.
2. s1.2 table row (l.26-27) and s7: l.27 `connection reports -> billing facades` -> `connection-report (3 routes), connection balances, agent-app connection view, transaction-doc-count -> billing (04 s8A, D-078, DEV-B16, DEV-B18)`. s7 row `GET /connections/{id}` (l.319): add to the note `withLendingAndNormalBalance is ignored here; GET /connections/{id}/balances is served by billing (DEV-B18)`. Delete the row `GET /connections/{id}/doc-counts` (l.326) and replace by `GET /connections/{id}/transaction-doc-count | served by billing (04 s8A); this module provides ConnectionQuery.documentCounts`.
3. CUST-6 (4.5 d): add `ConnectionQuery.pageReport` (keyset (premises_number, id); filter dimensions of `ConnectionReportFilter`; `customerName` = formatMemberName; `contactNumber` = mobileNumber1 ?? mobileNumber2 ?? mobileNumber3 of the customer user; `nicNumber` = newNic ?? nic; `createdAt` = connection created_at) and `documentCounts`; tests `IT-CONN-RPT-1` (all filters), `IT-CONN-RPT-2` (empty set matches nothing, `onlyConnectionIds` empty returns no row), `IT-CONN-RPT-3` (keyset paging, 2,000 limit), `IT-DOC-CNT-1` (five counts, newConnectionsCount 0/1). CUST-7 (4.5 d): add `ReadingQuery.latestValuesAsOf` (v1 `connection-service/src/meter-reading/meter-reading.repo.ts:367-381`; reversed readings included) and test `IT-RDG-ASOF-1`.
4. Rewrite card CUST-2 per G.2.3 (path `.../customers/fakes/` l.502 -> `.../customers/testfixtures/`; prerequisites `TF-1, T0-SPIKE-A`; 3 d). CUST-4 (l.514) `use identity fake until merged` -> `FakeUserApi (TF-1)`; CUST-6 (l.528) `identity fake` -> `FakeOrgQuery (TF-1)`; CUST-12 (l.569), CUST-19 (l.582) `fake until merged` -> `FakeUserApi (TF-1)`.
5. Prerequisites per CSV: CUST-1 `PI-02, PI-04` (l.494 `T0-SPIKE; platform ModuleFlywayRunner...` -> that); CUST-3 add PI-07; CUST-13 add PI-10; CUST-15 add TM-03, TM-04, TM-06A; CUST-16 add TM-01, T0-SPIKE-E; every CUST-3..19 add TF-1.
6. s7 concession row (l.344): old `**[QUIRK]** v1 swallowed errors; v2 propagates. Re-approve -> ALREADY_APPROVED (400)` -> `**[QUIRK, D-CUST-14]** v1 swallowed every error of the approve transaction (concession.service.ts:56-58, 192-194): v2 rolls back, logs ERROR, counts concession_approve_swallowed_total and answers 200 with an empty body while softwater.customers.concession.approve-swallows-errors=true. **[D-CUST-13]** current status APPROVED -> 400 ALREADY_APPROVED for approve and reject (v1 had no check); REJECTED/PENDING may be approved.` E2E-CUST-05 (l.404): keep re-approve -> 400; add `forced posting failure -> 200 empty body, status unchanged; flag false -> 5xx`.
7. `## Deviations` (l.457-467): replace the table by `DEV-B15 (was DEV-1), DEV-B16 (was DEV-2), DEV-B04 (was DEV-3), DEV-B06 (was DEV-5), DEV-B17 (was DEV-6)` with a one-line pointer to 00 s9. Behavioural ids: D-CUST-01..08, D-CUST-10..12, `D-CUST-09` listed as withdrawn (R2A-007 gap), add D-CUST-13, D-CUST-14; registry seeds.
8. Critical path (l.612): `CUST-1 (2) -> 3 (2) -> 4 (3) -> 6 (4.5) -> 10 (6) -> 11 (3) -> 13 (3) -> 17 (3) = 26.5 working days`; total 50.5 -> 53.5.
9. R2B-016: add a column `Test id` to every row of s7 (`IT-API-CUST-nn`, class `CustomersApiIT`, one display name per row), including `PATCH /connections/{id}/mobile-number`, beneficiary, serving-log and committee CRUD; add `E2E-CUST-14` (`DELETE /connections/{id}` -> 501 `NOT_IMPLEMENTED`); E2E-CUST-13 stays the OBSERVER case; `E2E-CUST-08` depends on `X-Query-Count`: add `QueryCountHeaderFilter` (profile `e2e`, uses `QueryCountAssert` of spike E) to CUST-17 files.
10. CUST-15 and CUST-16 acceptance per Part F.2 and G.3.2; CUST-15 contains forbidden wording `etc.`: replace by the explicit list. Idempotency wording (l.308, l.324) -> 00 s5; the read-only POSTs are listed in `readonly-posts.txt`.
11. A-CUS-02 stays STOP-AND-ASK for CUST-12 (tier 2 until answered). Delete `Requests to architect` content.

#### G.7.4 Spec 04 (billing)

1. s8A: add after the `/suppliers` row seven rows exactly as the D-078 table (methods, paths, permissions, contracts, caps) and extend "Path ownership": `billing also owns GET /connections/{id}/balances, GET /connections/agent/{id}, GET /connections/{id}/transaction-doc-count and POST /connection-report/*, POST /bill-report/utility-bill (D-078)`; add DEV-A12 to the list of relied-on deviations in `## Deviations`. All seven are read-only; the five POST/GET rows need no `@Idempotent`; the POST rows are added to `readonly-posts.txt`.
2. New card `BILL-31 Ledger-reading facades (3 d)`: prerequisites per CSV (`BILL-01, TF-1, TF-2, CUST-2, TF-4, PI-07`); files `billing/report/{ConnectionReportController,ConnectionReportService,BillReportService,ConnectionBalanceController,AgentConnectionController,DocCountController}.java`; acceptance: `./gradlew test integrationTest --tests '*ConnectionReport*' --tests '*BillReport*' --tests '*DocCount*'` exits 0 with tests `IT-REP-1` (directory with red-bill filter: empty id list -> `[]`), `IT-REP-2` (balance sort/filter drops connections without ledger lines), `IT-REP-3` (connection-balance sorts descending, missing = 0, `isOld`), `IT-REP-4` (lending drops zero balances), `IT-REP-5` (utility-bill filters and paging), `IT-REP-6` (21,000 connections -> 400 `VALIDATION_ERROR`), `IT-REP-7` (`/balances`, `/agent/{id}` runningBalance omitted when no line, `/transaction-doc-count` seven counts, 404s), plus `IT-SEC-BILL-nn` rows.
3. New card `BILL-30 Billing mapping rows (1.5 d)`: prerequisites `PI-02, BILL-01`; rows for billing tables in `schema/mapping/v1-to-v2.csv`, `not-migrated.csv`, `generated-columns.csv` (293 rows exist; the task verifies them column by column against v1 entities); acceptance `bash tools/validate-mapping.sh` prints `MAPPING VALIDATION: PASS` (exit 0); note in R6/P1: `created_at is the receipt posting time; postedAt/rescheduledAt/repostedAt are dropped (D-072)`.
4. P4 row (l.299): old `already reversed => 400 REVERSED_ALREADY.` -> `already reversed (transaction_status REVERSED) => 400 REVERSED_ALREADY [D-BIL-10, INTENTIONAL: v1 repeated the agent-commission pair and overwrote the reversal metadata, connection-receipt.service.ts:476-478, 489-547]; flag softwater.billing.receipt.allow-repeat-reversal=false.` Same for agent deposit receipts (`agent-deposit-receipt.service.ts:231-232`).
5. P12 row (l.307): append `[D-BIL-11, INTENTIONAL: v1 raised a TypeError (500) when the source account has no ledger line, cash-transfer.service.ts:49-53]`.
6. P21 row (l.349) and A-BIL-17 (l.596): delete the claim "v1 swallowed errors / reported instead"; new text `errors propagate exactly as v1 (fund-voucher.service.ts:40 returns the transaction promise without await, so its catch at :110 is unreachable for async failures); success returns an empty body`. A-BIL-17 withdrawn.
7. `## Deviations` (l.562-570): rename `D2..D9` -> `D-BIL-02..D-BIL-09`; D9 keeps only the second-settlement rule; add `D-BIL-10`, `D-BIL-11`, `D-BIL-12` (utility-bill row returns only the documented fields, v1 spread the whole entity); D7 idempotency text -> 00 s5; registry seeds.
8. A-BIL-03 (l.582, also 06 s11): `Recipes P6, P8, P9 (line level) and P11 match v1; P5, P7, P12, P13 and the P10 discount account were compared in round 2 and are exact`; STOP-AND-ASK only for P6, P8, P9, P11; BILL-14/15/16 text `Spec: ... A-BIL-03` unchanged.
9. BILL-27 (l.868) -> two cards: `BILL-27A Smoke integration and E2E (2.5 d)`: prerequisites per CSV; creates `BI/*IT` I01-I05, `E2E-BILL-01`, `-03`, `-06`, data builders; acceptance `./gradlew integrationTest e2eTest --tests '*Smoke*'` exits 0; `BILL-27B Remaining integration and E2E suites (3.5 d)`: the remaining `BI/*IT`, `EndpointPermissionMatrixIT`, `E2E-BILL` others, `SpecCoverageTest` binding; acceptance `./gradlew integrationTest e2eTest` exits 0 and `OpenApiPermissionCoverageTest` exits 0. BILL-29 prerequisites `BILL-27B, BILL-28, TM-01` and acceptance per G.3.2; BILL-28 prerequisites add TM-04, TM-05 and EXT-1 (tier 2 until it exists).
10. Fakes: l.853 `FakeProfitAndLossQuery, FakeGrnSummaryApi` -> `(owners TF-2, TF-4)`; §9 order rule (l.423-427) list of fakes -> `from TF-1, TF-2, CUST-2, TF-4`; BILL-07..BILL-26 prerequisites per CSV.
11. Data access: s5.2/s5.3/s7 repository wording -> `JdbcClient/NamedParameterJdbcTemplate with SQL text blocks (D-081)`; mark the code samples PROVISIONAL (spike C, D).
12. §13 checklist: add the pointer "mapped to the acceptance numbers of BILL-29".

#### G.7.5 Spec 05 (inventory and notifications)

1. Header sentence (l.825) `provisional samples wait for T0-SPIKE` -> `for the spike named in 06 s9`; INV-1 and NOT-1 prerequisites (l.828, l.917) `T0; platform skeleton` -> `PI-02`; INV-2 add PI-07 (idempotency is PI-07, not part of PI-01..PI-06); NOT-1 add PI-07, TF-1.
2. B3 event ids `E1..E7` (l.473-479, 481, 564, 627, 630, 969) -> `EV-1..EV-7`; 07 scenario ids `E01..E42` unchanged.
3. l.58 and l.60 and l.639: `FakeInvoiceBillingApi` etc. -> owners (`FakePostingApi` TF-2; `FakeConnectionSelectionApi`, `FakeComplaintMeterApi`, `FakePartyQuery`, `FakeConnectionQuery` CUST-2; `FakeUserApi`, `FakeExpenseCategoryQuery`, `FakeComplaintMetadataQuery`, `FakeOrgQuery` TF-1). INV-7 (l.889): delete `app/src/testFixtures/.../inventory/FakeInvoiceBillingApi.java` (moved to TF-4); INV-7 gains `InvoiceBillingApi.invoiceCount` (v1 `inventory-service/src/invoice/invoice.service.ts:67`, no status filter; test `IT-INV-INSTB-9`), 3 d. INV-4: `GrnSummaryApi` fake `FakeGrnSummaryApi` = TF-4. New card TF-4 (G.2.3).
4. Prerequisites per CSV: INV-4 add CUST-2, TF-2, TF-4... (exact: TF-1, TF-2, CUST-2); INV-5 add TF-2; INV-6 add CUST-2, TF-2; INV-8 add CUST-2, TF-1 (not CUST-19/CUST-9 implementations); INV-9 add BILL-08, BILL-12, CUST-17, PI-10 (E2E-INV-02 needs real bill runs); NOT-6 add BILL-08, BILL-11, BILL-12, PI-10. INV-9 and NOT-6 prerequisite prose "billing and customers merged or faked" -> those ids. INV-9 golden-master part: EXT-1.
5. A7/B6 (R2B-016): add column `Test id` to the endpoint tables (`IT-API-INV-nn`, class `InventoryApiIT`; `IT-API-NOT-nn`, class `NotificationsApiIT`), including `GET /grns/with-po` (R-INV-13b) and `GET /stock-batches`.
6. `FakeSmsSender` / `FakeEmailSender` (l.604): stay in NOT-3's test source (module-internal ports).
7. Idempotency wording -> 00 s5. Deviations `D-INV-01..16`, `D-NOT-01..06`: registry seeds. Totals 43 -> 44.5.

#### G.7.6 Spec 07 (testing and migration)

1. R2A-002 (Part F.1 applied fully): (a) delete `## Requests to architect` (l.1162-1167) -> `none open; see 06-resolutions.md Parts F and G`; (b) s3.7 `migrate verify`: add rule `R-RCPT-NULLDATES` (count of v1 `connection_receipt` rows with a non-null `postedAt`, `rescheduledAt` or `repostedAt` must be 0; ERROR anomaly `RECEIPT_DATE_NOT_NULL`, blocks the run) and close A-MIG-15 (l.1120); (c) D6 (l.1098): `D6` -> `D-TM-6 = DEV-B14 (D-074)`, delete the sentence "not yet registered in 00 s9 (request R-07-3)" (R2B-017) and list the six guards of D-074 verbatim; (d) tests `ReloadModeGuardIT` (refused for SHADOW, CUTOVER, ROLLED_BACK; rolled back when verify fails; audit row and `LEDGER_RELOAD` anomaly written; triggers enabled after commit) in TM-06B and ArchUnit rule `noDisableTriggerOutsideMigrate` in TM-02; (e) s1.4/D-039 CI job table: `contracts-javac, schema-check, schema-validate, mapping-validate, brief-lint`; (f) s5 header: `owned by 08-delivery-plan.md (D-075); TM-15 belongs to 08`; (g) `schema/mapping/not-migrated.csv` rows 44-46 (patcher edit): reason `never written by v1 (connection-receipt.entity.ts:81-88; no writer in ledger-service/src); migrate verify rule R-RCPT-NULLDATES fails with anomaly RECEIPT_DATE_NOT_NULL if any row is not NULL`.
2. Aliases (l.960 and the table): column `Alias` `T0b, T1..T15` -> `TMX-0..TMX-15`; delete the sentence "they collide with 01's T1..T19". s9.1 `X1..X16`: add "X-steps are work steps, not tasks; tasks are TM-nn"; l.940 `X2` -> `TM-01`; every reference from other specs to `X2` -> `TM-01`.
3. Split TM-06 -> `TM-06A` (5 d: engine, CSV reader, transform vocabulary 3.4.1, id maps, `MappingCoversSchemaIT`, `OrgIdMapTest`, `Nfc*Test`, `ZoneConversionTest`; prerequisites TM-03, PI-02; acceptance as the first three clauses of the old text) and `TM-06B` (4 d: anomaly codes and reports, dry-run, reload mode and its six guards, `MigrationSafetyIT`, `ReloadModeGuardIT`, `PlanInstallmentUnionTest`, `BillPrintUnpivotTest`, `RolePermissionUnpivotTest`; prerequisite TM-06A; acceptance `--source-zone` missing -> exit 2, `MigrationSafetyIT` and `ReloadModeGuardIT` exit 0). Split TM-11 -> `TM-11A` (5 d: harness, E01-E21; prerequisites TM-01, BILL-27A, CUST-13, LG-6, PI-10) and `TM-11B` (4 d: E22-E42; prerequisites TM-11A, BILL-27B, CUST-17, INV-9, LG-14, NOT-6, PI-16). Dependents per CSV: TM-07 add LG-12; TM-09 add BILL-08, BILL-23, CUST-13, LG-6; TM-12 `TM-06B, TM-11A`; TM-13 `TM-01, TM-11A`; TM-14 `TM-11A`; TM-15 `TM-07, TM-08, TM-09, TM-06B`.
4. `MutableClock` -> `MutableBusinessClock` (l.189, l.940, l.991); l.189: `exports MutableBusinessClock (owner TF-1)`; TM-01 prerequisites `PI-01, PI-03, TF-1, T0-SPIKE-C, T0-SPIKE-E`, 4.5 d, adds `tools/ci/check-perf-baseline.sh` and a report-only `ApiCoverageGateTest` job (R2B-016); TM-02 adds PI-02, T0-SPIKE-B.
5. s1.3 (l.86-87, pitest, test-retry plugin versions) and s1.5 (l.165 `new PostgreSQLContainer<>("postgres:16")`): add `PROVISIONAL (spike E / spike C: S0-21, S0-15)`; replace the snippet by "class and package names as recorded in docs/boot4-spike.md".
6. R2A-007: s2.8 adds the `registry:` section (D-084) and the rule "every D-L, D-CUST, D-BIL, D-INV, D-NOT, D-TM id of specs 02-05 and 07 has a registry entry"; TM-09 acceptance adds `node tools/check-diff-decisions.js` exits 0 and a unit test with one missing id exits 1; seed list of ids is generated by `grep -ohE 'D-(L|CUST-|BIL-|INV-|NOT-|TM-)[0-9]+' specs/0[2-5]*.md specs/07*.md | sort -u`.
7. R2B-008: first line of `Preconditions` of TM-03, TM-04, TM-05, TM-09, TM-10, TM-12, TM-14 (and LG-13, CUST-15, BILL-28, INV-9 golden-master part, PI-17): `External input EXT-n (D-092; owner role ops/finance) must exist; until docs/inputs/EXT-n.md is committed this task is tier 2.` TM-14 acceptance: `test -f docs/signoff/HG-6.md` replaces "executed once in staging".
8. TM-05 and TM-13 acceptance per G.3.2. Totals 79 -> 79.5 (TM-01 +0.5).

### G.8 New DEFAULT-NEEDS-HUMAN items opened by this part

| Item | Owner | Default |
|---|---|---|
| D-078 DEV-A12 cap 20,000 rows on connection reports | product and ops | 20,000 |
| D-078 DEV-B18 `/connections/{id}/balances` replaces `withLendingAndNormalBalance` | front-end | as decided |
| D-078 permissions of the seven facade routes (A-PRM-01) | product | `CONNECTION_READ`, `BILL_READ` |
| D-078 directory `contactNumber` fallback mobileNumber1/2/3 kept | product | v1 behaviour |
| D-080 spike split, +4.5 d effort | tech lead | five tasks |
| D-081 JdbcClient, no jOOQ | tech lead | JdbcClient |
| D-082 Idempotency-Key on every non-read call | front-end | required |
| D-083 human gates HG-1..HG-7 and approver roles | tech lead, finance lead, ops lead, product owner | as table |
| D-086 `$V1_REPO` convention | tech lead | `../softwater-backend` |
| D-087 second receipt reversal rejected (D-BIL-10) | finance | rejected, flag available |
| D-088 concession approve keeps the swallow quirk (D-CUST-14) | finance | kept, flag true |
| D-089 cash transfer with no source balance -> 400 (D-BIL-11) | finance | 400 |
| D-090 concession re-approval rejected (D-CUST-13) | finance | rejected |
| D-091 BILL-27A/B depend on module tasks, not on the full E2E suites of other modules | tech lead | as CSV |
| D-092 EXT-1..EXT-6 provider roles and dates | ops lead, finance lead | tier 2 until provided |
| D-093 customer users get `Role.USER` without role assignment | product | as decided |
