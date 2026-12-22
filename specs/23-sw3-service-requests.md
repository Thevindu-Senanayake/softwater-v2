# 23 — Softwater 3.0: Service Requests and Work Orders

Status: DRAFT rev 6 (2026-12-14; rev 6 the PO round 4 account statuses, slice 2 D-S3-153; rev 5 the Priority 02 category card, spec 27; rev 4 output providers, spec 25), after review round 1 (S13-R1-1, -3, -4, -5 accepted; -2 partly); rev 3 the
notification hooks (spec 24). Slice 13 of the
3.0 spec rewrite. Depends on slices 1–12
(`11-…` to `22-sw3-agency.md`).
Release target: 3.0 go-live **2027-01-31**.

## 0. Relation to existing specs

**Requirements:**
- Client: FR-10 (Service Request & Work Order Management); FR-19 §24 (FR-19-110..118, combined GI, SI and MCN
  processing); FR-09-042..048 (disconnection, reconnection fee, reconnection settlement); FR-13 §9–§14 through
  slice 11.
- PO1: Q10/Q11 (`SR-0000125`, `WO-0000125`, monthly references).
- PO2: A4 (a simplified but operational SR and WO facility is mandatory in 3.0: disconnections, reconnections and
  meter changes with mandatory readings, charges, settlements and connection status updates), D2 (no SR-specific
  reversal; corrections through governing modules), Priority 02 (Service Request Categories, Meter Serial rules),
  Priority 03 (outputs and reports).
- PO3: R3 (3.0: registration, **at most one** work order, employee assignment, six resolutions — New Connection
  Installed, Disconnected (non-payment or customer request), Reconnected, Meter Replaced, Meter Repaired, Other — and
  the GI, SI and MCN links with every reading, charge, settlement and connection-status validation; the four
  transfers and supply-type change are 3.1 Phase 1, by Support Ticket meanwhile), R5 (no SR report in the minimum
  set).

**Superseded FR text** (precedence PO3 > PO2 > PO1 > FR):
- FR-10-142 Ownership, Premises and Tariff Transferred and Supply Type Changed are not SR resolutions in 3.0; the SA
  does them through the Support Ticket procedure (slice 2 D-S3-27). FR-10-086 (work order mandatory for them) and
  slice 2 `ServiceRequestAuthorization` wait for 3.1 Phase 1.
- FR-10-142 Service Line Repaired and Main Line Repaired are recorded as the **Other** resolution with that outcome
  label (PO3 R3 names six resolutions); they change no connection, meter or billing record (FR-10-260..267).

**Task disposition:** the held row `INV-8` (complaint workflow, v1 brief) is WITHDRAWN and replaced by SR13-01..12
(`specs/sw3-task-disposition.csv`).

**This slice owns:** issue categories and their overdue periods (global, SA); service requests (registration,
duplicate warning, priority, status, duration and overdue alerts, cancellation, closure, follow-up); the work order
(actions, employee assignments, committee records, history, printable data); the six resolutions and their
orchestration of slices 2, 5 and 11; the combined GI + SI + MCN processing of FR-19-115..118; the SPIs agreed slices
declared for "the SR slice" (`ServiceRequestLink`, `ServiceRequestMaterials`); SR dashboard data; the SR
`TicketLinkTarget`.

**Does not own:**

| Item | Owner |
|---|---|
| Account status and lifecycle API, employees, transfers by ticket | slice 2 |
| Goods and service invoices, system invoices (consumption, fixed, reconnection fee), charge items | slice 5 |
| MCN, Internal Stock Return, stock | slice 10 |
| Meters, meter events, readings, Open Bill guard, overdue balances | slice 11 |
| Receipts collecting amounts before reconnection | slice 6 |
| Printable Work Order layout and PDF | outputs slice (this slice supplies the data) |
| SR registration and closure SMS | notifications slice (this slice publishes the events) |
| v1 complaints history | migration slice (§5) |

**Amendments to agreed slices** (additive, made in the same commit as this rev, each marked in its spec):

