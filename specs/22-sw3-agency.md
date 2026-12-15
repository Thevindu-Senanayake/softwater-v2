# 22 — Softwater 3.0: Agencies, Agency Payment Confirmations and wallets

Status: DRAFT rev 6 (2026-12-14; rev 6 the carry-over source, spec 26; rev 5 output providers, spec 25), after review rounds 1–3 (agreed at rev 3); rev 4 adds the attention source (spec 24). Slice 12 of the
3.0 spec rewrite. Depends on slices 1–11
(`11-…` to `21-sw3-meter-and-billing.md`).
Release target: 3.0 go-live **2027-01-31**.

## 0. Relation to existing specs

**Requirements:**
- Client: FR-16 (Agency Management and Agent Application), ANN-03 AE-031..038.
- PO1: Q07 (no cheques for wallet top-ups or Agent collections; a cleared unidentified cheque may be matched to the
  wallet), Q15 (agency refunds through the Other Payment Voucher; no subscription refunds), Q18 (prepaid only, no
  credit limit), Q27 (migrate actual agency balances, negative included; top-ups cover the deficit first).
- PO2: A2 (Agent access through the Admin Web App by role and permission; no separate Agent Web App; the Agent
  Mobile App is 3.1 Phase 2), D1/D2 (controlled receipt reversal through JV Management; no unrestricted universal
  reversal), E1 (methods), E2 (negative balances of both wallets migrate; both wallets must cover a payment), E3
  (agency refund by PV), F3 (`APC-0000125`, `202701-APC-01`), Priority 03 (essential outputs in 3.0).
- PO3: R5 (the Agency Wallet Report is in the 3.0 minimum set), R6 (agency wallet balances are imported;
  subscription balances stay outside the GL).

**Superseded FR text** (precedence PO3 > PO2 > PO1 > FR):
- FR-16-019/020, -086/087 (separate Agent Web App, no Admin Web access) → PO2 A2: the Agent uses the Admin Web App,
  restricted by role, permissions and the agency scope (slice 1 app matrix already allows it).
- FR-16-223 (no direct reversal of a top-up) is kept for the agency and its users. The controlled Receipt Reversal of
  PO2 D1/D2 in JV Management (slice 3 §4.5, slice 6 §4.7) still applies to an Agency Top-Up Receipt, as agreed in
  slice 6; it is not a wallet edit.

**Task disposition:** no held card belongs to this slice; the agency part of `CUST-12` (already WITHDRAWN to
"C2-09 + agency slice + supplier slice") is delivered by AG12-01..12.

**This slice owns:** agency registration, profile, status and charges; the Agent user link; the Agency Advance Wallet
and its ledger; the Subscription Wallet, its ledger, Subscription Payment Requests and direct subscription top-ups;
Agency Payment Confirmations (APC) with their settlement, wallet deductions, service charge and subscription fee;
APC settlement modification; customer lookup and mobile update for Agents; the agency handlers other slices call;
wallet and ledger reconciliation; the Agency Wallet Report.

**Does not own:**

| Item | Owner |
|---|---|
| Agency Top-Up Receipts, top-up requests (submit, cancel, approve, decline), unidentified matching to a wallet | slice 6 (calls `AgencyWalletHandler`) |
| Agency refund by Other Payment Voucher | slice 9 (calls `AgencyRefundHandler`) |
| Customer settlement engine, advances, settlement modification rules | slice 6 |
| Charge items, early instalment settlement | slice 5 |
| Manual journals, party adjustment framework, reversals, opening items | slice 3 |
| Agent user accounts, sessions, password confirmation, numbering, SMS gateway | slice 1 |
| Membership mobile number and its history | slice 2 |
| APC document layout, PDF, share and print | outputs slice (this slice supplies the data) |
| APC SMS to the customer, top-up SMS to the Agent | notifications slice (this slice publishes the events) |
| Extraction of v1 agencies and wallet balances | migration slice (§5 gives the rules) |

**Amendments to agreed slices** (additive, made in the same commit as this rev, each marked in its spec):

| Slice | Change | Card |
|---|---|---|
| 1 (rev 18) | `UserApi.createAgentUser` and `setAgentUserStatus`; AGENT permissions `AGENCY_SUBSCRIPTION_READ`, `AGENCY_SUBSCRIPTION_REQUEST_WRITE`, `CUSTOMER_MOBILE_AGENT_WRITE`; session variable `app.agency_id` and the agency-restricted RLS family | PI3-01, PI3-04, PI3-06 |
| 2 (rev 19) | `MembershipMobile.updateByAgent(orgId, accountId, mobile, agentUserId, agencyId, confirmDuplicate)` with `membership_mobile_change` history and `MOBILE_DUPLICATE_WARNING`; `CustomerAccountQuery.findByNumberSuffix(orgId, digits)` | C2-06, C2-10 |
| 3 (rev 19) | party adjustment handlers are prepared in the fixed party order CUSTOMER → SUPPLIER → EMPLOYEE → AGENCY | L3-07 |
| 6 (rev 5) | `SettlementModification` (`preview`, `modify`) exported for a source document of type REC or APC, `settlement_modification.apc_id`; `agency_topup_request.request_no` (`ATR-0000125`, per org) | RC6-01, RC6-08, RC6-09 |

