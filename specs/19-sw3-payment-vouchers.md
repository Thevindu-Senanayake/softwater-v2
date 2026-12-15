# 19 — Softwater 3.0: Payment vouchers

Status: DRAFT rev 3 (2026-12-14; rev 3 output providers, spec 25). Slice 9 of the 3.0 spec rewrite. Depends on slices 1–8
(`11-sw3-platform-and-identity.md` to `18-sw3-purchasing.md`).
Release target: 3.0 go-live **2027-01-31**.

## 0. Relation to existing specs

**Requirements:**
- Client: FR-22 (all), ANN-03 AE-049..052, AE-055..060, AE-029 (customer advance refund), FR-23 (payment sources,
  issued cheques), FR-26.
- PO1: RC-11 (available funds; historical negatives allowed), #15 (agency advance refund by Other Payment), RC-16.
- PO2: C1 (backdated payments use the current balance), **D1 and D2 (PV reversal through JV Management is mandatory
  in 3.0)**, E3 (agency advance wallet refund: Other Payment, reason, password `AGENCY_ADVANCE_REFUND`, limited to the
  wallet), F3 (`VD` drafts, `VOU` vouchers).
- PO3: R5 (**Payment Voucher Register** essential).
- Precedence: PO3 > PO2 > PO1 > FR. **PO2 D1/D2 supersede FR-22-331 and -333**: PV reversal exists in 3.0, only through
  slice 3's operational reversal.

**Task disposition:** no held card is owned by this slice.

**What this slice owns:** voucher drafts and payment vouchers of the three classifications, payment source and method
checks, the supplier, direct expense and other payment postings, **employee payable balances** and their party
handler (the "employee slice" of slice 3 §7), the PV `OperationalReversalHandler`, and the payment reports.

**What it does not own:** supplier liabilities (slice 7 `SupplierLiabilities`), customer advances (slice 6
`CustomerAdvances`), agency wallets (agency slice, `AgencyRefundHandler` defined here), monetary accounts and issued
cheque records (slice 4), the payment-time discount JV (slice 7), layouts (outputs slice), payroll (not in 3.0).

**Schema files:** new `schema/payments/V1__payments_baseline.sql`, `V2__payments_rls.sql`. The precondition of spec 11
§0 applies; PV9-02 is accepted only after the review environment reset and the PO login works.

## 1. Decisions taken in this file

| Id | Decision | Reason |
|---|---|---|
| D-S3-90 | **Two stages only**: a voucher draft (`VD`, numbered at first save by the draft date) and the payment voucher (`VOU`, numbered at conversion by the payment date). Conversion is one transaction and one `post` with `sourceEventKey = PV:<draftId>`, so a draft converts once. Drafts reserve nothing. | FR-22-033..054, -071..086, -244..246, -293..299 |
| D-S3-91 | **One classification, one supplier and one source account per PV.** Every PV names a supplier (the Common Supplier for incidental payments, slice 7 D-S3-83); the actual beneficiary is stored where it differs. | FR-22-011..014, -087..094, -226..229 |
| D-S3-92 | **Available funds are the current balance after the PV** (`FundsRequirement` minimum 0 on the source line), for backdated PVs too; a historical negative is allowed (PO1 RC-11, PO2 C1, slice 4 D-S3-55). | FR-22-238..246, -275..282 |
| D-S3-93 | **Other Payment has four kinds**: `LIABILITY` (a node flagged `other_payment`, no party), `EMPLOYEE_PAYABLE`, `CUSTOMER_ADVANCE_REFUND` and `AGENCY_ADVANCE_REFUND`. Party kinds settle through their owners' SPIs; a plain liability is one line. | FR-22-022..025, -184..213; PO2 E3 |
| D-S3-94 | **Employee payables are balance-level**: one `employee_payable_state` row per employee, kept equal to the EMPLOYEE_PAYABLE subledger, locked by every writer. Salary and allowance recognition is a manual journal (purpose ADJUSTMENT) through this slice's employee handler (O3). | FR-22-174..193, AE-057/058 |
| D-S3-95 | **PV reversal** is slice 3's operational reversal for `VOU` (password `PAYMENT_VOUCHER_REVERSAL`). This slice's handler mirrors the PV's JE, restores supplier settlements, employee balances, refunded advances and wallet refunds, and cancels an issued cheque that is not presented; a presented cheque is refused. | PO2 D1/D2; slice 3 §4.5 |