| Slice | Change | Card |
|---|---|---|
| 2 (rev 20) | `CustomerAccountLifecycleApi.lockForChange(orgId, accountId)`: zone row `for share`, then the account row `for update` (slice 2 §4.6 order), returning the account's status, supply type and zone; `connect`, `disconnect` and `reconnect` on an account so locked take no further lock; the `disconnect` row no longer says slice 5 issues the fee from the event: the caller issues it in its transaction (slice 5 `ReconnectionFee`) | C2-08 |
| 5 (rev 6) | `ReconnectionFee.prepare(orgId, accountId, disconnectionRef, date)` returns the AE-009 draft from the tariff version in force (none when the fee is 0) and `apply(prepared, batch)`, for the caller's transaction; the outbox consumer of `CustomerAccountDisconnected` is withdrawn (S13-R1-1). `InvoiceBatchContribution.lockBatches(orgId, batchIds)` locks the batch rows `for update` in ascending id before any `prepare` of the same transaction; `InvoiceQuery.bySr(orgId, srId)` lists the SR's batches with status and their invoices | IN5-05, IN5-11 |
| 11 (rev 3) | every `MeterEvents.prepare*` locks the account's open charge items (`ChargeItems.lockOpen`) right after the meter rows and before the system invoice path, so the caller checks balances under them | MB11-04 |
| 10 (rev 4) | `StockLocks.lockForCombined(orgId, pairs)` (warehouses `for share` → items `for share` → every usable batch row of the (warehouse, item) pairs `for update`, ascending); prepares in one transaction are **cumulative** per batch row (FR-19-115/116, FR-10-326..328); `InventoryQuery.mcnsBySr(orgId, srId)` lists the SR's MCNs and their ISRs | IV10-07, IV10-09, IV10-14 |

## 1. Decisions

| ID | Decision | Source |
|---|---|---|
| D-S3-123 | **Six resolutions in 3.0**, one per SR, each completed in one transaction with one `post` (when it posts) that applies every system update it needs, including the reconnection fee, or nothing. There is no "pending system update"; an Open Bill refusal leaves the SR open for a later attempt (FR-10-147..160). | PO3 R3, PO2 A4 |
| D-S3-124 | **At most one work order per SR**, optional for the six resolutions; it is updated in place with history and never renumbered; it freezes when the SR closes. | FR-10-081..117, PO3 R3 |
| D-S3-125 | **Arrears** for disconnection eligibility are the account's overdue balance from slice 11 `OverdueQuery` (D-S3-106): non-payment needs it positive; customer request needs it zero. Reconnection needs **no charge item with an unsettled amount** (unbilled instalments are not charge items). Provisional cheques settle nothing until confirmed (slice 6). | FR-10-180..196, -221..229, FR-09-047/048 |
| D-S3-126 | **Resolution lock order:** SR row → work order row → `lockForChange` (zone `for share` → account `for update`) → `MeterEvents.prepare*` (zone re-entrant → Open Bill check → meter rows → open charge items → slice 5 system invoice path and counters) → `ReconnectionFee.prepare` on the same path → balance checks as plain reads under those locks. Zone → meter → charge items is the order of reading capture and bill correction (slice 11 §4.4, §4.9), so a resolution and a correction of the same account serialise on the meter row. The Other resolution and accounts without a meter event take only the first three. | D-S3-35, slice 2 §4.6, slice 11 §4.1 |
| D-S3-127 | **Combined GI + SI + MCN processing is one transaction with one `post`**, in this order: all invoice batch rows (ascending) → SR row → stock pre-lock (`StockLocks.lockForCombined`) → each `InvoiceBatchContribution.prepare` → `McnCommands.prepareForSr` → `post` → the applies. Stock checks are cumulative across the prepares. | FR-19-110..118, FR-10-295..333, slice 5 §4.1, slice 10 §4.6 |
| D-S3-128 | **Closed and cancelled SRs are frozen.** `ServiceRequestLink` and `ServiceRequestMaterials` refuse them, so no transaction can be linked afterwards; cancellation is refused once a resolution is completed or any linked batch or MCN is processed. | FR-10-361..384 |

## 2. Scope

