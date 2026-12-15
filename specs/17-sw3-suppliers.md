# 17 — Softwater 3.0: Suppliers and supplier settlement

Status: DRAFT rev 4 (2026-12-15; rev 4 the AE Master card is L3-14; rev 3 output providers, spec 25). Slice 7 of the 3.0 spec rewrite. Depends on slices 1–6
(`11-sw3-platform-and-identity.md` to `16-sw3-receipts.md`).
Release target: 3.0 go-live **2027-01-31**.

## 0. Relation to existing specs

**Requirements:**
- Client: FR-21 (all), with ANN-03 AE-047..054, FR-20 (purchasing boundary), FR-22 (payment boundary), FR-24 (opening
  balances, manual journals).
- PO1: RC-14 (customer goods acquired back: new purchase; non-cash settlement Dr Supplier Payable / Cr Customer
  Receivable), #16 (supplier refund through receipts), #17 (payment-time discount by JV), #19 (no new supplier
  advance; opening advances applied by JV).
- PO2: C3 (discount before payment: two transactions), C4 (Supplier Refund receipt), D1 (PV reversal), F3 (`SUP`
  numbering per org, no monthly reference).
- PO3: R4 (interim supplier return in Inventory Adjustment), R5 (**Supplier Payable Report** essential), R6 (supplier
  payables are manual opening entries).
- Precedence: PO3 > PO2 > PO1 > FR.

**Task disposition:** no held card is owned by this slice. CUST-12 (withdrawn, slice 2 note) is already disposed.

**What this slice owns** (FR-21-253): the supplier master and types, registration (single and CSV), the Common
Supplier, supplier status, the **supplier liability records** (GRN document level, SRN line level, opening payables,
adjustments, transfers) and their settlement history, supplier advances (opening only) and their utilisation, the
payment-time discount JV, liability transfers between suppliers, customer–supplier non-cash settlement, the supplier
`PartyAdjustmentHandler` and `OpeningItemHandler`, supplier statements and reports.

**What it does not own:**

| Item | Owner |
|---|---|
| PO, SO, GRN, SRN and their posting (AE-047/048, Save & Pay stage 1) | purchasing slice (calls `SupplierLiabilities`, §4.3) |
| Payment vouchers and their posting (AE-049..051, Save & Pay stage 2), PV reversal | payment voucher slice (calls `SupplierLiabilities`, §4.4) |
| Supplier Return in Inventory Adjustment (PO3 R4) and its posting | inventory slice (calls `SupplierLiabilities.prepareReturn`, §4.6) |
| Supplier Refund receipt | receipts slice (calls `SupplierRefundHandler`, implemented here, §4.7) |
| The customer side of a non-cash settlement | receipts slice (customer `PartyAdjustmentHandler`) |
| Statement layouts | outputs slice |

**Schema files:** new `schema/suppliers/V1__suppliers_baseline.sql`, `V2__suppliers_rls.sql`. The precondition of
spec 11 §0 applies; SU7-02 is accepted only after the review environment reset and the PO login works.

## 1. Decisions taken in this file

