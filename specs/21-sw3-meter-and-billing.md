# 21 — Softwater 3.0: Meters, meter readings, Bill Tasks and Monthly Account Statements

Status: DRAFT rev 12 (2026-12-15; rev 12 `ZONE_BILL_GENERATION_REQUIRED` moves to C2-01; rev 11 per-id disposition of BILL-01..31 (DF-R1-2: BILL-14 note); rev 10 migrated non-water schedules run in every status, meter digits 4..8 (PO4-R1-1..3 fixes); rev 9 the PO round 4 answers, `sw3-requirements/po-responses-round4.md`; rev 8 the Priority 02 serial card, spec 27; rev 7 the carry-over run, spec 26; rev 6 output providers, spec 25), after review rounds 1–2; rev 3 adds the charge item lock of `MeterEvents` for slice
13; rev 4 the attention source (spec 24); rev 5 the `BillClosed` payload (spec 24). Slice 11 of the 3.0 spec rewrite.
Depends on slices 1–10 (`11-…` to `20-sw3-inventory.md`).
Release target: 3.0 go-live **2027-01-31**.

## 0. Relation to existing specs

**Requirements:**
- Client: FR-12 (Bill Management), FR-13 (Meter Management and Meter Reading Application), FR-14 (Monthly Statement
  Management), FR-09 §15–§20 (due/overdue, late fee and service fee evaluation; slice 2 stores the configuration),
  ANN-03 AE-002..009, AE-011, AE-100..102.
- PO1: Q05–Q07 (provisional cheques never reduce billing outstanding), Q35 (late fees per invoice, Normal/Red by the
  oldest overdue period).
- PO2: B4 (no new non-water invoicing; migrated schedules run), F1 (mixed overdue periods, one late fee invoice),
  F3 (`BILL-0000125`, `202701-BILL-01`), Priority 03 (essential outputs in 3.0).
- PO3: R1 (late fee per account and cycle; CIF), R2 (recurring water-only), R3 (SR resolutions that move meters),
  R5 (three essential reports owned here), R8 (late fee rounding), R12 (receipt reversal on the next statement),
  §3 (CIF consolidated statements later; design-ready only).
- PO4: Q6 (account statuses), Q8 (late-fee eligibility per org), Q9 (4 to 8 meter digits), Q12 (unsynced readings
  warn, never block).

**Task disposition:** the held cards BILL-01..31 (v1-parity briefs) are WITHDRAWN, one row each in
`specs/sw3-task-disposition.csv` (rev 11; slice 1 requires per-id rows):

| Held card | Replaced by | Note |
|---|---|---|
| BILL-01 | MB11-01, MB11-02 | schema, RLS and module skeleton |
| BILL-02 | MB11-03 | calculator value types; v1 quirk flags dropped |
| BILL-03 | MB11-05 | billing months and dates from the Bill Task; v1 JS-date emulation dropped |
| BILL-04 | MB11-06 | due/overdue, Normal/Red, late fee in the account run |
| BILL-05 | MB11-06, IN5-07 | instalment billing in the account run through the instalment SPI |
| BILL-06 | MB11-03, MB11-06 | bill calculation in billing.calc and the account run |
| BILL-07 | MB11-05 | the bill run becomes the Bill Task |
| BILL-08 | MB11-06 | account run with one post per account |
| BILL-09 | MB11-06 | resume of failed accounts in the account run |
| BILL-10 | MB11-10 | no bill-run cancel in 3.0; a posted bill is changed by bill correction |
| BILL-11 | MB11-08 | reading acceptance and closure |
| BILL-12 | RC6-04, RC6-07 | customer receipts and receipt reversal (receipts slice) |
| BILL-13 | RC6-09 | unidentified receipts and matching (receipts slice) |
| BILL-14 | RC6-09, AG12-05, AG12-06, AG12-08, PV9-06 | agency payments and wallets; subscription receipts (AG12-08); agency wallet refunds (PV9-06); subscription refunds deferred to Version 2 (spec 22 O2) |
| BILL-15 | PV9-04, PV9-05, RC6-09 | vouchers (payment voucher slice); supplier refund receipts |
| BILL-16 | CB4-04, L3-07 | fund transfers (cash and bank slice); interest by manual journal |
| BILL-17 | IN5-06, IN5-07, IN5-08, L3-07 | concessions, instalments and connection fee (invoice slice); others by manual journal |
| BILL-18 | C2-08, IN5-08 | reconnection in the lifecycle API; ReconnectionFee system invoice |
| BILL-19 | PV9-04, L3-07 | no fund voucher in 3.0; payment voucher or manual journal |
| BILL-20 | RC6-09 | income by grant/donation receipt; no credit invoice in 3.0 |
| BILL-21 | MB11-14, MG16-05 | meter and opening statement migration hooks and load |
| BILL-22 | L3-03, L3-07, C2-07 | subledgers SPI, party adjustment, account subledgers |
| BILL-23 | MB11-13, OP15-04 | billing lists and bill layouts |
| BILL-24 | MB11-12, IN5-07 | Special Notes; instalment schedule; no bill discount in 3.0 |
| BILL-25 | L3-10, AG12-10 | basic statements and the Agency Wallet Report; v1 budget and production-cost reports are not in the 3.0 essential set |
| BILL-26 | MB11-13, OP15-09 | billing dashboard data and the dashboards |
| BILL-27A | MB11-15 | billing E2E |
| BILL-27B | MB11-15, MG16-13 | billing E2E and system scenarios |
| BILL-28 | — | golden-master capture and replay do not apply to 3.0 (as TM-04, TM-05, TM-09) |
| BILL-29 | MB11-13, MB11-15, MG16-14 | audit, hardening and performance |
| BILL-30 | MB11-14 | billing migration hooks replace the v1-to-v2 mapping rows |
| BILL-31 | C2-10, L3-10, MB11-13 | customer read model, statements and billing lists |

**This slice owns:** meters and their history; meter readings (Admin Web and Meter Reading App, offline sync);
consumption, rollover and estimation; Bill Tasks; due/overdue assessment, Normal/Red classification, late fees and
bill service fees; Open and Closed Bills; Monthly Account Statements, statement posting, exclusions, statement
adjustments, reconciliation and versions; bill correction of the latest Closed Bill; Special Notes; the Bill
Simulator; billing dashboard data; the guards and SPIs slice 2 declared for the billing and meter slices.

**Does not own:**

| Item | Owner |
|---|---|
| Tariffs, `TariffCalculator`, zones, premises, account lifecycle | slice 2 |
| System invoices, charge items, instalment and recurring billing SPIs, correction reversal draft | slice 5 |
| Advance utilisation runs, settlement, receipts | slice 6 |
| Matured unconfirmed cheques query | slice 4 |
| SR registration, work orders and the resolutions that call this slice's meter events | service request slice |
| Bill and statement print layouts, PDF, reprint documents | outputs slice (this slice supplies the data) |
| Bill SMS and billing notifications | notifications slice (this slice publishes the events) |
| Extraction of v1 meters, readings and last statements | migration slice (§5 gives the rules) |
| CIF consolidated statements | a later release (PO3 §3); the statement keeps `membership_id` so it can be grouped |

**Amendments to agreed slices** (additive, made in the same commit as this rev, each marked in its spec):

| Slice | Change | Card |
|---|---|---|
| 2 (rev 18) | turning off a zone's `monthly_bill_generation` is refused while `BillingDependency.zoneNeedsBillGeneration` holds (FR-09-187/188, FR-12-028/029) | C2-04 |
| 3 (rev 18) | manual journal `statement_excluded` with reason, SA only, before posting (FR-14 §29); `StatementFeed` with the ledger-owned statement line marks (§4.6 here) | L3-07, L3-10 |
| 5 (rev 5) | `RecurringBilling.prepare` takes the Bill Task's skipped arrangement ids (FR-12 §23) | IN5-09 |
| 6 (rev 4) | `AdvanceSettlement.settleAccount` returns its ledger batch id; `CustomerAdvances.prepareCorrectionCredit` / `applyCorrectionCredit` with advance `source_kind = CORRECTION` (FR-12-351..356) | RC6-03, RC6-05 |

## 1. Decisions