| Area | In 3.0 | Not in 3.0 |
|---|---|---|
| Registration | four types, categories, sources, priority, customer or location, nearby premises, duplicate warning | Meter Reader and Agent registration (FR-10-011) |
| Work order | one per SR; actions; employees; committee records; history; printable data | field app, real-time updates, digital signatures, e-approval |
| Resolutions | New Connection Installed, Disconnected (non-payment, customer request), Reconnected, Meter Replaced, Meter Repaired, Other (incl. Service Line / Main Line Repaired) | ownership, premises, tariff transfer, supply-type change (3.1 P1; ticket meanwhile) |
| Transactions | GI, SI, MCN linked, separately or combined; ISR through slice 10 | SR-specific reversals; used-material recovery |
| Closure | summary, closure, cancellation, follow-up | reopening |
| Reports | dashboard counts and lists | FR-10-412 reports: 3.1 Phase 1 (PO2 Priority 03, PO3 R5) |

## 3. Data model (schema `servicerequest`)

Standard tenant RLS unless stated.

| Table | Columns and rules |
|---|---|
| `issue_category` | **Global reference** (slice 1 family). `id`, `code`, `name`, `sr_types` (set of `CUSTOMER_REQUEST`, `CONNECTION_METER`, `DISTRIBUTION_LINE`, `OTHER`), `customer_kinds` (set of `WATER`, `NON_WATER`), `overdue_days`, `active`. Seeded with the 21 FR-10-034 categories; Priority 02 replaces the seed. |
| `service_request` | `id` (from the client idempotency key, unique per org), `org_id`, `sr_no` (`SR-0000125`) and `sr_monthly` (slice 1, type SR, by `registered_on`), `type`, `category_id`, `source` (`TELEPHONE`, `WRITTEN`, `IN_PERSON`, `ONLINE`, `INTERNAL`, `OTHER`), `description`, `priority` (`LOW`, `NORMAL` default, `HIGH`, `URGENT`), `account_id` (mandatory for CUSTOMER_REQUEST and CONNECTION_METER), `nearby_account_id`, `location`, `requester_name`, `requester_contact`, `related_sr_id` (follow-on work, FR-10-375), `status` (`OPEN`, `IN_PROGRESS`, `RESOLVED`, `CLOSED`, `CANCELLED`), `duplicate_ack bool`, `registered_at`, `registered_by`, `closed_at`, `closed_by`, `duration_seconds` (set at closure), `cancel_reason`, `cancelled_at`, `cancelled_by`, `version`. |
| `sr_history` | Append-only: `sr_id`, `field` (`STATUS`, `PRIORITY`, `CATEGORY`, `DESCRIPTION`, …), `old`, `new`, `by`, `at`. |
| `work_order` | `id`, `org_id`, `sr_id` **unique** (one per SR), `wo_no` (`WO-0000125`) and `wo_monthly` (slice 1, type WO), `required_action` (`MAINTENANCE`, `EXECUTIVE_COMMITTEE`, `COMPUTER_OPERATOR`, `ACCOUNTS_CLERK`, `VERIFICATION`, `OTHER`), `action_note`, `notes`, `created_by`, `created_at`, `version`. |
| `wo_assignment` | `work_order_id`, `employee_id`, `assigned_at`, `assigned_by`, `removed_at`, `removed_by`. |
| `wo_committee_record` | `work_order_id`, `meeting_date`, `decision_date`, `decision`, `decision_ref`, `notes`, `recorded_by`, `at`. |
| `wo_history` | Append-only change history of the three tables above. |
| `resolution` | `sr_id` PK (one per SR), `org_id`, `kind` (`NEW_CONNECTION_INSTALLED`, `DISCONNECTED_NON_PAYMENT`, `DISCONNECTED_CUSTOMER_REQUEST`, `RECONNECTED`, `METER_REPLACED`, `METER_REPAIRED`, `OTHER`), `outcome_label` (for OTHER: `SERVICE_LINE_REPAIRED`, `MAIN_LINE_REPAIRED`, `OTHER`), `resolution_date`, `description`, `details jsonb` (readings, serials, choices), `before jsonb`, `after jsonb` (FR-10-150), `meter_event_ids`, `invoice_ids`, `posting_batch_id`, `by`, `at`. Insert-only. |
| `sr_processing` | Combined processing runs: `id` (idempotency key), `sr_id`, `invoice_batch_ids`, `mcn_document_id`, `summary_hash`, `duplicate_ack`, `posting_batch_id`, `by`, `at`. |
| `sr_follow_up` | `sr_id`, `outcome` (`INFORMED`, `BUSY`, `NO_ANSWER`, `NO_RESPONSE`, `UNABLE_TO_CONTACT`), `feedback`, `by`, `at`. |