## 1. Decisions

| ID | Decision | Source |
|---|---|---|
| D-S3-115 | **One agency, one org, one Agent user, forever.** An agency's `org_id` never changes. Registration creates the agency and its Agent user in one transaction; the agency's registered mobile is the Agent user's mobile. | FR-16-022..043 |
| D-S3-116 | **The Agency Advance Wallet is the operational mirror of the agency's AGENCY_ADVANCE subledger.** Every wallet movement is written in the same transaction as the ledger post that changes the subledger, by this slice's handlers or the APC command. Wallet balance = subledger balance at every commit; a difference is reported, never auto-corrected. | FR-16-202..204, -298..300, AE-031..035 |
| D-S3-117 | **The Subscription Wallet is outside the org GL** (no JE, no COA node, no org numbering). It lives in schema `agency` with its own global references (`SUB-`, `SPR-`), visible only to the SYSTEM_ADMINISTRATOR and the agency's own Agent (agency-restricted RLS family). | FR-16-054/055, -219..222, -234..246, AE-036/037, PO3 R6 |
| D-S3-118 | **An APC is one transaction with one `post`**: password confirmation, settlement through `CustomerSettlement` (source `AGENCY_PAYMENT`), both wallet checks re-read under lock, Advance Wallet −bill amount, Subscription Wallet −fee, service charge snapshot, APC number. Either all of it commits or none. | FR-16-128..139, AE-032..034 |
| D-S3-119 | **Charges are snapshots.** Service Charge and Subscription Fee are versioned per agency; an APC stores the values in force when it is confirmed. They are charged once per APC. The service charge never posts (agency income, AE-038). | FR-16-044..050, -064/065, -215..218 |
| D-S3-120 | **Ordinary operations never make a wallet negative.** An APC needs Advance Wallet ≥ bill amount and Subscription Wallet ≥ fee, each on its own (no transfer between wallets). Only authorised GL adjustments, migration openings and top-up receipt reversals may leave the Advance Wallet negative; a top-up covers a deficit first by arithmetic. | FR-16-056..060, -070..078, -229..231, PO2 E2 |
| D-S3-121 | **No APC reversal in 3.0.** An APC is never edited or deleted; its allocation may be changed only by settlement modification (slice 6 rules, total unchanged). Corrections of the wallet go through GL adjustment (slice 3 manual journal with the AGENCY handler). | FR-16-121, -223..233, -330..335, PO2 D2 |
| D-S3-122 | **Lock order** (D-S3-35 level 0): in an APC, the agency row → the APC row (modification only) → customer rows in slice 6 §4.2 order → Agency Advance Wallet rows (ascending agency id) → Subscription Wallet rows → the document number. Every other wallet writer takes its own caller rows first and the wallet last before the number (§4.7). Charge and status changes lock the agency row `for update`; APCs and top-ups lock it `for share`. | D-S3-35, slice 6 §4.2, slice 9 §4.5 |

## 2. Scope

| Area | In 3.0 | Not in 3.0 |
|---|---|---|
| Registration, profile, status | register, edit, activate, deactivate, reactivate (SA); list, profile, search | org transfer; multiple Agent users |
| Charges | Service Charge and Subscription Fee per agency, versioned | credit limits, postpaid, multiple subscriptions |
| Agent functions (Admin Web) | customer lookup by last four digits; restricted customer view; mobile update; APC with FIFO or manual allocation, partial, early instalments, advance; top-up and subscription requests; own wallets, requests, APCs | Agent Mobile App (3.1 P2); APC reversal requests (FR-16-332..334, deferred) |
| Advance Wallet | top-up through slice 6; APC deduction; GL adjustment; PV refund through slice 9; ledger; reconciliation | direct reversal of a top-up by the agency; unrestricted wallet edit |
| Subscription Wallet | requests, SA approval or decline, direct SA top-up, fee deduction, ledger | refunds (Version 2, PO1 Q15) |
| Reports | Agency Wallet Report (PO3 R5) | the other FR-16-377/380 reports: 3.1 Phase 1 (PO2 Priority 03, PO3 R5) |

## 3. Data model (schema `agency`)

Standard tenant RLS unless stated. Money is `numeric(14,2)`.