| ID | Decision | Source |
|---|---|---|
| D-S3-103 | **A Bill Task is one zone and one Billing Month, executed immediately.** Start validates the whole zone and refuses while any eligible account has a pending issue (no partial generation). Each eligible account is then billed in its own transactions; the task is COMPLETED only when every eligible account has its bill. A failed account leaves the task RUNNING and resumable; no step repeats (unique bill per account and month, stable ledger keys). | FR-12-063..082, -294..299 |
| D-S3-104 | **The statement is built from the ledger.** Its lines are the account's posted journal lines on its CUSTOMER_RECEIVABLE and CUSTOMER_ADVANCE subledgers. Each line is marked once, ever, as POSTED on one statement or EXCLUDED (ledger-owned mark, slice 3 amendment). The statement balance is receivable minus advance; INSTALMENTS_RECEIVABLE is never in it. Statement adjustments are billing records with no GL effect. | FR-14-005..012, -159..168, -229..248 |
| D-S3-105 | **Cut-off is the bill transaction.** At generation the statement takes every unmarked line visible to it; after that, only the bill's own completion steps (its meter reading batch, its post-reading advance utilisation batch, its correction batches) add lines. Everything else waits for the next statement. | FR-12-190..196, FR-14 §11–§12 |
| D-S3-106 | **Billing cycles count statements.** An account's cycle number is the count of its original statements. A charge item's age at a bill is that bill's cycle number minus the cycle of the statement that first presented it (0 before it is presented). The item is Overdue when it has an unsettled amount and age ≥ the tariff's `due_cycles`; its overdue cycle count is `age − due_cycles + 1`. | FR-09-097..109, FR-12-035..038, PO2 F1 |
| D-S3-107 | **Late fees follow PO2 F1, PO3 R1 and R8.** One late fee invoice per account and cycle, Normal or Red, never both. Overdue Period: each eligible item at its own band row, each fee half-up to 2 dp, then summed; Normal/Red from the oldest eligible item. Limit Exceeded: the row of the total eligible overdue amount. Fixed Amount: once per account. A zero result issues nothing. | FR-09-110..153, FR-12-128..139 |
| D-S3-108 | **Readings are accepted centrally, first one wins.** A reading completes exactly one Open Bill; the bill row lock makes the first accepted reading win and later ones (web or app, online or synced) return `DUPLICATE` without effects. Offline capture time is kept separately from acceptance time. | FR-12-234..236, FR-13-265..288 |
| D-S3-109 | **The billing reference reading is the billed position.** Consumption is measured from it; a lower actual after estimates keeps it protected (0 units) until the meter passes it; a rollover needs explicit confirmation and uses `10^digits`. Units from a removed meter that were not invoiced are carried into the next monthly reading. | FR-13-127..138, -170..185, FR-12-237..273 |
| D-S3-110 | **Billing-generated invoices carry the Billing Date.** Bill Task invoices, meter reading invoices of that bill and correction reversals and replacements of that bill are all dated the bill's Billing Date, which must be in an OPEN period. Month-end cannot close a period while any bill of the org is open, so the date stays postable until the bill closes. | FR-12-047..055, FR-13-119/120, FR-12-380..383 |
| D-S3-111 | **Non-water accounts in 3.0** are billed only to run migrated instalment schedules, advance settlement and the statement, closed at once. No late fee, service fee or other new non-water invoice is generated in 3.0. | PO2 B4, PO3 R2, D-S3-66, FR-12-025..034 |
| D-S3-112 | **Bill correction is limited to the latest Closed Bill of an account**, through an IN_PROGRESS support ticket and a reason, only while the Billing Date's period is OPEN. The bill's meter charges are reversed (slice 5 draft), settled parts become an advance (slice 6 amendment), the bill reopens under the same number, and the corrected reading uses the bill's tariff version. Each correction makes a new statement version; only the latest is printable. | FR-12-337..385, FR-13-199..212, FR-14-266..285 |
| D-S3-113 | **Meter events are contributions.** Install, removal, reinstallation, replacement and repair are prepared and applied by this slice inside the SR slice's transaction; the SR slice makes the one `post` for any immediate consumption invoices. Meter changes refuse while the account has an Open Bill. | FR-13-051..098, PO3 R3, D-S3-35 |
| D-S3-114 | **Statement exclusion is decided on the manual journal before posting, by the SA,** for all its customer lines, and is frozen once posted. Excluded lines never reach a statement and are shown as explained differences. | FR-14-215..228 |
| D-S3-156 | **Late-fee eligibility is set per org and revenue head.** The Global Default COA keeps providing the common revenue accounts, but each org decides which of its revenue heads are late-fee eligible; the org's setting governs its late fees, and a change in one org never changes another. | PO4 Q8 (additional decision) |

## 2. Scope

**In 3.0:**
- Meters: data, serial numbers, installation types, statuses and availability, history; meter events for the SR
  slice; migrated meters.
- Readings: Admin Web entry, Meter Reading App download and sync, actual and estimated readings, rollover and CWL
  confirmations, duplicate prevention, reading history.
- Bill Tasks: readiness, Billing Month and Billing Date, pending issues, cheque warning, confirmations, summary,
  Special Notes, recurring task review and skip, execution, resume, completion summary.
- Per account: pre-bill advance settlement, due/overdue reassessment, Normal/Red, late fee, service fee,
  instalments, recurring invoices, statement, Open or Closed Bill, post-bill settlement.
- Meter reading completion, fixed and consumption invoices, post-reading settlement, closure.
- Statements: lines, previous balance, credit balance, exclusions, statement adjustments, reconciliation and
  discrepancies, versions, retrieval.
- Bill correction of the latest Closed Bill.
- Bill Simulator; dashboard data; month-end blocker; guards for slices 1 and 2.
- Reports: **Customer Ledger & Statement**, **Billing Zone-wise Billing Summary**, **Meter Reading & Billing Progress
  Report** (PO3 R5), plus the Open Bills and Closed Bills lists and the Pending Issues list.

