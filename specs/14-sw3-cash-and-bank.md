# 14 — Softwater 3.0: Cash and bank (monetary accounts, fund transfers, transit, cheques, reconciliation)

Status: DRAFT rev 7 (2026-12-14; rev 7 the Priority 02 cheque card, spec 27; rev 6 output providers, spec 25; rev 5 adds `BankMovementCompleted`, spec 24). Slice 4 of the 3.0 spec rewrite. Depends on slice 1
(`11-sw3-platform-and-identity.md`) and slice 3 (`13-sw3-ledger-foundation.md`).
Release target: 3.0 go-live **2027-01-31**.

## 0. Relation to existing specs

**Requirements:**
- Client: FR-23 (all), with FR-24 (posting, periods, opening balances), FR-26 (reversals) and ANN-03 AE-075..096.
- PO1: RC-08 (five default accounts), RC-11 (available funds; historical negatives allowed), Q05–Q07 (cheque
  lifecycle, used advances, eligibility), Q33 (cash and cash equivalents).
- PO2: C1 (backdated payments use the current balance), C2 (cleared cheque later dishonoured), C5 (Fixed Deposits),
  C6 (report dates), D1–D3 (operational reversals).
- PO3: R5 (Cash Book & Bank Book and Cheque Register are essential 3.0 reports), R6 (monetary opening balances are
  entered manually), R9 (cheque return dates), R10 (FD cash-flow classes).
- Precedence: PO3 > PO2 > PO1 > FR.

**Task disposition:** no v2 card is owned by this slice. PI-20 is already WITHDRAWN into L3-03 and this slice
(`sw3-task-disposition.csv`). No held card names this slice, so there are no re-adopt rows to add.

**What this slice owns** (FR-23-543): monetary accounts and their configuration, the five default accounts, Cashier
Accounts, Fund Transfers and FTV documents, Cash in Transit, Cheques in Transit, the physical cheque lifecycle, the
issued-cheque register, manual bank reconciliation, the Cash Book and Bank Book.

**What it does not own:**

| Item | Owner |
|---|---|
| Receipt confirmation, customer settlement, allocation, Customer Advance (FR-23-544) | receipts slice |
| Provisional cheque receipt posting (Dr Cashier / Cr Pending Cheque Receipts) and early confirmation | receipts slice, through the cheque SPIs below |
| External payments, issued cheque payments, bank charges by PV | payment voucher slice |
| Accounting classification, adjustments (cash shortage/excess, bank charges or interest by JV), periods, opening balances | slice 3 (§4.4, §4.6) |
| Agency top-ups and wallets | agency slice |
| Document layouts and the print engine (FTV layout, FR-23-492..496) | outputs slice; this slice supplies the data |
| FR-23 reports other than the two essential ones, the Analytical Cash Book and the consolidated analyses | 3.1 Phase 1 (PO2 A3, PO3 R5); open point O8 |

**Schema files:** new `schema/cashbank/V1__cashbank_baseline.sql`, `V2__cashbank_rls.sql`,
`V3__cashbank_seed.sql`. The precondition of spec 11 §0 applies (no persistent environment has run them; the PO
review database is disposable). CB4-02 runs `validate-schema.sh` green and is accepted only after the review
environment has been reset and reseeded and the PO login works.

## 1. Decisions taken in this file

| Id | Decision | Reason |
|---|---|---|
| D-S3-50 | **A monetary account is an operational record with one GL subledger.** Registration opens the subledger with `SubledgerAccounts.openParty(org, MONETARY, role-of-type, accountId, name)` in the same transaction. The subledger is the account's only balance: transaction history, running balance and the Cash Book are read from its journal lines, so a JV adjustment shows up with no extra step (FR-23-506). | FR-23-005, -050, -497..499, -380 |
| D-S3-51 | **Every money movement posts through the slice 3 engine in the business transaction.** Cash and bank never edits a balance (FR-23-007, -381). | FR-23-006, -500, -512 |
| D-S3-52 | **One FTV per transfer, one cheque per cheque FTV, no mixed cash and cheque.** A transit FTV keeps its later events (deposit, clearance, return, dishonour) under the same FTV, each with its own JE (FR-23-152, -501). | FR-23-149..154, -180 |
| D-S3-53 | **Transit items:** every cash or cheque dispatch creates one transit item, open until a **financial** resolving event. A cheque deposit is non-financial and leaves it open (slice 3 §4.3). | FR-23-182..208, -272..303, -517..526 |
| D-S3-54 | **Physical cash in a Cashier Account** = the subledger balance minus the value of the cheques it holds. Every command that changes either side, or spends physical cash, locks the Cashier account row `for update`. | FR-23-113..116, -126, -349 |
| D-S3-55 | **Available funds are the current balance** (`FundsRequirement`, minimum 0 after the batch), including for backdated transfers. A historical negative from a backdated transfer is allowed. | PO1 RC-11, PO2 C1, FR-23-340..350 |
| D-S3-56 | **Cheque lifecycle here, receipt state in receipts.** The receipts slice owns the receipt status and the settlement; this slice owns the cheque status and the asset side. Commands that need both post **one batch** that this slice builds, with the receipt-side drafts supplied by the receipts slice's `ChequeReceiptHandler` (slice 3 allows one `post` per transaction). | FR-23-211, -298, -544; spec 13 §4.2 step 0 |
| D-S3-57 | **Every dishonour is a receipt reversal** through slice 3's operational reversal (§4.5, a JV record, once only, password `RECEIPT_REVERSAL`), dated by `RETURN_DATE_OR_OPEN_ENTRY_DATE`. What is restored depends on what had settled (PO1 Q05/Q06, PO2 C2). | FR-23-304..319, PO2 D1, PO3 R9 |
| D-S3-58 | **Bank reconciliation never posts.** It marks journal lines as reconciled; differences are fixed through their own procedures. | FR-23-385..400, AE-089, AE-096 |

