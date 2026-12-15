# 16 — Softwater 3.0: Receipts and customer settlement

Status: DRAFT rev 9 (2026-12-14; rev 9 the carry-over source, spec 26; rev 8 the top-up decline event, spec 24; rev 7 output providers, spec 25); rev 4 adds the slice 11 hooks of §4.3; rev 5 the agency hooks of §4.4 and §4.6;
rev 6 the attention source (spec 24). Slice 6 of the 3.0 spec rewrite. Depends on slices 1–5
(`11-sw3-platform-and-identity.md`, `12-sw3-customer-master.md`, `13-sw3-ledger-foundation.md`,
`14-sw3-cash-and-bank.md`, `15-sw3-invoices.md`).
Release target: 3.0 go-live **2027-01-31**.

## 0. Relation to existing specs

**Requirements:**
- Client: FR-15 (all), with ANN-03 AE-024..030, AE-039..046, AE-084, FR-23 (cheques, FR-23-142 interest), FR-24
  (posting), FR-26 (reversals).
- PO1: RC-16 (non-cash settlements by JV), RC-19 (payment methods), RC-20, Q05–Q07 (cheque lifecycle, used advances,
  eligibility), **Q09** (two receivable accounts), Q12 (receipt reversal through JV Management).
- PO2: C2 (cleared cheque dishonoured), C4 (Supplier Refund receipt type), C6 (report dates), D1–D3 (operational
  reversal, every receipt reversal restores advance-settled invoices), E1/E2 (agency methods, wallet deficits).
- PO3: R5 (Receipt Register, Daily Collection Report and Revenue Head-wise Collection & Settlement Report are
  essential), R9 (return dates), R10 (interest Operating), R12 (reversal on the next statement).
- Precedence: PO3 > PO2 > PO1 > FR. **PO1 Q09 supersedes FR-15-110/111 and the FR-15 §88.2 bullets on Instalments
  Receivable**: an early-settled instalment moves Dr Customer Receivable / Cr Instalments Receivable (slice 5 §4.6).
  **PO1 Q12 and PO2 D1/D2 supersede FR-15-491/492**: receipt reversal of any confirmed receipt is in 3.0, started in
  JV Management, never as a Reverse button in receipts.

**Task disposition:** no held card is owned by this slice, so there are no re-adopt rows.

**What this slice owns** (FR-15-505): receipts of every type and their numbering, receipt status, customer settlement
allocation (FIFO, manual, partial, early instalment), Customer Advance records and their utilisation (automatic daily,
pre-bill, manual), settlement modification, cheque receipt confirmation (on clearance and early), unidentified receipt
matching, agency top-up receipts and requests, receipt reversal, the customer `PartyAdjustmentHandler`, the customer
advance opening items, and the receipt and settlement reports.

**What it does not own:**

| Item | Owner |
|---|---|
| Monetary accounts, cheque lifecycle (dispatch, deposit, clearance, dishonour entry point), Cheques in Transit | cash & bank (slice 4) |
| Charge items, settlement sequence, instalment schedules | invoices (slice 5) |
| Agency Payment Confirmations, Agent app, wallets, subscription and fees | agency slice (uses `CustomerSettlement`, §4.3) |
| Customer advance refund and agency wallet refund | payment voucher slice (uses `CustomerAdvances.prepareRefund`) |
| Statement posting and cut-off | meter and billing slice (statements) |
| Receipt layouts, print, SMS templates | outputs and notifications slices; this slice supplies data and events |
| Bulk receipt entry | future version (FR-15 §89.1) |

**Schema files:** new `schema/receipts/V1__receipts_baseline.sql`, `V2__receipts_rls.sql`. The precondition of spec
11 §0 applies. RC6-02 runs `validate-schema.sh` green and is accepted only after the review environment has been
reset and reseeded and the PO login works.

## 1. Decisions taken in this file