**Report scope.** PO2 Priority 03 ("essential outputs and reports in 3.0; wider reporting … may follow in 3.1
Phase 1") and PO3 R5 (the 17-report minimum) set the 3.0 report scope. The other reports of FR-12-455, FR-13-316 and
FR-14 §42 are 3.1 Phase 1 (O12). This slice therefore does not claim FR-12 §61, FR-13 §52 or FR-14 §42 in full.

**Not in 3.0:** scheduled Bill Generation (FR-12-073); RO billing (FR-13-019, slice 1 `SupplyTypePolicy`); new
non-water invoicing (D-S3-111); general invoice reversal (FR-12-350); reopening any bill but the latest Closed Bill;
CIF consolidated statements.

## 3. Data model (schema `billing`, org RLS family of slice 1 §4.3 unless stated)

| Table | Columns and rules |
|---|---|
| `meter` | `id`, `org_id`, `account_id`, `serial_no` (nullable per §4.1), `installation_type` (`NEW`, `USED`, `REPAIRED_REINSTALLED`, `MIGRATED`), `digits` (copied from the tariff version at install, 4..8; PO4 Q9), `billing_unit`, `initial_reading`, `installed_on`, `removed_on`, `availability` (`ACTIVE`, `INACTIVE`), `status` (FR-13-041: `INSTALLED`, `MIGRATED`, `REPLACED`, `REPAIRED`, `READ`, `REVERSED`, `DISCONNECTED`, `REINSTALLED`, `ADJUSTED`, `ESTIMATED`), `reference_reading` (billing reference), `last_actual_reading`, `last_actual_at`, `carried_units` (from a removed meter, not yet billed), `auto_estimate` (nullable = unavailable), `version`. At most one ACTIVE meter per account (partial unique index). |
| `meter_event` | `id`, `org_id`, `meter_id`, `account_id`, `kind` (`INSTALL`, `REMOVE`, `REINSTALL`, `REPLACE_OUT`, `REPLACE_IN`, `REPAIR`, `MIGRATE`, `REFERENCE_ADJUST`), `sr_ref`, `ticket_id`, `reading`, `units_invoiced`, `units_carried`, `fixed_charged bool`, `invoice_ids`, `reason`, `by`, `at`. Append-only. |
| `meter_reading` | `id` (= client reading id), `org_id`, `bill_id`, `meter_id`, `account_id`, `type` (`ACTUAL`, `ESTIMATED`), `estimation` (`AUTOMATIC`, `MANUAL`, null), `source` (`WEB`, `APP`, `SR`, `MIGRATION`, `CORRECTION`), `previous_reference`, `reading`, `units`, `rollover_confirmed`, `cwl_confirmed`, `captured_at` (device or entry time), `accepted_at`, `captured_by`, `device_id`, `status` (`ACCEPTED`, `REVERSED`), `reversed_by_correction_id`. Unique (`bill_id`) where ACCEPTED (D-S3-108). |
| `mr_sync_status` | `org_id`, `user_id`, `device_id`, `pending_count`, `oldest_pending_at`, `reported_at`. PK (`user_id`, `device_id`). Slice 1 §4.4 guard data. |
| `bill_task` | `id`, `org_id`, `zone_id`, `billing_month date` (first day), `billing_date`, `kind` (`ORIGINAL`, `SUPPLEMENTARY`), `status` (`RUNNING`, `COMPLETED`), `confirmations` (tariff restriction, receipt recording: user and time each), `summary jsonb`, `special_note_ids`, `skipped_arrangement_ids`, `started_by`, `started_at`, `completed_at`, `version`. Unique (`zone_id`, `billing_month`) where `kind = ORIGINAL`. |
| `bill_task_account` | `task_id`, `org_id`, `account_id`, `step` (`PENDING`, `PRE_SETTLED`, `BILLED`, `DONE`), `last_error`, `attempts`. PK (`task_id`, `account_id`). |
| `bill` | `id`, `org_id`, `task_id`, `account_id`, `membership_id`, `zone_id`, `billing_month`, `billing_date`, `bill_no` (`BILL-0000125`), `bill_monthly` (slice 1, type BILL), `cycle_no`, `bill_type` (`NORMAL`, `RED`), `needs_reading bool`, `meter_id` (the ACTIVE meter at generation), `tariff_version_id` (null for non-water without tariff), `status` (`OPEN`, `READING_ACCEPTED`, `CLOSED`, `REOPENED`), `current_version`, `cut_off_at`, `closed_at`, `closed_by`, `version`. Unique (`account_id`, `billing_month`) (FR-12-056/057, -317). |
| `statement_version` | `bill_id`, `version_no` (1 = original), `previous_balance`, `lines_total`, `adjustments_total`, `closing_balance` (negative = CR), `discrepancy`, `reason` (correction), `correction_id`, `created_at`. PK (`bill_id`, `version_no`). |
| `statement_line` | `org_id`, `bill_id`, `version_no`, `je_id`, `line_no`, `category` (§4.6), `effective_date`, `amount` (+ increases the balance), `reference`, `revenue_head`. Copy of what the ledger mark says; display only. |
| `statement_adjustment` | `id`, `org_id`, `account_id`, `direction` (`INCREASE`, `DECREASE`), `amount > 0`, `reason`, `reference`, `ticket_id`, `status` (`PENDING`, `INCLUDED`, `CANCELLED`), `included_bill_id`, `created_by` (SA), `created_at`. |
| `account_billing_state` | `account_id` PK, `org_id`, `cycle_no`, `last_bill_id`, `opening_statement_balance`, `opening_difference`. |
| `item_cycle` | `charge_item_id` PK, `org_id`, `account_id`, `first_cycle_no`, `first_bill_id`. |
| `late_fee_basis` | `bill_id`, `charge_item_id`, `outstanding`, `overdue_cycles`, `row_ordinal`, `band`, `rate_or_amount`, `fee`. |
| `bill_correction` | `id`, `org_id`, `bill_id`, `ticket_id`, `reason`, `status` (`REOPENED`, `COMPLETED`), `reversal_batch_id`, `by`, `at`. |
| `special_note` | `id`, `org_id`, `title`, `content`, `start_date`, `end_date`, `status` (`ACTIVE`, `INACTIVE`), history. Bills keep a copy of the note text (`bill_note`) so later edits never change them (FR-12-394..396). |
| `late_fee_head` | **Per org** (D-S3-156; rev 9): `org_id`, `coa_node_id` (one of the org's REVENUE leaves: its copy of a Global Default head or an org-only head), `eligible bool`, `changed_by`, `changed_at`, `reason`, history; PK (`org_id`, `coa_node_id`). No row = not eligible. Each org is seeded once, at its initialization or migration, from the late-fee column of the Global Default COA Master; afterwards only that org's setting applies. Written by the SA for the org named in the URL, or by the role the Priority 02 permission matrix names (FR-09-126..132). |
| `discrepancy` | `id`, `org_id`, `bill_id`, `version_no`, `statement_balance`, `comparable_ledger_balance`, `explained`, `difference`, `status` (`OPEN`, `INVESTIGATED`), notes. |

All tables carry `org_id` with the composite FK pattern of slice 1. Append-only tables refuse update and delete by
trigger (`meter_event`, `meter_reading` except `status`, `statement_line`, `late_fee_basis`).

## 4. Behaviour

### 4.1 Meters and meter events (FR-13 §4–§14; D-S3-113)

**Roles:** OPERATOR and SUPERVISOR read every zone of their org (FR-13-008); SA everything; OBSERVER and MONITOR
read. METER_READER only through §4.5.

**Serial numbers** (FR-13-027..035): setting `meter.serial_required` (ORG, SA, default false) decides whether the
serial is mandatory on install, replacement and reinstallation; when given it is trimmed and upper-cased. Serials are
connection-level data: no inventory issue, value or link to stock batches (FR-13-032/033, -071).

**`MeterEvents` (SPI defined and implemented here, for the SR slice; S11-R1-2).** All methods are SYNC and
`@Transactional(MANDATORY)`, inside the SR slice's transaction, which makes the **one** `post`:

```java
PreparedMeterEvent prepareInstall(UUID orgId, UUID accountId, SrRef sr, InstallRequest r);
PreparedMeterEvent prepareRemove(UUID orgId, UUID accountId, SrRef sr, RemoveRequest r);
PreparedMeterEvent prepareReinstall(UUID orgId, UUID accountId, SrRef sr, ReinstallRequest r);
PreparedMeterEvent prepareReplace(UUID orgId, UUID accountId, SrRef sr, ReplaceRequest r);
PreparedMeterEvent prepareRepair(UUID orgId, UUID accountId, SrRef sr, RepairRequest r);
MeterEventResult apply(PreparedMeterEvent prepared, PostedBatch batch);
```

- Requests: `InstallRequest(serial?, installationType, initialReading)`; `RemoveRequest(finalReading,
  rolloverConfirmed, chargeFixed)`; `ReinstallRequest(sameMeter, newSerial?, initialReading)`;
  `ReplaceRequest(oldFinalReading, rolloverConfirmed, invoiceNow, newSerial?, newInitialReading)`;
  `RepairRequest(remarks)`.
- `SrRef(srId, srNo, workOrderId, resolutionDate)`. The event id is derived: `eventId = uuid5(srId, workOrderId,
  kind)`; `meter_event` has a unique (`org_id`, `event_id`).
- `PreparedMeterEvent {eventId, kind, accountId, meterIds, invoiceDrafts, journalLines, alreadyApplied}`:
  `invoiceDrafts` are the `SystemInvoices.prepare` results (none for install, reinstall, repair, a replace with
  `invoiceNow = false`, or a remove with 0 units and `chargeFixed = false`); `journalLines` is their union, which the
  caller adds to its own `post`. The caller's `sourceEventKey` is its own (slice 3 D-S3-33 makes a retry return the
  same batch).
- **Retry:** when the event id is already in `meter_event`, `prepare` returns `alreadyApplied = true` with no drafts
  and no locks beyond the zone, and `apply` returns the stored `MeterEventResult {eventId, meterEventIds, invoiceIds,
  status: ALREADY_APPLIED}`; otherwise `apply` writes the meter rows, the events and `SystemInvoices.apply` with the
  batch and returns `status: APPLIED`.
- **Refusals** are `ErrorCode` exceptions from `prepare` (nothing is written): `OPEN_BILL_EXISTS`,
  `METER_STATE_INVALID` (precondition of the table below), `READING_REQUIRED`, `READING_BELOW_REFERENCE` (no rollover
  confirmation), `READING_OUT_OF_RANGE`, `METER_SERIAL_REQUIRED`.
- **Locks:** each `prepare` first takes the account's zone row `for share` (as reading capture does, slice 2 §4.6),
  so it serialises with Bill Task start, then calls `OpenBillGuard.hasOpenBill(accountId)` and refuses with
  `OPEN_BILL_EXISTS` (FR-13-080), then locks the meter row(s) `for update`, then the account's open charge items
  (`ChargeItems.lockOpen`, rev 3, for every event, so the caller can check balances under them; the order zone →
  meter → charge items is the one reading capture and correction use), then the slice 5 path of
  `SystemInvoices.prepare`. The prepared invoices are not charge items until `apply`. Choices are all-or-nothing per
  call: a `replace` either invoices the old meter's units now or carries all of them; a `remove` charges the fixed
  charge only with `chargeFixed = true`.
- The fake in `billing.testfixtures` keeps meters in memory with the same preconditions, ids and retry rule.

| Event | Preconditions | Effect |
|---|---|---|
| `install` (New Connection Installed) | account PENDING, no ACTIVE meter (FR-13-051..057) | meter ACTIVE, `INSTALLED`, `reference_reading = initial_reading` (mandatory), no consumption (FR-13-056) |
| `remove` (Disconnected) | ACTIVE meter; final reading mandatory (FR-13-063..070) | units = final − reference (§4.4 rules) + `carried_units`; consumption invoice for the units (AE-100/102) and, only with `chargeFixed = true`, the fixed charge (AE-101), both through `SystemInvoices.prepare` (kinds `CONSUMPTION_CHARGE`, `FIXED_CHARGE`, or `BULK_*`), `source_key = MTR:<eventId>:<kind>`; meter INACTIVE, `DISCONNECTED` |
| `reinstall` (Reconnected) | account DISCONNECTED; previous serial and final reading shown (FR-13-072..078) | new or same meter ACTIVE with mandatory initial reading, `REINSTALLED`; nothing re-charged |
| `replace` (Meter Replaced) | account CONNECTED, ACTIVE meter (FR-13-079..090) | old meter: reading recorded; units either invoiced now (`invoiceNow = true`, same kinds as `remove`) or kept in the new meter's `carried_units`; old meter INACTIVE `REPLACED`; new meter ACTIVE with its initial reading; never old-minus-new arithmetic |
| `repair` (Meter Repaired) | account CONNECTED (FR-13-091..098) | status `REPAIRED`; the reference reading is unchanged unless a ticketed reference adjustment (§4.9) is made |

The immediate invoices use the account's **current** tariff version (there is no Open Bill) and the SR's resolution
date as their date (slice 3 `DOCUMENT_DATE`, open period). The SR slice's `post` carries them. The fixed charge of a
`remove` is optional per FR-13-068.

**Migrated meters** (FR-13-058..062): created by the migration slice with status `MIGRATED`, the v1 reference
reading, the last three actual monthly consumptions (for §4.4 estimation), no revenue.

**Meter history** (FR-13-025, -034, §51): all meters of the account with their events and readings, oldest first.

### 4.2 Bill Task start (FR-12 §3–§13; D-S3-103)

**Who:** OPERATOR, SUPERVISOR, SYSTEM_ADMINISTRATOR (FR-12-006..008); never AGENT or METER_READER (FR-12-012).

**Readiness view** (`GET …/bill-tasks/readiness?zoneId&billingMonth&billingDate`; FR-12-069/070, -076..079): zone,
supply type, eligible and excluded counts, processed months, the next mandatory month, open bills, and the **Pending
Issues List**. A pending issue blocks start; an eligible account is never left out to get past it (FR-12-080/081).

| Check | Pending issue |
|---|---|
| zone ACTIVE; supply type active (`SupplyTypePolicy`) | `ZONE_NOT_BILLABLE` |
| zone `monthly_bill_generation` on | `BILL_GENERATION_DISABLED` |
| Billing Month chosen and not before the next mandatory month; for a mandatory zone exactly the next one (FR-12-059/060) | `BILLING_MONTH_INVALID` |
| Billing Date ≤ today, ≥ the zone's previous Billing Date, in an OPEN period (FR-12-047..050) | `BILLING_DATE_INVALID`, `LEDGER_PERIOD_CLOSED` |
| no bill of the zone is OPEN, READING_ACCEPTED or REOPENED, and no other task of the zone is RUNNING (FR-12-063..065) | `OPEN_BILLS_IN_ZONE` (with accounts) |
| every eligible water account has an ACTIVE meter with a reference reading | `METER_MISSING` |
| every eligible water account has an ACTIVE tariff of the zone's type whose version names every revenue account this bill can need | `TARIFF_INCOMPLETE` |
| no eligible account is in an unfinished correction (§4.9) | `CORRECTION_IN_PROGRESS` |

**Eligible accounts** (FR-12-021..024, -082; slice 2 D-S3-153): water accounts CONNECTED; non-water accounts ACTIVE,
and a non-water account in **any** other status while it has a migrated instalment schedule with lines left (PO4 Q6A,
PO2 B4: migrated schedules stay collectible; D-S3-111 still allows no new non-water invoice). Every other account
(PENDING, DECLINED and both DISCONNECTED water statuses; non-water without such a schedule) is excluded automatically
and counted. An account already
billed for this Billing Month (unique bill) is excluded and counted.

**Billing Month** (FR-12-039..046): empty by default and chosen explicitly. Months already processed for the zone are
shown and not offered; choosing one anyway needs `supplementary = true` and creates a `SUPPLEMENTARY` task that bills
only eligible accounts with no bill for that month (accounts moved in by a premises transfer, FR-12-317/318). The
first task of a zone takes `account_billing_state` and the migration's `first_billing_month` (§5); a new zone's first
month is any month from 2027-01.

**Matured cheque warning** (FR-12-083..091): slice 4 `ReceivedChequeQuery.maturedUnconfirmed(orgId, zoneId,
billingDate)`. Shown with a link to early confirmation (slice 6); it never blocks and never confirms anything.

**Recurring tasks** (FR-12-164..179): slice 5 `RecurringBilling.pendingTasks(orgId, zoneId, period)`. The user may
skip whole tasks for this cycle only, after a warning and confirmation; skips are stored on the task and passed to
`RecurringBilling.prepare` (slice 5 amendment). Nothing is accumulated later (FR-12-177/178). This is the explicit
FR-12 §23 facility; FR-11-317 forbids silent bypass and is respected (O9).

**Special Notes** (FR-12-386..396): ACTIVE notes valid on the Billing Date are offered; the chosen ones are reviewed,
confirmed and copied to every bill of the task.

**Confirmations** (FR-12-092..100): the tariff revision restriction and the receipt recording confirmation, two
separate unchecked boxes, both required (`BILL_CONFIRMATIONS_MISSING`), stored with user and time. Then the **Bill Task
Summary** (FR-12-101: org, zone, month, date, eligible and excluded counts, recurring tasks and skips, notes, tariff
information) is confirmed, and the user's password (`BILL_GENERATION`, slice 1 §4.7) is consumed (FR-12-103..105).

**Start transaction** (`POST …/bill-tasks {zoneId, billingMonth, billingDate, supplementary, specialNoteIds,
skippedArrangementIds, confirmations, summaryHash, idempotencyKey}`):
1. Lock the zone's tariffs `for share` and the zone row `for update`, then re-read the zone's tariff set and retry if
   it changed (slice 2 §4.6 rule for Bill Task start). This is the slice 2 order for every writer (tariff rows, then
   zone rows); revision takes tariff `for update` then zones `for update` (slice 2 §4.7). No path of this slice locks
   a tariff row after a zone row: per-account billing, reading capture, meter events and correction take only the
   zone `for share` and read the tariff version under it, which a revision's zone `for update` excludes (S11-R1-3).
2. Re-run every readiness check; any pending issue → 409 `BILL_PENDING_ISSUES` with the list; a summary that no
   longer matches → 409 `BILL_SUMMARY_STALE`.
3. Insert `bill_task` RUNNING (id from the `idempotencyKey`; a retry returns the existing task) and one
   `bill_task_account` row per eligible account.
4. Commit, then enqueue the account run (§4.3).

While a task is RUNNING, `OpenBillGuard` treats its zone and its pending accounts as having an Open Bill, so tariff
revisions, premises transfers and meter events wait for it.

### 4.3 Bill generation per account (FR-12 §14–§24; D-S3-103..107, -110, -111)

A worker processes `bill_task_account` rows in premises order. For each account, three transactions:

**A. Pre-bill settlement** (FR-12-109..115): slice 6 `AdvanceSettlement.settleAccount(orgId, accountId, PRE_BILL,
billingDate)` in its own transaction; then `step = PRE_SETTLED`.

**B. Bill transaction** (one transaction, one `post`, `sourceEventKey = BILL:<billId>`; bill id from (task, account)):
1. **Locks** (D-S3-35 level 0): zone row `for share` → bill task row `for share` → bill row (inserted) → slice 5
   order: instalment plans and lines (`InstalmentBilling.prepare`) → charge items (`ChargeItems.lockOpen`) → the
   settlement sequence counter → recurring rows (`RecurringBilling.prepare`) → counters (INV numbers inside
   `SystemInvoices.prepare`, then the BILL number). Re-check the account is still eligible; if not, the account is
   marked `DONE` with "no longer eligible" and nothing is written.
2. **Due/overdue** (D-S3-106): for each open charge item, age from `item_cycle`; `overdue` = unsettled > 0 and
   age ≥ `due_cycles` of the account's current tariff version; `ChargeItems.markOverdue` for the changed ones
   (D-S3-65). Accounts without a tariff (migrated non-water) have no overdue items. Provisional cheques never reduce
   outstanding (they never settle items, slice 6 §4.5).
3. **Bill type and late fee** (water accounts only, D-S3-107, D-S3-111). Eligible items: overdue, unsettled > 0,
   revenue head eligible in **this org's** `late_fee_head` (D-S3-156; unbilled instalments are never charge items):
   - `OVERDUE_PERIOD`: each item takes the band row with the greatest `condition_value ≤ its overdue cycles` (the last
     row applies beyond it, FR-09-125); no row → it adds nothing. RED if the oldest eligible item's row is RED.
   - `LIMIT_EXCEEDED`: the row with the greatest `condition_value ≤ Σ eligible unsettled`; its band decides
     NORMAL/RED.
   - `PERCENTAGE`: fee per item = `round_half_up(unsettled × rate / 100, 2)` with the item's own row (Overdue Period)
     or the decided row (Limit Exceeded), then summed (PO3 R8). `FIXED_AMOUNT`: the decided row's amount, once.
   - No overdue item → NORMAL, no fee. A total of 0.00 issues no invoice.
   - One invoice, kind `LATE_FEE_NORMAL` or `LATE_FEE_RED`, revenue account `rev_late_normal` or `rev_late_red`,
     `source_key = BILL:<billId>:LATE_FEE`; basis rows in `late_fee_basis` (FR-09-136/137).
4. **Service fee** (water only; FR-12-140..145): `bill_service_fee_normal` or `_red` by bill type, if > 0; kind
   `SERVICE_FEE_NORMAL`/`_RED`, `source_key = BILL:<billId>:SERVICE_FEE`.
5. **Instalments** (FR-12-150..163): `InstalmentBilling.prepare(accountId, billingDate, billId)`; non-water accounts
   run their migrated schedules here (D-S3-111, slice 5 O8).
6. **Recurring** (water only): `RecurringBilling.prepare(accountId, period, billingDate, billId,
   skippedArrangementIds)`.
7. **Post** once with every draft (invoices on `DOCUMENT_DATE` = Billing Date, D-S3-110); then each `apply`.
8. **Statement** (§4.6) for version 1, then `item_cycle` rows for newly presented items, `cycle_no + 1`.
9. Bill: `needs_reading` = water account (STANDARD or BULK); status OPEN if it needs a reading, else CLOSED with
   `closed_at` (FR-12-033, -290). Special notes copied. `step = BILLED`.
Revenue is never recognised twice for instalments (AE-020/021 transfer only, FR-12-053). The bill classification and
late fee never change afterwards (FR-12-124/125, -139).

**C. Post-bill settlement** (slice 6, `POST_BILL`) in its own transaction; its lines go to the next statement
(D-S3-105); `step = DONE`. The automatic estimate of §4.4 is recalculated here (FR-13-159).

**Failures and resume** (FR-12-294..299): a failed transaction rolls back, stores `last_error` in a separate
transaction and leaves the step where it was; other accounts continue. `POST …/bill-tasks/{id}/resume` (same roles)
retries the unfinished steps; every step is idempotent (A and C by slice 6, B by the unique bill and the ledger key).
**Finish:** when no row is below `DONE`, the task row is locked `for update` and set COMPLETED; the **Bill Task
Completion Summary** (FR-12-298) lists counts, Open and Closed Bills, invoices by kind, totals and skips.

### 4.4 Meter readings and consumption (FR-12 §32–§38, FR-13 §15–§31; D-S3-108, -109)

**Consumption** (pure library `billing.calc`, also used by the app and the simulator), with `capacity = 10^digits`:
- `reading ≥ reference` → `units = reading − reference`.
- `reading < reference` and the reference was set by estimated readings since the last actual, and
  `reading ≥ last_actual_reading` → **protected**: `units = 0`, the reference stays (FR-13-175..180); the reading is
  kept in history.
- otherwise a **potential rollover**: `units = reading + capacity − reference`, accepted only with
  `rolloverConfirmed = true` (FR-13-131..137, FR-12-240..244), else 422 `READING_BELOW_REFERENCE`.
- `units += carried_units` (D-S3-109). Readings must be integers in `0..capacity − 1` (FR-13-107/108).
- `units > tariff.cwl` needs `cwlConfirmed = true` (`CWL_CONFIRMATION_REQUIRED`); valid consumption is never reduced
  (FR-13-139..146).

**Estimation** (FR-13-147..174, FR-12-251..268):
- **Automatic** estimate: ignore the most recent monthly record; take the three latest earlier **actual** monthly
  consumptions (estimated ones never count); average them and round half-up to whole units (O4). Fewer than three →
  unavailable. Kept on the meter (`auto_estimate`), recalculated at each bill (§4.3 C), sent to the app.
- Automatic is mandatory when available; manual (`units ≥ 0`, same CWL rule) only when unavailable
  (`MANUAL_ESTIMATE_NOT_ALLOWED`).
- The estimated reading = `(reference + units) mod capacity`; status `ESTIMATED`.

**Acceptance** (Admin Web `POST …/bills/{billId}/reading` and the app sync, §4.5), one transaction, one `post`
(`sourceEventKey = MR:<readingId>`):
1. Zone row `for share` (slice 2 §4.6) → bill row `for update` → meter row `for update` → charge item path of
   `SystemInvoices.prepare` (settlement counter, INV numbers).
2. Bill must be OPEN or REOPENED with `needs_reading`; another ACCEPTED reading → `DUPLICATE` result, no effects
   (FR-12-234..236, FR-13-282..286). The meter must be the one ACTIVE at bill generation.
3. Units by the rules above; charges by `TariffCalculator` with the **bill's** `tariff_version_id` (FR-12-220..223,
   FR-13-289): `fixedCharge(units)` and `consumptionCharge(units)`, two invoices (kinds `FIXED_CHARGE`,
   `CONSUMPTION_CHARGE`; `BULK_*` for BULK), revenue accounts `rev_fixed` and `rev_consumption`,
   `source_key = BILL:<billId>:FIXED|CONSUMPTION:<correctionNo>`, dated the Billing Date (D-S3-110). A zero amount
   issues no invoice.