## 2. Scope

**In scope (3.0):**
- Monetary accounts: the five defaults (initializer), additional accounts, methods, status, deactivation and
  reactivation.
- Fund transfers: immediate transfers (including Cashier handover and Fixed Deposits), corrections by a new FTV,
  backdating.
- Cash in Transit: dispatch, deposit confirmation, return.
- Cheques: received-cheque register, dispatch, deposit, return before deposit, clearance with receipt confirmation,
  dishonour, the matured-cheque warning query, post-dated cheques.
- Issued-cheque register (fed by the PV slice) and manual bank reconciliation.
- The month-end blocker and warnings.
- Reports: Cash Book & Bank Book, Cheque Register (received and issued), transit lists, the monetary overview.

**Out of scope:** see §0 "does not own". Not in Version 1 at all (FR-23 §127): Cashier role, cheques-in-hand account,
overdrafts, multi-currency, card settlement accounts, FD automation, statement import and automated reconciliation,
cash count workflow, petty cash replenishment.

## 3. Data model (`schema/cashbank/`)

All tables carry `org_id`; child rows copy it through a composite FK. Standard split RLS (slice 1 §4.3).

| Table | Key columns and rules |
|---|---|
| `monetary_account` | `id`, `org_id`, `account_code` (`MA-0001`, per org, never reused; O1), `name`, `type` (`CASH_IN_HAND`, `CASHIER`, `CURRENT_BANK`, `SAVINGS_BANK`, `FIXED_DEPOSIT`, `CASH_IN_TRANSIT`, `CHEQUES_IN_TRANSIT`), `is_default`, `status` (`ACTIVE`, `INACTIVE`), `coa_node_id` (the subledger; never changes), `description`, `currency` (`LKR` only, check), bank fields `bank_name`, `branch_name`, `bank_account_no`, `branch_code`, `branch_contact` (mandatory first three for the bank and FD types), `registered_by`, `registered_at`, `version`. **Unique:** (`org_id`, lower(`name`)); (`org_id`, `account_code`); (`org_id`, `bank_account_no`) where not null, across all bank types (FR-23-046..048). One row per org of each transit type (partial unique index). |
| `monetary_account_method` | `org_id`, `account_id`, `method` (`CASH`, `CHEQUE`, `BANK_TRANSFER`, `CARD`, `OTHER`). PK (`account_id`, `method`). At least one per ordinary account (FR-23-067). |
| `monetary_account_change` | Append-only history: `org_id`, `account_id`, `kind` (`REGISTERED`, `EDITED`, `METHODS`, `DEACTIVATED`, `REACTIVATED`), `before jsonb`, `after jsonb`, `by`, `at`, `reason`. |
| `account_code_counter` | Per org: `next`. Locked `for update`. |
| `fund_transfer` | `id`, `org_id`, `ftv_no`, `ftv_monthly` (slice 1 numbering, type FTV), `kind` (`IMMEDIATE`, `CASH_DISPATCH`, `CHEQUE_DISPATCH`), `transfer_date`, `source_account_id`, `destination_account_id` (for transit kinds: the **intended** bank), `transit_account_id`, `transit_node_id` (the node the dispatch posted to; slice 3 §4.3), `amount`, `method`, `cheque_id`, `reference`, `description`, `remarks`, `corrects_ftv_id`, `transit_state` (`NONE`, `OPEN`, `RESOLVED`), `resolved_by_event_id`, `batch_id`, `processed_by`, `processed_at`. Unique (`org_id`, `ftv_no`). Unique `cheque_id` where `transit_state = 'OPEN'` (a cheque is in at most one open transfer; FR-23-324). |
| `transit_event` | Append-only: `id`, `org_id`, `ftv_id`, `kind` (`CASH_DEPOSIT`, `CASH_RETURN`, `CHEQUE_DEPOSIT`, `CHEQUE_CLEARANCE`, `CHEQUE_RETURN_UNDEPOSITED`, `CHEQUE_DISHONOUR`), `event_date`, `effective_date` (null for the deposit), `reference`, `amount`, `reason`, `batch_id` (null for the deposit), `by`, `at`. |
| `received_cheque` | `id`, `org_id`, `cheque_no`, `cheque_date`, `received_date`, `amount`, `issuing_bank`, `issuing_branch`, `drawer_name`, `payer_kind`, `payer_id`, `receipt_id`, `receipt_no`, `receipt_class` (`WATER_CUSTOMER`, `NON_WATER_CUSTOMER`, `GRANT_DONATION`, `UNIDENTIFIED`), `cashier_account_id`, `status` (`RECEIVED`, `IN_TRANSIT`, `UNDER_CLEARANCE`, `CLEARED`, `DISHONOURED`), `early_confirmed_at`, `ftv_id` (current or last), `intended_bank_id`, `dispatch_date`, `deposit_date`, `deposit_reference`, `clearance_date`, `cleared_bank_id`, `return_date`, `dishonour_reason`, `reversal_request_id`, `version`. Mandatory: number, cheque date, received date, amount (FR-23-217). Index (`org_id`, `status`, `cheque_date`). |
| `issued_cheque` | `id`, `org_id`, `pv_id`, `pv_no`, `bank_account_id`, `cheque_no`, `issue_date`, `amount`, `beneficiary`, `status` (`ISSUED`, `PRESENTED`, `CANCELLED`), `presented_date`, `reconciliation_id`, `cancelled_by_request_id`. Unique (`org_id`, `bank_account_id`, `cheque_no`). |
| `bank_reconciliation` | `id`, `org_id`, `bank_account_id`, `period_from`, `period_to`, `statement_date`, `statement_opening`, `statement_closing`, `system_opening`, `system_closing`, `difference`, `status` (`DRAFT`, `COMPLETED`), `by`, `at`, `version`. At most one DRAFT per bank account (partial unique index). |
| `bank_rec_mark` | `org_id`, `reconciliation_id`, `je_id`, `line_no`, `statement_date`. PK (`je_id`, `line_no`): a journal line is reconciled at most once. Lines of COMPLETED reconciliations are frozen. |