## 4. Behaviour

### 4.1 Roles (FR-10 §2)

OPERATOR and SUPERVISOR register, process, resolve, close and cancel in scope; the SYSTEM_ADMINISTRATOR everything and
issue categories (`*_ADMIN`, slice 1 §4.4); OBSERVER and MONITOR read. METER_READER and AGENT have no SR access
(FR-10-011). No SA approval for ordinary SRs (FR-10-009).

### 4.2 Issue categories (FR-10 §4)

SA adds, edits, activates and deactivates categories and sets their SR types, customer kinds and `overdue_days`.
Inactive categories are not offered for new SRs; existing SRs keep theirs (FR-10-036/037).

### 4.3 Registration (FR-10 §5–§9)

`POST /v1/orgs/{org}/service-requests {idempotencyKey, type, categoryId, source, description, priority?, accountId?,
nearbyAccountId?, location?, requester?, relatedSrId?, acknowledgeDuplicate?}`:
- **Validation:** category active and allowed for the type and the account's kind; account mandatory for
  CUSTOMER_REQUEST and CONNECTION_METER; CONNECTION_METER only for water accounts (FR-10-020..023); accounts of the
  org only. The nearby account is a location reference only and never the responsible account (FR-10-054..057).
- **Duplicate warning** (FR-10-062..066): with an account, the transaction first takes
  `pg_advisory_xact_lock(hashtext('sr-dup:' || org_id || account_id || category_id))` (S13-R1-3), then looks for
  another unclosed SR with the same account and category → 409 `SR_DUPLICATE_WARNING` listing them; re-sending with
  `acknowledgeDuplicate = true` registers and stores the flag. Two concurrent registrations for the same pair are
  therefore serialised: the second sees the first and warns.
- **Number:** `DocumentNumbers.allocate(SR, today)`; status OPEN; `ServiceRequestRegistered` (ASYNC) for the SMS
  (§4.10).
- **Customer view** (FR-10-049..053): slice 2 `CustomerAccountQuery.profile` and slice 11 balances, read only.
- **Priority, category and description** may change until closure, with history (FR-10-058..061).

### 4.4 Status, duration and overdue (FR-10 §10–§11)

OPEN → IN_PROGRESS on the first work order, assignment, linked transaction or explicit start; OPEN or IN_PROGRESS →
RESOLVED by a completed resolution; RESOLVED → CLOSED by closure; OPEN or IN_PROGRESS → CANCELLED. Every change writes
`sr_history`. Duration is `now − registered_at` while unclosed and frozen at closure. **Overdue** is a computed alert
(`now − registered_at > category.overdue_days` while unclosed), never a status and never an automatic action
(FR-10-073..080).

### 4.5 Work order (FR-10 §12–§18; D-S3-124)

- `POST …/service-requests/{id}/work-order` creates it (SR not CLOSED or CANCELLED; a second one → 409
  `WORK_ORDER_EXISTS`); `DocumentNumbers.allocate(WO, today)`.
- `PATCH …/work-order` changes the required action and notes; assignments add or remove employees after
  `EmployeeQuery.requireAssignable` (slice 2; `EMPLOYEE_NOT_ASSIGNABLE`); employees need no user account
  (FR-10-103..105); committee records are added by OPERATOR (FR-10-107..111). Every change writes `wo_history`; the
  number never changes.