4. Post; apply; meter `reference_reading` (actual: the reading, unless protected; estimate: the estimated reading),
   `last_actual_*`, `carried_units = 0`, status `READ` or `ESTIMATED`; the reading ACCEPTED with `captured_at` and
   `accepted_at` (FR-13-115..118); statement lines of this batch added to the bill's current version (§4.6);
   bill `READING_ACCEPTED`.
5. After commit: slice 6 `settleAccount(POST_BILL)`; its returned batch's lines are added to the same statement
   version; bill CLOSED with `closed_at`, `closed_by` (FR-12-283..291). The close step is idempotent and retried by a
   job if the process stops; a READING_ACCEPTED bill counts as open for every guard.
Closing never requires settlement (FR-12-292/293). Bill SMS: `BillClosed` event (notifications slice, FR-12-410).

### 4.5 Meter Reading App (FR-13 §33–§50)

- **Access** (FR-13-213..226): slice 1 authentication with `app = MR`; METER_READER only, active user, active org.
  Every call checks the user's **current** zone assignment (`user_zone_assignment`), never the downloaded data
  (FR-13-295, -301). No zone or org change from the app.
- **Download** (`GET /v1/mr/tasks?zoneId`): the user's zones in `sequence_ordinal` order, Open/REOPENED bills with
  `needs_reading` and no accepted reading, in premises order (FR-13-227..245): account number, name, premises,
  address, meter serial and digits, billing unit, reference and last actual readings, carried units, auto estimate,
  bill id and month, and the bill's tariff version (ranges, fixed charges, CWL) for local calculation. Pending and
  disconnected accounts never appear (FR-13-229).