The audit of every command (FR-23-537/538) uses the platform audit with the source document references.

## 4. Behaviour

### 4.1 Monetary accounts (FR-23 §4–13)

**Roles and the GL** (D-S3-50). Each type maps to an `AccountRole` of kind PARTY with party kind `MONETARY`:
`CASH_IN_HAND`, `CASHIER`, `CURRENT_BANK`, `SAVINGS_BANK`, `FIXED_DEPOSIT`, `CASH_IN_TRANSIT`, `CHEQUES_IN_TRANSIT`.
L3-01 holds these roles and the transaction types of §4.2–§4.5 in `sw3-transaction-types.csv`; CB4-01 checks they are
present and asks L3-01's owner to add any gap (finding 24: only L3-01 owns ledger symbols). The two transit roles are
the ones slice 3 classifies, so the transit subledgers inherit the transit class (slice 3 §4.3).

**Default accounts** (initializer `MONETARY_ACCOUNTS`, slice 1 §4.2; PO1 RC-08, FR-23-026..032). In the org-creation
transaction it creates Main Cash and Petty Cash (`CASH_IN_HAND`), Cashier (`CASHIER`), Cash in Transit and Cheques in
Transit, each with `is_default = true`, its subledger and default methods (cash accounts: CASH; Cashier: CASH and
CHEQUE; transit accounts: none, since they are never chosen as a method target). It records no opening balance and no
transaction. Bank and FD accounts are never created automatically.

**Registration** (`POST /v1/orgs/{org}/monetary-accounts`, OPERATOR or SUPERVISOR; password
`MONETARY_ACCOUNT_CREATE`; FR-23-033..044):
- **Preview first:** `POST …/monetary-accounts/preview` validates and returns the account as it will be created
  (FR-23-042/043).
- Types allowed: `CASH_IN_HAND`, `CASHIER`, `CURRENT_BANK`, `SAVINGS_BANK`, `FIXED_DEPOSIT`. Another transit account
  is refused (`TRANSIT_ACCOUNT_LIMIT`; O2).
- Validation: name, type and at least one method mandatory; bank fields for bank and FD types; uniqueness of name,
  code and bank account number (`MONETARY_ACCOUNT_DUPLICATE`, naming the field).
- In one transaction: allocate `account_code` from the counter, insert the account and methods, open the subledger,
  write `REGISTERED` history and audit.
- A new user never creates a Cashier account (FR-23-036).
- **Opening balance** at registration (FR-23-077) is a separate call to slice 3's opening balance entry (§4.6 there:
  `ORIGINAL`, password `OPENING_BALANCE_POST`, only while the SA switch is on). The UI offers it right after creation.
  Transit accounts take no opening balance (`OB_TRANSIT_NOT_ALLOWED`; see O6).

**Edit** (`PATCH …/{id}`): name, description, bank fields, methods. `type` is immutable once the subledger has
postings (`ACCOUNT_TYPE_LOCKED`; FR-23-052). History records before and after. Method changes apply to future
transactions only (FR-23-072); posted documents keep their method.

**Status** (FR-23-055..064):
- **Deactivate** (password `MONETARY_ACCOUNT_DEACTIVATE`): lock the account row `for update`, then refuse with
  `ACCOUNT_IN_USE` and the reasons unless: the subledger balance is zero; no received cheque held or in transit on
  it; no open transfer naming it; no DRAFT reconciliation. Default accounts: Cash in Transit, Cheques in Transit and
  the last active Cashier cannot be deactivated (O2).
- **Reactivate:** keeps the id, code, subledger and history; creates no transaction.
- Inactive accounts are refused for any new transaction (`MONETARY_ACCOUNT_INACTIVE`), and are still listed in
  history and reports.

**Lock SPI for other slices** (`cashbank.api.MonetaryAccounts`, SYNC, `@Transactional(MANDATORY)`):
- `lockActive(orgId, accountId, LockMode)` takes the account row `for share` (or `for update`), checks ACTIVE, and
  returns the account with its node. Every module that posts to a monetary account calls it first, at lock level 0
  (D-S3-35). Deactivation takes `for update`, so it waits for these writers and they cannot start after it.
- `eligible(orgId, purpose, method)` lists active accounts for a purpose: `RECEIPT_COUNTER` (Cashier only:
  FR-23-110/111), `RECEIPT_DIRECT_BANK` (bank accounts), `PAYMENT_SOURCE` (never Cashier or transit; FR-23-121,
  -208, -275, -408), `AGENCY_TOPUP` (Cash and Bank Transfer only; PO1 Q07), `INTEREST_RECEIPT` (bank and FD
  accounts; §4.2). Each entry carries type, status, methods and available balance (FR-23-407).
- The method must be configured on the account (`METHOD_NOT_ALLOWED`; FR-23-070/071).

### 4.2 Immediate fund transfers (FR-23 §29–36, §68–70; AE-075, -077, -079, -082, -085, -086)

**Workflow** (FR-23-155..165): form → `POST …/fund-transfers/preview` → password `FUND_TRANSFER` →
`POST …/fund-transfers`. There is no draft, acceptance or approval stage, and no balance changes before the final
call.