| Id | Decision | Reason |
|---|---|---|
| D-S3-70 | **One receipt table, one REC series** for all receipt types: water and non-water customer, agency top-up, grant/donation, unidentified, supplier refund (PO2 C4) and interest (FR-23-142; O1). The customer receipt type is derived from the account's supply type, never chosen. | FR-15-016..019, -057..064 |
| D-S3-71 | **One settlement engine** (`CustomerSettlement`) computes and applies every customer allocation: receipts, cheque confirmation, agency payment confirmation, unidentified matching, advance utilisation, settlement modification. Only the debit side differs by caller. | FR-15-085, -369, -414, AE-024..028, -043/044 |
| D-S3-72 | **Allocation rule:** explicit manual allocations first (each ≤ the item's outstanding), then explicit early instalments (full only, in sequence), then the remainder **FIFO** over the other open charge items by settlement sequence; only what is left after every payable item is settled becomes a Customer Advance. | FR-15-081..099, slice 5 D-S3-61 |
| D-S3-73 | **Customer Advance records** are kept per source (receipt, agency payment, match, modification, opening) with used and cancelled amounts. Utilisation takes the earliest advance first. Their sum equals the account's ADVANCE subledger. | FR-15-129..166, PO1 Q06 |
| D-S3-74 | **A provisional cheque receipt settles nothing.** Its proposed allocation is a request only; at confirmation the allocation is recomputed against the current open items. | FR-15-197..206, -247/248, PO1 Q05 |
| D-S3-75 | **Every receipt reversal is an operational reversal** (slice 3 §4.5, `originalDocType = REC`, password `RECEIPT_REVERSAL`). This slice's `OperationalReversalHandler` restores direct settlements and the settlements made from the receipt's advance, cancels only the unused advance, never makes an advance negative, and never changes revenue. Cheque dishonour (slice 4 §4.5) is the same path. | PO1 Q06, Q12; PO2 D1–D3; PO3 R12 |
| D-S3-76 | **Settlement modification** reallocates within the receipt's amount. Moving between charge items posts nothing. Moving between receivable and advance posts a non-cash adjustment (Dr Advance / Cr Receivable or the reverse), dated today. It is allowed only while the receipt's period is open and the advance it touches is unused. | FR-15-171..192, AE-030 |
| D-S3-77 | **Advance utilisation runs in its own transaction per account**: daily, before a bill transaction (called by billing), after bill generation, or manually. It never takes unbilled instalments, except by explicit manual early settlement. | FR-15-139..157, slice 3 D-S3-35 |

## 2. Scope

**In scope (3.0):** all of FR-15 §88.1 (five types plus Supplier Refund and interest), continuous entry, cheque receipts
and confirmation, early confirmation, receipt reversal (any confirmed receipt, PO2 D2), FIFO, manual, partial and early
instalment settlement, advances (automatic daily, pre-bill, manual), settlement modification, mobile update during
entry, transaction-specific customer details on non-water receipts, agency top-up receipts and requests, grants,
unidentified receipts and matching, receipt documents data, profiles, history and the reports of §4.11.

**Out of scope:** §0 "does not own"; bulk entry (FR-15 §89.1); dedicated loan, deposit and other financial receipts
(FR-15 §89.4).

## 3. Data model (`schema/receipts/`)

All tables carry `org_id`; child rows copy it through a composite FK. Standard split RLS (slice 1 §4.3).

| Table | Key columns and rules |
|---|---|
| `receipt` | `id`, `org_id`, `receipt_no`, `receipt_monthly` (slice 1, type REC, by `receipt_date`), `type` (`WATER_CUSTOMER`, `NON_WATER_CUSTOMER`, `AGENCY_TOPUP`, `GRANT_DONATION`, `UNIDENTIFIED`, `SUPPLIER_REFUND`, `INTEREST`), `account_id`, `agency_id`, `supplier_id`, `monetary_account_id`, `method` (`CASH`, `CHEQUE`, `BANK_TRANSFER`, `CARD`, `OTHER`), `amount`, `transaction_date`, `receipt_date`, `posted_at`, `reference`, `status` (`PROVISIONAL`, `CONFIRMED`, `REVERSED`), `confirmation_method` (`DIRECT`, `CLEARANCE`, `EARLY`), `confirmation_date`, `confirmed_by`, `early_reason`, `cheque_id`, `credit_node_id` (grant, interest, supplier refund: the chosen revenue or liability node), `donor jsonb`, `payer_details jsonb` (transaction-specific details), `allocation_request jsonb` (provisional only), `match_status` (`UNMATCHED`, `MATCHED`; unidentified only), `statement_status` (`NOT_POSTED`, `POSTED`), `statement_ref`, `topup_request_id`, `posting_batch_id`, `confirmation_batch_id`, `reversal_request_id`, `idempotency_key`, `version`. Unique (`org_id`, `receipt_no`); unique (`org_id`, `idempotency_key`); unique `topup_request_id` where not null. Original fields are never updated (FR-15-167/168): a trigger allows only the status, confirmation, match, statement and reversal columns to change. |
| `customer_advance` | `id`, `org_id`, `account_id`, `seq bigint` (per org, FIFO), `source_kind` (`RECEIPT`, `AGENCY_PAYMENT`, `MATCH`, `MODIFICATION`, `OPENING`, `CORRECTION`), `source_id`, `amount`, `used_amount`, `cancelled_amount`, `created_date`, `opening_item_key`, `version`. Check `used + cancelled ≤ amount`. Index (`org_id`, `account_id`, `seq`) where `used + cancelled < amount`. |
| `advance_utilisation` | Append-only: `id`, `org_id`, `advance_id`, `charge_settlement_id` (slice 5; null for `REFUND`), `voucher_id` (slice 9; `REFUND` only), `amount` (negative only for a refund reversal), `kind` (`DAILY`, `PRE_BILL`, `POST_BILL`, `MANUAL`, `EARLY_INSTALMENT`, `MODIFICATION`, `JOURNAL`, `REFUND`), `posting_batch_id`, `restored_by_request_id`, `at`. |
| `advance_seq_counter` | Per org: `next`. Locked `for update`. |
| `settlement_modification` | Append-only: `id`, `org_id`, `receipt_id`, `apc_id` (rev 5; exactly one of the two is set), `before jsonb`, `after jsonb`, `advance_change`, `reason`, `posting_batch_id`, `by`, `at` (FR-15-190). |
| `unidentified_match` | `id`, `org_id`, `receipt_id` (unique: matched once), `category` (`WATER_CUSTOMER`, `NON_WATER_CUSTOMER`, `AGENCY_TOPUP`, `GRANT_DONATION`), `matching_date`, `allocations jsonb`, `credit_node_id`, `posting_batch_id`, `by`, `at` (FR-15-437). |
| `agency_topup_request` | `id`, `org_id`, `request_no` (rev 5: `ATR-0000125`, per org counter of this module, FR-16-326), `agency_id`, `amount`, `deposited_account_id`, `method` (`CASH`, `BANK_TRANSFER`), `deposit_date`, `deposit_reference`, `remarks`, `requested_at`, `status` (`PENDING`, `APPROVED`, `DECLINED`, `CANCELLED`), `decline_reason`, `receipt_id`, `decided_by`, `decided_at`, `version`. |
| `payer_field_config` | Per org and non-water subcategory: five labels and their mandatory flags (FR-15-286..290; O6). |
| `receipt_activity` | Append-only history and audit of FR-15-500 activities with the FR-15-501 fields. |

## 4. Behaviour

### 4.1 Receipt entry (FR-15 §3–§10, §16–§18, §45)

**Roles:** OPERATOR, SUPERVISOR, SYSTEM_ADMINISTRATOR process; OBSERVER and MONITOR read; Meter Readers and Agents
never issue receipts (FR-15-005..015).

**Account and method** (FR-15 §4–§5): `MonetaryAccounts.eligible(orgId, purpose, method)` (slice 4 §4.1) gives the
accounts: `RECEIPT_COUNTER` (Cashier) or `RECEIPT_DIRECT_BANK` for customer, grant, unidentified and supplier refund
receipts; `AGENCY_TOPUP` for top-ups (Cash and Bank Transfer only); `INTEREST_RECEIPT` for interest. The method must
be configured on the account. Cheques are refused for agency top-ups (`CHEQUE_NOT_ALLOWED`, PO1 Q07, PO2 E1), and for
supplier refunds and interest (O1).

**Dates** (FR-15 §6): `transaction_date` and `receipt_date` are entered, `posted_at` is the system time. The receipt
date must be in an OPEN period within the slice 1 backdating limits; a transaction date in a closed period is kept as
a reference while the receipt is dated in the open period (FR-15-054). The receipt JE uses `DOCUMENT_DATE` =
`receipt_date`.

**Customer receipt** (`POST …/receipts/customer/preview`, then `POST …/receipts/customer`; FR-15 §8–§18):
1. The user finds the account (slice 2 search: account number, last four digits, name, mobile, premises, legacy ID;
   FR-15-068) and sees the slice 2 profile figures: billed outstanding, overdue, unbilled instalments, advance,
   kept apart (FR-15-071..073). Pending and Disconnected accounts are allowed (FR-15-066/067).
2. The user enters the amount (> 0, 2 decimals). The preview returns the open charge items (invoice number, date,
   type, revenue head, original, settled, outstanding, instalment number, status, settlement sequence; FR-15-078)
   and the unbilled instalments eligible for early settlement, kept apart, with a proposed FIFO allocation.
3. The user may change the allocation: other items, amounts, partial amounts, explicit early instalments
   (FR-15-087..099). The preview returns the summary of FR-15-115.
4. Confirm (`POST`, with an `idempotencyKey`): one transaction (§4.2), with `sourceEventKey = REC:<receiptId>`. A
   repeat with the same key returns the same receipt (FR-15-128).

**Cash, bank transfer, card, other:** the receipt is CONFIRMED at once (`confirmation_method = DIRECT`). JE
`CUSTOMER_RECEIPT`: Dr the monetary account's subledger (explicit line, `MonetaryAccounts.lockActive` first), Cr
CUSTOMER_RECEIVABLE for the settled total, Cr CUSTOMER_ADVANCE for the advance (AE-024..027).

**Cheque:** the receipt is PROVISIONAL (§4.5).

**Continuous entry** (FR-15 §45): after a receipt the API returns the next-entry defaults (account, method, receipt
date); the UI clears every customer field.

**Mobile number** (FR-15 §42): the receipt screen updates the CIF's mobile through slice 2's member update (§4.1 there:
validation, duplicate warning, history). It is not part of the receipt transaction.

**Transaction-specific customer details** (FR-15 §43–§44): for non-water accounts, `payer_details` holds the five
configured fields; they never change the customer record and are shown on the receipt.

**After commit:** `ReceiptIssued` is published, and `ReceiptConfirmed` when the receipt is confirmed; the notifications
 slice sends the SMS
(never "payment confirmed" for a provisional receipt; FR-15-316..318).

### 4.2 Settlement engine (`CustomerSettlement`; D-S3-71, D-S3-72)

`prepare(orgId, accountId, amount, request, source)`, SYNC, `@Transactional(MANDATORY)`, before `post`:
1. If the request names unbilled instalments: `InstalmentEarlySettlement.prepare(...)` (slice 5 §4.6). It locks the
   plans and lines, checks full amounts and sequence, and returns the transfer draft (Dr CUSTOMER_RECEIVABLE /
   Cr INSTALMENTS_RECEIVABLE).
2. `ChargeItems.lockOpen(accountId)` (slice 5 §4.7).
3. Allocate (D-S3-72). Refusals: manual allocation above an item's outstanding (`SETTLEMENT_EXCEEDS_OUTSTANDING`);
   allocations above the amount (`SETTLEMENT_EXCEEDS_AMOUNT`); an advance left while a payable item is unsettled
   cannot happen by construction (FR-15-096/097).
4. Return the credit lines (Cr CUSTOMER_RECEIVABLE for the settled total, Cr CUSTOMER_ADVANCE for the remainder), the
   early transfer draft, and the pending settlements.

`apply(prepared, batch)` after `post`: `InstalmentEarlySettlement.apply`; `ChargeItems.settle` per allocation, with
the source (`DIRECT_PAYMENT`, `AGENCY_PAYMENT`, `ADVANCE_UTILISATION`, `JOURNAL_ADJUSTMENT`) and the source document;
creates the `customer_advance` row for the remainder (next `seq`).

**Lock order** (extends slice 4 §4.4 and slice 5 §4.7; S6-R1-3, S6-R2-1). All of these are caller-owned locks at
D-S3-35 level 0, taken before `post`, in this one order: monetary account rows → the cheque → the FTV → the receipt
row → instalment plans and lines → charge items (ascending settlement sequence) → the settlement sequence counter
(slice 5 §4.7 puts it right after the charge items) → customer advances (ascending `seq`) → the advance sequence
counter → the REC document number (slice 1). A command skips the steps it does not need but never changes the order.
The ledger's own counters (JE, JV, posting sequence) are taken inside `post` at level 5 and are never locked here.

**Idempotency** (S6-R1-2). Every mutating command passes a stable `sourceEventKey` to its one `post`; slice 3
(D-S3-33) stores it with a payload hash, so a retry with the same payload returns the original batch and a different
payload is refused. The operational rows are written in the same transaction, so a retry never repeats them:

| Command | Key | Retry rule |
|---|---|---|
| Receipt entry (any type, incl. provisional cheque, top-up, request approval) | `REC:<receiptId>`; the receipt id comes from the client `idempotencyKey` (unique per org) | same key returns the same receipt; a decided top-up request refuses a second approval (`TOPUP_REQUEST_DECIDED`) |
| Confirmation on clearance | slice 4's clearance key | slice 4 §4.4 |
| Early confirmation | `ECF:<receiptId>` | a CONFIRMED receipt returns the existing confirmation |
| Settlement modification | `MOD:<modificationId>`, id from the client key | same key returns the same modification |
| Unidentified matching | `MATCH:<receiptId>` | unique `unidentified_match.receipt_id` |
| Advance utilisation | `ADV:<accountId>:<kind>:<runId>` | §4.3 |
| Reversal | `REV:<requestId>` | slice 3 §4.5 |

The **revenue head** of each settlement is the charge item's (FR-15-442..447), so the Revenue Head-wise report needs no
choice at receipt time.

### 4.3 Customer advances and utilisation (FR-15 §19–§24; D-S3-73, D-S3-77)

**Utilisation** (`AdvanceSettlement.settleAccount(orgId, accountId, kind, asOf)`): one transaction per account. It
returns the ledger batch id of its `post`, or empty when nothing posted (rev 4; slice 11 adds that batch's lines to
the bill being closed).
1. `ChargeItems.lockOpen(accountId)`; lock the account's unused advances `for update` in `seq` order.
2. FIFO: the earliest advance against the earliest item, until one side is exhausted. Unbilled instalments are
   never charge items, so they are never taken (FR-15-143).
3. `post` JE `ADVANCE_UTILISATION`: Dr CUSTOMER_ADVANCE / Cr CUSTOMER_RECEIVABLE, `non_cash = true`, effective date
   `ENTRY_DATE` (`sourceEventKey = ADV:<accountId>:<kind>:<runId>`). Nothing to do posts nothing.
4. `ChargeItems.settle(..., ADVANCE_UTILISATION, …)` and `advance_utilisation` rows.

**Runs:**
- **Daily** (FR-15-139..146): a scheduled job per org at 23:30 Asia/Colombo (O7), one transaction per account with an
  unused advance and an open item. A failed account is logged and retried next run; others continue.
- **Pre-bill** (FR-15-152..154): the billing slice calls `settleAccount(…, PRE_BILL, …)` in its own transaction for
  each account **before** that account's bill transaction, so outstanding, due, red bill and late fee use the result.
- **Post-bill** (FR-15-155/156): the billing slice calls it again after the account's bill transaction.
- **Manual** (`POST …/customer-advances/utilise {accountId, allocations, earlyInstalments}`, FR-15-147..151): through
  `CustomerSettlement` with the advance as the debit; a manual early settlement uses AE-023 (transfer, then
  Dr CUSTOMER_ADVANCE / Cr CUSTOMER_RECEIVABLE). The amount cannot exceed the unused advances.

Utilisation never creates a receipt, a collection or revenue (FR-15-160). It is reported under the settled item's
revenue head, not as a collection (FR-15-165/166).

**Refund** (AE-029): the PV slice calls `CustomerAdvances.prepareRefund(accountId, amount)`, which locks the unused
advances in `seq` order and checks the amount (`ADVANCE_INSUFFICIENT`); `applyRefund` marks them used with kind
`REFUND`. The PV posts Dr CUSTOMER_ADVANCE / Cr the bank. A PV reversal (slice 9) calls
`prepareRefundReversal(voucherId)`, which locks that voucher's advances in `seq` order, and `applyRefundReversal`, which
writes negative `REFUND` uses so the amounts are unused again.

**Correction credit** (rev 4, for slice 11 bill correction, FR-12-351..356): `CustomerAdvances.prepareCorrectionCredit(
accountId, amount, correctionId)` reserves the next advance `seq` (the advance sequence counter, in the §4.2 order);
after the billing slice's `post` (Cr CUSTOMER_ADVANCE for the settled part of the reversed meter charges),
`applyCorrectionCredit(prepared, batchId)` inserts the advance row with `source_kind = CORRECTION`. The original
receipts and settlements are not changed.

**Statement cut-off** (FR-15-157): utilisation never changes an issued statement; the statement slice shows it by its
own date.

### 4.4 Settlement modification (FR-15 §26–§29; D-S3-76)

`POST …/receipts/{id}/settlement-modifications/preview` and `POST …` `{allocations, reason}` (OPERATOR, SUPERVISOR,
SYSTEM_ADMINISTRATOR; confirmation step):
- Only CONFIRMED customer receipts, not reversed, and only while the receipt date's period is OPEN
  (`LEDGER_PERIOD_CLOSED`; a SYSTEM_ADMINISTRATOR reopening allows it, FR-15-181..183).
- Lock order of §4.2. Restore every settlement of this receipt (`ChargeItems.restore` with the ids of the receipt's live
  settlements), then
  apply the new allocation with the same rules (FIFO for the remainder, full early instalments in sequence).
- The total stays the receipt amount (FR-15-174). If the advance part decreases, the receipt's advance must be unused
  by that amount (`ADVANCE_ALREADY_USED`; O8); if it increases, a new advance row of kind `MODIFICATION` is created.
- If the advance part changes, one JE `SETTLEMENT_MODIFICATION`, `non_cash = true`, dated today:
  Dr CUSTOMER_ADVANCE / Cr CUSTOMER_RECEIVABLE (or the reverse) for the difference. Otherwise nothing posts.
- **Agency Payment Confirmations** (rev 5, spec 22 FR-16-121): the same rules are exported as
  `SettlementModification.preview/modify(orgId, SourceDoc(type REC|APC, id, amount, date), allocations, reason)`.
  For an APC the agency slice locks the agency row and the APC row first (they are its caller rows, D-S3-35 level 0),
  the period rule uses the APC date, the live settlements are those with `source_doc_type = APC`, and a new advance
  row keeps `source_kind = MODIFICATION`. The receipt endpoint calls the same service with `SourceDoc(REC, …)`.
- History in `settlement_modification`. Issued statements, late fees and the bill classification are unchanged
  (FR-15-184..189). Early instalments already settled stay settled; an early instalment cannot be undone by a
  modification (O8).

### 4.5 Cheque receipts (FR-15 §30–§41; PO1 Q05–Q07)

**Provisional receipt** (`method = CHEQUE`; customer, grant/donation, unidentified only): in one transaction,
1. `MonetaryAccounts.lockActive` on the Cashier (or a bank account for a cheque received directly by the bank; O2).
2. `ReceivedCheques.register(...)` (slice 4 §4.4) with the cheque fields of FR-15-200 and the receipt class.
3. Insert the receipt PROVISIONAL with REC numbers and `allocation_request` (customers only; a request, D-S3-74).
4. `post` JE `CHEQUE_RECEIPT_PROVISIONAL`: Dr the Cashier subledger / Cr PENDING_CHEQUE_RECEIPTS (AE PO1 Q05).

Nothing is settled and no advance is created (FR-15-205). The provisional document says it is not confirmed.

**Confirmation on clearance** (this slice implements slice 4's `ChequeReceiptHandler`):
- `prepareClearance(cheque)`: locks the receipt; if it is PROVISIONAL, builds the confirmation draft with
  `CONFIRMATION_DATE` = clearance date: customers through `CustomerSettlement.prepare` (the request recomputed
  against today's items) with debit PENDING_CHEQUE_RECEIPTS; grant/donation Dr PENDING / Cr the chosen node;
  unidentified Dr PENDING / Cr UNIDENTIFIED_RECEIPTS. If it was early-confirmed it returns nothing (FR-15-249..251).
- `applyClearance(prepared, batch)`: `CustomerSettlement.apply`; receipt CONFIRMED, `confirmation_method =
  CLEARANCE`.

**Early confirmation** (`POST …/receipts/{id}/early-confirm {reason, allocations}`, OPERATOR or SUPERVISOR, password
`EARLY_CHEQUE_CONFIRMATION`; FR-15 §36):
1. `ReceivedCheques.lockForConfirmation(chequeId)` first (slice 4: refuses dishonoured, before the cheque date,
   grant/donation and unidentified).
2. Lock the receipt; it must be PROVISIONAL (`RECEIPT_STATE_INVALID`).
3. `CustomerSettlement.prepare` against current items, debit PENDING_CHEQUE_RECEIPTS; `post`
   `CHEQUE_RECEIPT_CONFIRMATION` with `CONFIRMATION_DATE` = today; `apply`; receipt CONFIRMED, `EARLY`;
   `ReceivedCheques.markEarlyConfirmed`.
The UI shows the FR-15-238/239 warning; the cheque status is unchanged (FR-15-214).

**Matured unconfirmed cheques** before a Bill Task come from slice 4's `ReceivedChequeQuery.maturedUnconfirmed`; they
never reduce billing outstanding (FR-15-270).

**Dishonour** is slice 4 §4.5 → slice 3 operational reversal → this slice's handler (§4.7).

**Statement:** a provisional receipt is never a statement payment; the confirmation event decides eligibility
(FR-15-271..275).

### 4.6 Other receipt types (FR-15 §50–§72; PO2 C4, E1/E2)

| Type | Rule | JE (DOCUMENT_DATE = receipt date unless stated) |
|---|---|---|
| **Agency top-up** (direct, or approving a request) | active agency of the org; Cash or Bank Transfer; the user confirms the funds were verified; a request is approved at its exact amount or declined with a reason (no edit); an approved request cannot be processed again (unique `topup_request_id` on receipt). The agency slice's `AgencyWalletHandler.prepareTopUp/applyTopUp` updates the wallet, deficits first (PO2 E2). Requests are submitted through `AgencyTopUpRequests.submit` by the agency slice and announced to the org (FR-15-337) | `AGENCY_TOPUP`: Dr monetary / Cr AGENCY_ADVANCE (the agency's subledger) (AE-031) |
| **Grant / donation** | donor fields; one revenue or liability node (eligible, active); cheque allowed (provisional, never early) | `GRANT_DONATION`: Dr monetary / Cr the node (AE-039/040). Reclassification by manual journal (AE-041) |
| **Unidentified** | mandatory remarks; cheque allowed (provisional, never early) | `UNIDENTIFIED_RECEIPT`: Dr monetary / Cr UNIDENTIFIED_RECEIPTS (AE-042) |
| **Supplier refund** (PO2 C4) | supplier and account; returned supplier advance or another approved node; the supplier slice's `SupplierRefundHandler.prepare/apply` updates its records | `SUPPLIER_REFUND`: Dr monetary / Cr SUPPLIER_ADVANCE (the supplier's subledger) or the chosen node |
| **Interest** (FR-23-142, O1) | bank or FD account (`INTEREST_RECEIPT`); an interest revenue node; never projected | `INTEREST_RECEIPT`: Dr monetary / Cr the node; `cash_flow_class = OPERATING` (PO3 R10, slice 4 §4.2) |

**Unidentified matching** (`POST …/receipts/{id}/match`, preview first; FR-15 §66–§72): the receipt must be CONFIRMED
 and
UNMATCHED (`RECEIPT_NOT_CONFIRMED`, `ALREADY_MATCHED`). One category per match, the whole amount, in one transaction:
- **Customers** (water or non-water, not mixed): per account, `CustomerSettlement` with debit UNIDENTIFIED_RECEIPTS;
  the account amounts sum to the receipt amount (`MATCH_TOTAL_MISMATCH`). AE-043/044.
- **Agency top-up**: Dr UNIDENTIFIED_RECEIPTS / Cr AGENCY_ADVANCE, wallet through `AgencyWalletHandler` (AE-045; PO1
  Q07 allows a cleared cheque here).
- **Grant/donation**: Dr UNIDENTIFIED_RECEIPTS / Cr the node (AE-046).
The JE is `non_cash`, dated by the matching date (`USER_SELECTED`, open period, not before the receipt date); the
receipt keeps its numbers and dates; `match_status = MATCHED`; the matched customer payments become statement-eligible
from the matching date (FR-15-438..441).

### 4.7 Receipt reversal (D-S3-75; PO1 Q06, Q12; PO2 D1–D3; PO3 R9, R12)

Started in JV Management (slice 3 §4.5, `originalDocType = REC`, OPERATOR, SUPERVISOR or SYSTEM_ADMINISTRATOR,
password `RECEIPT_REVERSAL`), or by slice 4's dishonour entry point, which calls the same path. This slice registers
the `OperationalReversalHandler` for REC. Slice 3 step 3 calls it in the request's transaction; it makes the one
`post` (`sourceEventKey = REV:<requestId>`, `allocateJv`):

1. **Lock** the receipt `for update` in the §4.2 order (after slice 4's cheque rows on a dishonour). It must not be
   REVERSED (`LEDGER_ALREADY_REVERSED`).
2. **Collect** (customer receipts): the receipt's live settlements, and the live settlements made from the advances
   this receipt created (`advance_utilisation` of advances whose `source_id` is this receipt), through
   `ChargeItems.lockOpen`; lock those advances in `seq` order.
3. **Lines.** The receipt side mirrors what is still in force:

   | Receipt | Receipt side (debits) | Asset side (credit) |
   |---|---|---|
   | Customer, confirmed | Dr CUSTOMER_RECEIVABLE for every collected settlement (direct and advance-made); Dr CUSTOMER_ADVANCE for the **unused** part of its advances only | the monetary account subledger (cash, bank transfer, card, other); for a cheque, slice 4's line (below) |
   | Customer cheque, provisional (dishonour only) | Dr PENDING_CHEQUE_RECEIPTS; no restoration | slice 4's line |
   | Grant/donation, interest, supplier refund | Dr the credited node (or SUPPLIER_ADVANCE) | monetary account, or slice 4's line for a grant cheque |
   | Agency top-up | Dr AGENCY_ADVANCE, after `AgencyWalletHandler.prepareReversal` checks the wallet (`WALLET_INSUFFICIENT`; PO2 E2) | monetary account |
   | Unidentified, unmatched | Dr UNIDENTIFIED_RECEIPTS (or PENDING_CHEQUE_RECEIPTS if provisional) | monetary account or slice 4's line |
   | Unidentified, matched | the matched targets instead of the liability: the customer rows above per matched account, or Dr AGENCY_ADVANCE, or Dr the grant node | monetary account or slice 4's line |

   The used part of an advance is restored on the invoices it settled, never by a negative advance (PO1 Q06, PO2
   D3). Revenue lines are never touched.
4. **Cheque receipts.** On a dishonour the credit is slice 4's `ReceivedCheques.prepareDishonour` line (the transit
   node or the bank it cleared into). A confirmed cheque receipt reversed for another reason (an entry error, the
   cheque not returned by the bank) is allowed only once the cheque is CLEARED; the credit is the bank subledger it
   cleared into, read from `ReceivedChequeQuery`, and the cheque stays CLEARED (O10). Before clearance it is refused
   (`CHEQUE_NOT_CLEARED`): the cheque is cleared or dishonoured first.
5. **Post**, then apply: `ChargeItems.restore(settlementIds, …)` for the collected settlements;
   `advance_utilisation.restored_by_request_id`; unused advances cancelled (`cancelled_amount`); the agency or
   supplier handler's `apply`; slice 4's `applyDishonour` where it applies; receipt REVERSED with
   `reversal_request_id`.

**Date:** a dishonour uses `RETURN_DATE_OR_OPEN_ENTRY_DATE` (slice 4 §4.5); any other reversal uses today
(`ENTRY_DATE`); slice 3's earlier-date choice belongs to manual journal reversal only. **Statement** (slice 3 §4.5 step
5, PO3 R12): the reversal is a separate transaction on the next applicable statement; issued statements and late fees
are unchanged. The restored items are open again at once; the receipt and its numbers stay in history.