## 2. Scope

**In scope (3.0):** FR-22-426, with its "payment reports" limited to §4.10; PV reversal (PO2 D2); agency advance
refund (PO2 E3); the Payment Voucher Register (PO3 R5). The other FR-22 §82–§85 reports follow in 3.1 Phase 1 under
PO2 Priority 03 ("wider reporting … may follow in 3.1 Phase 1") and PO3 R5, which sets the 3.0 minimum (O6).

**Out of scope** (FR-22 §99–§100): accepted stages, separate approvers, fund reservation, new supplier advances,
payroll and payslips, loan management, attachments, multi-source or multi-supplier PVs, unrestricted reversal.

## 3. Data model (`schema/payments/`)

All tables carry `org_id`; child rows copy it through a composite FK. Standard split RLS (slice 1 §4.3).

| Table | Key columns and rules |
|---|---|
| `voucher_draft` | `id`, `org_id`, `draft_no` (`VD`), `draft_monthly`, `draft_date` (today, never backdated), `classification` (`SUPPLIER`, `DIRECT_EXPENSE`, `OTHER`), `other_kind` (`LIABILITY`, `EMPLOYEE_PAYABLE`, `CUSTOMER_ADVANCE_REFUND`, `AGENCY_ADVANCE_REFUND`), `supplier_id`, `beneficiary jsonb`, `employee_id`, `account_id` (customer), `agency_id`, `liability_node_id`, `description`, `remarks`, `proposed_amount`, `source_account_id`, `method`, `payment_ref`, `cheque jsonb`, `status` (`PENDING`, `DECLINED`, `CONVERTED`), `decline_reason`, `declined_by`, `declined_at`, `voucher_id`, `created_by`, `created_at`, `updated_by`, `updated_at`, `version`. Unique (`org_id`, `draft_no`). |
| `voucher_draft_line` | `draft_id`, `line_no`, SUPPLIER: `liability_id`, `amount`; DIRECT_EXPENSE (≤ 5): `expense_node_id`, `description`, `amount`. |
| `voucher_draft_history` | Append-only before/after of every draft edit (FR-22-057). |
| `payment_voucher` | `id`, `org_id`, `voucher_no` (`VOU-0000125`), `voucher_monthly`, `draft_id` (unique), `classification`, `other_kind`, `supplier_id`, `beneficiary jsonb`, `payment_date`, `processed_at`, `description`, `source_account_id`, `method`, `payment_ref`, `issued_cheque_id`, `amount`, `posting_batch_id`, `status` (`COMPLETED`, `REVERSED`), `reversal_request_id`, `processed_by`. Unique (`org_id`, `voucher_no`). Original fields never change. |
| `payment_voucher_line` | `voucher_id`, `line_no`, `kind` (`SUPPLIER_LIABILITY`, `EXPENSE`, `LIABILITY`, `EMPLOYEE`, `CUSTOMER_ADVANCE`, `AGENCY_ADVANCE`), `target_id`, `node_id`, `description`, `amount`, `settlement_ref` (supplier settlement id, advance refund ids, wallet movement id). |
| `employee_payable_state` | `org_id`, `employee_id` (PK with org), `outstanding numeric(18,2)` (≥ 0), `version`. Created with the first recognition or opening entry. |
| `employee_payable_movement` | Append-only: `employee_id`, `amount` (+ recognition, − settlement), `source` (`JOURNAL`, `OPENING`, `PAYMENT_VOUCHER`, `REVERSAL`), `source_doc` (journal id, opening entry id or voucher id), `reverses_movement_id` (unique when set, so a movement is reversed once), `posting_batch_id`, `at`. |

## 4. Behaviour