**Allowed pairs** (FR-23-147). Anything else → `TRANSFER_PAIR_NOT_ALLOWED`:

| Source → destination | Transaction type | Cash-flow class |
|---|---|---|
| Cash in Hand → Cash in Hand | `FUND_TRANSFER` | excluded (internal) |
| Cashier → Cash in Hand (handover, FR-23-123..129) | `CASHIER_HANDOVER` | excluded |
| Bank → Cash in Hand; Bank → Bank | `FUND_TRANSFER` | excluded |
| Bank → Fixed Deposit | `FD_PLACEMENT` | Investing (PO2 C5, PO3 R10) |
| Fixed Deposit → Bank | `FD_WITHDRAWAL` | Investing |

Cash to bank goes only through Cash in Transit (§4.3), and cheques only through §4.4. A Cashier never pays out except
by handover or dispatch (FR-23-121/122).

**Validation** (FR-23-166..168): same org; different accounts; both ACTIVE and of an allowed pair; amount > 0 with 2
decimals; method configured on both accounts; transfer date not in the future and in an OPEN period (the engine's
`USER_SELECTED` rule with the slice 1 backdating limits); mandatory fields present.

**Posting** (one transaction, `sourceEventKey = FTV:<id>`):
1. `MonetaryAccounts` locks both account rows in ascending id (`for update` on a Cashier source, otherwise
   `for share`).
2. Allocate the FTV number and monthly reference (slice 1 `DocumentNumbers`, type FTV, by the transfer date).
3. `post` one draft: Dr destination subledger, Cr source subledger, both as explicit lines, with a
   `FundsRequirement` on the source line: balance after ≥ 0 (D-S3-55). For a Cashier source the minimum is the value
   of the cheques the Cashier holds, so only physical cash moves (D-S3-54, FR-23-115, -126).
4. Insert `fund_transfer` (`transit_state = NONE`), history and audit.

A historical negative balance caused by a backdated transfer is allowed (FR-23-343, PO2 C1).

**Interest and bank charges are not transfers** (FR-23-142/143, AE-083/084, PO2 C5, PO3 R10):
- FD or bank interest is recorded only when received, never projected: by a receipt (receipts slice; receiving
  account from `eligible(INTEREST_RECEIPT)`, which lists active bank and FD accounts; Cr the interest revenue account)
  or by an authorised journal (slice 3 §4.4). Its cash-flow class is **Operating** by either route (slice 3 §4.8 and
  closed O3); the receipts slice's interest receipt type carries `cash_flow_class = OPERATING`.
- FD principal placements and withdrawals stay **Investing** (the table above); transfers within cash equivalents
  stay excluded.
- Bank charges post by PV (payment voucher slice) or by authorised journal (slice 3 §4.4), never by FTV.

**Correction** (FR-23-351..357, AE-082): a posted FTV is never edited, deleted or reversed. An error is corrected by a
new FTV, with all the usual checks, linked by `corrects_ftv_id`. The original is not marked reversed. A transit FTV
cannot be "corrected" this way while its item is open (`TRANSIT_ITEM_OPEN`): it is resolved by its own events.

### 4.3 Cash in Transit (FR-23 §37–42; AE-076, AE-080)

**Dispatch** (`POST …/fund-transfers` with `kind = CASH_DISPATCH`; password `FUND_TRANSFER`): source is a Cash in
Hand or Cashier account, `destination_account_id` the intended bank account, method CASH.
- Locks as in §4.2 (Cashier `for update`), then posts `CASH_DISPATCH`: Dr the org's Cash in Transit subledger, Cr the
  source, with the physical-cash `FundsRequirement` (FR-23-186).
- Stores `transit_node_id` = the Cash in Transit node it posted to, `transit_state = OPEN`. The bank is unchanged
  (FR-23-184, -190).

**Deposit confirmation** (`POST …/fund-transfers/{id}/cash-deposit {depositDate, reference}`; OPERATOR or
SUPERVISOR; FR-23-192..198):
- Lock the FTV row `for update`; it must be OPEN (`TRANSIT_ITEM_RESOLVED` otherwise, which also makes a second
  deposit impossible).
- `depositDate` ≥ dispatch date, not in the future, in an OPEN period.
- Post `CASH_DEPOSIT`: Dr the intended bank subledger, Cr `transit_node_id` (explicit line; slice 3 §4.3).
  `sourceEventKey = FTV:<id>:DEPOSIT`.
- After `post`, still holding the transit guard: insert the `transit_event`, set `transit_state = RESOLVED`.

**Return before banking** (`POST …/fund-transfers/{id}/cash-return {returnDate, reason}`; FR-23-199..205): same
checks; posts `CASH_RETURN`: Dr the original source account, Cr `transit_node_id`; resolves the item. The dispatch
entry is never changed.

**Full amount only** in 3.0: a deposit or return covers the whole dispatched amount. Partial deposits, several
deposits per dispatch and shortages found at the bank are open point O3 (FR-23 §129.2). A shortage is corrected today
by an authorised adjustment journal on Cash in Transit after the deposit of the amount actually banked is agreed with
the PO.

**Monitoring** (FR-23-206/207): `GET …/transit?kind=CASH&state=OPEN` lists FTV, source, intended bank, amount,
dispatch date, deposited and returned amounts, the remaining amount and the state.

### 4.4 Received cheques (FR-23 §43–64; AE-090..094; PO1 Q05–Q07)