| Id | Decision | Reason |
|---|---|---|
| D-S3-78 | **One supplier record per supplier and org**, type GOODS, SERVICES or GOODS_AND_SERVICES, numbered `SUP-0000125` by slice 1 (per org, no monthly reference). Registration opens SUPPLIER_PAYABLE and SUPPLIER_ADVANCE subledgers through `SubledgerAccounts.openSupplier` in the same transaction and posts nothing. | FR-21-018..029, -062..069; PO2 F3; slice 3 §4.1 |
| D-S3-79 | **Supplier liabilities are records owned here**, one per GRN (document level), one per SRN line, one per opening payable item, one per credit adjustment and one per incoming transfer. Every reduction is an append-only `supplier_settlement` row with its source. | FR-21-108..123, -212/213 |
| D-S3-80 | **The supplier slice is a contributor**: GRN/SRN recognition, PV settlement and supplier returns use `prepare`/`apply` inside the caller's one `post`. It posts only its own JV-based transactions (payment-time discount, §4.5). Manual journals go through slice 3 with this slice's party handler. | slice 3 D-S3-35, D-S3-40, §4.5 (PO2 C3) |
| D-S3-81 | **No new supplier advance** in 3.0: a PV settles named liabilities only and its amount equals the allocations; no excess, no advance-only PV; a journal may not create an advance except an authorised CORRECTION with a linked source (O5). Supplier advances come from opening entries. | FR-21-136..140; PO1 #19 |
| D-S3-82 | **Journal lines name their supplier items.** A journal with a SUPPLIER_* line carries a supplier allocation (liability or advance ids and amounts per line), entered with the draft and validated by the handler's `prepare`. Without one the journal is refused (`SUPPLIER_ALLOCATION_REQUIRED`). | FR-21-146, -155, -164 |
| D-S3-83 | **The Common Supplier** is one supplier per org, `is_common = true`, created by this module's SYNC `OrgCreated` subscriber (not a mandatory initializer, so slice 1 §4.2 is unchanged) and back-filled for migrated orgs, type SERVICES, never selectable for PO, SO, GRN or SRN (`COMMON_SUPPLIER_NOT_ALLOWED`); used only by direct expense PVs, which keep the beneficiary and description. | FR-21-050..055; O2 |

## 2. Scope