- **Printable data** (FR-10-118..137) for the outputs slice: org, WO and SR fields, customer and premises fields,
  meter fields (for a reconnection the removed meter's serial and final reading from slice 11), recorded materials
  (`InvoiceQuery.bySr`, `InventoryQuery.mcnsBySr`) or blank sections, signatures as blank sections. Reprints keep the
  number and post nothing.

### 4.6 Resolutions (FR-10 §19–§32; D-S3-123, -125, -126)

`POST …/service-requests/{id}/resolution/preview` returns the before/after view (FR-10-150), the amounts that will be
invoiced and the eligibility results, with a `previewHash` over all of them; `POST …/resolution {kind,
resolutionDate, description, details, previewHash, idempotencyKey}` (OPERATOR, SUPERVISOR or SYSTEM_ADMINISTRATOR in
scope) is the confirmation (FR-10-150/151; S13-R1-5) and runs one transaction. After step 4 the
preview is recomputed from the locked rows; a different hash → 409 `SR_PREVIEW_STALE` and nothing is written:

1. Lock the SR row `for update` (OPEN or IN_PROGRESS, no resolution yet, else `SR_NOT_RESOLVABLE`), then the work
   order row if any.
2. For account resolutions: `lockForChange(orgId, accountId)` (slice 2 rev 20) and the status rules of the table
   below (`RESOLUTION_NOT_ELIGIBLE` with the reason). Water-only resolutions are refused for non-water accounts
   (FR-10-145).
3. `MeterEvents.prepare*` (slice 11 §4.1, rev 3) with `SrRef(srId, srNo, workOrderId, resolutionDate)`; slice 11
   refuses with `OPEN_BILL_EXISTS` while the account has an Open Bill (FR-10-153..160), validates readings and
   rollover, and leaves the meter rows and the account's open charge items locked.
4. The balance rules of the table, as reads under those locks (`OverdueQuery`, slice 11; open charge items, slice 5);
   the event's own new invoices are not yet charge items, so "before the final charges" holds
   (`RESOLUTION_NOT_ELIGIBLE`; nothing has been written).
5. Disconnection for non-payment only: `ReconnectionFee.prepare(orgId, accountId, disconnectionRef = srId,
   resolutionDate)` (slice 5 rev 6), after the meter event's system invoices (same charge item and counter path).
6. One `post` with the meter event's `journalLines` and the fee's lines under `sourceEventKey = SRR:<srId>` (none
   when there are no lines; then nothing posts).
7. `MeterEvents.apply(prepared, batch)`, `ReconnectionFee.apply`; the slice 2 lifecycle change on the locked account;
   insert `resolution`;
   SR → RESOLVED; `ServiceRequestResolved` (ASYNC).

| Resolution | Eligibility (status in step 2, balance in step 4) | Meter event | Account |
|---|---|---|---|
| New Connection Installed | water account PENDING; connection fee need not be settled (FR-10-167) | `prepareInstall` (installation type, serial per `meter.serial_required`, initial reading) | `connect` → CONNECTED |
| Disconnected, non-payment | CONNECTED; `OverdueQuery` overdue balance > 0 (FR-10-180..183) | `prepareRemove` (final reading mandatory; `chargeFixed` chosen by the user, FR-10-203..206) | `disconnect(NON_PAYMENT)` → `DISCONNECTED_NON_PAYMENT` (slice 2 D-S3-153); the reconnection fee in the same `post` (step 5; FR-10-185..189, AE-009, `RCF:<srId>`) |
| Disconnected, customer request | CONNECTED; overdue balance = 0 before the final charges (FR-10-190/191) | `prepareRemove` (final reading mandatory; `chargeFixed` chosen by the user, FR-10-192, -203..206; S13-R1-4) | `disconnect(CUSTOMER_REQUEST)` → `DISCONNECTED_CUSTOMER_REQUEST`; no reconnection fee (FR-10-196) |
| Reconnected | DISCONNECTED; no charge item with an unsettled amount (FR-10-222..225) | `prepareReinstall` (shows the removed meter, FR-10-230; initial reading mandatory) | `reconnect` → CONNECTED; no new reconnection fee (FR-10-226/227) |
| Meter Replaced | CONNECTED, ACTIVE meter | `prepareReplace` (`invoiceNow` chosen by the user, FR-10-247..250) | unchanged |
| Meter Repaired | CONNECTED | `prepareRepair` | unchanged; reading changes only by ticketed correction (FR-10-257..259) |
| Other (incl. Service / Main Line Repaired) | account optional | none | unchanged |

The immediate invoices are dated by the resolution date in an open period and belong to the current Billing Month
(slice 11 §4.1, FR-10-197..213). Billing suspension after disconnection and resumption after reconnection are
slice 11's eligibility rules (FR-10-214..220). A retry with the same key returns the stored resolution; the meter
event's derived id and slice 3 D-S3-33 make it idempotent.

### 4.7 Linked transactions and combined processing (FR-10 §35–§43, FR-19-110..118; D-S3-127)

- **Separately:** a goods or service invoice batch with `sr_id` (exactly one account, the SR's responsible account,
  FR-10-301) through slice 5's normal endpoint, or an MCN with the SR through slice 10's, any time while the SR is
  unclosed, before or after the resolution (FR-10-298..300). They call the SPIs of §4.8.
- **Combined** (`POST …/service-requests/{id}/transactions/preview` and `POST …/transactions {idempotencyKey,
  invoiceBatchIds, mcnDocumentId?, acknowledgeDuplicates, summaryHash}`): the preview returns the consolidated summary
  of FR-10-329/330 (items, quantities, stock costs per transaction and in total, invoice amounts, concessions and
  surcharges, service invoices by revenue head, the overlap warning of FR-19-110..114) and its hash. The command:
  1. `InvoiceBatchContribution.lockBatches(orgId, invoiceBatchIds)` (slice 5 rev 6);
  2. the SR row through `ServiceRequestLink.lockUnclosed` (held to the end);
  3. `StockLocks.lockForCombined(orgId, pairs of every GI line and MCN line)` (slice 10 rev 4);
  4. `InvoiceBatchContribution.prepare` for each batch, then `McnCommands.prepareForSr`; the stock checks are
     cumulative, so the combined quantity can never exceed the stock (`STOCK_INSUFFICIENT`); an overlap without
     `acknowledgeDuplicates` → 409 `SR_MATERIAL_OVERLAP`; a summary that changed → 409 `SR_PREVIEW_STALE`;
  5. one `post` of every draft with `sourceEventKey = SRT:<processingId>`;
  6. each `InvoiceBatchContribution.apply` and `McnCommands.applyForSr`; insert `sr_processing`.
- **Non-chargeable work** needs no invoice (FR-10-292..294); a SR without an account may have MCNs only
  (FR-10-302).
- **Returns:** unused MCN materials go back by Internal Stock Return in slice 10 (FR-10-334..341). Removed meters are
  recorded by slice 11 and create no stock (FR-10-342..345).
- **Corrections** of posted transactions use the governing modules (FR-10-359/360, PO2 D2); the SR offers none.

### 4.8 SPIs implemented here

| SPI | Contract |
|---|---|
| `invoice.api.spi.ServiceRequestLink.lockUnclosed(orgId, srId, accountId)` (slice 5) | locks the SR row `for update` (re-entrant in one transaction); refuses another org (`SR_NOT_FOUND`), a CLOSED or CANCELLED SR (`SR_CLOSED`), and an account other than the SR's responsible account (`SR_ACCOUNT_MISMATCH`); marks the SR IN_PROGRESS if OPEN |
| `inventory.api.spi.ServiceRequestMaterials.lockUnclosed(orgId, srId)` and `materialsOnRequest(orgId, srId)` (slice 10 §4.6) | the same lock and refusals; returns `{srId, srNo, accountId?, status}`; `materialsOnRequest` sums the issued goods invoices (`InvoiceQuery.bySr`) and processed MCNs net of ISRs (`InventoryQuery.mcnsBySr`) per item |
| `TicketLinkTarget` (slice 1, type `SERVICE_REQUEST`) | a ticket may reference an unclosed SR; closing the ticket never resolves or closes it (FR-10-400..405) |

The fakes in `invoice.testfixtures` and `inventory.testfixtures` are retired from `fakes.csv` when SR13-07 lands;
the release gating of slices 5 and 10 then passes.

### 4.9 Closure, cancellation, follow-up (FR-10 §44–§46; D-S3-128)

- **Closure summary** (FR-10-368): SR, work order, actions, employees, committee records, resolution with before and
  after, meter events, invoices and their settlement status, MCNs and ISRs, durations. Closure needs a completed
  resolution (FR-10-361); settlement of invoices is not needed (FR-10-366); confirm → lock the SR row, CLOSED, closed
  fields and duration; `ServiceRequestClosed` (ASYNC, SMS). Closed SRs are never reopened or edited; further work is a
  new SR with `related_sr_id` (FR-10-372..376).
- **Cancellation** (FR-10-377..384; S13-R1-2): reason mandatory; lock the SR row (OPEN or IN_PROGRESS, so no
  resolution exists); refused (`SR_HAS_TRANSACTIONS`, listing them) while an effect still needs correction:
  - an MCN whose issued quantity is not fully returned by Internal Stock Returns (`InventoryQuery.mcnsBySr` gives both;
    the ISR of slice 10 §4.6 is the correction that clears it);
  - any processed invoice batch (`InvoiceQuery.bySr`): 3.0 has no general invoice reversal (slice 5 §0, PO2 D2), so a
    processed invoice can never be corrected away; such an SR ends with the Other resolution and closure instead.
  Unprocessed drafts linked to it are left for their owners to delete. Cancellation reverses nothing.
- **Follow-up** on CLOSED SRs only: outcome, feedback, user and time; any number; never changes the SR.

### 4.10 SMS, month-end, dashboard, audit (FR-10 §47–§53)

- **SMS events** (FR-10-394..399): availability is the notifications slice's event register (`SR_REGISTERED`,
  `SR_CLOSED`, SA, default off until the Priority 03 templates arrive; O3; rev 3 replaces the earlier `sr.sms.*`
  settings). It consumes `ServiceRequestRegistered` and `ServiceRequestClosed` for SRs with an account; a send failure
  never affects the SR.