**Register** (`cashbank.api.ReceivedCheques.register(…)`, SYNC, `@Transactional(MANDATORY)`), called by the
receipts slice when it creates a provisional cheque receipt (FR-23-218..223):
- Eligibility (FR-23-212..215, PO1 Q07): receipt classes WATER_CUSTOMER, NON_WATER_CUSTOMER, GRANT_DONATION,
  UNIDENTIFIED. Agency top-ups and Agent collections never reach this call (`CHEQUE_NOT_ALLOWED`).
- Locks the Cashier account row `for update` (D-S3-54), inserts the cheque with status RECEIVED, and returns its id.
  The receipts slice posts the provisional receipt (Dr Cashier / Cr Pending Cheque Receipts Liability) in the same
  batch; this slice posts nothing here.
- A post-dated cheque is accepted with its actual received date (FR-23-240..242).
- **Duplicates** (FR-23 §129.3): the same issuing bank, cheque number and amount as an active cheque of the org
  returns a warning that the receipts UI must acknowledge (O5).

**Dispatch** (`kind = CHEQUE_DISPATCH`; password `FUND_TRANSFER`; FR-23-276..283):
- The user selects **one** cheque; the amount is the cheque's amount and cannot be typed (FR-23-279/280). Source is
  its Cashier; destination the intended bank; method CHEQUE.
- Lock order: Cashier account `for update`, then the cheque `for update`; the cheque must be RECEIVED.
- Posts `CHEQUE_DISPATCH`: Dr the Cheques in Transit subledger, Cr the Cashier. Status → IN_TRANSIT,
  `transit_state = OPEN`, `transit_node_id` stored.
- Dispatch before the cheque date is allowed; deposit is not (O4).

**Deposit** (`POST …/cheques/{id}/deposit {depositDate, reference}`; FR-23-284..291): lock the cheque `for update`,
then its FTV `for update` (the lock order below), and recheck under the lock that the cheque is IN_TRANSIT and the
FTV OPEN (`CHEQUE_STATE_INVALID` otherwise, so a concurrent or retried second deposit is refused). `depositDate` ≥
cheque date (`CHEQUE_NOT_MATURED`), ≥ dispatch date, not in the future. **No posting** (FR-23-289): status →
UNDER_CLEARANCE, a `CHEQUE_DEPOSIT` event is stored, the item stays OPEN and the value stays in Cheques in Transit
(slice 3 §4.3). A partial unique index on `transit_event` (`ftv_id`) where `kind = 'CHEQUE_DEPOSIT'` makes one
deposit per transit FTV a database rule as well.

**Return before deposit** (`POST …/cheques/{id}/return-to-cashier {returnDate, reason}`): cheque IN_TRANSIT. Posts
`CHEQUE_RETURN_UNDEPOSITED`: Dr the Cashier, Cr `transit_node_id`. Status → RECEIVED; the item is resolved; a new
dispatch needs a new FTV (O4).

**Clearance** (`POST …/cheques/{id}/clear {clearanceDate, reference}`; OPERATOR or SUPERVISOR; FR-23-292..303):
1. Lock the cheque `for update`; it must be UNDER_CLEARANCE (`CHEQUE_STATE_INVALID`); `clearanceDate` ≥ deposit date,
   not in the future.
2. `ChequeReceiptHandler.prepareClearance(cheque)` (receipts slice): locks the receipt and settlement rows. If the
   receipt is still Provisional it returns the confirmation draft: customers Dr Pending / Cr Customer Receivable and,
   for any excess, Customer Advance (allocation by FR-15); grants Dr Pending / Cr the authorised grant or donation
   account; unidentified Dr Pending / Cr Unidentified Receipts Liability (FR-23-255..265). If it was early-confirmed
   it returns nothing (FR-23-299).
3. `post` one batch, `sourceEventKey = CHQ:<id>:CLEAR`: draft 1 `CHEQUE_CLEARANCE` Dr the intended bank subledger,
   Cr `transit_node_id`, effective date by `CLEARANCE_DATE`; draft 2 the handler's confirmation draft, if any, with
   `CONFIRMATION_DATE` = the clearance date.
4. After `post`: `ChequeReceiptHandler.applyClearance(prepared, batch)` sets the receipt Confirmed and writes the
   settlement; the cheque becomes CLEARED; the event is stored; the item is resolved.

The bank is recognised only through clearance, never by a reconciliation mark (FR-23-300..303).

**Early confirmation** belongs to the receipts slice (FR-23-246..254, -269; password `EARLY_CHEQUE_CONFIRMATION`). It
calls `ReceivedCheques.lockForConfirmation(chequeId)` **before** locking its own rows. That call locks the cheque, and
refuses a cheque that is DISHONOURED, already confirmed, before its cheque date, or of class GRANT_DONATION or
UNIDENTIFIED. After the posting it calls `markEarlyConfirmed`. The cheque keeps its lifecycle status
(FR-23-252).

**Lock order for every cheque command** (D-S3-35 level 0): monetary account rows (ascending id) → the cheque → the
FTV → the receipts slice's rows (through the handler's `prepare`). The receipts slice follows the same order for its
cheque commands.

**Matured-cheque warning** (FR-23-266..271): `ReceivedChequeQuery.maturedUnconfirmed(orgId, zoneId, asOf)` lists the
cheques of customers in the zone whose receipt is still Provisional and whose cheque date ≤ `asOf`. The billing slice
calls it before a Bill Task. It never confirms anything and never blocks generation.

### 4.5 Dishonour (FR-23 §61–63; PO1 Q05/Q06; PO2 C2, D1–D3; PO3 R9)