### 4.8 Customer journal adjustments and opening items

**`PartyAdjustmentHandler` for CUSTOMER parties** (slice 3 D-S3-40, §4.4), purposes ADJUSTMENT and CORRECTION:
- A credit to CUSTOMER_RECEIVABLE settles open charge items FIFO by settlement sequence, source
  `JOURNAL_ADJUSTMENT`; more than the open total is refused (`SETTLEMENT_EXCEEDS_OUTSTANDING`). Slice 3's journal
  line has no item reference, so FIFO is the only rule in 3.0 (O11).
- A debit to CUSTOMER_RECEIVABLE creates an `ADJUSTMENT` charge item through `ChargeItems.addAdjustment` (slice 5)
  with the next settlement sequence number and no revenue head; reports show it as an adjustment.
- A credit to CUSTOMER_ADVANCE creates an advance (`MODIFICATION`); a debit uses advances FIFO (kind `JOURNAL`;
  `ADVANCE_INSUFFICIENT`).
- INSTALMENTS_RECEIVABLE lines are refused (`ADJUSTMENT_NOT_SUPPORTED`): unbilled instalments change only through
  slice 5.
- `reverse` mirrors these effects for a manual journal reversal.

**`OpeningItemHandler` for CUSTOMER_ADVANCE** (slice 3 §4.6): each opening advance becomes a `customer_advance` row of
kind `OPENING`, ordered by the legacy date the migration supplies.