- **Local entry** applies the same library and confirmations (FR-13-246..264); the device keeps
  `{readingId (UUID), billId, reading or estimate, flags, capturedAt}` offline (FR-13-265..271).
- **Sync** (`POST /v1/mr/readings` with up to 200 readings): each reading is accepted by §4.4 in its own transaction
  and returns `ACCEPTED`, `DUPLICATE` (another reading won), `ALREADY_SYNCED` (same `readingId`), or `REJECTED` with
  a code (zone no longer assigned, bill not open, validation) (FR-13-272..286). Only ACCEPTED readings count as done.
- **Sync status** (slice 1 §4.4): `POST /v1/mr/sync-status {deviceId, pendingCount, oldestPendingAt}` upserts
  `mr_sync_status`; `UnsyncedReadingsGuard.check(userId)` (implemented here) returns the last report per device and
  the pending counts, for the warning of slice 1 §4.4 (PO4 Q12; it never blocks).
- **Progress** (FR-13-307..311): per zone, bills needing a reading, accepted, remaining; only accepted readings count.
- The app shows no financial data beyond the bill's charges (FR-13-305/306).

### 4.6 Monthly Account Statements (FR-14; D-S3-104, -105, -114)

**Ledger feed** (slice 3 amendment): `StatementFeed.read(orgId, receivableNodeId, advanceNodeId)` returns, from one SQL
statement (one snapshot), the unmarked posted lines of the two nodes with JE id, line number, transaction type,
effective date, source document reference and the journal's `statement_excluded` flag, plus both nodes' balances.
Invoice details and revenue heads for display come from slice 5 by the document reference. `StatementFeed.mark(orgId,
lines, billRef, POSTED|EXCLUDED)` inserts the marks (PK `je_id`, `line_no`); only the billing module may call it
(ArchUnit).