**Entry point** (`POST …/cheques/{id}/dishonour {returnDate, reason}`; OPERATOR, SUPERVISOR or SYSTEM_ADMINISTRATOR, the
operational reversal roles of slice 3 §4.5: PO2 D1 names Operator and System Administrator, and a SUPERVISOR acting
inside an org has Operator rights (slice 1 §4.3); password `RECEIPT_REVERSAL`; D-S3-57). It calls slice 3's operational
reversal for the cheque's receipt (`originalDocType = REC`). That creates the request (once only) and the JV record, and
calls the receipts slice's `OperationalReversalHandler`, which asks this slice for the asset side through
`ReceivedCheques.prepareDishonour` / `applyDishonour`. All of it is one batch, `sourceEventKey = REV:<requestId>`, dated
by `RETURN_DATE_OR_OPEN_ENTRY_DATE` with the bank return date as `returnDate` (slice 3 §4.2, step 4):

| Cheque state at dishonour | Receipt state | Asset line (this slice) | Receipt side (receipts slice) |
|---|---|---|---|
| UNDER_CLEARANCE (deposited, not cleared) | Provisional | Cr `transit_node_id` | Dr Pending Cheque Receipts. No restoration (FR-23-309) |
| UNDER_CLEARANCE | Early-confirmed | Cr `transit_node_id` | restore the settled invoices, including those later settled from the advance this receipt created; cancel only the unused advance; never a negative advance; revenue unchanged (FR-23-311..318, PO1 Q06) |
| CLEARED | Confirmed (on clearance or earlier) | Cr the bank subledger it cleared into (PO2 C2) | as the row above |

- The asset line names the original transit node or the actual bank as an explicit line; it never resolves a role
  again (slice 3 §4.3).
- For a transit cheque, the item is resolved in the same transaction; a cleared cheque is no longer in transit, and
  its dishonour never touches the transit node.
- The cheque becomes DISHONOURED with the return date and reason; the receipt becomes Reversed (receipts slice).
  `reversal_request_id` links them; the original receipt, FTV and entries stay (FR-23-310, -318).
- **Dates** (PO3 R9): the bank return date is kept as the JEs' `reference_date` and on the cheque. If its period is
  closed the entries post on the entry date in the open period. Closed periods and issued statements are never
  changed (PO2 C6, PO3 R12).
- A cheque that is RECEIVED or IN_TRANSIT cannot be dishonoured (`CHEQUE_NOT_DEPOSITED`); it is returned to the
  Cashier first. Cancelling a cheque that is never banked is open point O7 (FR-23-320..323, FR-26).
- A second dishonour of the same cheque is refused by the unique reversal request (`LEDGER_ALREADY_REVERSED`).

### 4.6 Issued cheques and bank reconciliation (FR-23 §65–66, §78–82)

**Issued cheques** (`cashbank.api.IssuedCheques.register(…)`, called by the PV slice in the PV transaction): the PV
credits the bank on the issue date (FR-23-326, AE-095); this slice only records the cheque (status ISSUED). Marking it
PRESENTED during reconciliation creates no posting (FR-23-333, AE-096). Cancelling an issued cheque happens only inside
a PV reversal (PO2 D1; slice 9 §4.6): `IssuedCheques.prepareCancel(chequeId)` locks the cheque `for update` and refuses
a PRESENTED one (`CHEQUE_ALREADY_PRESENTED`); `applyCancel` sets CANCELLED with the request id. A cancelled cheque
leaves the unpresented list; the PV reversal's JE restores the bank.

**Manual reconciliation** (OPERATOR or SUPERVISOR; FR-23-385..400):
- `POST …/bank-reconciliations {bankAccountId, periodFrom, periodTo, statementDate, statementOpening,
  statementClosing}` creates a DRAFT (one per account). The system opening and closing balances come from the
  subledger.
- `PUT …/{id}/marks` adds or removes marks on the account's journal lines (a line can be reconciled once, ever). Issued
  cheques can be marked PRESENTED.
- The view lists reconciled and unreconciled lines, outstanding deposits and payments, unpresented issued cheques,
  cheques under clearance, and the difference.
- `POST …/{id}/complete` freezes the marks. It posts nothing (D-S3-58, FR-23-390/391). A difference is allowed and
  shown; it is fixed by its own procedure (clearance, PV, receipt or authorised journal; FR-23-392..394).
- Lines of closed periods can be marked without reopening anything (FR-23-396). Reconciliation never blocks the
  month-end (FR-23-398).

### 4.7 Month-end (FR-23 §117–120)

This slice registers the `MonthEndBlocker` provider `cash & bank` (slice 3 §4.3, a required provider):
- **Blocks:** any transit-class node with a non-zero balance **now**, each node on its own; any FTV with
  `transit_state = OPEN` **now**, whatever its date. The list names each FTV, cheque and amount (FR-23-517..520,
  -525).
- **Warnings only** (FR-23-524): uncompleted reconciliations, unreconciled lines, unpresented issued cheques, cheques
  held in Cashier accounts.
- `requiredPostingsMissing(period)`: transfers and events of the period without a batch (normally none).

A transit item completed in a later period keeps its actual date (FR-23-521..523). The close-preview and the
Month-End Readiness Report (slice 3) show the same lists.

### 4.8 Reports in 3.0

| Report | Content |
|---|---|
| **Cash Book & Bank Book** (PO3 R5) | per Cash in Hand, Cashier or bank account and period: opening balance, lines by effective date with voucher number, monthly reference, category, description, method, debit, credit, running balance and closing balance (FR-23-417..423). Read from the subledger's journal lines with their source documents. Cashier accounts show physical cash and cheque movements separately (FR-23-419). |
| **Cheque Register** (PO3 R5) | received cheques with status, receipt number, the PO2 C6 dates (receipt, early confirmation, clearance, return), FTV, bank; issued cheques with PV, beneficiary, issue date and presented state. Filters by status, date, account, customer (FR-23-483, FR-23-489 subset). |
| Transit lists | open and resolved Cash in Transit and Cheques in Transit items per FTV (FR-23-424..426). |
| Monetary overview | the FR-23-477 figures for the org, without double counting: Cashier totals are shown once, split into cash and cheques (FR-23-478). |