### 4.9 Agency payment confirmation boundary

The agency slice posts Agency Payment Confirmations: Dr AGENCY_ADVANCE / Cr CUSTOMER_RECEIVABLE and CUSTOMER_ADVANCE
(FR-15-374), with `CustomerSettlement` for the allocation (source `AGENCY_PAYMENT`) and its own APC numbering. Agency
fees are never customer collections (FR-15-370..376). Reversal of an APC follows the agency slice.

### 4.10 Search, profile, documents and audit (FR-15 §46–§49, §77–§79, §86)

- `GET …/receipts` filters by every FR-15-474 field; `GET …/receipts/{id}` returns the FR-15-477 profile.
- The customer profile lists receipt, APC, cheque, settlement, advance, early settlement, modification, reversal and
  matching history (FR-15-470..472).
- Document data for the outputs slice: confirmed, provisional, reprint marks, and the allocation lines with invoice
  number, date, revenue head, instalment and amount (FR-15-306..322). A reprint never posts or renumbers.

### 4.11 Reports in 3.0

| Report | Content |
|---|---|
| **Receipt Register** (PO3 R5) | every receipt with type, numbers, dates, account, method, amount, status, cheque status, match status, user; filters of FR-15-474 |
| **Daily Collection Report** (PO3 R5) | actual new money by receipt date, by type, method, monetary account and user (FR-15-452..454); cheques split into provisional, early-confirmed and cleared (PO2 C6 dates); never APCs, utilisations, matches, modifications or transfers (FR-15-460/461) |
| **Revenue Head-wise Collection & Settlement Report** (PO3 R5) | settlements by revenue head and source (direct, agency, advance, journal), by settlement date; unidentified matches keep their references (FR-15-456..459); collections and settlements in separate columns, never one total |
| Customer Advance Balance | unused advances per account; total equals the ADVANCE subledgers |
| Pending Cheque Receipts | provisional receipts; total equals PENDING_CHEQUE_RECEIPTS |
| Unidentified Receipt Liability | unmatched receipts; total equals UNIDENTIFIED_RECEIPTS |