**In scope (3.0):** FR-21-255 except the FR-21-224 reports outside §4.10; PO1 RC-14 non-cash settlement; PO2 C3
discount; PO3 R4 return hook; supplier refund hook (PO2 C4); the Supplier Payable Report (PO3 R5) and the reports of
§4.10. The other reports follow in 3.1 Phase 1 under PO2 Priority 03 ("Provide essential outputs and reports in 3.0;
wider reporting … may follow in 3.1 Phase 1") and PO3 R5, which sets the 3.0 minimum (S7-R1-2).

**Out of scope** (FR-21 §52): a shared national master; separate goods and services records; supplier quotations,
purchase returns (beyond PO3 R4), purchase reversal and a supplier portal; new supplier advance payments; automatic
advance utilisation; ageing analysis (O8).

## 3. Data model (`schema/suppliers/`)

All tables carry `org_id`; child rows copy it through a composite FK. Standard split RLS (slice 1 §4.3).

| Table | Key columns and rules |
|---|---|
| `supplier` | `id`, `org_id`, `number` (`SUP-0000125`), `name`, `normalized_name`, `type` (`GOODS`, `SERVICES`, `GOODS_AND_SERVICES`), `status` (`ACTIVE`, `INACTIVE`), `is_common bool`, `br_no`, `nic_normalized`, `contact_person`, `mobile`, `mobile2`, `phone`, `address`, `email`, `remarks`, `payable_subledger_id`, `advance_subledger_id`, `registered_by`, `registered_at`, `version`. Unique (`org_id`, `number`); unique (`org_id`) where `is_common`. |
| `supplier_history` | Append-only before/after of every profile, type and status change (FR-21-048). |
| `supplier_liability` | `id`, `org_id`, `supplier_id`, `kind` (`GRN`, `SRN_LINE`, `OPENING`, `ADJUSTMENT`, `TRANSFER_IN`), `source_doc_type`, `source_doc_id`, `source_doc_no`, `line_no`, `expense_node_id` (SRN line), `description`, `amount`, `settled_amount`, `status` (`UNSETTLED`, `PARTIALLY_SETTLED`, `FULLY_SETTLED`), `recognised_date`, `opening_item_key`, `origin_liability_id` (transfer: the original GRN/SRN liability, FR-21-165), `posting_batch_id`, `version`. Check `0 ≤ settled ≤ amount`. Unique (`org_id`, `source_doc_type`, `source_doc_id`, coalesce(`line_no`, 0)). |
| `supplier_settlement` | Append-only: `id`, `org_id`, `liability_id`, `amount` (positive settles, negative restores), `source` (`PAYMENT_VOUCHER`, `ADVANCE_UTILISATION`, `PAYMENT_DISCOUNT`, `JOURNAL_ADJUSTMENT`, `LIABILITY_TRANSFER`, `CUSTOMER_OFFSET`, `SUPPLIER_RETURN`, `RESTORATION`), `source_doc_type`, `source_doc_id`, `source_doc_no`, `posting_batch_id`, `restores_id`, `by`, `at`. |
| `supplier_advance` | `id`, `org_id`, `supplier_id`, `source` (`OPENING`, `CORRECTION`), `source_ref`, `amount`, `used_amount`, `refunded_amount`, `opening_item_key`, `created_date`, `version`. Check `used + refunded ≤ amount`. |
| `supplier_advance_use` | Append-only: `id`, `org_id`, `advance_id`, `amount` (negative restores), `kind` (`UTILISATION`, `REFUND`, `RESTORATION`), `settlement_id`, `journal_id`, `receipt_id`, `at`. |
| `supplier_journal_allocation` | `org_id`, `journal_id`, `line_no`, `target_kind` (`LIABILITY`, `ADVANCE`, `NEW_LIABILITY`, `NEW_ADVANCE`), `target_id`, `amount`, `origin_liability_id`, `reason`. PK (`journal_id`, `line_no`, `target_kind`, coalesce(`target_id`)). Editable only while the journal is DRAFT or REVIEW (D-S3-82). |
| `supplier_import` | CSV import jobs: `id`, `org_id`, `file_hash`, `status` (`VALIDATED`, `REJECTED`, `IMPORTED`), `row_count`, `errors jsonb`, `by`, `at`. Unique (`org_id`, `file_hash`) where `IMPORTED`. |

## 4. Behaviour

### 4.1 Supplier master (FR-21 §4–§13, §34–§38)

**Roles:** OPERATOR, SUPERVISOR and SYSTEM_ADMINISTRATOR manage; OBSERVER and MONITOR read; Meter Reader and Agent
have no access (FR-21-010..015).

**Registration** (`POST …/suppliers`, preview first for duplicates):
- Mandatory: name and type (FR-21-030). Every other field is optional until the Priority 02 Supplier Fields register
  is reconciled (SU7-10).
- A mobile already on another supplier of the org returns a warning with the existing supplier's number and name;
  the user confirms with `acknowledgeDuplicates = true` (FR-21-036..039). Nothing is merged automatically.
- In one transaction: `DocumentNumbers.allocate(SUP)`, insert the supplier, `SubledgerAccounts.openSupplier`, store
  both subledger ids, write history. No JE (FR-21-009).

**Profile edit** (`PATCH …/suppliers/{id}`, optimistic version): any field except number, org and subledgers. A type
change applies to new purchasing only; existing documents keep their supplier snapshot (FR-21-047, -049; O6 for
incomplete orders).

**Status** (`POST …/suppliers/{id}/deactivate|reactivate {reason}`): INACTIVE suppliers are refused for new PO, SO,
GRN and SRN (`SUPPLIER_INACTIVE`, through `SupplierQuery.eligibleFor`), but their liabilities stay payable and
adjustable (FR-21-184..187). Deactivation changes no balance and no subledger status (FR-21-182, -188).

**Purchasing eligibility** (`SupplierQuery.eligibleFor(supplierId, GOODS|SERVICES)`): ACTIVE, not common, and type
GOODS or GOODS_AND_SERVICES for goods, SERVICES or GOODS_AND_SERVICES for services (FR-21-100).

**Bulk registration** (`POST …/suppliers/imports` CSV, then `…/imports/{id}/commit`): the same rules per row; the
validation report lists every row error and duplicate warning; commit is **all or nothing** in one transaction and
needs every warning acknowledged; the same file cannot be committed twice (O3).

**Search and register** (`GET …/suppliers`): number, name, mobile, type, status, BR and NIC (FR-21-193); each row
shows the payable and advance balances from the subledgers (FR-21-197).

### 4.2 Supplier liabilities and settlement (D-S3-79)

**`SupplierLiabilities`** (SPI implemented here, SYNC, `@Transactional(MANDATORY)`):
- `prepareRecognition(supplierId, doc, lines)` / `applyRecognition(prepared, batch)`: purchasing's GRN and SRN
  confirmation (§4.3).
- `lockOpen(supplierId, liabilityIds)`: locks the named liabilities `for update` in ascending id and returns their
  outstanding amounts; refuses a liability of another supplier (`SUPPLIER_MISMATCH`).
- `settle(liabilityId, amount, source, sourceDoc, batchId)`: after the caller's `post`; refuses `amount ≤ 0` or more
  than the outstanding (`SUPPLIER_OVERSETTLED`); writes the settlement and updates status.
- `restore(settlementIds, reason, batchId)`: negative settlements for a PV reversal (PO2 D1); refuses a repeat
  (`SETTLEMENT_ALREADY_RESTORED`).
- `prepareReturn(grnId, amount)` / `applyReturn(prepared, batch)`: the PO3 R4 hook (§4.6).

**Status** follows the amounts: UNSETTLED (settled 0), PARTIALLY_SETTLED, FULLY_SETTLED (FR-21-120..122). It is
independent of the PO or SO status (FR-21-123).

**Lock order** (D-S3-35 level 0): the caller's own rows (purchasing documents, the PV, the inventory adjustment) →
the supplier row `for share` (status re-check) → liabilities (ascending id) → advances (ascending id) → counters.

**Reconciliation:** per supplier, outstanding liabilities equal the SUPPLIER_PAYABLE subledger, and unused advances
equal the SUPPLIER_ADVANCE subledger (FR-21-075, -214). Differences are reported, never auto-adjusted (FR-21-216).

### 4.3 Recognition from purchasing (FR-21 §20; AE-047, AE-048, AE-052)

The purchasing slice confirms a GRN or SRN in one transaction and one `post`. Before `post` it calls
`prepareRecognition`, which re-checks `eligibleFor` under the supplier `for share` lock (`SUPPLIER_INACTIVE`,
`SUPPLIER_TYPE_MISMATCH`, `COMMON_SUPPLIER_NOT_ALLOWED`) and returns the credit line: Cr the supplier's
SUPPLIER_PAYABLE subledger for the total. After `post`, `applyRecognition` creates one `GRN` liability for the
document total, or one `SRN_LINE` liability per service line with its expense node and description (FR-21-113,
-116..119). Save & Pay is two transactions (AE-052; FR-20-262..265, FR-22-130..137): the GRN or SRN confirmation
recognises the liability with its own `post`, and a PV converted afterwards settles it with the PV's `post`
(slice 8 D-S3-89, slice 9 §4.3).

Existing supplier advances are never applied automatically to a new liability (FR-21-143); the PV and purchasing
screens show the available advance separately (FR-21-141/142, `SupplierQuery.balances`).

### 4.4 Settlement by payment voucher (FR-21 §25–§27; AE-049..051)

The PV slice prepares a supplier PV with **one** supplier (FR-21-129) and named liabilities with amounts, GRN at
document level and SRN at line level (FR-21-127/128). In its transaction: `lockOpen` → checks (each amount ≤
outstanding, `SUPPLIER_OVERSETTLED`; the PV amount equals the allocation total, `SUPPLIER_ADVANCE_NOT_ALLOWED`;
FR-21-130/131, -136..139) → its `post` (Dr SUPPLIER_PAYABLE / Cr bank) → `settle` per liability, source
`PAYMENT_VOUCHER`. A Voucher Draft settles nothing (FR-21-111). A PV reversal (PO2 D1) calls `restore` for the
PV's settlements.

### 4.5 Advance utilisation, discount, transfers and adjustments (FR-21 §29–§31, §33; PO1 #17, PO2 C3)

All of these are **non-cash** and never counted as payments (FR-21-151, -160, -222).

**Journal allocations** (D-S3-82): `PUT …/manual-journals/{id}/supplier-allocations` (this module; the journal's
DRAFT or REVIEW status is re-checked under the journal row lock) stores the rows the handler will apply. Slice 3's
journal and line tables are not changed.

**Existing advance utilisation** (AE-053; FR-21-145..151): a manual journal of purpose ADJUSTMENT (slice 3 §4.4) Dr
SUPPLIER_PAYABLE / Cr SUPPLIER_ADVANCE of the same supplier, with an allocation naming the liabilities and the advances.
The handler checks both limits (FR-21-148; `SUPPLIER_OVERSETTLED`, `ADVANCE_INSUFFICIENT`), and on apply settles the
liabilities (`ADVANCE_UTILISATION`) and records the advance use.

**Payment-time discount** (PO1 #17, PO2 C3, slice 3 §4.5): `POST …/suppliers/{id}/payment-discounts {idempotencyKey,
liabilityId, amount, reason}` (OPERATOR or SUPERVISOR, password `MANUAL_JOURNAL_POST`). The settlement id is derived
from the client `idempotencyKey` (unique per org), as slice 6 does for receipts (S7-R1-1). One transaction: lock the
liability, check the amount ≤ outstanding, insert the settlement row with that id, then `post` type
`GRN_PAYMENT_DISCOUNT` (`allocateJv`, `sourceEventKey = DISC:<settlementId>`): Dr SUPPLIER_PAYABLE / Cr the node bound
to role `PURCHASE_DISCOUNT_RECEIVED` (O4); settlement source `PAYMENT_DISCOUNT`. A retry with the same key and payload
returns the stored settlement and JV; the same key with a different payload is refused (`LEDGER_IDEMPOTENCY_CONFLICT`,
slice 3). The GRN and its batch cost are unchanged. The later PV pays the remainder and references the discount JV.

**Liability transfer to the correct supplier** (AE-054; FR-21-161..167): a manual journal of purpose CORRECTION,
Dr the wrong supplier's SUPPLIER_PAYABLE / Cr the right supplier's SUPPLIER_PAYABLE, with an allocation naming the
wrong supplier's liability. Apply settles it (`LIABILITY_TRANSFER`) and creates a `TRANSFER_IN` liability on the
right supplier with `origin_liability_id` and the journal reference (FR-21-164/165). The original GRN or SRN keeps
its supplier (FR-21-162). A liability already partly paid transfers only its outstanding part; paid amounts follow O7.

**Other adjustments** (FR-21-152..160): a credit to SUPPLIER_PAYABLE creates an `ADJUSTMENT` liability (linked to a
source document if the allocation names one, FR-21-155/156); a debit settles named liabilities
(`JOURNAL_ADJUSTMENT`). A debit beyond the named liabilities is refused (`SUPPLIER_ADVANCE_NOT_ALLOWED`) unless the
purpose is CORRECTION and the allocation is `NEW_ADVANCE` with a reason and a linked source (O5; FR-21-140,
-154). Who may post it is slice 3's manual journal rule.

**Customer–supplier non-cash settlement** (PO1 RC-14, FR-21-173..178): a manual journal of purpose ADJUSTMENT,
Dr SUPPLIER_PAYABLE (named liabilities) / Cr CUSTOMER_RECEIVABLE and, for any excess, Cr CUSTOMER_ADVANCE. The
supplier handler settles its side with source `CUSTOMER_OFFSET`; the receipts slice's customer handler settles the
customer side. Both run in the same journal transaction; no receipt and no PV are created (FR-21-177).

**`PartyAdjustmentHandler` for SUPPLIER parties** (slice 3 D-S3-40): `supportedPurposes()` = ADJUSTMENT and
CORRECTION; `prepare(lines)` loads the journal's `supplier_journal_allocation` rows, checks that they cover every
SUPPLIER_* line exactly (`SUPPLIER_ALLOCATION_REQUIRED`), and locks in the §4.2 order; `apply` writes the effects
above; `reverse` mirrors them for a manual journal reversal (restore settlements, cancel created liabilities that are
still unsettled, `ADJUSTMENT_NOT_REVERSIBLE` otherwise).

### 4.6 Supplier return hook (PO3 R4)

The inventory slice's Supplier Return calls `prepareReturn(grnId, amount)`: it locks the GRN liability and requires
`amount ≤ outstanding`. A return against a fully or partly paid GRN beyond its outstanding amount, or at a cost other
than the original batch cost, is refused (`SUPPLIER_RETURN_UNSUPPORTED`, slice 3 check 18). It returns the debit line
Dr SUPPLIER_PAYABLE; after the inventory slice's `post`, `applyReturn` settles the liability with source
`SUPPLIER_RETURN`. No receipt or payment is created.

### 4.7 Supplier refund hook (PO2 C4)

The receipts slice calls `SupplierRefundHandler.prepare(supplierId, amount, target)`:
- `target = ADVANCE`: locks the supplier's advances (ascending id), requires the unused total ≥ amount
  (`ADVANCE_INSUFFICIENT`) and returns Cr SUPPLIER_ADVANCE; `apply` records `REFUND` uses, earliest advance first.
- `target = OTHER` with an approved node: no supplier record changes; the receipt credits that node.
`prepareReversal` / `applyReversal` restore the uses for a receipt reversal.

### 4.8 Opening balances (FR-21 §15–§18; PO3 R6)

Supplier opening balances are **manual** opening entries (slice 3 §4.6; PO3 R6), with password confirmation by slice 3
(FR-21-096). The `OpeningItemHandler` for SUPPLIER_PAYABLE creates an `OPENING` liability with the item key and the
historical date (FR-21-084, -092); for SUPPLIER_ADVANCE it creates an `OPENING` advance. Duplicates are refused by
slice 3's item identity (FR-21-093). No PO, GRN, PV or cash movement is created (FR-21-083, -088). Opening entries can
be added after go-live in an open period (FR-21-089..091).

### 4.9 Profile, statement and history (FR-21 §9, §39–§41)

- **Profile** (`GET …/suppliers/{id}`): the FR-21-043 fields; balances from the subledgers; histories from the
  liability, settlement and advance tables and the purchasing and PV queries, with links (FR-21-044).
- **Statement** (`GET …/suppliers/{id}/statement?from&to`): opening balance, every JE line on the supplier's two
  subledgers with reference, description, debit, credit and running balance, payable and advance kept apart
  (FR-21-205..207); built from `StatementQuery` (slice 3), so it always agrees with the GL (FR-21-208). It posts
  nothing.
- **Settlement history**: original liability, settlement reference, date, source, amount, remaining amount, user
  (FR-21-211..213).

### 4.10 Reports in 3.0

| Report | Content |
|---|---|
| **Supplier Payable Report** (PO3 R5) | per supplier and liability: source document, date, original, settled, outstanding, status, as at a date; totals equal the SUPPLIER_PAYABLE subledgers |
| Supplier Register (active, inactive, by type) | FR-21-197 columns with filters |
| Supplier Advance Balance | unused advances per supplier; equals the SUPPLIER_ADVANCE subledgers |
| Supplier Settlement History | FR-21-211 fields by source |
| Supplier Account Reconciliation | FR-21-215 figures and differences |
| Supplier Statement | §4.9 |

CSV now; Excel and PDF from the outputs slice. The other FR-21-224 reports (purchase-wise, opening balance, payment
history, adjustments, advance utilisation) are 3.1 Phase 1 under PO2 Priority 03 and PO3 R5 (O8), except where the
purchasing and PV slices already list them.

## 5. Migration rules (handoff)

- Suppliers are migrated as master records with the v1 reference as `remarks` and a new `SUP` number (O1).
- Opening payables and advances are manual opening entries per PO3 R6, entered in the manual opening balance window.
- v1 GRNs, SRNs and payments are history only.

## 6. Contracts (task SU7-01)

**`suppliers.api`** (new module `suppliers`):
- **Queries:** `SupplierQuery` (`byId`, `search`, `eligibleFor`, `balances`).
- **SPIs this slice implements:** `SupplierLiabilities` (§4.2), `receipts.api.spi.SupplierRefundHandler` (slice 6),
  `ledger.api.spi.PartyAdjustmentHandler` for SUPPLIER, `ledger.api.spi.OpeningItemHandler` for SUPPLIER_PAYABLE and
  SUPPLIER_ADVANCE. The fakes for purchasing, PV and inventory tests ship in `suppliers.testfixtures`.
- **Output providers** (rev 3, spec 25 §0): this slice's existing document data, reports and dashboard data are
  delivered as `platform.api.output` `DocumentDataProvider`, `ReportProvider` and `IndicatorProvider` implementations;
  no new data or rule.
- **Events:** `SupplierRegistered`, `SupplierStatusChanged`, `SupplierLiabilitySettled`.
- **Ledger symbols used** (owned by L3-01): roles `SUPPLIER_PAYABLE`, `SUPPLIER_ADVANCE`,
  `PURCHASE_DISCOUNT_RECEIVED` (new, O4); type `GRN_PAYMENT_DISCOUNT`. SU7-01 checks them against the csv and asks
  L3-01's owner for any gap.
- **Common Supplier creation:** a SYNC subscriber to slice 1's `OrgCreated` event creates it inside `runAs(orgId)`;
  the migration slice calls `CommonSupplier.ensure(orgId)` (idempotent: unique per org) for existing orgs.

**`ErrorCode` additions:**
- 400: `SUPPLIER_ALLOCATION_REQUIRED`.
- 409: `SUPPLIER_INACTIVE`, `SUPPLIER_TYPE_MISMATCH`, `COMMON_SUPPLIER_NOT_ALLOWED`, `SUPPLIER_MISMATCH`,
  `SUPPLIER_OVERSETTLED`, `SUPPLIER_ADVANCE_NOT_ALLOWED`, `ADJUSTMENT_NOT_REVERSIBLE`.
- Reused: `ADVANCE_INSUFFICIENT` (slice 6), `SETTLEMENT_ALREADY_RESTORED` (slice 5), `SUPPLIER_RETURN_UNSUPPORTED`
  (slice 3), `LEDGER_PERIOD_CLOSED`, `INTEGRATION_MISSING`.

## 7. Task cards

| Id | Title | Est. (d) | Prerequisites |
|---|---|---|---|
| SU7-01 | Contracts, SPIs and fakes, `ErrorCode`, ledger symbol check with L3-01 (§6) | 1.0 | L3-01, PI3-01 |
| SU7-02 | Schema, RLS, `validate-schema.sh` green; review environment reset (§3) | 1.0 | SU7-01, L3-02 |
| SU7-03 | Supplier master: registration, duplicates, edit, status, eligibility, Common Supplier subscriber and `ensure`, search (§4.1) | 2.5 | SU7-02, L3-03, PI3-05, PI3-07 |
| SU7-04 | CSV bulk registration (§4.1) | 1.5 | SU7-03 |
| SU7-05 | `SupplierLiabilities`: recognition, lock, settle, restore, status, lock order (§4.2–§4.4) | 2.5 | SU7-03, L3-05 |
| SU7-06 | Party handler with journal allocations: utilisation, transfer, adjustments, customer offset, reverse (§4.5) | 3.0 | SU7-05, L3-07, RC6-10 |
| SU7-07 | Payment-time discount JV (§4.5) | 1.0 | SU7-05, PI3-08 |
| SU7-08 | Supplier return and refund hooks; opening item handler (§4.6–§4.8) | 1.5 | SU7-05, L3-09, RC6-01 |
| SU7-09 | Profile, statement, settlement history, reconciliation; the §4.10 reports | 2.0 | SU7-05, L3-10 |
| SU7-10 | Reconcile the Priority 02 Supplier Fields register into validation and the CSV template | 0.5 | SU7-04; Priority 02 registers |
| SU7-11 | E2E, concurrency and hardening | 1.5 | SU7-06, SU7-07, SU7-08, SU7-09 |

**Total: 18.0 ideal days.** Critical path SU7-01 → 02 → 03 → 05 → 06 → 11: about 11.5 days. The purchasing, PV and
inventory slices need SU7-05 before their posting cards.

## 8. Acceptance checks

1. **Registration:** creates the supplier, `SUP` number and both subledgers, and no JE; a duplicate mobile warns and
   needs acknowledgement; a second org can register the same name independently.
2. **Eligibility:** a SERVICES supplier is refused on a GRN; an INACTIVE supplier is refused on a new PO but its
   GRN liability can be paid; the Common Supplier is refused on any purchasing document.
3. **Recognition:** a GRN of 10,000 creates one liability; an SRN with three lines creates three; the payable
   subledger rises by the totals.
4. **PV settlement:** partial and full settlement of one GRN and two SRN lines in one PV; a second supplier's
   liability in the same PV is refused; an amount above the outstanding or above the allocations is refused; two
   concurrent PVs on the same liability cannot over-settle.
5. **No new advance:** a PV with no liability, or an excess amount, is refused; an ADJUSTMENT journal debit beyond
   the named liabilities is refused.
6. **Advance utilisation:** an opening advance of 5,000 applied to a GRN of 3,000 by journal leaves 2,000 advance and
   a settled GRN; utilisation above either balance is refused; no PV or cash line is created.
7. **Discount:** a discount JV of 200 on a GRN of 10,000 leaves 9,800 outstanding; a retry with the same
   `idempotencyKey` posts nothing new and a changed payload under that key is refused; the GRN and batch cost are
   unchanged.
8. **Transfer:** moving an unpaid GRN liability of 4,000 to the right supplier settles the wrong one and creates a
   `TRANSFER_IN` liability linked to the GRN; the GRN keeps its supplier.
9. **Customer offset:** a supplier payable of 1,500 against a customer receivable of 1,000 settles both sides and
   creates a customer advance of 500, in one journal, with no receipt or PV.
10. **Supplier return:** a return of 5,000 against a GRN with 5,000 outstanding settles it; against a paid GRN it is
    refused.
11. **Opening:** an opening payable and an opening advance create their records; a second entry with the same key is
    refused.
12. **Reports:** the Supplier Payable Report and Advance Balance equal the subledgers; the statement equals the GL.

## 9. Open points (defaults apply until answered)

| # | Point (FR-21 §53) | Default |
|---|---|---|
| O1 | Supplier number format and registration fields | `SUP-0000125` (PO2 F3); name and type mandatory until the Priority 02 register (SU7-10) |
| O2 | Common Supplier naming, creation and count | one per org, "Common Supplier", created on org creation, cannot be deactivated |
| O3 | CSV template and partial import | all or nothing; template from SU7-10 |
| O4 | Discount account for payment-time discounts | role `PURCHASE_DISCOUNT_RECEIVED`, bound to the AE Master's account (L3-14) |
| O5 | Debit adjustment recognising a supplier advance (FR-21-154 vs -140) | only purpose CORRECTION with a reason and a linked source |
| O6 | Type change with incomplete orders; accepted orders after deactivation | allowed; open orders keep their snapshot, new GRN/SRN re-check eligibility |
| O7 | Correcting liabilities already paid to the wrong supplier | not in 3.0 beyond the outstanding part; by journal with reason |
| O8 | Ageing analysis and the other FR-21-224 reports | 3.1 Phase 1 (PO2 Priority 03, PO3 R5 minimum set); the Priority 03 report register may move some into 3.0 |