Export to CSV now; Excel and PDF come from the outputs slice. Every other FR-23 report, the Analytical Cash Book and
the consolidated analyses are 3.1 Phase 1 (O8).

## 5. Migration rules (handoff to the migration slice)

- v1 bank and FD accounts are imported as monetary accounts (master data only, no balance), so the org can enter its
  opening balances in the 2–8 Jan window (slice 3 §5, PO3 R6). Their names are checked for uniqueness first.
- All monetary opening balances are manual (PO3 R6), through slice 3 §4.6.
- Uncleared cheques and undeposited cash in v1 at 31 Dec: see O6.

## 6. Contracts (task CB4-01)

**`cashbank.api`** (new module `cashbank`):
- **SPIs this slice implements:** `MonetaryAccounts` (`lockActive`, `eligible`), `ReceivedCheques` (`register`,
  `lockForConfirmation`, `markEarlyConfirmed`, `prepareDishonour`, `applyDishonour`), `ReceivedChequeQuery`
  (`maturedUnconfirmed`, `byReceipt`), `IssuedCheques` (`register`, `prepareCancel`, `applyCancel`).
- **SPI this slice defines and calls:** `cashbank.api.spi.ChequeReceiptHandler` (`prepareClearance`, `applyClearance`).
  The receipts slice implements it; this module ships its fake (06 §10).
- **Output providers** (rev 6, spec 25 §0): this slice's existing document data, reports and dashboard data are
  delivered as `platform.api.output` `DocumentDataProvider`, `ReportProvider` and `IndicatorProvider` implementations;
  no new data or rule.
- **Events:** `FundTransferPosted`, `ChequeStatusChanged`, `MonetaryAccountRegistered`, `MonetaryAccountStatusChanged`,
  `BankMovementCompleted(accountId, direction IN or OUT, amount, effectiveDate, sourceKind, sourceRef)` (rev 5, for
  spec 24): published in the same transaction by an immediate FTV with a bank account on either side (CB4-04), a cash
  deposit (CB4-05) and a cheque clearance (CB4-06); never by a cheque deposit or a dispatch (FR-28-057..059).
- **Initializer:** `MONETARY_ACCOUNTS` (slice 1 §4.2).
- **MonthEndBlocker** provider `cash & bank`.

**Ledger symbols used** (owned by L3-01): the seven PARTY roles of §4.1 with party kind `MONETARY`, and the types
`FUND_TRANSFER`, `CASHIER_HANDOVER`, `FD_PLACEMENT`, `FD_WITHDRAWAL`, `CASH_DISPATCH`, `CASH_DEPOSIT`, `CASH_RETURN`,
`CHEQUE_DISPATCH`, `CHEQUE_RETURN_UNDEPOSITED`, `CHEQUE_CLEARANCE`, with the dishonour asset lines carried in the
receipts slice's reversal types. The transfer types use two explicit lines restricted to monetary subledgers
(`is_cash_or_bank`); the transit-resolving types name `transit_node_id` explicitly.

**Slice 3 amendments** (made in `13-sw3-ledger-foundation.md`, owned by L3-01/L3-03/L3-09):
- `openParty` copies the parent's eligibility flags and `is_cash_or_bank` onto the new subledger, so explicit monetary
  lines are checked by flag.
- Opening balance entry refuses transit subledgers (`OB_TRANSIT_NOT_ALLOWED`).

**`ErrorCode` additions:**
- 400: `TRANSFER_PAIR_NOT_ALLOWED`, `METHOD_NOT_ALLOWED`, `CHEQUE_NOT_MATURED`, `CHEQUE_NOT_ALLOWED`.
- 409: `MONETARY_ACCOUNT_DUPLICATE`, `MONETARY_ACCOUNT_INACTIVE`, `ACCOUNT_TYPE_LOCKED`, `TRANSIT_ACCOUNT_LIMIT`,
  `TRANSIT_ITEM_OPEN`, `TRANSIT_ITEM_RESOLVED`, `CHEQUE_STATE_INVALID`, `CHEQUE_NOT_DEPOSITED`,
  `CHEQUE_ALREADY_PRESENTED`.
- Reused: `INSUFFICIENT_FUNDS`, `ACCOUNT_IN_USE`, `LEDGER_PERIOD_CLOSED`, `FUTURE_DATED`, `LEDGER_ALREADY_REVERSED`,
  `INTEGRATION_MISSING`.

**Release gating:** in non-test profiles, cheque clearance and dishonour refuse to run with `INTEGRATION_MISSING`
while `ChequeReceiptHandler` or the receipts `OperationalReversalHandler` is a fake.

## 7. Task cards