### 4.1 Drafts (FR-22 §8–§15)

**Roles:** OPERATOR and SUPERVISOR create, edit, decline and convert; SYSTEM_ADMINISTRATOR also; OBSERVER and MONITOR
read; Meter Reader and Agent have no access (FR-22-026..032).

- `POST …/voucher-drafts {idempotencyKey, …}` saves a draft with the fields its classification needs
  (FR-22-042/043); the first save allocates `VD` by today's date. The draft id comes from the client key (unique per
  org), so a retried save returns the same draft and number. Saving posts and reserves nothing (FR-22-040).
- `PUT …/voucher-drafts/{id}` (optimistic version) while PENDING; history kept.
- `POST …/voucher-drafts/{id}/decline {reason}` while PENDING; the number is never reused (FR-22-059..064).
- Validation on save (and again at conversion): supplier of the org (FR-22-087/088; INACTIVE allowed for existing
  liabilities, FR-22-095..098); SUPPLIER lines name liabilities of that supplier with amounts ≤ their current
  outstanding (`SupplierLiabilities` read; FR-22-120..123); DIRECT_EXPENSE: 1–5 lines, nodes active and flagged
  `direct_expense` (FR-22-154..168; `EXPENSE_LINES_LIMIT`); OTHER: §4.4.

### 4.2 Conversion into a payment voucher (FR-22 §56–§62)

`POST …/voucher-drafts/{id}/preview {paymentDate, sourceAccountId, method, paymentRef?, cheque?}` returns the review of
FR-22-287 with the source account's available balance and the remaining outstanding amounts.
`POST …/voucher-drafts/{id}/convert {…same, draftVersion}` with explicit confirmation. One transaction:
1. `MonetaryAccounts.lockActive(sourceAccountId)` (slice 4): must be in `eligible(PAYMENT_SOURCE)` (never Cashier or
   transit, FR-22-230..237) and the method configured on it (`METHOD_NOT_ALLOWED`).
2. Lock the draft `for update`: PENDING and `draftVersion` current (`DRAFT_STATE_INVALID`, `DRAFT_VERSION_CHANGED`).
3. Payment date: today or earlier, in an OPEN period, within slice 1 backdating limits (FR-22-270..277, -283).
4. Classification contributions in the §4.5 lock order (§4.3, §4.4): each returns its debit lines and checks.
5. Cheque method: `IssuedCheques.register(…)` (slice 4) with the cheque number, issue date = payment date, payee and
   amount (unique per bank account).
6. `DocumentNumbers.allocate(VOU, paymentDate)`.
7. `post` (`sourceEventKey = PV:<draftId>`, `DOCUMENT_DATE` = payment date; `allocateJv` no): the debit lines and Cr
   the source account's subledger for the total; a `FundsRequirement` on that credit line, minimum 0 (D-S3-92).
8. Apply the contributions; insert the voucher and its lines; draft CONVERTED with `voucher_id`.
Any failure leaves nothing; a retry with the same payload returns the voucher (FR-22-294..299).

### 4.3 Supplier and direct expense payments (AE-049..051, AE-055/056)