- **`AttentionSource`** (rev 3, spec 24 §4.8): overdue SRs (§4.4) for the org's users.
- **Month-end** (FR-10-406..408): open SRs never block month-end; this slice registers no `MonthEndBlocker`.
- **Dashboard** (FR-10-409..411): counts by status and overdue, with links to the lists.
- **Profile and audit** (FR-10-415..422): profile with every related record; `sr_history`, `wo_history` and the
  resolution rows are the audit trail; nothing is deleted.

## 5. Migration rules (handoff to the migration slice)

- v1 complaints → `service_request` rows with status CLOSED or CANCELLED as in v1 (open v1 complaints are imported
  OPEN with no work order), `legacy` number kept in `description`, categories mapped to the seeded list or OTHER.
- No v1 resolution is replayed: meter and account states come from slices 2 and 11 migration.
- SR and WO numbering starts per org at the agreed start (slice 1 §4.6).

## 6. Contracts (task SR13-01)

**`servicerequest.api`** (new module `servicerequest`):
- **Queries:** `ServiceRequestQuery` (`get`, `list`, `profile`, `dashboard`), `IssueCategoryQuery`.
- **SPIs implemented:** `invoice.api.spi.ServiceRequestLink` (slice 5), `inventory.api.spi.ServiceRequestMaterials`
  (slice 10), `TicketLinkTarget` (slice 1).