**Version 1, in the bill transaction (§4.3 B step 8)**, after its `post`:
1. `read`; excluded journals' lines are marked EXCLUDED with this bill; all other lines are marked POSTED and copied
   to `statement_line`. Amount sign: Dr receivable +, Cr receivable −, Cr advance −, Dr advance +.
2. Pending `statement_adjustment` rows of the account become INCLUDED on this bill (INCREASE +, DECREASE −).
3. `previous_balance` = the closing balance of the latest version of the account's previous bill, or
   `opening_statement_balance` for the first bill (§5). `closing = previous + lines + adjustments`; negative is shown
   as CR (FR-14-138..143).
4. `ChargeItems.unposted(accountId)` then `markStatementPosted(itemIds, billNo)`; the bill transaction holds the
   settlement counter, so no item can appear between the feed read and this call.
5. **Reconciliation** (FR-12-305..313, FR-14-185..208): `comparable = receivableBalance − advanceBalance − Σ unmarked
   lines after step 1 (none) − Σ EXCLUDED lines ever + Σ INCLUDED adjustments ever + opening_difference`.
   `closing ≠ comparable` → a `discrepancy` row, an alert and the `StatementDiscrepancy` event; nothing is adjusted and
   nothing is blocked (FR-12-310/311).

**Categories** (presentation, FR-14 §13–§19): invoice by revenue head; billed instalment (with invoice and instalment
number); early-settled instalment; customer payment (one common section for every payment source, FR-12-405/406);
advance utilisation (information, never a payment, FR-14-145..151); payment reversal (separate line, PO3 R12);
adjustment (non-cash journal); opening balance. Upcoming unbilled instalments are shown as information from
`InstalmentBilling` queries and never in the balance (FR-14-192).

**After cut-off** (D-S3-105): only lines of the bill's own reading batch, its post-reading settlement batch and its
correction batches are added to the current version (`read` filtered to those JE ids, then `mark`), and the version
totals are recomputed. All other lines stay for the next statement, with no special case for backdated transactions
(FR-14 §12).

**Receipt reversals** (PO3 R12, slice 3 §4.5 step 5; S11-R1-1): a reversal batch (`REV:<requestId>`) posted after
the original receipt's statement is a set of ordinary unmarked lines. It is never added to an issued version (it is
not one of the bill's own batches). The **next** statement's version 1 reads it with every other unmarked line in
step 1, marks it POSTED once and shows it in the payment reversal category, chosen by the JE purpose `REVERSAL` and
its link to the original receipt (L3-08); the reversal's statement status reads Posted from that mark. If the
original receipt itself was never on a statement, both appear on the same next statement, the receipt as a payment
and the reversal as a separate line. Balances follow the line signs, so the next statement's closing balance and the
reconciliation of step 5 include the reversal exactly once.

**Statement exclusion** (D-S3-114; slice 3 amendment): set on a DRAFT or REVIEW manual journal by the SA with a
mandatory reason after a warning (FR-14-215..220); frozen once posted. The journal posts normally; only its statement
marking differs (FR-14-221..225).

**Statement adjustments** (FR-14-229..248): SA only (`POST …/statement-adjustments {accountId, direction, amount,
reason, reference, ticketId?}`), no GL effect, PENDING until the next statement includes it once; cancel while
PENDING. They never correct the ledger (FR-14-246/247).

**Disconnected accounts** (FR-14-180..183): no statements while disconnected; their transactions wait for the next one.

**Retrieval** (FR-12-300..304, FR-14 §40): by account, bill number, month, zone; Open Bills and Closed Bills sections;
the outputs slice renders the latest version; earlier versions are read-only history (FR-12-375/376). Reprints keep
the number and are marked as copies (outputs slice; FR-12-413..416).

### 4.7 Guards, reassessment and month-end (SPIs of slices 1–3)