- **SUPPLIER:** `SupplierLiabilities.lockOpen(supplierId, ids)`, re-check every amount ≤ outstanding
  (`SUPPLIER_OVERSETTLED`); the PV amount is the sum of the lines (no excess, no advance: FR-22-138..141); one line
  Dr SUPPLIER_PAYABLE (the supplier's subledger) for the total; after `post`, `settle(…, PAYMENT_VOUCHER, …)` per
  liability. The available supplier advance is shown, never used (FR-22-142/143). Save & Pay opens a draft pre-filled
  from the GRN or SRN response (slice 8 D-S3-89) and follows the same steps (FR-22-130..137).
- **DIRECT_EXPENSE:** re-check each node (active, postable, `direct_expense`); Dr each expense node per line; no
  supplier payable is created even for the Common Supplier (FR-22-169..172).
- The cash book classification of each line (GRN inventory purchase, SRN expense line, expense line, liability) is
  stored on the voucher line for the analytical cash book (FR-22-380..385).

### 4.4 Other payments (FR-22 §33–§42; D-S3-93, D-S3-94; PO2 E3)

| Kind | Check under lock | Debit line | After `post` |
|---|---|---|---|
| `LIABILITY` | node active, postable, flagged `other_payment`, not a party subledger | Dr the node (AE-059, AE-060 principal; interest is a separate direct expense PV) | none |
| `EMPLOYEE_PAYABLE` | lock `employee_payable_state` `for update`; amount ≤ outstanding (`EMPLOYEE_PAYABLE_EXCEEDED`) | Dr EMPLOYEE_PAYABLE (the employee's subledger) | outstanding reduced; movement row |
| `CUSTOMER_ADVANCE_REFUND` | `CustomerAdvances.prepareRefund(accountId, amount)` (slice 6) | Dr CUSTOMER_ADVANCE (the account's subledger) (AE-029) | `applyRefund` |
| `AGENCY_ADVANCE_REFUND` | password `AGENCY_ADVANCE_REFUND` and a reason; `AgencyRefundHandler.prepareRefund(agencyId, amount)` (≤ wallet; agency slice) | Dr AGENCY_ADVANCE (the agency's subledger) | `applyRefund` (wallet reduced) |

Customer refund eligibility beyond the unused advance is open point O4; Other Payment is never a free journal
(FR-22-197): only these four kinds exist.

**Employee payables** (D-S3-94):
- **Recognition** (AE-057): a manual journal of purpose ADJUSTMENT, Dr the salary or allowance expense / Cr the
  employee's EMPLOYEE_PAYABLE (slice 3 §4.4). This slice's `PartyAdjustmentHandler` for EMPLOYEE (purposes ADJUSTMENT
  and CORRECTION) locks the state rows (ascending employee id), adds credits, refuses a debit beyond the outstanding,
  and writes movements with `source_doc` = the journal id. `reverse` (slice 3 journal reversal) finds that journal's
  movements by `source_doc`, writes one opposite movement per original with `reverses_movement_id`, and refuses a
  reversal that would make the outstanding negative (`EMPLOYEE_PAYABLE_EXCEEDED`; the payment must be reversed first).
- **Opening** (PO3 R6, manual): the `OpeningItemHandler` for EMPLOYEE_PAYABLE adds the amount to the state.
- The state's outstanding equals the subledger balance; the reconciliation is in the Employee Payable report.

### 4.5 Locks and idempotency

**Lock order** (D-S3-35 level 0, before `post`): the monetary account (`lockActive`, slice 4 puts it first) → the
draft row → the supplier row `for share` → supplier liabilities (ascending id) → employee payable state, customer
advances (ascending `seq`) or the agency wallet (through their SPIs) → the `VOU` number (slice 1). The issued cheque
row is an insert guarded by its unique index, made after the number. The ledger's counters stay inside `post`.

**Agency refund contract** (S9-R1-1). `AgencyRefundHandler` works on one wallet movement, identified by an id this
slice gives:
- `prepareRefund(orgId, agencyId, amount, voucherId)` locks the agency wallet row `for update`, checks
  `amount ≤ available wallet balance` (`WALLET_INSUFFICIENT`) and returns `PreparedAgencyRefund {agencyId, walletId,
  amount, movementId}`; `movementId` is derived from `voucherId`, so a retried conversion names the same movement.
- `applyRefund(prepared, batch)` inserts that wallet movement (−amount, kind `PV_REFUND`, `voucher_id`) and reduces
  the balance; the voucher line stores `movementId` in `settlement_ref`.
- `prepareReversal(orgId, movementId, requestId)` locks the wallet row and the movement `for update`; a movement that
  is missing or already reversed is refused (`WALLET_MOVEMENT_NOT_REVERSIBLE`). It returns the amount to restore.
- `applyReversal(prepared, batch)` inserts the opposite movement with `reverses_movement_id` (unique) and the request
  id, and restores the balance.
All four are SYNC and `@Transactional(MANDATORY)`, inside the PV's transaction; the wallet row is the agency slice's
lock at the same place in the order as the other party rows. The fake in `payments.testfixtures` keeps an in-memory
wallet with these rules.

**Idempotency:** `PV:<draftId>`; slice 3 stores the payload hash, so a second conversion of the same draft returns the
same batch and a changed payload is refused; the draft's CONVERTED status also refuses a new conversion.

### 4.6 PV reversal (D-S3-95; PO2 D1/D2; slice 3 §4.5)

Started in JV Management (`originalDocType = VOU`, OPERATOR, SUPERVISOR or SYSTEM_ADMINISTRATOR, password
`PAYMENT_VOUCHER_REVERSAL`, reason, open period). This slice's `OperationalReversalHandler` in the request's
transaction:
1. `MonetaryAccounts.lockActive` on the source account; lock the voucher (`COMPLETED` only).
2. Cheque PVs: `IssuedCheques.prepareCancel(chequeId)` (slice 4 amendment, §6) refuses a PRESENTED cheque
   (`CHEQUE_ALREADY_PRESENTED`); a presented cheque is a real payment, corrected by a supplier refund receipt or a
   journal.
3. Per line: supplier settlements → `SupplierLiabilities.restore` (slice 7); employee → state lock and outstanding
   increase with a `REVERSAL` movement per original movement (`reverses_movement_id`); customer advance refund →
   `CustomerAdvances.prepareRefundReversal` (slice 6 amendment, §6); agency → `AgencyRefundHandler.prepareReversal`
   with the line's `settlement_ref` movement id (§4.5).
4. `post` (`REV:<requestId>`, `allocateJv`, `ENTRY_DATE`; the earlier-date choice of slice 3 is for manual journal
   reversal only): Dr the source account / Cr each original debit line (expense, liability or party subledger), so the
   expense of a direct expense PV is reversed too.
5. Apply: the restorations, `IssuedCheques.applyCancel` (status CANCELLED), voucher REVERSED with the request id.
The original voucher, its numbers and entries stay (FR-22-327..334).

### 4.7 Month-end

No `MonthEndBlocker`: pending drafts never block a close (FR-22-389..396).

### 4.8 Search, documents and history (FR-22 §72–§79)

- Search by `VD` or `VOU` number, monthly reference, supplier, beneficiary, classification, dates, amount, source,
  method, status (FR-22-352/353).
- Document data for drafts (marked "Draft — not a payment") and vouchers per classification (FR-22 §72–§76).
  Reproduction never numbers or posts.
- History of drafts, conversions, declines and reversals (FR-22-349..351).

### 4.9 Settings

The eligibility flags `direct_expense` and `other_payment` live on COA nodes (slice 3), set by the
SYSTEM_ADMINISTRATOR; the methods live on monetary accounts (slice 4). Changes never alter completed vouchers
(FR-22-405..408).

### 4.10 Reports in 3.0

| Report | Content |
|---|---|
| **Payment Voucher Register** (PO3 R5) | vouchers by payment date with both numbers, classification, supplier, beneficiary, description, source, method, cheque, amount, status, user; totals (FR-22-354..356) |
| Monthly Payment Register | by monthly reference and payment date (FR-22-357..359) |
| Voucher Draft Report | pending, declined, converted; never in payment totals (FR-22-370..372) |
| Employee Payable Report | outstanding per employee; equals the EMPLOYEE_PAYABLE subledgers |

CSV now; Excel and PDF from the outputs slice. The supplier, direct expense, other, source and method reports
(FR-22-360..369) are 3.1 Phase 1 (O6).

## 5. Migration rules

v1 vouchers are history only. Employee payables at cut-off are manual opening entries (PO3 R6). `VOU` and `VD`
numbering continues per org from the agreed start (slice 1 §4.6).

## 6. Contracts (task PV9-01)

**`payments.api`** (new module `payments`):
- **Queries:** `PaymentQuery` (vouchers, drafts, by supplier, by liability).
- **SPIs this slice implements:** `ledger.api.spi.OperationalReversalHandler` for VOU, `PartyAdjustmentHandler` and
  `OpeningItemHandler` for EMPLOYEE_PAYABLE.
- **SPI defined here:** `payments.api.spi.AgencyRefundHandler` (`prepareRefund`, `applyRefund`, `prepareReversal`,
  `applyReversal`, with the signatures and results of §4.5; agency slice; fake in `payments.testfixtures`).
- **Calls:** slice 4 `MonetaryAccounts`, `IssuedCheques`; slice 7 `SupplierQuery`, `SupplierLiabilities`; slice 6
  `CustomerAdvances`; slice 1 `DocumentNumbers`, password confirmation.
- **Output providers** (rev 3, spec 25 §0): this slice's existing document data, reports and dashboard data are
  delivered as `platform.api.output` `DocumentDataProvider`, `ReportProvider` and `IndicatorProvider` implementations;
  no new data or rule.
- **Events:** `PaymentVoucherCompleted`, `PaymentVoucherReversed`, `VoucherDraftDeclined`.
- **Ledger symbols used** (owned by L3-01): roles `SUPPLIER_PAYABLE`, `EMPLOYEE_PAYABLE`, `CUSTOMER_ADVANCE`,
  `AGENCY_ADVANCE`; types `SUPPLIER_PAYMENT`, `DIRECT_EXPENSE_PAYMENT`, `OTHER_PAYMENT`, `EMPLOYEE_PAYABLE_PAYMENT`,
  `CUSTOMER_ADVANCE_REFUND`, `AGENCY_ADVANCE_REFUND`, `PAYMENT_VOUCHER_REVERSAL`.

**Amendments to agreed slices** (additive; each slice's own text is updated in the same commit):
- **Slice 4** (`14-sw3-cash-and-bank.md`): `issued_cheque.status` gains `CANCELLED` and `cancelled_by_request_id`;
  `IssuedCheques` gains `prepareCancel(chequeId)` (locks the cheque, refuses PRESENTED) and `applyCancel`. A cancelled
  cheque leaves the reconciliation's unpresented list.
- **Slice 6** (`16-sw3-receipts.md`): `CustomerAdvances` gains `prepareRefundReversal(voucherId)` /
  `applyRefundReversal`, which restore the `REFUND` uses of that voucher (advance rows locked in `seq` order).

**Release gating:** the PV reversal handler is required by slice 3 §4.5. In non-test profiles, agency refunds refuse
with `INTEGRATION_MISSING` while `AgencyRefundHandler` is a fake.

**`ErrorCode` additions:**
- 400: `EXPENSE_LINES_LIMIT`.
- 409: `DRAFT_STATE_INVALID`, `DRAFT_VERSION_CHANGED`, `EMPLOYEE_PAYABLE_EXCEEDED`, `WALLET_MOVEMENT_NOT_REVERSIBLE`.
- Reused: `CHEQUE_ALREADY_PRESENTED` (slice 4), `INSUFFICIENT_FUNDS`, `METHOD_NOT_ALLOWED`, `MONETARY_ACCOUNT_INACTIVE`,
  `SUPPLIER_OVERSETTLED`,
  `ADVANCE_INSUFFICIENT`, `WALLET_INSUFFICIENT`, `LEDGER_PERIOD_CLOSED`, `FUTURE_DATED`, `LEDGER_ALREADY_REVERSED`,
  `INTEGRATION_MISSING`.

## 7. Task cards

| Id | Title | Est. (d) | Prerequisites |
|---|---|---|---|
| PV9-01 | Contracts, `AgencyRefundHandler` and fake, `ErrorCode`, ledger symbol check with L3-01 (§6) | 1.0 | L3-01, SU7-01, RC6-01, CB4-01 |
| PV9-02 | Schema, RLS, `validate-schema.sh` green; review environment reset (§3) | 1.0 | PV9-01, L3-02 |
| PV9-03 | Drafts: save, numbering, edit, history, decline, validation (§4.1) | 2.0 | PV9-02, PI3-07, SU7-03 |
| PV9-04 | Conversion: source, method, date, funds, cheque registration, numbering, posting (§4.2, §4.5) | 3.0 | PV9-03, CB4-03, L3-05 |
| PV9-05 | Supplier and direct expense classifications, Save & Pay draft (§4.3) | 2.0 | PV9-04, SU7-05 |
| PV9-06 | Other payments: liability, employee, customer advance refund, agency refund (§4.4) | 2.5 | PV9-04, RC6-05, PI3-08 |
| PV9-07 | Employee payable state, party handler and opening item handler (§4.4) | 1.5 | PV9-02, L3-07, L3-09 |
| PV9-08 | PV reversal handler, with the slice 4 and slice 6 amendments (§4.6) | 2.5 | PV9-05, PV9-06, L3-08, CB4-08 |
| PV9-09 | Search, documents data, history; the §4.10 reports | 2.0 | PV9-05, PV9-06 |
| PV9-10 | E2E, concurrency (two conversions, two PVs on one liability, funds race) and hardening | 1.5 | PV9-07, PV9-08, PV9-09 |

**Total: 19.0 ideal days.** Critical path PV9-01 → 02 → 03 → 04 → 05 → 08 → 10: about 13 days.

## 8. Acceptance checks

1. **Draft:** saving posts nothing and reserves nothing; two drafts can name the same GRN; a declined draft keeps its
   `VD` number and cannot convert.
2. **Conversion:** a supplier PV of a GRN (6,000 of 10,000) and an SRN line (2,000) posts Dr supplier payable 8,000 /
   Cr bank 8,000, numbers `VOU` and the monthly reference by the payment date, and settles both; converting the same
   draft again returns the same voucher.
3. **Stale draft:** a draft for 6,000 on a GRN paid down to 4,000 meanwhile is refused at conversion.
4. **Sources:** the Cashier and transit accounts are never offered or accepted; a method not configured is refused.
5. **Funds:** a PV above the current balance is refused; a backdated PV that leaves a historical negative is accepted;
   two concurrent PVs cannot overdraw the account.
6. **Direct expense:** five lines on two expense nodes post five debits; a sixth line is refused; a node without
   `direct_expense` is refused; no supplier payable is created.
7. **Employee:** a salary journal of 50,000 then a PV of 50,000 settles the employee; a PV of 60,000 is refused.
8. **Refunds:** a customer advance refund above the unused advance is refused; an agency refund needs the password
   and is limited to the wallet; with two refunds to one agency, reversing the second PV restores only its own
   movement, and a second reversal of it is refused.
9. **Reversal:** reversing a supplier PV restores both settlements, credits back nothing to inventory or expense, and
   posts Dr bank / Cr supplier payable; a direct expense PV reversal credits the expenses; a cheque PV with a
   presented cheque is refused; a second reversal is refused.
10. **Cheque:** a cheque PV credits the bank on the issue date and registers the issued cheque; reconciliation marking
    it presented posts nothing.
11. **Register:** the Payment Voucher Register total for a month equals the credits of its vouchers to monetary
    accounts.

## 9. Open points (defaults apply until answered)

| # | Point (FR-22 §101) | Default |
|---|---|---|
| O1 | `VD` and `VOU` display formats and monthly capacity | slice 1 §4.6 |
| O2 | Password for ordinary PV conversion | none (slice 1 has no such action); agency refund uses `AGENCY_ADVANCE_REFUND` |
| O3 | Salary or allowance recognition workflow | manual journal, purpose ADJUSTMENT, with the employee handler |
| O4 | Customer refund eligibility beyond the unused advance | only the unused advance; no other refund kind |
| O5 | Mandatory payment references per method; duplicate issued cheque numbers | method reference optional except cheque fields; cheque number unique per bank account (slice 4) |
| O6 | FR-22 reports beyond §4.10 | 3.1 Phase 1 (PO2 Priority 03, PO3 R5 minimum set); the Priority 03 report register may move some into 3.0 |
| O7 | Correction of a presented-cheque PV | supplier refund receipt or authorised journal |