- **Calls:** slice 1 `DocumentNumbers` (SR, WO), `SettingsQuery`; slice 2 `CustomerAccountQuery`,
  `CustomerAccountLifecycleApi` (amended), `EmployeeQuery`; slice 3 `PostingApi`; slice 5 `ChargeItems`,
  `InvoiceBatchContribution` (amended), `InvoiceQuery` (amended); slice 10 `McnCommands`, `StockLocks` and
  `InventoryQuery` (amended); slice 11 `MeterEvents`, `OverdueQuery`, `MeterQuery`.
- **Output providers** (rev 4, spec 25 §0): this slice's existing document data, reports and dashboard data are
  delivered as `platform.api.output` `DocumentDataProvider`, `ReportProvider` and `IndicatorProvider` implementations;
  no new data or rule.
- **Events:** `ServiceRequestRegistered`, `ServiceRequestResolved`, `ServiceRequestClosed`,
  `ServiceRequestCancelled`.
- **`ErrorCode`:** 409 `SR_DUPLICATE_WARNING`, `WORK_ORDER_EXISTS`, `SR_NOT_RESOLVABLE`, `RESOLUTION_NOT_ELIGIBLE`,
  `SR_CLOSED` (exists in slice 10), `SR_HAS_TRANSACTIONS`, `SR_MATERIAL_OVERLAP`, `SR_PREVIEW_STALE`,
  `SR_ACCOUNT_MISMATCH`; 404 `SR_NOT_FOUND` (exists).

## 7. Task cards