CSV now; Excel and PDF from the outputs slice. The other FR-15 §80–§82 reports are 3.1 Phase 1 (O9).

## 5. Migration rules (handoff to the migration slice)

- Customer Advances are imported as opening entries (slice 3 §4.6) with `ADVANCE:<record_id>` keys; this slice's
  handler creates their advance rows.
- Uncleared v1 cheques at cut-off: slice 4 O6 (entered as provisional receipts after 1 Jan through this slice).
- v1 receipts are history only; REC numbering continues per org from the agreed start (slice 1 §4.6).

## 6. Contracts (task RC6-01)

**`receipts.api`** (new module `receipts`):
- **SPIs this slice implements:** `CustomerSettlement` (`prepare`, `apply`), `AdvanceSettlement` (`settleAccount`),
  `CustomerAdvances` (`prepareRefund`, `applyRefund`, `prepareRefundReversal`, `applyRefundReversal`, `unused`,
  `prepareCorrectionCredit`, `applyCorrectionCredit`), `SettlementModification` (`preview`, `modify`; rev 5),
  `AgencyTopUpRequests` (`submit`, `cancel`, `list`; rev 6), `CustomerHistoryQuery` (`history`; read only, rev 6: the agency slice's customer view, spec 22 §4.2),
  `cashbank.api.spi.ChequeReceiptHandler` (slice 4), `ledger.api.spi.OperationalReversalHandler` for REC,
  `ledger.api.spi.PartyAdjustmentHandler` for CUSTOMER, `ledger.api.spi.OpeningItemHandler` for CUSTOMER_ADVANCE.
- **SPIs this slice defines and calls:** `receipts.api.spi.AgencyWalletHandler` (`prepareTopUp`, `applyTopUp`,
  `prepareReversal`, `applyReversal`; agency slice) and `receipts.api.spi.SupplierRefundHandler` (supplier slice).
  This module ships their fakes (06 §10).
- **Calls:** slice 4 `MonetaryAccounts`, `ReceivedCheques`; slice 5 `ChargeItems` (including the new `addAdjustment`),
  `InstalmentEarlySettlement`; slice 1 `DocumentNumbers`.
- **Output providers** (rev 7, spec 25 §0): this slice's existing document data, reports and dashboard data are
  delivered as `platform.api.output` `DocumentDataProvider`, `ReportProvider` and `IndicatorProvider` implementations;
  no new data or rule.
- **Carry-over** (rev 9, spec 26 §4.6; RC6-10): `receipt.legacy_ref` (nullable, unique per org) and `source`
  (`NORMAL`, `CARRY_OVER`). A CARRY_OVER receipt is posted by the migration job (SA) through the normal service on its
  v1 date: the period must be OPEN; the slice 1 backdating limit does not apply to it; a duplicate `legacy_ref` is
  skipped. `ReceiptIssued` and `ReceiptConfirmed` carry `source`.
- **Events:** `ReceiptIssued`, `ReceiptConfirmed`, `ReceiptReversed`, `AdvanceUtilised`, `UnidentifiedReceiptMatched`,
  `AgencyTopUpRequested`, `AgencyTopUpRequestDeclined(requestId, agencyId, requestNo, reason)` (rev 8; ASYNC, after
  the decline commits; spec 24 §4.7).
- **`AttentionSource`** (rev 6, spec 24 §4.8; RC6-09): PENDING agency top-up requests of the org, for OPERATOR and
  SUPERVISOR in scope.
- **Ledger symbols used** (owned by L3-01): roles `PENDING_CHEQUE_RECEIPTS`, `UNIDENTIFIED_RECEIPTS`,
  `CUSTOMER_RECEIVABLE`, `INSTALMENTS_RECEIVABLE`, `CUSTOMER_ADVANCE`, `AGENCY_ADVANCE`, `SUPPLIER_ADVANCE`; types
  `CUSTOMER_RECEIPT`, `CHEQUE_RECEIPT_PROVISIONAL`, `CHEQUE_RECEIPT_CONFIRMATION`, `ADVANCE_UTILISATION`,
  `SETTLEMENT_MODIFICATION`, `AGENCY_TOPUP`, `GRANT_DONATION`, `UNIDENTIFIED_RECEIPT`, `UNIDENTIFIED_MATCH`,
  `SUPPLIER_REFUND`, `INTEREST_RECEIPT`, `RECEIPT_REVERSAL`. RC6-01 checks them against `sw3-transaction-types.csv`
  and asks L3-01's owner to add any gap.

**Slice 5 amendment** (in `15-sw3-invoices.md`): `ChargeItems.addAdjustment(accountId, amount, revenueHead?, sourceDoc,
batchId)` and charge item kind `ADJUSTMENT`, for the customer journal handler (§4.8).

**`ErrorCode` additions:**
- 400: `SETTLEMENT_EXCEEDS_OUTSTANDING`, `SETTLEMENT_EXCEEDS_AMOUNT`, `MATCH_TOTAL_MISMATCH`.
- 409: `RECEIPT_STATE_INVALID`, `CHEQUE_NOT_CLEARED`, `RECEIPT_NOT_CONFIRMED`, `ALREADY_MATCHED`,
  `ADVANCE_INSUFFICIENT`,
  `ADVANCE_ALREADY_USED`, `TOPUP_REQUEST_DECIDED`, `WALLET_INSUFFICIENT`.
- Reused: `CHEQUE_NOT_ALLOWED`, `METHOD_NOT_ALLOWED`, `MONETARY_ACCOUNT_INACTIVE`, `LEDGER_PERIOD_CLOSED`,
  `FUTURE_DATED`, `LEDGER_ALREADY_REVERSED`, `ADJUSTMENT_NOT_SUPPORTED`, `INTEGRATION_MISSING`.

**Release gating:** in non-test profiles, agency top-ups and agency matches refuse with `INTEGRATION_MISSING` while
`AgencyWalletHandler` is a fake, and supplier refunds while `SupplierRefundHandler` is a fake.

## 7. Task cards

| Id | Title | Est. (d) | Prerequisites |
|---|---|---|---|
| RC6-01 | Contracts, SPIs and fakes, `ErrorCode`, ledger symbol check with L3-01 (§6) | 1.0 | L3-01, CB4-01, IN5-01 |
| RC6-02 | Schema, RLS, counters, update trigger; `validate-schema.sh` green; review environment reset (§3) | 1.5 | RC6-01, L3-02 |
| RC6-03 | Settlement engine and advances: FIFO, manual, partial, early instalments, advance rows, correction credit (§4.2, §4.3 rows) | 3.5 | RC6-02, IN5-03, IN5-07 |
| RC6-04 | Customer receipt entry: preview, confirm, cash/bank/card/other, idempotency, continuous entry, payer details (§4.1) | 3.0 | RC6-03, CB4-03 |
| RC6-05 | Advance utilisation runs: daily job, pre-bill and post-bill SPI, manual, refund SPI (§4.3) | 2.0 | RC6-03 |
| RC6-06 | Cheque receipts: provisional, `ChequeReceiptHandler`, early confirmation (§4.5) | 3.0 | RC6-04, CB4-06, PI3-08 |
| RC6-07 | Receipt reversal handler incl. dishonour paths and advance restoration (§4.7) | 3.0 | RC6-06, L3-08, CB4-07 |
| RC6-08 | Settlement modification, also for APCs through `SettlementModification` (§4.4) | 2.0 | RC6-04 |
| RC6-09 | Other types: agency top-up and requests (with `request_no`), grant/donation, unidentified and matching, supplier refund, interest (§4.6) | 3.5 | RC6-04 |
| RC6-10 | Customer `PartyAdjustmentHandler` and advance `OpeningItemHandler` (§4.8) | 1.5 | RC6-03, L3-07, L3-09 |
| RC6-11 | Search, profile, document data, audit; the three essential reports and the balance reports (§4.10, §4.11). Its acceptance list maps every FR-15-474 filter, FR-15-477 profile field, FR-15-306..322 document field and FR-15-500/501 activity to its column or event (S6-R1-1) | 2.5 | RC6-06, RC6-09 |
| RC6-12 | E2E, concurrency and hardening | 2.0 | RC6-07, RC6-08, RC6-10, RC6-11 |

**Total: 28.5 ideal days.** Critical path RC6-01 → 02 → 03 → 04 → 06 → 07 → 12: about 17 days after IN5-07. Slice 4's
CB4-06/07 release gating needs RC6-06 and RC6-07.

## 8. Acceptance checks

1. **FIFO:** with items of settlement sequence 10, 11, 12, a receipt of the first two amounts settles 10 and 11
   whatever their dates or revenue heads; a manual allocation to 12 leaves the remainder on 10 before any advance.
2. **Advance:** 1,500.00 against 1,000.00 outstanding posts Dr monetary 1,500 / Cr Receivable 1,000 / Cr Advance 500
   (AE-026); with nothing outstanding the whole amount is an advance.
3. **Early instalments:** an early settlement of lines 1–2 posts the transfer and the settlement in one batch; line 3
   without line 2 is refused; a partial line is refused; FIFO never takes an unbilled line.
4. **Idempotency:** the same idempotency key twice gives one receipt, one JE, one set of settlements.
5. **Provisional cheque:** posts Dr Cashier / Cr Pending only; nothing settled; the statement does not show it.
6. **Clearance confirmation:** allocations are recomputed (an item settled meanwhile is not over-settled); after early
   confirmation, clearance posts no second confirmation.
7. **Early confirmation:** refused before the cheque date, for grant and unidentified receipts, without the password;
   after it, the cheque status is unchanged.
8. **Reversal:** receipt 1,500 (1,000 settled, 500 advance, 300 later used) reversed → Dr Receivable 1,300, Dr Advance
   200, Cr monetary 1,500; the four items are open again; advance 0; revenue unchanged; second reversal refused.
9. **Dishonour paths:** the three rows of slice 4 §4.5 give the stated lines with this handler.
10. **Utilisation:** daily run settles oldest items with the oldest advances; pre-bill runs before late fee assessment;
    no run touches unbilled instalments; a re-run settles nothing twice.
11. **Modification:** reallocating between items posts nothing; moving 200 from advance to an item posts one non-cash
    JE; moving a used advance is refused; a closed period is refused.
12. **Matching:** partial match refused; mixed water and non-water refused; a second match refused; agency match updates
    the wallet; the receipt keeps its number.
13. **Agency top-up:** cheque refused; an approved request cannot be approved again; a declined request needs a reason.
14. **Journal handler:** a JV crediting a customer receivable settles items FIFO with source JOURNAL_ADJUSTMENT; an
    Instalments Receivable line is refused.
15. **Reports:** Daily Collection excludes APCs, utilisations, matches and modifications; Advance Balance equals the
    ADVANCE subledgers; Revenue Head-wise totals equal the settlements.
16. **Release gating:** in `prod`, agency top-up is refused while the agency handler is a fake.

## 9. Open points (defaults apply until answered)

| # | Point | Default |
|---|---|---|
| O1 | Interest receipt as a receipt type (FR-23-142 names Receipt Management; PO2 C4 lists six types) | included as `INTEREST`, REC series, no cheque; confirm with the PO |
| O2 | Cheques received directly by a bank (FR-15 §90.2 "exceptional cheque receipt locations") | not in 3.0: cheques are received at the Cashier |
| O3 | Receipt number prefix and monthly reference presentation (FR-15 §90.1) | REC per slice 1 §4.6 |
| O4 | Confirmation effective date of a cheque receipt (FR-15 §90.1) | clearance date on clearance; today on early confirmation |
| O5 | Duplicate cheque number validation (FR-15 §90.2) | slice 4 O5 warning |
| O6 | Payer field configuration authority (FR-15 §90.6) | SYSTEM_ADMINISTRATOR per org and subcategory; all optional by default |
| O7 | Daily advance settlement time (FR-15 §90.4) | 23:30 Asia/Colombo |
| O8 | Modifications touching used advances or early-settled instalments (FR-15 §90.3) | refused |
| O9 | FR-15 reports beyond §4.11 | 3.1 Phase 1 (PO3 R5 minimum set) |
| O10 | Reversal of a confirmed cheque receipt that the bank did not return | allowed after clearance only, crediting the bank it cleared into; confirm with the PO |
| O11 | Journal adjustments that settle chosen customer items instead of FIFO | FIFO only in 3.0 |