| SPI | Behaviour |
|---|---|
| `OpenBillGuard.hasOpenBill(accountId)` | a bill OPEN, READING_ACCEPTED or REOPENED, or the account pending in a RUNNING task |
| `OpenBillGuard.zonesWithOpenBills(tariffId)` | zones with such bills or a RUNNING task for accounts on the tariff |
| `MeterReadingGuard.zonesWithIncompleteReadings(tariffId)` | zones with bills that need a reading and have none accepted (subset of the above; kept for slice 2's call) |
| `OverdueQuery.overdue(accountId)` / `ageCycles(accountId)` | Σ unsettled of overdue items / items with their age, for slice 2's profile and slice 5's arrears report |
| `DueStatusReassessor.reassess(accountId, tariffVersionId)` | §4.3 B step 2 with the given version, in the caller's transaction (slice 2 tariff transfer) |
| `BillingDependency.zoneNeedsBillGeneration(zoneId)` | the zone has an account with a RUNNING instalment plan or a tariff with `due_cycles` (slice 2 amendment) |
| `UnsyncedReadingsGuard.check(userId)` | §4.5 |
| `MonthEndBlocker` (billing) | for period P: no bill of the org OPEN, READING_ACCEPTED or REOPENED, no RUNNING task (FR-12-442..445), and every ACTIVE zone with `mandatory_monthly_bill` has a COMPLETED original task for Billing Month P (FR-12-441, -444); the list names zones and accounts (FR-12-447) |

**Tariff revision** (FR-09-104): on `TariffRevised` (slice 2 outbox), each account on the tariff is reassessed in its
own transaction; every bill reassesses anyway, so a delayed event cannot produce a wrong bill.

### 4.8 Bill Simulator (FR-12 §56)

`POST …/bill-simulator {tariffId, previousReading?, currentReading?, units?}`: ACTIVE tariffs of meter-based types
only, current version; readings or direct units; the same library and `TariffCalculator`; CWL warning only; returns
the range breakdown, fixed charge, consumption charge and total. It writes nothing (FR-12-430..433).

### 4.9 Bill correction (FR-12 §47–§52, FR-13 §32, FR-14 §34–§38; D-S3-112)

**Who:** OPERATOR (FR-12-341), SUPERVISOR or SA, under a support ticket IN_PROGRESS in the account's org
(slice 1 §4.9), with a CORRECTION link to the bill (`TicketLinkTarget` type `BILL`). METER_READER never.

**Reopen** (`POST …/bills/{id}/corrections {ticketId, reason}`), one transaction, one `post`
(`sourceEventKey = BCR:<correctionId>`), after a warning listing the effects (FR-12-344):
1. Checks: the bill is the account's latest bill and CLOSED; it had a meter reading; the Billing Date's period is
   OPEN (`LEDGER_PERIOD_CLOSED`; FR-12-380..383); no other correction is open.
2. Locks: zone `for share` → bill `for update` → meter `for update` → slice 5 path of
   `SystemInvoices.prepareCorrectionReversal` (the bill's fixed and consumption invoices, their charge items) →
   advance sequence counter (`CustomerAdvances.prepareCorrectionCredit`, slice 6 amendment).
3. The reversal draft (slice 5 §4.8): Dr revenue, Cr CUSTOMER_RECEIVABLE for the unsettled part, Cr CUSTOMER_ADVANCE
   for the settled part, dated the Billing Date. No other invoice is touched (FR-12-347/348).
4. Post; apply both; the settled part becomes an advance row (`source_kind = CORRECTION`) and keeps the original
   payments (FR-12-351..356). The reading → REVERSED; meter status `REVERSED`, reference back to the reading's
   `previous_reference`, `carried_units` restored.
5. Statement version n+1 starts as a copy of version n's lines; the reversal lines are added. Bill `REOPENED`, number,
   month and cut-off unchanged (FR-12-358..360). Ticket link → APPROVED_NOT_PROCESSED.

**Corrected reading**: §4.4 acceptance with `source = CORRECTION` on the bill's tariff version (FR-12-363/364), then
post-reading settlement (which re-applies the advance FIFO, FR-12-354), version totals, bill CLOSED, ticket link →
PROCESSED (FR-12-368..370). Correction keys carry the correction number, so the replacement invoices never clash with
the originals.

**Earlier bills** are never reopened (FR-12-377..379): errors there go through GL adjustment (slice 3).
**Reference adjustment** (FR-13-209/210, -384): when an earlier reading error moves the reference of the current
meter, `POST …/meters/{id}/reference-adjustment {ticketId, newReference, reason}` (OPERATOR, SUPERVISOR, SA) records a
`REFERENCE_ADJUST` event and status `ADJUSTED`; refused while the account has an open bill; it never re-bills
consumption that was already billed (FR-12-385).

### 4.10 Dashboard, history and audit (FR-12 §59–§62, FR-13 §50–§53)

Dashboard data per org and zone: last and next Billing Month, task status, open bills, readings accepted and
remaining, mandatory months outstanding, discrepancies (FR-12-449..452). Audit: every task, confirmation, reading,
rejection, closure, correction, exclusion, adjustment and note change with user and time (FR-12-460..464,
FR-13-321..324). History is never rewritten by later master-data changes: bills keep the tariff version, zone,
premises and meter they were made with.

### 4.11 Reports in 3.0 (PO3 R5)

| Report | Content |
|---|---|
| **Customer Ledger & Statement** | per account: the statement versions with lines and balances, plus the live ledger lines since the last statement, the comparable balance and any discrepancy |
| **Billing Zone-wise Billing Summary** | per zone and Billing Month: task status, eligible, billed, excluded, Normal/Red counts, invoices and amounts by kind, consumption in the reporting unit (m³; litres for RO later; FR-12-457..459) |
| **Meter Reading & Billing Progress Report** | per zone: bills needing a reading, actual, automatic and manual estimates, rollovers, CWL confirmations, remaining, closed |
| Open Bills / Closed Bills / Pending Issues | the lists of §4.2 and §4.6 |

CSV now; Excel and PDF from the outputs slice (S11-R1-4 mapping):

| FR list | In 3.0 here | 3.1 Phase 1 (O12; PO2 Priority 03, PO3 R5) |
|---|---|---|
| FR-12-455 | Billing Zone-wise Billing Status, Monthly Billing Completion, Meter Reading Progress (in the Summary and Progress reports); Open Bills, Closed Bills, Pending Billing Issues (lists); Statement Balance Discrepancy (in Customer Ledger & Statement and the `discrepancy` list); Month-End Billing Readiness (slice 3's Month-End Readiness Report, fed by the billing `MonthEndBlocker`) | Bill Generation History, Actual and Estimated Meter Reading, Consumption Analysis, Fixed Charge, Consumption Charge, Normal Bill, Red Bill, Late Fee Invoice, Bill Service Fee, Bill Correction, Historical Meter Reading Adjustment, Recurring Task Exclusion History |
| FR-13-316 | Billing Zone-wise Meter Reading Progress (Progress report) | Meter Register, Installed and Disconnected Meter, the installation, replacement, repair, reinstallation and reading histories as reports (the screens of §4.10 stay), Meter Reader-wise Accepted Reading, Actual, Estimated, Automatic and Manual Estimation, Rollover, Consumption Warning, Zero Consumption, Water Consumption Analysis, Meter Reading Correction, Historical Meter Reading Adjustment |
| FR-14-320/321/322 | Statement Balance Reconciliation and Discrepancy (in Customer Ledger & Statement) | Monthly Statement History, Statement Posting, Not Posted and Posted Transactions, Statement Exclusion, Statement Adjustment, Monthly Statement Correction, Historical Statement Adjustment, Migrated Opening Balance Reconciliation |

The data for every deferred report is kept now (statement lines, marks, events, readings, histories).

## 5. Migration rules (handoff to the migration slice)

- Meters: one ACTIVE meter per CONNECTED water account, `MIGRATED`, with the v1 reference reading, digits from the
  tariff, and the last three **actual** monthly consumptions (estimates excluded) as reading history.
- `account_billing_state`: `cycle_no = 0`, `opening_statement_balance` = the v1 last bill balance per account. The
  account's opening-balance journal lines (slice 3 §4.6) are marked POSTED on a bill-less opening statement, and
  `opening_difference = opening_statement_balance − Σ those lines` (an explained difference; FR-14 §48.2).
- `item_cycle` of each opening charge item: `first_cycle_no = −(v1 age in cycles)`, so that its age on the first
  3.0 bill (cycle 1) is the v1 age plus one.
- Per zone: `first_billing_month` = the month after the zone's last v1 bill on or before 2026-12-31 (rev 7), and
  `monthly_bill_generation` on for non-water zones with running schedules (slice 2 amendment check passes).
- No v1 bill is migrated as an Open Bill: v1 open bills are closed in v1 before the 31 Dec cut-off (O8).

## 6. Contract changes

**`billing.api`** (new module `billing`):
- **Queries:** `BillQuery`, `StatementQuery`, `MeterQuery`, `ReadingQuery`, `BillTaskQuery`.
- **SPIs implemented:** `customers.api.spi.OpenBillGuard`, `MeterReadingGuard`, `OverdueQuery`,
  `DueStatusReassessor`, `BillingDependency` (slice 2); `platform.api.UnsyncedReadingsGuard` (slice 1);
  `ledger.api.spi.MonthEndBlocker`; `TicketLinkTarget` (type `BILL`, `METER`).
- **SPI defined here:** `billing.api.spi.MeterEvents` (§4.1; SR slice; fake in `billing.testfixtures`).
- **Calls:** slice 5 `SystemInvoices`, `ChargeItems`, `InstalmentBilling`, `RecurringBilling`; slice 6
  `AdvanceSettlement`, `CustomerAdvances`; slice 4 `ReceivedChequeQuery`; slice 3 `PostingApi`, `StatementFeed`,
  `CoaQuery`; slice 2 `TariffCalculator`, `TariffQuery`, `ZoneQuery`, `CustomerAccountQuery`; slice 1
  `DocumentNumbers`, `SettingsQuery`, `SupportTicketApi`, password confirmation.
- **Carry-over** (rev 7, spec 26 §4.6; MB11-14): v1 readings taken after the extract are imported as readings with
  `source = MIGRATION`; a bill task run at an org's go-live for a month before it has `bill_task.carry_over = true`, and
  `BillClosed` carries `carryOver`.
- **Output providers** (rev 6, spec 25 §0): this slice's existing document data, reports and dashboard data are
  delivered as `platform.api.output` `DocumentDataProvider`, `ReportProvider` and `IndicatorProvider` implementations;
  no new data or rule.
- **Events:** `BillTaskCompleted`, `BillGenerated`, `BillClosed`, `BillReopened`, `ReadingAccepted`,
  `StatementDiscrepancy`, `MeterChanged`. `BillClosed` carries `billId`, `statementVersionId` and `versionNo` (rev 5,
  spec 24 §4.3), so a consumer renders exactly the closed version.
- **`AttentionSource`** (rev 4, spec 24 §4.8; MB11-13): zones with Open Bills, zones without a COMPLETED task for the
  previous Billing Month, open statement discrepancies, billing month-end blockers (FR-28-195..198).
- **Ledger symbols used:** roles `CUSTOMER_RECEIVABLE`, `CUSTOMER_ADVANCE`; the billing types of AE-002..009, AE-011
  and AE-100..102 (slice 3 §4.8).
- **Setting:** `meter.serial_required` (ORG, SA, false).

**Release gating:** `MeterEvents` callers come with the SR slice; until then the SR slice's fake is used in tests
only. `OpenBillGuard`, `MeterReadingGuard`, `UnsyncedReadingsGuard`, `BillingDependency` and the month-end blocker are
mandatory in non-test profiles (slices 1–3 already refuse to start without them).

**`ErrorCode` additions:**
- 409: `METER_STATE_INVALID`, `BILL_PENDING_ISSUES`, `BILL_SUMMARY_STALE`, `BILL_CONFIRMATIONS_MISSING`,
  `OPEN_BILL_EXISTS`, `OPEN_BILLS_IN_ZONE`, `BILL_NOT_CORRECTABLE`, `CORRECTION_IN_PROGRESS`.
  `ZONE_BILL_GENERATION_REQUIRED` is added by C2-01 (slice 2 rev 24) and reused here.
- 422: `READING_REQUIRED`, `READING_BELOW_REFERENCE`, `CWL_CONFIRMATION_REQUIRED`, `MANUAL_ESTIMATE_NOT_ALLOWED`,
  `READING_OUT_OF_RANGE`, `BILLING_MONTH_INVALID`, `BILLING_DATE_INVALID`, `METER_SERIAL_REQUIRED`.

## 7. Task cards

| Card | Scope | Days | Prerequisites |
|---|---|---|---|
| MB11-01 | Contracts, `MeterEvents` and fake, `ErrorCode`, ledger symbol check with L3-01 (§6) | 1.0 | L3-01, C2-01, IN5-01, RC6-01 |
| MB11-02 | Schema, RLS, triggers; `validate-schema.sh` green (§3) | 1.5 | MB11-01, PI3-04 |
| MB11-03 | `billing.calc`: consumption, rollover, protection, carried units, estimation; property tests (§4.4) | 2.5 | MB11-01 |
| MB11-04 | Meters, serial setting, `MeterEvents` with immediate invoices, history (§4.1) | 2.5 | MB11-02, MB11-03, IN5-08 |
| MB11-05 | Bill Task readiness, pending issues, months and dates, confirmations, summary, notes, skips, start (§4.2) | 3.0 | MB11-02, C2-04, C2-05, CB4-06, IN5-09, PI3-08 |
| MB11-06 | Account run: pre/post settlement, due/overdue, late fee, service fee, instalments, recurring, one post, resume, finish (§4.3) | 4.0 | MB11-05, IN5-07, IN5-08, RC6-05 |
| MB11-07 | Statements: feed, marks, version 1, categories, adjustments, exclusions, reconciliation, discrepancies (§4.6) | 3.5 | MB11-06, L3-07, L3-10 |
| MB11-08 | Reading acceptance (web), invoices, post-reading settlement, closure job (§4.4) | 3.0 | MB11-04, MB11-07 |
| MB11-09 | Meter Reading App API: download, sync, results, sync status, guard, progress (§4.5) | 3.0 | MB11-08, PI3-06 |
| MB11-10 | Bill correction, versions, reference adjustment (§4.9) | 3.0 | MB11-08, IN5-08, RC6-03, PI3-10 |
| MB11-11 | Guards, reassessment, `BillingDependency`, month-end blocker (§4.7) | 1.5 | MB11-06, L3-06 |
| MB11-12 | Bill Simulator (4 to 8 digits), Special Notes, per-org late-fee head configuration (D-S3-156; §4.8, §3) | 1.5 | MB11-03, C2-05 |
| MB11-13 | Dashboard, audit, the three essential reports and the lists (§4.10, §4.11) | 2.5 | MB11-08 |
| MB11-14 | Migration hooks: meters, opening statement, item ages, zone months (§5) | 1.5 | MB11-07, L3-11 |
| MB11-15 | E2E, concurrency and hardening (§8) | 2.0 | MB11-09, MB11-10, MB11-11, MB11-13 |
| MB11-16 | Reconcile the Priority 02 Meter Serial Rules into the serial validation of §4.1 (rev 8, spec 27) | 0.5 | MB11-04; client input Priority 02 (by 8 Jan) |

Total 36.0 days. The amendments of §0 are done by C2-04, L3-07, L3-10, IN5-09, RC6-03 and RC6-05 within their
estimates (each is a few hours).

## 8. Acceptance

1. **Start refuses partial runs:** one CONNECTED water account without a meter → `BILL_PENDING_ISSUES`; fixing it
   lets the task start with every eligible account.
2. **One bill per account and month:** a second ORIGINAL task for the zone and month is refused; a SUPPLEMENTARY task
   bills only the account that moved in; resume after a crash between B and C creates no duplicate.
3. **Late fee, PO2 F1 table:** items of 1–7 overdue cycles with the example rows → RED, one LKR 375.00 invoice; PO3 R8
   amounts → 72.38; Fixed Amount → one fee for three overdue items.
4. **Age:** an invoice issued after bill 5 is not overdue on bill 6 and overdue (1 cycle) on bill 7 with
   `due_cycles = 1`.
5. **Pre-bill advance:** an advance clears the oldest item before classification, so the bill is NORMAL; unbilled
   instalments are untouched.
6. **Statement continuity:** previous closing + lines + adjustments = closing; the comparable ledger balance matches;
   a manual journal excluded by the SA shows as an explained difference and never on a statement.
7. **Cut-off:** a receipt after bill generation is not on the Open Bill and is on the next one; the reading invoices
   and post-reading utilisation are on the Open Bill.
8. **First reading wins:** web and app readings for the same bill: one ACCEPTED, the other `DUPLICATE`, one pair of
   invoices.
9. **Rollover and protection:** 4 digits, reference 9,990, reading 5 → needs confirmation, 15 units; after two
   estimates a lower actual above the last actual bills 0 and keeps the reference.
10. **Estimation:** history 10, 12, 14, 30 (latest) → automatic 12; manual refused while automatic exists.
11. **Correction:** latest Closed Bill with its consumption invoice half paid: reversal moves the paid half to an
    advance, the corrected reading re-settles it, the bill number is unchanged and version 2 is the only printable
    one; an earlier bill is refused.
12. **Guards:** tariff revision refused while a task is RUNNING; month-end refused with an Open Bill and with a
    mandatory zone missing its month.
13. **Non-water:** a migrated schedule line is billed, no late fee or service fee, the bill CLOSED at once.
14. **App scope:** a reader whose zone was removed gets `REJECTED` on sync; the SA guard reports pending readings.
15. **Receipt reversal:** a receipt shown on bill 5 and reversed before bill 6 appears once on bill 6 as a reversal
    line; bill 5's version is unchanged; bill 6 reconciles.
16. **Meter events:** a `replace` with `invoiceNow = true` adds its invoice lines to the SR's one `post`; the same SR
    work order retried returns `ALREADY_APPLIED` and no second invoice; an Open Bill refuses every event.
17. **Lock race:** Bill Task start and a tariff revision of the same zone, started together, both finish or one
    waits; neither deadlocks (tariff then zone in both).
18. **Late fee per org** (D-S3-156): Fixed Charge Revenue eligible in org A and not in org B; the same overdue
    fixed charge item adds a late fee in A and none in B; changing A's setting leaves B's unchanged.
19. **Eight digits:** reference 99,999,990, reading 5 → potential rollover, 15 units after confirmation.
20. **Statuses:** a `DISCONNECTED_CUSTOMER_REQUEST` water account and an INACTIVE non-water account without a
    schedule are excluded and counted; ACTIVE, PENDING and INACTIVE non-water accounts with a migrated schedule are
    each billed for their instalment only.

## 9. Open points (each has a default and does not block a card)

| # | Point | Default |
|---|---|---|
| O1 | `tariff_version.overdue_cycles` (slice 2) | not used by 3.0 billing; `due_cycles` drives D-S3-106; confirm with the PO |
| O2 | Statement number format (FR-12-199/200) | slice 1 BILL number (PO2 F3) |
| O3 | ~~Late-fee eligibility of org-only revenue heads~~ | **Closed** (PO4 Q8): per org for each of its revenue heads; D-S3-156 |
| O4 | Estimation rounding (FR-12 §64.4) | half-up to whole units |
| O5 | Special Note permissions (FR-12 §64.4) | OPERATOR and SUPERVISOR create and edit; SA too |
| O6 | Several meter events of one month (FR-12 §64.4) | carried units add to the next monthly reading; immediate invoices bill their own units |
| O7 | Statement adjustment identification and cancellation (FR-14 §48.3) | UUID plus monthly display number later from the outputs slice; cancel while PENDING only |
| O8 | v1 open bills at cut-off | closed in v1 before the extract; the migration slice reports any left |
| O9 | Recurring skip versus FR-11-317 | the explicit FR-12 §23 skip is allowed; silent omission is impossible |
| O10 | Exclusion of a journal touching several accounts (FR-14 §48.3) | all its customer lines are excluded |
| O11 | Mandatory zone with no eligible accounts | its task completes empty and satisfies the month |
| O12 | Reports beyond §4.11 | 3.1 Phase 1 (PO3 R5 minimum set) |