| Card | Scope | Days | Prerequisites |
|---|---|---|---|
| SR13-01 | Contracts, `ErrorCode`, settings, fakes (§6) | 1.0 | PI3-01, IN5-01, IV10-01, MB11-01 |
| SR13-02 | Schema, category seed, RLS; `validate-schema.sh` green (§3) | 1.5 | SR13-01, PI3-04 |
| SR13-03 | Issue categories (§4.2) | 1.0 | SR13-02, PI3-06 |
| SR13-04 | Registration, duplicate warning, priority, status, duration, overdue (§4.3, §4.4) | 2.5 | SR13-03, PI3-07, C2-10 |
| SR13-05 | Work order, assignments, committee records, history, printable data (§4.5) | 2.0 | SR13-04, C2-09 |
| SR13-06 | Resolutions with the slice 2, 5 and 11 calls, preview, idempotency (§4.6) | 4.0 | SR13-04, C2-08, IN5-07, MB11-04, MB11-11 |
| SR13-07 | `ServiceRequestLink`, `ServiceRequestMaterials`, ticket target (§4.8) | 1.5 | SR13-04, IN5-05, IN5-06, IV10-09 |
| SR13-08 | Combined GI + SI + MCN processing with summary and overlap warning (§4.7) | 3.0 | SR13-07, IN5-05, IV10-09, IV10-07 |
| SR13-09 | Closure, cancellation, follow-up (§4.9) | 1.5 | SR13-06, SR13-08 |
| SR13-10 | SMS events, dashboard, profile, audit (§4.10) | 1.5 | SR13-09 |
| SR13-11 | Migration rules (§5) | 1.0 | SR13-04, PI3-11 |
| SR13-12 | E2E and hardening (§8) | 2.0 | SR13-10, SR13-11 |
| SR13-13 | Reconcile the Priority 02 Service Request Categories into `issue_category` and its eligibility; closes O2 (rev 5, spec 27) | 0.5 | SR13-03; client input Priority 02 (by 8 Jan) |

**Total: 23.0 ideal days.** Critical path SR13-01 → 02 → 03 → 04 → 07 → 08 → 09 → 10 → 12: about 15 days.

## 8. Acceptance

1. **Registration:** CONNECTION_METER without an account refused; a non-water account refused for it; a duplicate
   warns and registers after acknowledgement; numbers `SR-…` and `WO-…` with monthly references.
2. **One work order:** a second refused; edits keep the number and write history; closed SR freezes it.
3. **New connection:** PENDING account, initial reading → meter INSTALLED, account CONNECTED, no consumption
   invoice; an unpaid connection fee does not block.
4. **Disconnection, non-payment:** overdue 0 refused; overdue > 0 → final reading, consumption invoice (and fixed charge
   only when chosen) in the SR's one `post`, account `DISCONNECTED_NON_PAYMENT`, the reconnection fee in the same `post`
   (one per SR, `RCF:<srId>`), none from the event.
5. **Disconnection, customer request:** overdue > 0 refused; the final invoices may stay unpaid; no reconnection fee.
6. **Reconnection:** one unpaid charge item refused; after a receipt clears it, reinstallation with the removed meter
   shown; no new reconnection fee; billing resumes next cycle (slice 11).
7. **Open Bill:** any account resolution refused with `OPEN_BILL_EXISTS`; the SR stays IN_PROGRESS; after closing the
   bill the same request succeeds; nothing was saved as pending.
8. **Meter replaced:** `invoiceNow = false` carries the units; `true` invoices them; never twice.
9. **Combined processing:** stock 10, GI 6 + MCN 5 of the same batch refused; 6 + 4 succeeds with one JE batch; the
   overlap warning needs acknowledgement; a retry returns the same result.
10. **Deadlock:** combined processing of batches 1 and 2 and the normal processing of batch 2 at the same time: one
    waits, neither deadlocks.
11. **Frozen SR:** a batch or MCN linked to a closed or cancelled SR refused (`SR_CLOSED`); cancellation refused after
    a processed MCN.
12. **Idempotency:** a resolution retried with the same key returns the stored result and posts once.

## 9. Open points (each has a default and does not block a card)

| # | Point | Default |
|---|---|---|
| O1 | Arrears for customer-request disconnection (FR-10-190) | overdue balance = 0 (D-S3-125) |
| O2 | Issue category to resolution eligibility mapping (FR-10 §55.4) | any category of the type; Priority 02 register replaces it |
| O3 | SR SMS default | off until the Priority 03 templates arrive |
| O4 | Progressive block tariff across several immediate billing events in a month (FR-10-213) | slice 11 rules for immediate invoices |
| O5 | FR-10-412 reports | 3.1 Phase 1 |
| O6 | Transfers and supply-type change as resolutions | 3.1 Phase 1; SA ticket in 3.0 |