| Table | Columns and rules |
|---|---|
| `agency` | `id`, `org_id` (immutable; trigger), `agency_no` (`AGY-0000125`, per org), `business_name`, `business_address`, `owner_name`, `owner_nic_normalized`, `owner_nic_canonical`, `owner_photo_file_id`, `brc_no` (optional), `mobile` (the Agent user's), `secondary_contact` (optional, a valid Sri Lankan phone number, not unique; FR-16-024), `agent_user_id` (unique), `status` (`ACTIVE`, `INACTIVE`), `status_reason`, `ledger_subledger_id` (AGENCY_ADVANCE party subledger), `legacy_v1_id`, `version`. |
| `agency_charge_version` | Append-only. `agency_id`, `service_charge`, `subscription_fee` (both ≥ 0), `effective_from timestamptz`, `set_by`, `reason`. The current version is the latest `effective_from ≤ now()`; total charges are derived, never stored (FR-16-046/047). |
| `agency_status_change` | Append-only history: `agency_id`, `from`, `to`, `reason`, `by`, `at`. |
| `advance_wallet` | One row per agency: `agency_id` PK, `org_id`, `balance`, `version`. Locked `for update` by every movement. |
| `advance_wallet_movement` | Append-only: `id`, `org_id`, `agency_id`, `kind` (`TOPUP`, `TOPUP_REVERSAL`, `APC`, `GL_ADJUSTMENT`, `GL_ADJUSTMENT_REVERSAL`, `PV_REFUND`, `PV_REFUND_REVERSAL`, `OPENING`), `amount` (signed), `balance_after`, `posting_batch_id`, `je_id`, `source_doc_type`, `source_doc_id`, `source_doc_no`, `reverses_movement_id` (unique when set), `request_id`, `at`, `by`. Unique (`kind`, `source_doc_id`) for TOPUP, APC, PV_REFUND, OPENING. |
| `subscription_wallet` | **Agency-restricted RLS family** (slice 1 amendment). One row per agency: `agency_id` PK, `balance`, `version`. No `org_id` predicate; `org_id` kept for listing by the SA only. |
| `subscription_movement` | Agency-restricted. Append-only: `id`, `agency_id`, `kind` (`PAYMENT`, `DIRECT_TOPUP`, `FEE`, `OPENING`), `amount` (signed), `balance_after`, `reference` (`SUB-0000125`, global sequence owned here, for PAYMENT and DIRECT_TOPUP), `payment_method` (`BANK_TRANSFER`, `CASH_DEPOSIT`), `payment_reference`, `paid_date`, `bank_account_snapshot jsonb`, `apc_id` (FEE; unique), `request_id`, `at`, `by`. |
| `subscription_request` | Agency-restricted. `id`, `request_no` (`SPR-0000125`, global), `agency_id`, `bank_account_snapshot jsonb` (the setting at submission), `payment_method`, `payment_reference`, `paid_date`, `amount`, `status` (`PENDING`, `APPROVED`, `DECLINED`, `CANCELLED`), `decline_reason`, `movement_id` (unique), `requested_by`, `requested_at`, `decided_by`, `decided_at`, `version`. |
| `apc` | `id` (from the client idempotency key, unique per org), `org_id`, `agency_id`, `apc_no` (`APC-0000125`) and `apc_monthly` (slice 1, type APC, by `apc_date`), `apc_date`, `account_id`, `membership_id`, `bill_amount`, `settled_amount`, `early_instalment_amount`, `advance_amount`, `service_charge`, `subscription_fee`, `total_paid` (generated: bill + service + fee), `outstanding_after`, `posting_batch_id`, `advance_movement_id`, `subscription_movement_id`, `agent_user_id`, `confirmed_at`. Insert-only except the modification counter. |
| `apc_settlement_modification` | `apc_id`, `slice6_modification_id`, `reason`, `by`, `at`. |
| `agency_audit` | Append-only. FR-16-388 events not covered by the rows above (profile edits, mobile updates by the Agent, APC reproduction, request actions), with the FR-16-389 fields (S12-R2-3): `org_id`, `agency_id`, `user_id`, `activity`, `record_type`, `record_id`, `before jsonb`, `after jsonb`, `transaction_date`, `at`, `reason`, `confirmation jsonb` (warnings confirmed, e.g. a duplicate mobile), `request_ref`. |

## 4. Behaviour

### 4.1 Registration, profile and status (FR-16 §4–§6, §61–§65)

- **Register** (`POST /v1/orgs/{org}/agencies`, SYSTEM_ADMINISTRATOR): business name, address, owner name, owner NIC
  (`Nic.parse`, `NIC_INVALID`), owner photo, BRC and secondary contact optional (FR-16-024, -029), mobile (`07` + 8
  digits, FR-16-026), the Agent user's name, initial Service Charge and Subscription Fee. One transaction: lock the org
  row `for share` (ACTIVE, else `ORG_INACTIVE`); `UserApi.createAgentUser(orgId, agencyId, mobile, name, …)` (slice 1
  rules: mobile unique `MOBILE_IN_USE`, NIC duplicate warning); insert `agency`, the first charge version, both wallets
  at 0; `SubledgerAccounts.openParty(orgId, AGENCY, AGENCY_ADVANCE, agencyId, businessName)`. `AgencyRegistered` (ASYNC)
  sends the welcome SMS through slice 1.
- **Edit** (SA): profile fields only (including the secondary contact), each change in `agency_audit`; the mobile
  changes through the slice 1 user update (both rows in one transaction). Past APCs, charges and wallets keep their own
  snapshots (FR-16-034).
- **Charges** (SA): lock the agency row `for update`; a new `agency_charge_version` with a reason, effective now; never
  retroactive (FR-16-048..050). An APC reads the version in force under its `for share` lock.
- **Deactivate / reactivate** (SA, reason): lock the agency row `for update`; status and history;
  `UserApi.setAgentUserStatus` sets the Agent user INACTIVE (revoking sessions) on deactivation. Reactivation keeps
  the agency id, org and balances and does **not** reactivate the user; the SA does that in user management
  (FR-16-342..347). No balance needs to be zero; nothing is settled, refunded or cancelled (FR-16-337..340, -351).
- **Operational eligibility** (FR-16-132, -343, -348..352): every Agent command needs agency ACTIVE, Agent user ACTIVE
  (slice 1 eligibility), org ACTIVE (slice 1 login rule). An INACTIVE agency refuses APCs, requests and top-ups
  (`AGENCY_INACTIVE`); it may still receive a PV refund and GL adjustments.
- **List and profile** (FR-16-355..359): Agency list and profile for OPERATOR, SUPERVISOR, OBSERVER, MONITOR in scope
  (read) and the SA; subscription columns are returned only to the SA (and, on its own profile, the Agent).

### 4.2 Agent functions in the Admin Web App (FR-16 §12–§15; PO2 A2)

- **Scope:** the AGENT principal carries `org_id` and `agency_id` (slice 1); every query is limited to that org and
  agency; the app matrix allows AGENT on the Admin Web only.
- **Customer search** (FR-16-091..094): `CustomerAccountQuery.findByNumberSuffix(orgId, last4)` returns the accounts of
  the org whose number ends with the digits (prefix not needed).
- **Customer view** (FR-16-095..099; S12-R2-1): `GET …/agent/customers/{accountId}` (`CUSTOMER_LOOKUP_READ`) for an
  account of the Agent's org, assembled by this module from the owners' queries, every part limited to that one
  account:

| Part | Source |
|---|---|
| account number, display name, address, premises number, primary mobile, supply type, status | slice 2 `CustomerAccountQuery.profile` (without the NIC fields) |
| billed outstanding, payable charge items, upcoming unbilled instalments (shown apart, FR-16-099) | slice 5 charge item queries |
| overdue balance | slice 11 `OverdueQuery` |
| available advance | slice 6 `CustomerAdvances.unused` |
| customer ledger and previous monthly bills | slice 11 `StatementQuery` and `BillQuery` (statement versions and their lines, live lines since the last statement), the data of its Customer Ledger & Statement report |
| payment and settlement history | slice 6 `CustomerHistoryQuery` (§4.10: receipts, APCs, settlements, advances, modifications, reversals) |

Never the NIC, never another account, never a GL account or another party's subledger (FR-16-097/098); the
response is a fixed shape, so no field of the owners' wider profiles leaks through.

- **Mobile update** (FR-16-100..105): `MembershipMobile.updateByAgent(...)` (slice 2): validates the mobile, warns on
  a duplicate (confirm flag), saves it on the account's membership and writes the history with the Agent and agency.
- **Own records** (FR-16-150, -242, -327, -362): the agency's APCs (view, download, share, print), its requests and
  their status history, and both wallet ledgers; nothing of another agency.

### 4.3 Agency Payment Confirmation (FR-16 §16–§25; AE-032..034; D-S3-118)

`POST /v1/orgs/{org}/agency-payments/preview` returns the proposed FIFO allocation (slice 6 D-S3-72), the charges in
force, total paid, both balances and the low balance warning. `POST /v1/orgs/{org}/agency-payments`
`{idempotencyKey, accountId, billAmount, allocation?, earlyInstalments?, passwordConfirmation}` (AGENT,
`AGENCY_PAYMENT_WRITE`, password `AGENCY_PAYMENT_CONFIRMATION`). Cash only; there is no method field (FR-16-107).

One transaction (`@RetryableCommand`):
1. Consume the password confirmation (slice 1 §4.7; `PASSWORD_CONFIRMATION_FAILED` stops everything).
2. Lock the agency row `for share`; check FR-16-132 eligibility; the account belongs to the org.
3. `CustomerSettlement.prepare(orgId, accountId, billAmount, request, AGENCY_PAYMENT)` (slice 6 §4.2; FIFO or the
   Agent's allocation, partial, full early instalments in sequence, remainder as advance only when nothing payable is
   left; slice 6 refusals).
4. Lock the Advance Wallet `for update`: `balance ≥ billAmount`, else `WALLET_INSUFFICIENT` (a negative balance always
   fails). Lock the Subscription Wallet `for update`: `balance ≥ fee`, else `SUBSCRIPTION_WALLET_INSUFFICIENT`.
   Both are re-read here; the preview guarantees nothing (FR-16-077/078).
5. Read the charge version in force; allocate the APC number (slice 1, type APC, date = today).
6. `post` (transaction type `AGENCY_PAYMENT_CONFIRMATION`, `non_cash = true`, date = today, `sourceEventKey =
   APC:<apcId>`): Dr AGENCY_ADVANCE (the agency's subledger) for the bill amount / Cr CUSTOMER_RECEIVABLE and
   Cr CUSTOMER_ADVANCE as `CustomerSettlement` returned, plus its early instalment transfer lines.
7. `CustomerSettlement.apply`; insert the APC row, the Advance Wallet movement (`APC`, −bill amount) and the
   Subscription movement (`FEE`, −fee; none when the fee is 0); update both balances.
8. Outbox `AgencyPaymentConfirmed` (ASYNC): the notifications slice sends the customer SMS (FR-16-151..153).

A retry with the same key returns the same APC (slice 3 D-S3-33); a changed payload is refused. A failure at any step
rolls everything back (FR-16-136..139). The APC appears on statements through its ledger lines, in the common
payments section (slice 11 §4.6; FR-16-371..376); the service charge and fee are never on the customer's balance.

**Reproduction** (FR-16-144, -150, -154): view, download, share and print read the APC; they never allocate a number
or post; each reproduction is audited.

**Settlement modification** (FR-16-121; D-S3-121): `POST …/agency-payments/{id}/settlement-modifications` (OPERATOR,
SUPERVISOR, SYSTEM_ADMINISTRATOR; never the Agent): lock the agency row `for share` and the APC row `for update`,
then `SettlementModification.modify(orgId, SourceDoc(APC, id, billAmount, apcDate), allocations, reason)` (slice 6
§4.4 rules, amended to accept an APC). The bill amount and both wallets never change.

**Low balance warning** (FR-16-079..085): Advance Wallet < LKR 10,000.00 and Subscription Wallet < LKR 100.00 (fixed
3.0 thresholds; O3). One combined warning names each wallet below its threshold. Warnings never block.

### 4.4 Advance Wallet movements from other slices (D-S3-116)

| Caller | SPI here | Effect |
|---|---|---|
| Slice 6 Agency Top-Up Receipt: the Operator's **direct top-up** (no request; FR-16-195..198) or a request approval, both `AGENCY_TOPUP` receipts with a REC number (slice 6 §4.6); unidentified match (AE-031) | `AgencyWalletHandler.prepareTopUp(orgId, agencyId, amount, receiptId)` locks the agency row `for share` (ACTIVE, else `AGENCY_INACTIVE`; S12-R1-3) and then the wallet; `applyTopUp(prepared, batch)` inserts `TOPUP` +amount with the receipt id (unique) | deficit covered first by arithmetic (PO2 E2); `AgencyWalletToppedUp` (ASYNC) → Agent SMS and app notice (FR-16-199..201) |
| Slice 6 receipt reversal of a top-up | `prepareReversal(orgId, receiptId, requestId)` locks the wallet; refuses when the balance is below the amount (`WALLET_INSUFFICIENT`, PO2 E2); `applyReversal` inserts `TOPUP_REVERSAL` with `reverses_movement_id` | once per top-up |
| Slice 9 PV refund (PO2 E3) | `AgencyRefundHandler` exactly as slice 9 §4.5 defines it (`prepareRefund`, `applyRefund`, `prepareReversal`, `applyReversal`; `movementId` derived from the voucher id) | `PV_REFUND` / `PV_REFUND_REVERSAL` |
| Slice 3 manual journal with an AGENCY_ADVANCE line (FR-16-224..233, AE-035) | `PartyAdjustmentHandler` for AGENCY: `supportedPurposes()` = ADJUSTMENT, CORRECTION; `prepare(lines)` locks the wallets of the lines' agencies (ascending id); `apply` inserts `GL_ADJUSTMENT` (Cr AGENCY_ADVANCE = +, Dr = −) | may go negative (FR-16-229, flagged in the ledger view); the manual journal reversal inserts `GL_ADJUSTMENT_REVERSAL` |
| Slice 3 opening items for AGENCY_ADVANCE (PO1 Q27, PO3 R6) | `OpeningItemHandler` | `OPENING`, negative allowed |

All are SYNC and `@Transactional(MANDATORY)`, inside the caller's transaction, at the wallet's place in D-S3-122.

### 4.5 Subscription Wallet (FR-16 §41–§51; D-S3-117)

- **Setting:** the SA sets the global `agency.subscription_bank_account` (bank, branch, account name and number);
  requests and payments copy it as a snapshot (FR-16-256..260).
- **Request** (AGENT, `AGENCY_SUBSCRIPTION_REQUEST_WRITE`): method `BANK_TRANSFER` or `CASH_DEPOSIT` (no cheque, no
  attachments), reference, paid date, amount; review then submit → PENDING with `SPR-` number. The Agent may cancel a
  PENDING request (CANCELLED). Submission changes no balance.
- **Approve** (SA only): open the official form beside the original request; the SA enters the verified payment
  independently (nothing is pre-filled), confirms the funds were verified, then Approved and Proceed: lock the request
  `for update` (PENDING, else `REQUEST_DECIDED`) and the wallet; insert `PAYMENT` +amount with a `SUB-` reference;
  APPROVED with the movement id. A mismatch is declined, never edited (decline reason mandatory).
- **Direct top-up** (SA): the same official form with no request.
- **Fee deduction:** only inside an APC (§4.3); unique per APC.
- Never posts, never uses COA or org numbering (FR-16-221/222, -278, -281). No refunds (FR-16-282/283).

### 4.6 Requests, ledgers, monitoring (FR-16 §52–§59, §66)

- **Requests view:** Advance Wallet top-up requests (slice 6 rows, `ATR-` number) and Subscription Payment Requests,
  separately, with Pending, Approved, Declined, Cancelled (FR-16-293..329).
- **Wallet ledgers:** two separate ledgers (never combined): date and time, reference, type, description, debit,
  credit, running balance (`balance_after`), related APC, request and adjustment; filters by type and date range;
  paged. Advance Wallet ledger: org users in scope and the Agent; Subscription ledger: SA and the Agent only.
- **Reconciliation** (FR-16-298..300): per agency, wallet balance vs `BalanceQuery` of its AGENCY_ADVANCE subledger;
  any difference is listed with the unmatched movements and JEs; nothing is posted automatically.
- **Dashboard** (FR-16-360..362): counts by status, balances, pending top-up requests, APCs and advances in a period,
  latest transaction, reconciliation differences; the SA view adds subscription data.

### 4.7 Lock sequences of every wallet writer (D-S3-122)

Each row lists the rows a transaction locks, in order, before its one `post` (the ledger's own counters come inside
`post`, D-S3-35 level 5). "Customer rows" is slice 6 §4.2: instalment plans and lines → charge items (ascending
settlement sequence) → settlement sequence counter → customer advances (ascending `seq`) → advance sequence counter.

| Transaction (owner) | Lock sequence |
|---|---|
| APC (here) | agency `for share` → customer rows → Advance Wallet → Subscription Wallet → APC number |
| APC settlement modification (here + slice 6) | agency `for share` → APC row → customer rows (slice 6 §4.4); no wallet |
| Charge change, deactivation, reactivation (here) | agency `for update` → (deactivation only) the Agent user row (slice 1); no wallet |
| Direct top-up receipt or request approval (slice 6) | slice 6 caller rows in its §4.2 order (monetary account rows, then its receipt and request rows) → agency `for share` → Advance Wallet → REC number |
| Unidentified match to a wallet (slice 6) | slice 6 caller rows (the unidentified receipt and its match) → agency `for share` → Advance Wallet |
| Receipt reversal of a top-up (slice 3 + 6) | slice 3 reversal request → slice 6 caller rows → Advance Wallet |
| PV refund (slice 9 §4.5) | monetary account (`lockActive`) → voucher draft row → Advance Wallet → VOU number |
| PV reversal (slice 9 §4.7) | monetary account (`lockActive`) → voucher row → Advance Wallet (`prepareReversal`) |
| Manual journal with AGENCY_ADVANCE lines and its reversal (slice 3) | journal row → handlers CUSTOMER → SUPPLIER → EMPLOYEE → AGENCY (wallets ascending agency id) |
| Subscription approval or direct top-up (here) | request row → Subscription Wallet |
| Receipt for a customer the APC also settles (slice 6) | monetary account rows → receipt row → customer rows → REC number |

Why no cycle can form:
- The agency row is locked `for update` only by charge changes and status changes, which lock nothing after it except
  the Agent user row (slice 1), which no wallet writer locks. Every other transaction takes it `for share`, and shared
  locks never wait on each other, so its position (first in an APC, after the slice 6 caller rows in a top-up) cannot
  close a cycle.
- The Advance Wallet is always after every caller row (monetary account, receipt, voucher, journal, APC) and every
  customer row, and before the Subscription Wallet and any document number.
- The Subscription Wallet is locked only by the APC (after the Advance Wallet) and by subscription commands, which
  lock no Advance Wallet.
- No transaction locks a monetary account, receipt, voucher or journal after a wallet.

**Status serialisation** (S12-R1-3): an APC and a top-up hold the agency row `for share` until they commit, so a
deactivation either commits first (they then see INACTIVE and refuse) or waits for them. PV refunds, top-up receipt
reversals, GL adjustments and openings do not check the status (an inactive agency may still be refunded or
corrected, §4.1) and take no agency lock.

### 4.8 Report in 3.0 (PO3 R5)

**Agency Wallet Report:** per agency of the org (filters agency, status, date range): opening balance, top-ups,
APC deductions, GL adjustments, refunds, closing balance, the subledger balance and the difference. The other
FR-16-377 reports and the FR-16-380 subscription reports are 3.1 Phase 1 (PO2 Priority 03, PO3 R5); their data is
kept now (O5).

## 5. Migration rules (handoff to the migration slice)

- Each v1 agency of an org → `agency` with its v1 id, status and charges as the first charge version; its v1 Agent
  user → slice 1 user with `agency_id`.
- Advance Wallet: the verified v1 balance, negative included, through slice 3 opening items (AGENCY_ADVANCE) → the
  `OPENING` movement (PO1 Q27, PO3 R6).
- Subscription Wallet: the v1 balance as an `OPENING` movement, no GL (PO2 E2, PO3 R6).
- v1 agency payments are history only; APC numbering starts per org at the agreed start (slice 1 §4.6).

## 6. Contracts (task AG12-01)

**`agency.api`** (new module `agency`):
- **Queries:** `AgencyQuery` (`get`, `forAgent(userId)`, `list`), `AdvanceWalletQuery` (`balance`, `ledger`),
  `SubscriptionWalletQuery` (SA or the agency's Agent only).
- **SPIs this slice implements:** `receipts.api.spi.AgencyWalletHandler` (slice 6),
  `payments.api.spi.AgencyRefundHandler` (slice 9), `ledger.api.spi.PartyAdjustmentHandler` for AGENCY,
  `ledger.api.spi.OpeningItemHandler` for AGENCY_ADVANCE. The fakes in `receipts.testfixtures` and
  `payments.testfixtures` are retired from `fakes.csv` when AG12-06 lands; release gating of slices 6 and 9 then passes.
- **Calls:** slice 1 `UserApi` (amended), `DocumentNumbers` (APC), password confirmation, `SettingsQuery`; slice 2
  `CustomerAccountQuery` (amended), `MembershipMobile` (new); slice 3 `post`, `SubledgerAccounts.openParty`,
  `BalanceQuery`; slice 5 charge item and instalment queries; slice 6 `CustomerSettlement`, `SettlementModification`
  (new export), `AgencyTopUpRequests`; slice 11 `OverdueQuery`.
- **Carry-over** (rev 6, spec 26 §4.6; AG12-11): `apc.legacy_ref` (nullable, unique per org) and `source` (`NORMAL`,
  `CARRY_OVER`). A CARRY_OVER payment is posted by the migration job through the normal APC path on its v1 date (period
  OPEN); a duplicate `legacy_ref` is skipped. `AgencyPaymentConfirmed` and `AgencyWalletToppedUp` carry `source`.
- **Output providers** (rev 5, spec 25 §0): this slice's existing document data, reports and dashboard data are
  delivered as `platform.api.output` `DocumentDataProvider`, `ReportProvider` and `IndicatorProvider` implementations;
  no new data or rule.
- **Events** (`DomainEvent` envelope): `AgencyRegistered`, `AgencyStatusChanged`, `AgencyChargesChanged`,
  `AgencyPaymentConfirmed`, `AgencyWalletToppedUp`, `SubscriptionRequestSubmitted`, `SubscriptionPaymentApproved`.
- **`AttentionSource`** (rev 4, spec 24 §4.8; AG12-09): PENDING subscription requests (SA); the low balance condition
  of §4.3 (the Agent).
- **Setting:** `agency.subscription_bank_account` (GLOBAL, SA; bank, branch, account name and number; FR-16-256..260).
- **Ledger:** transaction type `AGENCY_PAYMENT_CONFIRMATION` (lines DR AGENCY_ADVANCE; CR CUSTOMER_RECEIVABLE 0..1;
  CR CUSTOMER_ADVANCE 0..1; the early instalment pair 0..n), `non_cash`, `effective_date_rule = ENTRY_DATE`.
- **`ErrorCode`:** `AGENCY_INACTIVE`, `AGENCY_NOT_FOUND`, `WALLET_INSUFFICIENT` (exists),
  `SUBSCRIPTION_WALLET_INSUFFICIENT`, `REQUEST_DECIDED`, `AGENCY_ORG_IMMUTABLE`, `AGENT_ALREADY_LINKED`.

## 7. Task cards

| Card | Scope | Days | Prerequisites |
|---|---|---|---|
| AG12-01 | Contracts, `ErrorCode`, transaction type seed, fakes (§6) | 1.0 | PI3-01, L3-01, RC6-01, PV9-01 |
| AG12-02 | Schema, agency-restricted RLS policies, seeds; `validate-schema.sh` green (§3) | 1.5 | AG12-01, PI3-04 |
| AG12-03 | Registration, profile, charges, status, Agent user link (§4.1) | 2.5 | AG12-02, PI3-06, L3-03 |
| AG12-04 | Agent lookup, restricted customer view, mobile update (§4.2) | 1.5 | AG12-03, C2-06, C2-10, MB11-11, MB11-13, RC6-11 |
| AG12-05 | APC: preview, confirm, numbering, wallets, events, reproduction (§4.3) | 3.5 | AG12-03, RC6-03, PI3-07, PI3-08 |
| AG12-06 | Wallet handlers: top-up, top-up reversal, PV refund, GL adjustment, opening (§4.4) | 2.5 | AG12-03, RC6-09, PV9-06, L3-07 |
| AG12-07 | APC settlement modification (§4.3) | 1.0 | AG12-05, RC6-08 |
| AG12-08 | Subscription Wallet: setting, requests, approval, direct top-up, ledger (§4.5) | 2.0 | AG12-03, PI3-09 |
| AG12-09 | Request views, wallet ledgers, reconciliation, dashboard, low balance warning (§4.6) | 2.0 | AG12-05, AG12-06, AG12-08 |
| AG12-10 | Agency Wallet Report (§4.8) | 1.0 | AG12-09 |
| AG12-11 | Migration rules (§5) | 1.0 | AG12-06, AG12-08, PI3-11 |
| AG12-12 | E2E and hardening (§8) | 1.5 | AG12-07, AG12-09, AG12-10, AG12-11 |

**Total: 21.0 ideal days.** Critical path AG12-01 → 02 → 03 → 05 → 09 → 10 → 12: about 13 days.

## 8. Acceptance

1. **Registration:** one transaction creates the agency, its Agent user, both wallets and the subledger; a used
   mobile is refused; the org cannot be changed later.
2. **Charges:** a change applies only to later APCs; an APC keeps its snapshot.
3. **APC example (FR-16 §9.4):** bill 1,000.00, service 15.00, fee 5.00 → total 1,020.00; Advance Wallet −1,000.00,
   Subscription Wallet −5.00; JE Dr AGENCY_ADVANCE 1,000.00 / Cr CUSTOMER_RECEIVABLE 1,000.00; no service charge JE.
4. **AE-033:** bill 1,500.00 with 1,200.00 payable → Cr receivable 1,200.00, Cr advance 300.00, one JE.
5. **Wallet checks:** Advance Wallet 999.99 for 1,000.00 refused; Subscription Wallet 4.99 for a 5.00 fee refused even
   with a large Advance Wallet; a negative wallet always refused; balances re-read at confirmation.
6. **Atomicity and retry:** a failure after settlement leaves no settlement, movement or number; the same key twice
   gives one APC; two concurrent APCs on the same agency never overdraw (wallet row lock).
7. **Password:** a missing or used confirmation refuses the APC.
8. **Top-up:** a top-up of 5,000.00 on a −2,000.00 wallet gives 3,000.00; a cheque is refused (slice 6).
9. **GL adjustment:** a manual journal Dr AGENCY_ADVANCE 500.00 moves the wallet −500.00 and may go negative; its
   reversal restores it; without the handler the journal is refused (slice 3).
10. **PV refund:** above the balance refused; the reversal restores the wallet once.
11. **Subscription:** only the SA approves; a request is approved once; a declined request needs a reason; nothing
    posts; an OPERATOR or MONITOR cannot read any subscription row (RLS test).
12. **Agent scope:** the Agent sees only its org's accounts, never the NIC, and only its own agency's wallets.
13. **Status:** an INACTIVE agency refuses APCs and requests; deactivation deactivates the Agent user; reactivation
    keeps balances and leaves the user inactive.
14. **Reconciliation:** wallet = subledger after every scenario above; an injected difference is reported, not fixed.
15. **Statement:** an APC shows in the payments section of the next statement with its APC number.

## 9. Open points (each has a default and does not block a card)

| # | Point | Default |
|---|---|---|
| O1 | APC reversal requests (FR-16-332..334) | deferred to the FR-26 reversal scope; not in 3.0 |
| O2 | Subscription refunds | Version 2 (PO1 Q15) |
| O3 | Low balance thresholds | fixed LKR 10,000.00 and LKR 100.00 in 3.0 |
| O4 | APC date for an APC confirmed after midnight in a closed period | always today; a CLOSED period refuses (`LEDGER_PERIOD_CLOSED`) |
| O5 | FR-16-377/380 reports other than the Agency Wallet Report | 3.1 Phase 1 |
| O6 | Agency mobile change | through the slice 1 user update, both rows in one transaction |
| O7 | Service charge reporting to the agency | on the APC and the wallet ledger only in 3.0 |