| Id | Title | Est. (d) | Prerequisites |
|---|---|---|---|
| CB4-01 | Contracts, SPIs and fakes, `ErrorCode`, ledger symbol check with L3-01 (§6) | 1.0 | L3-01, PI3-01 |
| CB4-02 | Schema, RLS, seeds; `validate-schema.sh` green; review environment reset (§3) | 1.5 | CB4-01, L3-02 |
| CB4-03 | Monetary accounts: initializer, registration, edit, methods, status, `MonetaryAccounts` SPI (§4.1) | 3.0 | CB4-02, L3-03, PI3-05, PI3-07, PI3-08 |
| CB4-04 | Immediate fund transfers, handover, FD, corrections, FTV data (§4.2) | 2.5 | CB4-03, L3-05 |
| CB4-05 | Cash in Transit: dispatch, deposit, return, transit list (§4.3) | 2.0 | CB4-04 |
| CB4-06 | Received cheques: register, dispatch, deposit, return, clearance with handler, matured query (§4.4) | 3.5 | CB4-05 |
| CB4-07 | Dishonour through operational reversal, three restoration paths, R9 dates (§4.5) | 2.5 | CB4-06, L3-08 |
| CB4-08 | Issued-cheque register and manual bank reconciliation (§4.6) | 2.5 | CB4-03, L3-10 |
| CB4-09 | Month-end provider and warnings; Cash Book & Bank Book, Cheque Register, transit lists, overview (§4.7, §4.8) | 2.5 | CB4-05, CB4-06, CB4-08, L3-06, L3-10 |
| CB4-10 | E2E, concurrency and hardening | 2.0 | CB4-07, CB4-09 |
| CB4-11 | Reconcile the Priority 02 Cheque Fields register into the received and issued cheque validation (rev 7, spec 27) | 0.5 | CB4-06, CB4-08; client input Priority 02 (by 8 Jan) |

**Total: 23.5 ideal days.** Critical path CB4-01 → 02 → 03 → 04 → 05 → 06 → 07 → 10: about 18 days after L3-01. The
receipts slice's real `ChequeReceiptHandler` is needed before CB4-07's non-test acceptance; CB4-06 and CB4-07 build
and test on the fake.

## 8. Acceptance checks

1. **Defaults:** a new org has exactly the five default accounts with subledgers, no balance and no JE; the
   transit subledgers report the right transit class.
2. **Registration:** duplicate name, code or bank account number in the org is refused; the password is required; a
   type change after a posting is refused.
3. **Deactivation:** refused with a balance, a held or transit cheque, an open transfer or a DRAFT reconciliation;
   a posting racing a deactivation either completes first or is refused.
4. **Transfer:** Dr destination / Cr source with one FTV number and monthly reference; an FTV backdated into an open
   month takes that month's monthly reference; a future date or a closed month is refused.
5. **Available funds:** a transfer exceeding the current balance is refused even when the historical balance on its
   date was higher; a backdated transfer that leaves a historical negative is allowed.
6. **Cashier:** with LKR 10,000 cash and a LKR 5,000 cheque held, a handover or dispatch of LKR 12,000 cash is refused
   and LKR 10,000 is allowed; a cheque registered concurrently never becomes spendable cash.
7. **Cash in Transit:** dispatch leaves the bank unchanged; deposit moves it to the bank on the deposit date; a second
   deposit or a return after deposit is refused; the item is resolved once.
8. **Cheque lifecycle:** dispatch of one cheque only, at its amount; deposit before the cheque date refused; deposit
   posts nothing and the item stays open; clearance of a Provisional receipt posts the bank line and the confirmation
   in one batch; clearance after early confirmation posts no second settlement; two concurrent deposits of the same
   cheque leave exactly one `CHEQUE_DEPOSIT` event and refuse the other.
9. **Dishonour:** OPERATOR, SUPERVISOR and SYSTEM_ADMINISTRATOR may dishonour (slice 3 §4.5), other roles are
   refused; provisional (no restoration), early-confirmed (settlements restored, including those settled from
   the advance; only the unused advance cancelled), cleared-then-dishonoured (Cr the bank, same restoration); a bank
   return date in a closed month posts on the entry date with the return date kept; a second dishonour is refused.
10. **Month-end:** a deposited cheque under clearance blocks the close; cleared on 2 Jan with the December close on
    5 Jan, the close passes and the clearance stays dated 2 Jan; unreconciled lines only warn.
11. **Reconciliation:** marking and completing post nothing; a line cannot be reconciled twice; closed-period lines
    can be marked.
12. **Payment sources:** Cashier and transit accounts never appear as PV sources; Agent and agency top-up cheques are
    refused.
13. **Release gating:** in the `prod` profile, clearance and dishonour are refused while the receipts handlers are
    fakes.
14. **Reports:** the Cash Book closing balance equals the subledger balance and the TB line; the overview's total
    counts each Cashier amount once.

## 9. Open points (defaults apply until answered)

| # | Point | Default |
|---|---|---|
| O1 | Monetary account code format (FR-23 §129.1) | `MA-0001` per org |
| O2 | Default-account restrictions; extra transit accounts (FR-23-061 note, §129.1) | transit accounts and the last active Cashier cannot be deactivated; one transit account of each kind per org |
| O3 | Partial cash deposits and returns, several deposits per dispatch, shortages found at the bank (§129.2) | full amount only; a shortage is corrected by an authorised journal |
| O4 | Dispatch before the cheque date; return of a dispatched cheque before deposit; wrong destination bank (§129.3) | dispatch allowed, deposit not; return to the Cashier allowed; the destination bank is the intended bank |
| O5 | Duplicate cheque validation (§129.3) | warning on the same bank, number and amount |
| O6 | v1 cheques still in hand or in transit, and undeposited cash, at the 31 Dec cut-off (§129.6 "exceptional opening cheque balances") | banked or cleared before cut-off where possible; any remainder is listed by the migration slice and entered as received cheques after 1 Jan through the receipts slice, never as a transit opening balance |
| O7 | Cancelling a received cheque that is never banked (FR-23-320..323, FR-26) | not in 3.0; the cheque stays held and appears as a warning |
| O8 | FR-23 reports beyond Cash Book & Bank Book and Cheque Register, and the Analytical Cash Book | 3.1 Phase 1 (PO2 A3 "wider reporting", PO3 R5 minimum set) |
| O9 | Password for a dishonour (FR-23-532 does not list it) | `RECEIPT_REVERSAL`, since every dishonour reverses a receipt (PO2 D1) |
