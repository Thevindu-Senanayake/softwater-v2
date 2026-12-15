# 13 — Softwater 3.0: Ledger foundation (COA, posting, periods, journals, reversals, opening balances)

Status: DRAFT rev 23 (2026-12-15; rev 23 L3-02 gains PI3-00R (reset) and PI-04 (`enable_global_org_rls`); rev 22 L3-12 split into the COA binding and L3-14 (PO4-R1-1..3 fixes); rev 21 the PO round 4 answers, `sw3-requirements/po-responses-round4.md`; rev 20 output providers, spec 25), after review rounds 1–15 and the PO round 3 answers (`sw3-requirements/po-responses-round3-impact.md`). Slice 3 of the 3.0 spec rewrite. Depends on slice 1
(numbering, settings, tickets, password confirmation, initializers).
Release target: 3.0 go-live **2027-01-31**.

## 0. Relation to existing specs

**Requirements:**
- FR-24; ANN-02; ANN-03; FR-04-072..142; FR-26-073..098; FR-25 (Trial Balance and the basic statements of §4.7).
- **PO1:** Q09 (Instalments Receivable → Customer Receivable, two accounts); the developer prepares the 6→7-digit COA
  mapping; the cheque table; RC-15 (opening balances); RC-16 (non-cash corrections via JV); RC-17 (month-end).
- **PO2:** A1 (COA by 2 Jan, AE Master by 6 Jan); A3 (Trial Balance and basic financial reports in 3.0); B1/B2
  (opening balances); C1 (current-balance funds check); C2 (cleared cheque later dishonoured); D1–D3 (operational
  reversal).
- **PO4** (`sw3-requirements/po-responses-round4.md`): Q1 (manual opening window), Q2 (opening stock in the staged
  reconciliation), Q5 (basic I&E and SoFP in 3.0), Q8 (late-fee eligibility per org: a seed column of the Global
  Default COA Master, slice 11 D-S3-156), Q13–Q16 (year-end authority, no subledgers under used ledgers, no redundant
  closing journal, revenue and expense journals).

**Task disposition:** `specs/sw3-task-disposition.csv`. KEEP LG-1; WITHDRAWN TF-2 and LG-2..LG-14, with
replacements listed.

**Schema files:**
- The `schema/ledger/` files are replaced by new `V1__ledger_baseline.sql`, `V2__ledger_seed.sql` and
  `V3__ledger_provisional_coa.sql`; L3-11 adds `V4__ledger_reset_import.sql` (the pre-go-live reload function of spec 26 §4.2).
- The precondition of spec 11 §0 applies: no persistent environment has run these files; the PO review database is
  disposable.
- L3-02 runs `validate-schema.sh` green, and is accepted only after the review environment has been reset and
  reseeded and the PO login works (spec 11 PI3-00R).

**Not here:**

| Item | Owner |
|---|---|
| Monetary accounts, FTV, cheques, transit | cash & bank slice |
| Receipt and PV recipes | their own slices |
| Comprehensive statements | 3.1 Phase 1 |
| Fixed assets | 3.1 Phase 2 |

## 1. Decisions taken in this file

| Id | Decision | Reason |
|---|---|---|
| D-S3-30 | **COA tree:** Type → Category → Ledger → SubLedger (optional). Postings go to leaves only, across 5 fixed types. Codes are 7 digits, never edited or reused. Each parent owns **disjoint child code pools** — GLOBAL, ORG and, for migrated codes, LEGACY — so no two sources of codes can collide. | FR-24-023..056, ANN-02, findings 45, R4-10 |
| D-S3-31 | **Posting code names `AccountRole`s, not codes.** `account_role_binding` maps a role to a **Global Default** node; the engine maps that node to the posting org's copy (`global_node_id`). Party roles resolve to the party's subledger. | PO2 A1, findings 5, 46 |
| D-S3-32 | **Every automatic entry has a `TransactionType` with a line recipe**: roles, sides, required or optional, and which lines may name an explicit account. The engine enforces the recipe. | FR-24-109..151, ANN-03 §37, finding 47 |
| D-S3-33 | JE = unit of posting. A batch = 1..n JEs of one business event, committed all or nothing. Each JE gets `JE-` and a posting sequence number. **Idempotency is per batch**, by a source event key plus a payload hash. | FR-24-129..142, ANN-03 §2.6, finding 6 |
| D-S3-34 | Effective date ≠ entry date. The effective date must be in an OPEN period, and not in the future. | FR-24-335..351 |
| D-S3-35 | **One lock order for the whole system:** (−1) `coa_topology_guard`: `for update` by a global addition and by a classifying binding, and `for share` by org initialisation (never by `post` or by business transactions); (0) the caller's own module rows and document counters, taken before `post` — including the operational rows a `PartyAdjustmentHandler` will change, taken in its `prepare` step; (1) `year_end` row when closing, reopening, completing or reversing a closing journal; (2) accounting-period rows in ascending (year, month), `for share` when posting or writing period-relevant operational state and `for update` for close/reopen; (3) the org's transit guard row, taken by the engine when a batch touches a transit account, by close, and by a classifying binding (in ascending org id); (4a) `node_class_lock` rows in ascending node id, `for share` by the engine and `for update` by a classifying binding (§4.3); (4b) `account_balance` rows in ascending node id; (5) the counters taken **inside** `post` (JV number when asked, JE number, posting sequence). `post` never takes level-0 rows, and callers never take level-1..5 rows except through `PeriodGuard`. A business transaction **invokes** `post` at most once (`LEDGER_INVALID_POSTING` otherwise, checked before anything else). Handlers called by the ledger never post, except the operational reversal handler, whose `post` is the transaction's one call. | PO2 C1, findings 7, 8, N7, R3-11, R4-6, R4-7 |
| D-S3-36 | v1 ledger history is not replayed. It lives in `legacy_*` tables; the 3.0 GL starts from opening balances. | PO2 B |
| D-S3-37 | **Operational reversals** are started in JV Management (a JV record is created) and performed by the source module through `OperationalReversalHandler`. Once per original. | PO2 D1–D3, finding 53 |
| D-S3-38 | The v1 agent book is dropped. Agency Advance is a liability with a subledger per agency; the Subscription Wallet is outside the GL. | ANN-02 §14 |
| D-S3-39 | **Journal rows are strictly append-only.** Reversal links live in their own table, with the original JE as primary key. | finding 10 |
| D-S3-40 | **A manual JV line on a party subledger requires that party kind's `PartyAdjustmentHandler`**, which updates the operational records in the same transaction. Without a handler the posting is refused. | PO1 RC-16, FR-24-225..298, FR-24-385, finding 52 |
| D-S3-41 | **Year-End Completion is a separate step after the December close**, and is invalidated by any later reopen or correction affecting that year. | FR-24-515, -526, -538, finding 50 |

## 2. Scope

**In scope:**
- COA: global, org copies and the rollout job; pools.
- Role bindings; the transaction-type catalogue with recipes.
- The posting engine and the subledgers SPI.
- Periods; month-end with blockers; reopen; year-end.
- Manual journals and their reversal; the party adjustment SPI.
- The operational reversal entry point.
- Opening balances and the opening item handoff.
- Reports: account statement, GL listing, Trial Balance, basic I&E and basic SoFP.
- Migration: legacy history, code mapping, opening balance import, reconciliation.

## 3. Data model (`schema/ledger/`)

All tenant tables carry `org_id`, child tables included. Child rows copy it through a composite FK (finding 48).

| Table | Key columns and rules |
|---|---|
| `coa_node` | `id`, `org_id` (null = Global Default), `global_node_id`, `type`, `level` (`CATEGORY`, `LEDGER`, `SUBLEDGER`), `parent_id`, `code char(7)`, `pool` (`GLOBAL`, `ORG`, `LEGACY`; whose pool the code came from; finding R4-10), `transit_class` (`CASH`, `CHEQUE`, null; see §4.3), `name`, `normal_side`, `cash_flow_class`, `is_cash_or_bank`, eligibility flags (`direct_expense`, `other_payment`, `service_purchasing`, `revenue_invoicing`, `tariff_eligible`, `late_fee_eligible`), `party_kind`, `party_id`, `party_parent bool` (a node that holds party subledgers; never postable itself), `status`, `has_postings bool` (set on the first posted line), `legacy_code char(6)`. Unique (`coalesce(org_id, zero)`, `code`) and unique (`org_id`, `global_node_id`) (finding 46). |
| `coa_code_pool` | `parent_id` (a global node), `type`, `pool` (`GLOBAL`, `ORG`, `LEGACY`), `code_range int4range`. **Exclusion constraint:** ranges of every pool kind never overlap within a type, across all parents (findings 45, R3). Migrated codes must fall in a LEGACY or ORG range of their parent. The client master defines the ranges; the provisional seed until then. |
| `coa_code_pool_next` | `pool_id`, `org_id` (null for GLOBAL), `next`. Under the row lock the allocator **skips codes already used** in that org (migrated ones included), so it never collides. Exhausted pool → `COA_CODE_POOL_EXHAUSTED`. L3-11 validates migrated codes against the pools before import. |
| `coa_change` | Node history. |
| `account_role` | Global: `role`, `kind` (`FIXED`, `PARTY`), `expected_type`, `party_kind`. |
| `account_role_binding` | Append-only. `role`, `transaction_type` (null = any), `org_id` (null = global), `global_coa_node_id`, `effective_from`, `created_by`, `reason`. Unique (`role`, `coalesce(transaction_type,'')`, `coalesce(org_id, zero)`, `effective_from`), so a lookup never sees two candidates (finding 46). |
| `transaction_type` | Global: `code`, `source_module`, `journal_type`, `purpose`, `cash_flow_class`, `effective_date_rule` (`DOCUMENT_DATE`, `CLEARANCE_DATE`, `CONFIRMATION_DATE`, `RETURN_DATE`, `RETURN_DATE_OR_OPEN_ENTRY_DATE`, `ENTRY_DATE`, `USER_SELECTED`), `ae_refs`, `status`. |
| `transaction_type_line` | Global: `transaction_type`, `line_key`, `role` (null if explicit), `side` (`DR`, `CR`), `min_count`, `max_count` (finding 47), `explicit_account_allowed`, `explicit_eligibility_flag` (e.g. `tariff_eligible`), `explicit_types` (allowed COA types for explicit lines; finding 46). |
| `journal_batch` | `id`, `org_id`, `source_event_key`, `payload_hash`, `transaction_id`, `posted_at`. Unique (`org_id`, `source_event_key`). |
| `journal_entry` | `id`, `org_id`, `batch_id`, `ordinal`, `je_no`, `posting_seq`, `transaction_type`, `purpose`, `report_class` (`NORMAL`, `YEAR_END_CLOSING`; a reversal inherits its original's, finding N11), `non_cash bool` (finding 52), `journal_type`, `effective_date`, `reference_date` (nullable; the bank return date for cheque returns, PO3 R9), `entered_at`, `entered_by`, `source_module`, `source_doc_type`, `source_doc_id`, `source_doc_no`, `jv_no`, `jv_monthly`, `narration`. **Append-only** (`forbid_change`). |
| `journal_line` | `org_id`, `je_id`, `line_no`, `effective_date` (set by a before-insert trigger from the JE and never supplied; finding 48), `coa_node_id`, `role`, `dr numeric not null`, `cr numeric not null`, `party_kind`, `party_id`, `memo`. Check: `dr >= 0 and cr >= 0 and (dr = 0) <> (cr = 0)` (finding 60). Deferred constraint trigger: Σdr = Σcr per JE. Index (`org_id`, `coa_node_id`, `effective_date`). Append-only. |
| `je_reversal` | `original_je_id` PK, `reversal_je_id` unique, `org_id`, `kind` (`MANUAL`, `OPERATIONAL`), `request_id`. Insert-only (D-S3-39). |
| `account_balance` | `org_id`, `coa_node_id` PK, `balance_dr_minus_cr`, `last_posting_seq`. **Inserted (zero) in the same transaction that creates the COA node**, so a posting never has to create one (finding 8). |
| `posting_counter` | Per org: `next_posting_seq`. |
| `accounting_period` | `id` PK, `org_id`, `year`, `month`, `status`, `closed_at`, `closed_by`. Unique (`org_id`, `id`) as the FK target, and unique (`org_id`, `year`, `month`) (finding 48). |
| `transit_guard` | One row per org (created by initializer `LEDGER`). Locked `for update` by the engine for any batch touching a transit account, and by close (§4.3). |
| `node_class_lock` | `org_id`, `node_id` (PK). One row per **org-owned** node, inserted with the node (initializer copy, org-only node, subledger). RLS: org-scoped, with SELECT and UPDATE allowed in the row's own org, so an org transaction can lock it `for share`. It holds no data. It exists so that the class lock is separate from `coa_node`, whose `has_postings` a posting updates, and from global rows that an org transaction cannot lock (findings R10-1, R10-2). |
| `coa_topology_guard` | One global row. Locked `for update` by a global addition and by a classifying binding (§4.3), and `for share` by initializer `LEDGER` while copying the tree (finding R4-5). Org copies do not copy `transit_class`; they derive it (§4.3). |
| `period_event` | `id`, `org_id` (unique (`org_id`, `id`) as FK target), `period_id` (composite FK (`org_id`, `period_id`) → `accounting_period`; finding 48), `kind` (`CLOSE`, `REOPEN`, `YEAR_END_COMPLETE`, `YEAR_END_INVALIDATED`), `ticket_id`, `by`, `at`, `reason`. |
| `year_end` | `org_id`, `year` PK, `status` (`OPEN`, `COMPLETED`, `INVALIDATED`). The lock row for completion and reopen. |
| `year_end_completion` | Append-only, one row per completion (FR-24-539): `id`, `org_id` (unique (`org_id`, `id`) as FK target), `year`, `annual_revenue`, `annual_expenses`, `surplus_or_deficit`, `closing_jv_ids`, `december_close_event_id` (composite FK (`org_id`, id) → `period_event`), `checks jsonb` (the FR-24-526 results), `completed_by`, `completed_at`. |
| `year_end_invalidation` | Append-only: `org_id`, `completion_id` (composite FK (`org_id`, `completion_id`) → `year_end_completion` (`org_id`, `id`), unique, so each completion is invalidated at most once), `cause` (`REOPEN`, `CLOSING_JV_REVERSED`), `event_id` (composite FK (`org_id`, `event_id`) → `period_event`), `at`, `by` (findings R4-9, R5-6). |
| `manual_journal` | `id`, `org_id`, `jv_no` + `jv_monthly` (allocated at post), `status` (`DRAFT`, `REVIEW`, `POSTED`, `DECLINED`), `purpose` (`NORMAL`, `ADJUSTMENT`, `CORRECTION`, `REVERSAL`, `YEAR_END_CLOSING`), `effective_date`, `narration`, `declined_by`, `declined_at`, `decline_reason`, `posted_by`, `posted_at`, `posted_batch_id`, `reversal_of_jv_id`, `operational_request_id`, `statement_excluded bool`, `statement_exclusion_reason`, `statement_excluded_by`, `statement_excluded_at` (rev 18, §4.4), `version` (optimistic lock). |
| `manual_journal_line` | `org_id`, `journal_id`, `line_no`, `coa_node_id`, `party_kind`, `party_id`, `dr`, `cr`, `memo`. |
| `operational_reversal_request` | `id`, `org_id`, `original_doc_type` (`REC`, `VOU`), `original_doc_id` **unique**, `reason`, `requested_by`, `jv_id`, `result_batch_id`. |
| `opening_balance_account` | `org_id`, `coa_node_id`, `party_id_key` (party id or zero uuid). PK (`org_id`, `coa_node_id`, `party_id_key`). A **lock anchor** only: an account may hold entries from both sources (PO3 R6). Each entry keeps its own `source` (`MANUAL`, `IMPORT`) as provenance. |
| `opening_item_identity` | `org_id`, `party_id_key`, `item_key` (source-independent, below), `entry_id`. PK (`org_id`, `party_id_key`, `item_key`). One recognition per underlying item **across all of the party's nodes** (PO3 R6, PO2 B2). |
| `opening_balance_entry` | `id`, `org_id`, `coa_node_id`, `party_kind`, `party_id`, `party_id_key`, `item_ref` (see §4.6), `amount` (signed, Dr +), `as_of` (historical date), `effective_date`, `reason` (mandatory when `effective_date` > 2027-01-01), `source`, `status` (`POSTED`, `PENDING_REVIEW`, `REJECTED`), `link_or_declaration` (for reviewed manual party entries), `batch_id` (null until posted), `entered_by`, `approved_by`. Unique (`org_id`, `coa_node_id`, `party_id_key`, `item_ref`). |
| `je_line_statement_mark` | `org_id`, `je_id`, `line_no`, `bill_ref`, `kind` (`POSTED`, `EXCLUDED`), `marked_at`. PK (`je_id`, `line_no`); insert-only (`restrict_app` APPEND_ONLY). Written only through `StatementFeed.mark` (§6). |
| `legacy_account`, `legacy_entry`, `code_mapping` | As in rev 1. |

**RLS:** standard split policies (slice 1 §4.3). Global rows (`org_id` null) are readable by all and written only in
platform scope. `account_role`, `transaction_type` and `transaction_type_line` are global and read-only.

## 4. Behaviour

### 4.1 Chart of accounts

**Global Default COA** (SYSTEM_ADMINISTRATOR, `/v1/coa/global/**`): codes come from the parent's GLOBAL pool.

**Initializer `LEDGER`** (slice 1 §4.2, finding N14), in the org-creation transaction:
- copies the COA, and creates each node's `account_balance` row;
- creates the 12 accounting periods of the current year and of the next year (OPEN);
- a yearly job adds later years.

**Org COA:**
- **Initializer `LEDGER`** copies every active global node into the new org, keeping codes, and sets
  `global_node_id`.
- **Later global additions** are copied into every existing org in the same transaction (see "Global additions"
  below). Codes come from the GLOBAL pool and org nodes use ORG pools, so **no collision is possible**. If the global
  parent is missing in an org, the parent chain is copied first. Existing org nodes and history are never changed
  (D-46).
- **Org-specific nodes** (OPERATOR) take the next code of the parent's ORG pool.

**Deactivation:** only at zero balance, with no binding, no open party and no draft line (`ACCOUNT_IN_USE`).

**Adding children to a ledger that already has postings** (`has_postings`): refused with `ACCOUNT_HAS_POSTINGS`, even
when its balance is zero (PO4 Q14, FR-24-039; finding 61). A new ledger is created instead, any balance moves by an
authorised journal, and historical postings are never reassigned. So a leaf with history never becomes a parent, and
statements never mix direct and child postings.
- **Global additions** (findings R3-8, R4-5) run as **one transaction**: lock `coa_topology_guard` `for update`
  (initializer `LEDGER` holds it `for share` while copying, so no org can be created half-way), create the global node,
  then for every org (ascending id):
  1. lock the org copy of the parent's `account_balance` row `for update`, the same row a posting locks;
  2. re-check `has_postings`;
  3. insert the child copy.

  If any org copy has postings, the whole addition rolls back with `ACCOUNT_HAS_POSTINGS` naming the orgs. A posting
  and a topology change are therefore serialised. Orgs created later copy the current global tree.
- **Party subledgers** open only under `party_parent` nodes, which are never postable, so `SubledgerAccounts` never
  meets it either.

**`SubledgerAccounts`** (SYNC, `@Transactional(MANDATORY)`, idempotent per org + party + role):

| Method | Opens |
|---|---|
| `openCustomerAccount(orgId, accountId, name)` | RECEIVABLE, INSTALMENTS_RECEIVABLE and ADVANCE subledgers, under the org nodes bound to roles `CUSTOMER_RECEIVABLE`, `INSTALMENTS_RECEIVABLE` and `CUSTOMER_ADVANCE`; returns the three ids |
| `openEmployeePayable(orgId, employeeId, name)` | one subledger |
| `openSupplier(orgId, supplierId, name)` | SUPPLIER_PAYABLE and SUPPLIER_ADVANCE subledgers; returns both ids (finding N9) |
| `openParty(orgId, partyKind, role, partyId, name)` | one subledger under the node bound to `role`, for agencies (`AGENCY_ADVANCE`) and monetary accounts (party kind `MONETARY`, slice 4); idempotent per (org, party, role). The subledger copies its parent's eligibility flags and `is_cash_or_bank`, so explicit monetary lines are checked by flag (slice 4 §6) |

Missing binding → `LEDGER_BINDING_MISSING`.

**Provisional COA** (`V3__ledger_provisional_coa.sql`) covers every ANN-02 purpose with placeholder names, codes and
pools, and every role bound. L3-12 replaces it with the client master.

### 4.2 Posting engine

**`PostingApi.post(PostingBatch)`**, under `@Transactional(MANDATORY)`.

**`PostingBatch` input:**
- `sourceEventKey`, a stable string chosen by the source module, for example `REC:<receiptId>:CONFIRM`;
- 1..n `JournalDraft`s, each with `ordinal`, `transactionType`, `effectiveDate`, `sourceDoc`, `narration` and lines
  `{lineKey, explicitNodeId?, party?, dr, cr, memo}`;
- optional `FundsRequirement`s `{draftOrdinal, lineKey, occurrence, minimumBalanceAfter}`. Each names exactly one
  line of the batch, so its node is always in the locked set. The check uses that node's balance after the **whole**
  batch, net of every line on the node (findings 8, R3);
- `businessDates` **per draft** (`documentDate`, `clearanceDate`, `confirmationDate`, `returnDate`, `selectedDate`, as
  the draft's type needs; finding 47);
- optional `allocateJv` for journals (manual, operational reversal).

**Algorithm:**
0. **Once per transaction** (finding R3-11). If this transaction has already **invoked** `post`, including an
   invocation that only replayed, fail with `LEDGER_INVALID_POSTING`. This is checked before anything else.
1. **Idempotency:** `insert into journal_batch … on conflict (org_id, source_event_key) do nothing`.
   - If a row exists with the **same** `payload_hash`, return the existing JEs.
   - If the hash differs → `LEDGER_IDEMPOTENCY_CONFLICT` (existing code).
   - The unique index serialises concurrent retries.
2. **Recipe check** for each draft:
   - every line key occurs between its `min_count` and `max_count`;
   - only recipe keys are used;
   - sides match;
   - explicit accounts only where `explicit_account_allowed`, carrying the flagged eligibility, and of a type listed
     in `explicit_types`.

   Otherwise → `LEDGER_INVALID_POSTING`.
3. **Values:** `dr`/`cr` ≥ 0 with exactly one positive; Σdr = Σcr > 0 (`LEDGER_UNBALANCED`).
4. **Effective date by rule** (finding 47). The engine derives it from `businessDates` using the type's
   `effective_date_rule`; `ENTRY_DATE` means today.
   - `USER_SELECTED` requires `selectedDate`, and any backdating limits are the caller's, checked against the slice 1
     settings.
   - A supplied `effectiveDate` that differs from the derived one → `LEDGER_INVALID_POSTING`.
   - A future date → `FUTURE_DATED`.
   - A date the rule needs that is missing from the draft's `businessDates` → `LEDGER_INVALID_POSTING`, naming the
     date.
   - **`RETURN_DATE_OR_OPEN_ENTRY_DATE`** (cheque returns; PO3 R9). The draft carries the bank return date in
     `businessDates` and **must not** supply `effectiveDate` (`LEDGER_INVALID_POSTING`); the engine reports the date it
     chose. The payload hash therefore never contains the derived date, and a retry or replay is matched in step 1
     before any date is derived, so it returns the original JEs even after a close. The date is decided in step 5,
     **under the period lock**: if the return date's period is OPEN, it is the effective date; if it is CLOSED, the
     effective date is the entry date (today), whose period must be OPEN. A close that commits
     before the lock is seen; one after it waits. The bank return date is stored on the journal entries as
     `reference_date`, separately from the effective date and the entry timestamp. Closed periods are never restated
     automatically; the authorised reopen (§4.3) is unchanged. `FUTURE_DATED` still applies to both dates.
5. **Lock periods** (ascending year, month): `select … for share` on the accounting-period rows of every effective date; each must be OPEN
   (`LEDGER_PERIOD_CLOSED`). **One lock set per batch** (D-S3-35): the periods of every fixed effective date, plus,
   for each `RETURN_DATE_OR_OPEN_ENTRY_DATE` draft, **both** its return-date period and its entry-date period, are
   locked together `for share` in one ascending pass. Only then is each fallback draft's date chosen, and only the
   chosen periods must be OPEN; an extra share lock on an unused period is harmless. A mixed batch (a February return
   falling back to April, and a March draft) locks February, March, April in that order.
6. **Resolve each line to an org leaf:**
   - **FIXED role:** the binding with the greatest `effective_from` ≤ effective date, choosing in this order:
     (type, org) > (type, global) > (any, org) > (any, global). Its global node is mapped to the org node with that
     `global_node_id`.
   - **PARTY role:** the party's subledger.
   - **Explicit:** a global node mapped the same way, or an org node.
   - Every resolved node must be org-owned, ACTIVE, and of the expected type, and must provisionally look like a
     postable leaf (not a `party_parent`; the authoritative leaf check is in step 7). The expected type is the role's
     `expected_type` for role lines, and the recipe line's `explicit_types` for explicit lines. Otherwise →
     `LEDGER_BINDING_MISSING` or `ACCOUNT_NOT_POSTABLE`.
   - **Transit:** if any resolved node has an effective transit class (§4.3), lock the org's `transit_guard` row
     `for update` now, after the periods and before the balances (findings R4-6, R5-4).
7. **Lock balances:** the class locks (`node_class_lock`) `for share` (§4.3), then the `account_balance` rows of all
   nodes, in ascending id. Re-read the effective transit class (§4.3).
   - **Then re-check under the lock** that every node is still a leaf. A global addition (§4.1) takes the same row
     before inserting a child, so this check is authoritative (finding R4-5). Otherwise → `ACCOUNT_NOT_POSTABLE`.
   - Then check every `FundsRequirement` on the balance after this batch (`INSUFFICIENT_FUNDS`).
8. **Counters:** JV number and monthly reference if `allocateJv`, then JE numbers (`DocumentNumbers`), then posting
   sequence numbers.
9. **Write:** insert JEs and lines, update balances and `has_postings`.
10. **Publish** `JournalBatchPosted` (ASYNC).

Any failure rolls back the caller's transaction.

**Explicit-account transaction types:** tariff revenue lines (global leaf from the tariff version), direct-expense
lines, opening-balance lines, manual journals.

### 4.3 Periods, month-end, year-end

**Periods:** the fiscal year is the calendar year with 12 periods, from 2027-01. They are created by initializer
`LEDGER` (§4.1) and by a yearly job.

**Period guard for operational writers** (finding 7). Any write that changes what a period blocker checks first calls
`PeriodGuard.lockOpen(orgId, date)`, which takes the period row `for share` and fails with `LEDGER_PERIOD_CLOSED` if
the period is closed. The writers are:
- Bill Task start and bill close;
- inventory approval requests.

The close's `for update` therefore waits for them, and they cannot start once it holds the lock.

**Transit is checked on its current position** (findings 7, 49, R3-2, R4-6, R4-7; FR-24-481..485, FR-23-518..523,
PO1 RC-17):
- **Which accounts are transit** (findings R5-4, R6-3, R6-4). A node gets a `transit_class` (`CASH` or `CHEQUE`) when
  it is first bound, in any scope or effective date, to `CASH_IN_TRANSIT` or `CHEQUES_IN_TRANSIT`.
  - **Where it applies:** the global node, every org copy with that `global_node_id`, and every subledger under them,
    including copies and subledgers created later, which inherit the class from their global node or parent.
  - **Never cleared,** and never changed. Binding a node of one class to the other transit role is refused with
    `TRANSIT_CLASS_CONFLICT`.
  - **Stored once, derived everywhere** (findings R7-3, R9-2, R9-3). `transit_class` is stored only on the node a
    binding names: a global node, or an org-only node. Every other node reads it through
    `effective_transit_class(node)`:
    - its own value;
    - otherwise its `global_node_id`'s value (org copies);
    - otherwise its parent's effective value (subledgers).

    A node's **class roots** are the nodes on that path. Copies and subledgers, including those created later, are
    therefore covered with no propagation step. Creating them takes no lock for the class: opening a subledger in
    registration takes no ledger lock at all.
  - **Lock targets** (findings R10-1, R10-2). A batch node's **class locks** are the `node_class_lock` rows of the
    org-owned nodes on its class path: the node itself and its parent. A global node's class is guarded through the
    `node_class_lock` rows of its org copies, so no org transaction ever locks a global row.
  - **How a binding sets it.** A binding that sets a class runs in platform scope and takes, in order:
    1. `coa_topology_guard` `for update`, so no org is being initialised (and creating copies with their lock rows)
       meanwhile;
    2. the `transit_guard` row of every affected org, in ascending org id (level 3);
    3. the `node_class_lock` row `for update` of the named org-only node, or of **every org copy** of the named global
       node, in ascending node id (level 4a), checking that it locked one row per copy.

    It then writes the class on the named node and commits.
  - **Engine re-check.** In step 7 the engine locks the class locks of every batch node `for share`, in ascending
    node id (level 4a), before the balance rows (level 4b). It **checks that it locked every requested row**
    (otherwise `LEDGER_INVALID_POSTING`), and re-reads the effective class.
    - A classifying binding holds one of those rows `for update`, so the engine either waits for it and then sees the
      class, or locks first and the binding waits.
    - The engine never locks a `coa_node` row `for share`, so updating `has_postings` in step 9 cannot deadlock
      (finding R10-2).
    - If a node now has a class but step 6 did not take the guard, the engine throws
      `RetryableConflict(TRANSIT_CLASS_CHANGED)`. The caller's command carries `@RetryableCommand` (slice 1 §6), so
      the **whole business transaction** re-runs, and on the re-run step 6 sees the class and takes the guard.
    - A posting therefore never changes a transit node without holding the guard, and the ledger write never
      separates from its source document.
  - **Settlement uses the original transit leaf** (finding R7-5). Every transit item (FTV line, cheque) stores the
    `transit_node_id` its dispatch posted to. A resolving posting of an **outstanding** item (deposit, clearance,
    return or dishonour before clearance, other resolution) names that node as an **explicit** line; the recipe
    allows exactly this for transit-resolving types.
    - It does not resolve the role again, and it keeps its actual settlement date; a cheque return or dishonour uses
      `RETURN_DATE_OR_OPEN_ENTRY_DATE` instead (PO3 R9), still on the original transit leaf. A rebinding therefore
      never splits a dispatch and its settlement across two nodes.
    - **Restoration follows only where a settlement happened** (PO1 Q05, FR-23-304..319): a provisional cheque
      dishonoured before confirmation removes the pending-cheque liability with no receivable restoration; an
      early-confirmed cheque restores the confirmed settlement.
    - Once an item is cleared it is no longer in transit. A later dishonour of a cleared cheque uses the separate PO2
      C2 recipe: Cr the actual Bank Account and restore settlements and advance use, with
      `RETURN_DATE_OR_OPEN_ENTRY_DATE`. It never touches the transit node (findings R8-6, R9-6).
    - **Owners:** L3-01 adds the rule to the catalogue and contracts, L3-05 implements it in the engine. The cash &
      bank and receipts slices keep the original cheque reference and the Cheque Register receipt, early-confirmation,
      clearance and return dates, and test three restoration paths separately: provisional, early-confirmed, and
      cleared-then-dishonoured, with used and unused advances.
    - **Report dates** (PO2 C6): the Dishonoured Cheque Report uses the bank return date (`reference_date`); the
      Receipt Register the receipt date; Revenue Head-wise Settlement the early-confirmation date; Cash & Bank
      Collection (and Cash Flow, 3.1) the clearance date; TB and GL the effective date.
  - The engine and the blocker both use this one definition, so a former transit account with a residual balance
    stays covered after a rebinding.
- **The blocker** checks:
  - that **every** node with an effective transit class has a zero balance **now**, each node on its own. Offsetting balances
    on different nodes do not pass (FR-23-517..520);
  - that there are no unresolved transit items **now**, whatever their date.

  An item resolved by a later event therefore counts as resolved.
- **What resolves an item** (finding R5-3, FR-23-284..299, FR-23-503). Only **financial** events do this, and all of
  them post:
  - cash deposit;
  - cheque clearance;
  - return or dishonour;
  - another authorised resolution.

  The **cheque deposit** is non-financial and posts nothing (FR-23-289, -503). It moves the cheque from In Transit to
  Under Clearance, keeps its actual deposit date, and leaves the item **unresolved** and its value in Cheques in
  Transit (FR-23-290). It changes neither a balance nor the resolved set, so it needs no guard.
- **Serialisation:** every change to a transit balance or to the resolved set is a posting, whether a resolving event
  above, a dispatch, or an adjustment, correction or reversal journal. The **engine** takes `transit_guard` for any
  such batch, after locking **all** the batch's periods (step 5) and before balances.
  - A resolving event marks its item resolved in the same business transaction after its `post`, while it still
    holds the guard.
  - Close takes the period row `for update`, then the guard `for update`.
  - Every holder of the guard already holds all the periods it needs, so there is no cycle.
  - Callers never take the guard themselves, and there is no separate `TransitGuard` API.

**Month-end close** (`POST …/periods/{yyyy-mm}/close`, OPERATOR or SUPERVISOR, password `MONTH_END_CLOSE`), in one
transaction:
1. Lock the period row `for update`. This waits for in-flight postings that hold `for share`, and blocks new ones
   (finding 7).
2. The period must be the earliest OPEN period (`PERIOD_NOT_EARLIEST_OPEN`).
3. **Inside the same transaction,** call every `MonthEndBlocker`:

   | Module | Blocker |
   |---|---|
   | billing | all mandatory zones' bill tasks done, and no Open Bill (FR-07-200..205) |
   | inventory | no pending inventory approvals |
   | cash & bank | every transit-class node at zero **and** no unresolved transit item. An item is unresolved until a financial resolving event; a deposited cheque Under Clearance is still unresolved (FR-23-290, -515..526; findings 49, R6-6) |
   | ledger | the period's TB balances |
| every module | **required postings:** confirmed documents of the period whose posting is missing (normally none, because posting is synchronous; finding 49) |
   | ledger, December only | every revenue and expense leaf has a zero balance for the year at 31 Dec, whether through closing journals or because nothing remained; **and** the closing chain's net Cumulative Fund movement equals the year's surplus or deficit on the I&E basis (findings 50, R5-5, R6-5) |

4. Any blocker → `MONTH_END_BLOCKED` with the list. Warnings (non-blocking items, FR-24-481..493) are returned
   alongside, and do not stop the close.
   - **Required providers** (finding N12): the billing, inventory, cash & bank and ledger blockers must all be
     registered. If one is missing, close is refused with `INTEGRATION_MISSING`, except in `test`.

**Close preview** (FR-24-489): `GET …/periods/{yyyy-mm}/close-preview` runs the same blockers without locking. It
returns the validation summary:
- organization and period;
- zone completion status and bill closing status;
- inventory pending-approval count;
- Cash in Transit and Cheques in Transit balances, and the unresolved transit count;
- TB status;
- required-postings status;
- the blocker and warning lists.

The UI shows it before the user confirms the close. The same data is also the **Month-End Readiness Report** of PO3 R5:
any user with ledger read access can run it for any open period, and export it (L3-06).
5. Set CLOSED and write `period_event`.

**Transition backdating switch** (PO3 R11). The switch and the period status are independent: an enabled switch does
not by itself block a close, and the ordinary blockers above still apply. Backdated inventory entry under the
transition exception is allowed only when the period is OPEN **and** the org's switch is on (slice 1
`transition_backdating_enabled`); never in a CLOSED period. The inventory slice applies this through `PeriodGuard`,
with the 1 Jan floor and chronology (PO1 RC-18) and the PO2 F4 consistency validations.

**Reopen** (SA, `{ticketId, reason}`): lock the period `for update`. Only the latest CLOSED period may reopen
(`PERIOD_NOT_LATEST_CLOSED`). The ticket must be active, and gets a CORRECTION link.

**Year-end** (FR-24-512..539, D-S3-41). The steps follow FR-24-515:
1. **Draft.** The helper `GET …/year-end/{year}/draft` pre-fills a `YEAR_END_CLOSING` manual journal for the
   **remaining** revenue and expense balances (all of them the first time; only what later corrections left
   otherwise). Each leaf goes to zero, with counterpart `CUMULATIVE_FUND`, effective 31 Dec.
   - **Reserved account** (findings R6-5, R7-4). `CUMULATIVE_FUND` can be posted only by transaction types whose
     **recipe names the `CUMULATIVE_FUND` role**, plus `YEAR_END_CLOSING` journals and their reversals. In the
     catalogue these are:
     - `OPENING_BALANCE_DR` and `OPENING_BALANCE_CR`;
     - the inventory slice's `OPENING_STOCK` (Dr Inventory, Cr Cumulative Fund; PO2 B1, FR-18-086..088), with that
       slice's own duplicate protection.

     L3-14 checks the list against the AE Master. Any other journal naming it → `ACCOUNT_RESERVED`, so an ordinary
     journal cannot move a surplus into the fund in place of the closing journal.
   - **Ordinary journals on revenue and expense** (findings R6-5, R8-2, R8-3). The system cannot tell an operating
     correction from an attempt to clear I&E by intent, so it enforces what can be enforced and makes the rest
     visible:
     - **Surplus integrity is enforced.** Only the closing chain can move the year's result into Cumulative Fund
       (reservation above), and the December blocker requires that movement to equal the I&E result, including
       any eligible corrections. No ordinary journal can move the result into the fund directly (finding R9-5).
     - **Ordinary journals stay in I&E.** Every non-closing manual journal on revenue or expense is part of the
       historical I&E, never excluded like closing entries. A reclassification is therefore
       always reported as what it is.
     - **Governance.** Such journals need purpose ADJUSTMENT, CORRECTION or REVERSAL, a mandatory reason, and
       password confirmation. The December close preview lists every manual journal of the year that touches
       revenue or expense, with its net effect on gross revenue and gross expense, for review before close.
     - **No heuristic refusal.** Reversals and corrections are never refused because of their effect on totals.
     - PO4 Q16 confirms these controls: no further restriction and no separate approval only because a journal
       involves revenue and expense; the December review lists them.
   - **One rule** decides whether a closing journal is required (findings R4-8, R5-5), and the draft, the December
     blocker and completion all use it. A journal is required **if and only if** some revenue or expense leaf has a
     non-zero balance for the year at 31 Dec, before closing.
     - A year with no movement, or with movement that nets to zero on every leaf, needs no journal. The draft returns
       "nothing to close" in that case.
     - PO4 Q15 confirms this zero-entry case; every other year-end validation stays mandatory.
2. **Post** (PO4 Q13): OPERATOR, SUPERVISOR or SA (the SA for the org named in the URL), after the usual manual
   journal review. Posting it needs password `YEAR_END_CLOSE` instead of `MANUAL_JOURNAL_POST`, and sets `report_class =
   YEAR_END_CLOSING`. A year may carry several closing journals (an original plus supplements after corrections), and
   **together** they must bring revenue and expense to zero (finding R3-7).
3. **Close December**, through the normal close with the December blocker above.
4. **Year-End Completion** (`POST …/year-end/{year}/complete`, the same three roles, password `YEAR_END_CLOSE`). It
   checks the FR-24-526 list:
   - January–November closed;
   - December closed;
   - TB balanced;
   - required postings done;
   - the closing journals posted, when the one rule above requires them;
   - revenue and expense balances zero;
   - the **net** Cumulative Fund movement of the year's whole closing chain (every `YEAR_END_CLOSING` JE effective in
     the year, including reversals and re-reversals) equal to the year's surplus or deficit (finding R4-9).

   It first locks the `year_end` row `for update`, then re-checks under the lock. On success it inserts a
   `year_end_completion` row with the totals, the closing JV ids and the December close event, sets `COMPLETED`, and
   writes `period_event YEAR_END_COMPLETE`. Any failed check → `YEAR_END_INCOMPLETE` with the list.
5. **Invalidation and recompletion** (findings R4-8, R4-9):
   - **Reopen.** Reopening any period of the year also takes the `year_end` row `for update`, before the period row
     (D-S3-35), so it cannot interleave with completion.
   - **Reversing a closing journal** is allowed only with effective date **31 Dec of its own year**. It therefore
     needs December open (reopened under a ticket), and takes the `year_end` row first. Year attribution is
     unambiguous.
   - **Effect of either** (finding R5-6). If the year is `COMPLETED`, it becomes `INVALIDATED`. A
     `year_end_invalidation` row references the **current** completion (the latest one not yet invalidated), and a
     `period_event YEAR_END_INVALIDATED` is written.
     - If the year is not `COMPLETED` (never completed, or already invalidated), no invalidation row is written. The
       reopen is audited by its own `period_event REOPEN`, and the reversal by its JV and `je_reversal` link.
   - **Then, in this order, while December is open:**
     1. make the corrections;
     2. draft and post the supplementary closing journal for what is left (steps 1–2);
     3. close December (step 3);
     4. complete again (step 4), which writes a new completion row (FR-24-538).

**Reports** exclude `report_class = YEAR_END_CLOSING` from the I&E basis. This includes reversals of closing
journals, which inherit the class (finding N11).

### 4.4 Manual journals

**States** (finding 51):

| Transition | Rule |
|---|---|
| → DRAFT | may be unbalanced; edits use optimistic locking |
| DRAFT → REVIEW (`submit`) | must be balanced, with active postable leaves |
| REVIEW → DRAFT (`return`) | the reviewing user sends it back for correction |
| REVIEW → POSTED (`post`) | OPERATOR or SUPERVISOR, password `MANUAL_JOURNAL_POST`. The post goes through §4.2 with transaction type `MANUAL_JOURNAL`, `allocateJv`, and `sourceEventKey = JV:<id>:POST`, so a double post is impossible. The JV number is allocated inside `post`, at step 8 (finding N7). |
| DRAFT or REVIEW → DECLINED (`decline {reason}`) | stores `declined_by` and `declined_at` |

There is no approver stage.

**Restrictions and party lines:**
- MONETARY subledgers cannot be used with purpose NORMAL (`MANUAL_JOURNAL_NOT_FOR_CASH`).
- **Party lines** (D-S3-40): when a line touches a CUSTOMER_*, SUPPLIER_*, EMPLOYEE_PAYABLE or AGENCY_ADVANCE
  subledger, the manual journal service calls that party kind's `PartyAdjustmentHandler`: `prepare(lines)` before
  `post`, and `apply(prepared)` after it, in the same transaction (§4.5 order; finding R5-7). The handler updates the operational records: settlement allocations, advance records, wallet
  balance, payable documents.
  - A missing handler → `ADJUSTMENT_HANDLER_MISSING`.
  - Handlers come with the receipts, supplier, PV, agency and employee slices.
  - **Supported purposes** (finding 52): each handler declares `supportedPurposes()` (a subset of ADJUSTMENT and
    CORRECTION) and the operational effects it applies. A party line in a journal of another purpose is refused.
  - **Non-cash:** party adjustment JEs carry `non_cash = true`. They are excluded from receipt, payment and
    cash-collection totals, and shown as adjustments on statements (PO1 RC-16).
- **Inventory lines** are allowed, with a recorded warning (FR-24-282).
- **Statement exclusion** (FR-14 §29; rev 18, for slice 11 D-S3-114): on a DRAFT or REVIEW journal with at least one
  CUSTOMER party line, only the SA may set `statement_excluded` with a mandatory reason, after a warning. It is an
  edit under the journal's optimistic locking, stored with user and time, and frozen once the journal is POSTED. It
  changes only how slice 11 marks the lines on statements, never the posting. The reversal journal of an excluded
  journal (§4.5) is excluded too.

### 4.5 Reversals

**Manual journal reversal** (`POST /manual-journals/{id}/reverse {reason, effectiveDate?}`, OPERATOR or SUPERVISOR,
password `MANUAL_JOURNAL_REVERSE`; FR-24-380..395, finding 54):
- Creates a new manual journal record with its own JV number (purpose REVERSAL, `reversal_of_jv_id`) and posts the
  mirrored lines.
- **Date:** today. Only the SA may choose an earlier date, which must be in an open period and **not before the
  original's effective date** (`REVERSAL_DATE_INVALID`).
- Inserts `je_reversal`; the PK makes it once only (`LEDGER_ALREADY_REVERSED`).
- Calls the party handlers' `reverse` for party lines.
- A reversal may itself be reversed, with its own identifiers.
- A reversal of a `YEAR_END_CLOSING` journal follows the year-end rule of §4.3 (effective 31 Dec of its year).

**System JEs** cannot be reversed here (`SYSTEM_JE_NOT_REVERSIBLE`).

**Operational reversal** (`POST /v1/orgs/{org}/reversals {originalDocType, originalDocNo, reason}`; OPERATOR,
SUPERVISOR or SYSTEM_ADMINISTRATOR; password `RECEIPT_REVERSAL` or `PAYMENT_VOUCHER_REVERSAL`; PO2 D1, finding 53):
1. Insert `operational_reversal_request`. The unique original id enforces once only.
2. Create the JV record (purpose REVERSAL, linked to the request).
3. Call the registered `OperationalReversalHandler` in the same transaction. It unwinds settlements, advances
   (PO2 D3 rule), supplier balances, cheques and monetary records, and posts through §4.2 with `allocateJv` and
   `sourceEventKey = REV:<requestId>`. The JV's own standard number and monthly reference are allocated inside `post`
   (finding 53).
4. Store the batch and JV numbers on both records, set the JV to POSTED, and insert `je_reversal` rows for every
   original JE it reversed.
5. **Statement handoff** (PO3 R12, FR-14-253..257). A receipt reversal is published with a link to the original
   receipt (L3-08 stores the link). The statements slice shows it as a separate transaction on the **next
   applicable** Monthly Statement; its **statement status** is Not Posted until that statement includes it (the JV
   itself is POSTED at once, step 4). The current balance and settlement status update at once. Issued
   statements and late-fee invoices are never changed, and issued late fees are not recalculated automatically. The
   separately authorised correction of the latest closed bill (FR-14-257) is unchanged.

**Order** (finding R4-7). Party adjustment handlers (§4.4) run in two steps:
1. `prepare(lines)` locks the operational rows they will change (settlements, advances, payables, wallet), **before**
   `post` (lock level 0). With lines of several party kinds, the handlers are prepared in the fixed order CUSTOMER →
   SUPPLIER → EMPLOYEE → AGENCY (rev 19, spec 22 D-S3-122), and applied in the same order.
2. `apply(prepared)` runs after `post` returns, in the same transaction, on the prepared rows only.

Handlers never post.

**PO2 C3, discount before payment** (finding R3-12). These are **two business transactions**, each with one `post`:
1. The payment-time discount JV (transaction type `GRN_PAYMENT_DISCOUNT`, `allocateJv`,
   `sourceEventKey = DISC:<grnSettlementId>`), linked to the GRN settlement history.
2. Later, the Payment Voucher for the remaining payable (`sourceEventKey = PV:<voucherId>`), which references the
   discount JV.

A retry of either returns its own batch, so the discount is never duplicated.

**Roles:** PO2 D1 names Operator and System Administrator. A SUPERVISOR acting inside an org has Operator rights
(slice 1 §4.3), so it may also start one.

**Release gate:** both handlers (receipts slice, PV slice) are **required for the 3.0 release**. Without them,
`REVERSAL_NOT_AVAILABLE` is returned in `test` only, and in other profiles the application refuses to start
(`INTEGRATION_MISSING`).

### 4.6 Opening balances

**Enabling:** the SA-only setting `opening_balance_entry_enabled` (slice 1).
- Manual entry reads it with `SettingsQuery.getFresh` **inside** the posting transaction, so a disable takes effect at
  once (finding N13).
- The import path (§5) runs only as SYSTEM_ADMINISTRATOR in the migration job, and is not subject to the Operator
  switch (FR-24-412 governs Operator entry).

**Posting path** (findings 9, N8): `OpeningBalanceService` posts through §4.2 with one of two transaction types,
chosen by the sign of the amount. Each has one explicit-account line (eligible: ASSETS, LIABILITIES or FUNDS leaf; not
the Inventory role's node; not `CUMULATIVE_FUND`) and the `CUMULATIVE_FUND` counterpart line.

| Type | Used when | Explicit line | Counterpart line |
|---|---|---|---|
| `OPENING_BALANCE_DR` | amount > 0 | DR | `CUMULATIVE_FUND` CR |
| `OPENING_BALANCE_CR` | amount < 0 | CR | `CUMULATIVE_FUND` DR |

Zero is refused. `sourceEventKey = OB:<org>:<node>:<party_id_key>:<item_ref>`. Manual journals are not used.

**What is imported and what is manual** (PO3 R6):
- **Imported** (migration, §5): verified Customer Receivables, Customer Advances, Instalments Receivable with their
  existing schedules, and Agency Wallet balances.
- **Manual:** Cash & Bank, Fixed Deposits, Supplier and Employee Payables, Loan Liabilities, other eligible Assets,
  Liabilities and Funds & Reserves; Opening Stock through the inventory slice.
- **Manual entry stays available for every eligible account**, including customer balances, for new organizations and
  for balances identified later.
- Subscription Wallet balances are migrated operationally (actual balances, including negatives, PO2 E2) and are
  **never** recognised in the org GL.

**Manual entry** (OPERATOR, password `OPENING_BALANCE_POST`):
- **Input:** account (and party), signed amount, `as_of` (historical date, default 2026-12-31), `effective_date`
  (2027-01-01 by default, or a later open-period date for balances identified later; `reason` is then mandatory).
- **Refused:** REVENUE and EXPENSES; the Inventory node (`OB_INVENTORY_VIA_OPENING_STOCK`); Cumulative Fund
  (`OB_CUMULATIVE_FUND_DERIVED`); a node with an effective transit class (`OB_TRANSIT_NOT_ALLOWED`; slice 4 O6).

**No duplicate recognition of the same balance, whatever the source** (findings 55; PO3 R6; analysis rows 3, P4-3):
1. Take `pg_advisory_xact_lock(org, party_id_key)` (all of the party's nodes), then `insert into
   opening_balance_account … on conflict do nothing` and `select … for update`. Import and manual submissions for the
   same party are therefore serialised.
2. **`item_ref`** identifies what the entry recognises:

| Account | `item_ref` | Rule |
|---|---|---|
| Monetary account (including each **Fixed Deposit**, which is its own monetary account, PO2 C5) | the constant `ORIGINAL` | exactly one original entry per monetary account (FR-24-446); corrections by adjustment journal (FR-24-447). A newly found, distinct deposit is opened as its own monetary account (cash & bank slice) and gets its own verified original entry |
| Party subledger | the underlying item's **source-independent key** `<item_type>:<legacy_record>:<line_id>`, built from the legacy records (below); for an item with no legacy record, `NEW:<reference>` with `reason` | one entry per item, across the party's nodes |
| Other eligible accounts (loan, other asset, liability, fund) | the instrument's own reference (loan agreement); `ORIGINAL` when there is none | one entry per instrument. A later-identified, genuinely unrecorded instrument gets its own reference and a mandatory `reason`. A change to a recognised one is a correction by adjustment journal (PO1 RC-15, FR-24-424..430) |

   **Item key derivation** (PO2 B2, PO3 R6; finding R15-2). L3-11 builds the key from the legacy record, never from a
   printed reference:
   - an **instalment** is keyed by its schedule line, `INSTALMENT:<schedule_id>:<line_no>`, whether it is still
     unbilled (Instalments Receivable) or already billed. A billed instalment amount on a bill is keyed through the
     legacy bill-line → schedule-line link, so the bill line and the schedule line share **one** key; a bill line
     whose link is missing is an anomaly and goes to review;
   - other bill or invoice amounts: `BILL_LINE:<bill_id>:<line_no>`; advances `ADVANCE:<record_id>`; wallets
     `WALLET:<agency_id>`.
   The billed/unbilled status comes from the same legacy line: a billed line is imported once into Customer
   Receivable, an unbilled line once into Instalments Receivable.
3. **Duplicate check** under the locks of step 1 (FR-24-452):
   - For a party subledger, `opening_item_identity` is checked on (`org`, `party`, `item_key`). The same instalment
     billed in Customer Receivable and unbilled in Instalments Receivable has **one** key, so it is recognised once
     (PO2 B2).
   - **Positive identity for manual party entries, in either order.** In an org with migrated data, a manual party
     entry is always saved as `PENDING_REVIEW` (`OB_REVIEW_REQUIRED`) and is not posted while the org's import is
     incomplete. Approval (SA) requires the entry to be **linked** to a legacy item key that the import has not
     recognised, or to be **declared** `NEW` with evidence and checked against the org's legacy extract (no legacy
     item of that party with the same type, amount and date). Approval re-runs steps 1–3 under the same locks, then
     posts and registers the opening item in one transaction. Since the import completes before any approval, an
     import can never follow an approved manual entry for the same item. In an org with no migrated data, manual
     party entries post directly with `NEW:` keys.
   - Otherwise, if an entry with the same (`org`, `node`, `party`, `item_ref`) exists:
   - same payload (amount, `as_of`, `effective_date`, source) → an **idempotent replay**. It returns the existing entry
     and JE, and calls neither `post` nor the opening item handler again;
   - different payload → `OB_DUPLICATE`.

   Otherwise the entry is inserted, posted and its opening item registered, all in this transaction.

**Import** (migration slice) uses the same service with `source = IMPORT`, for the imported categories above only.

**Opening items** (finding 56): for CUSTOMER_*, SUPPLIER_* and AGENCY_ADVANCE accounts, the service calls
`OpeningItemHandler.register(entry)` in the same transaction. The owning slice creates the operational open item, so
the amount can be settled or applied:
- the invoice slice for customer receivable and instalments receivable;
- the receipts slice for customer advance;
- the supplier slice for payables and advances;
- the agency slice for wallets.

Missing handler → `INTEGRATION_MISSING`, except in `test`.

**Corrections** use adjustment journals.

### 4.7 Reports in 3.0 (finding 58)

| Report | Content |
|---|---|
| Account statement | opening balance, lines by effective date with running balance, closing balance; party subledgers included; parents shown as aggregates of their children, never double-counted (FR-24-035..038) |
| GL listing | filter by any identifier, date, type, purpose, user |
| Trial Balance | opening, movement, closing, Dr/Cr; summary or detail; "not finalized" while open; consolidated by unit |
| **Basic Income & Expenditure** | revenue and expenses by category for a period; excludes YEAR_END_CLOSING; surplus or deficit |
| **Basic Statement of Financial Position** | assets, liabilities and funds by category as at a date, plus the year-to-date surplus or deficit not yet transferred |

Comparatives, Cash Flow, Changes in Funds and the full statement set are **3.1 Phase 1** (PO2 A3). PO3 R5 sets 17
essential reports as the 3.0 minimum. This slice owns Trial Balance, GL Account Statement (the account statement
above) and the **Month-End Readiness Report** (§4.3, L3-06); the other 14 are owned by the operational slices, mapped
by the release plan. PO4 Q5 adds the basic I&E and the basic SoFP to 3.0, beyond the 17.

**Export:** CSV now; Excel and PDF from the outputs slice.

### 4.8 Transaction type catalogue

**Source file:** **L3-01** creates `specs/sw3-transaction-types.csv`, with one row per type and its recipe lines and
`ae_refs`. It generates the `TransactionTypes` constants from it in the same card, so the contract exists before any
consumer (finding N10). L3-02 generates the seed SQL from the same csv. Every ANN-03 AE id is given a disposition (finding 57): INCLUDED, NON_POSTING, SUPERSEDED (by a PO
answer), or DEFERRED (with the release).

| Group | AE ids | Disposition |
|---|---|---|
| Billing | AE-001..009, AE-011 | INCLUDED: one type per charge head, plus late fees, service fees, connection fee and reconnection fee |
| Non-water service invoice | AE-010 | **DEFERRED to 3.1 Phase 2** (PO2 B4). Migrated non-water instalment schedules post through the instalment types below. |
| Goods issue | AE-012..017 | INCLUDED: two types, cost and revenue; free issue posts cost only |
| Instalments | AE-018..023 | INCLUDED: issue Dr INSTALMENTS_RECEIVABLE; due transfer to CUSTOMER_RECEIVABLE |
| Receipts | AE-024..030 | INCLUDED, plus Supplier Refund (PO2 C4) |
| Agency | AE-031..038 | INCLUDED, plus Agency Advance refund (PO2 E3); subscription NON_POSTING |
| Grants, unidentified | AE-039..046 | INCLUDED |
| Purchasing | AE-047..054 | INCLUDED, plus the GRN discount JV (PO2 C3) |
| Payments | AE-055..060 | INCLUDED; drafts NON_POSTING |
| Inventory | AE-061..074 | INCLUDED; customer goods return not in scope; MCN unused return = internal stock return (PO2 D2). **AE-074 purchase return:** the full flow stays DEFERRED (3.1 P2 alternative, 3.2 module; PO1 Q14). **3.0 exception by PO3 R4:** `SUPPLIER_RETURN` (Inventory Adjustment, OPERATOR, no ticket or SA approval): Dr Supplier Payable / Cr Inventory at original batch cost, **only** for a return the supplier accepts against an **outstanding** payable at original cost. Already-paid and cost-difference returns are refused (`SUPPLIER_RETURN_UNSUPPORTED`) until L3-12 adds the AE Master's recipes. The GRN is unchanged; no receipt or payment is created; supplier refunds stay on the PO2 C4 route. **Handoff:** the inventory slice records the return against the original GRN and batch, the quantity at that batch's cost, and the supplier slice reduces the linked outstanding payable by the same amount, all in one engine posting. |
| Cash & bank | AE-075..089 | INCLUDED; reconciliation NON_POSTING. `cash_flow_class`: FD interest Operating; FD principal Investing; internal transfers within cash equivalents (AE-075) excluded (PO3 R10) |
| Cheques | AE-090..094 | INCLUDED from the PO1 cheque table; **plus the PO2 C2 variant** (cleared cheque later dishonoured: Cr Bank, restore settlements and used advances, cancel the unused advance) |
| Cheque issue and reconciliation | AE-095..096 | INCLUDED (issue credits bank on issue date); reconciliation NON_POSTING |
| SR/WO records | (no AE id) | NON_POSTING: the SR and WO records themselves |
| SR/WO services | AE-097 | INCLUDED: chargeable maintenance service posts through the **service invoice** type |
| Disconnection | AE-100..102 | INCLUDED: final consumption, optional final fixed charge and previously unbilled consumption post through the **billing** types (AE-001..009 recipes) |
| SR/WO materials | AE-098 | INCLUDED: chargeable materials post through the **Goods Invoice** types (AE-012..017 recipes) |
| SR/WO materials | AE-099 | INCLUDED: non-chargeable consumption posts through the **MCN** inventory type (Dr expense, Cr Inventory) |
| Opening balances | AE-103..116 | INCLUDED (§4.6) |
| Journals | AE-117..123 | INCLUDED |
| Month-end, year-end | AE-124..127 | AE-124 (month-end) NON_POSTING; AE-125/126 (closing revenue and expense) INCLUDED (§4.3); AE-127 (carry forward) NON_POSTING, because balance-sheet balances simply continue and no JE is made |

L3-14 diffs this csv against the client's AE Master (6 Jan), and the PO decides every difference. It also adds the
AE Master's supplier-return recipes for already-paid and cost-difference cases (PO3 R4).

## 5. Migration rules

**Chart of accounts:** `code_mapping` maps v1 6-digit codes to 7-digit nodes; the developer prepares it and the PO
approves it. An unmapped code with a non-zero balance → `COA_CODE_UNMAPPED`.

**History:** v1 entries go to `legacy_entry` (D-S3-36).

**Opening balances:**
- **Imported** through §4.6, with their opening items: verified Customer Receivables, Customer Advances, Instalments
  Receivable with existing schedules, and Agency Wallet balances (PO3 R6). Everything else is entered manually by the
  org (§4.6). Subscription Wallets migrate operationally, outside the GL.
- Cumulative Fund is derived; unknown differences are reported, never absorbed (PO2 B1).
- **Staged reconciliation** (PO3 R6/R7, analysis row 13; dates fixed by PO2 B6):
  - the imports load after the 1 Jan extract;
  - each org enters its manual non-stock balances from 2 to 8 Jan, effective 1 Jan (PO4 Q1); the entry facility is
    available by 2 Jan; actual opening data is entered only in production, kept apart from test data, and survives a
    migration reload (slice 16 §4.2); 8 Jan is the target of the first exercise, not a bar on later authorised entries
    (§4.6 later-identified balances, with the duplicate controls);
  - the 10 Jan report compares the mapped v1 TB with the 3.0 opening TB per org, listing every manual entry with its
    evidence (responsible user, entry date, available source reference; PO4 Q1) and every difference for PO approval;
  - Opening Stock is entered once the item master is approved. Stock posting and verification are **scheduled from
    the actual approval date** (recorded in `sw3-actuals.csv`), and the planner checks that both fit before 10 Jan,
    or at least before 17 Jan. If they do not fit before 10 Jan (late approval, or an approval before the 10th that
    leaves too little time), inventory is a listed pending line with the v1 figure, and a supplementary stock
    reconciliation is issued before the 17 Jan sign-off. PO4 Q1 and Q2 approve this staged report and the window
    (O10 closed); the 10 and 17 Jan targets are unchanged;
  - active stock starts from the manual Opening Stock as at 1 Jan; legacy stock history is reporting-only, and legacy
    stock values are never recognised as opening inventory (PO4 Q2);
  - a missed or threatened date is reported to the PO at once.

## 6. Contract changes (task L3-01; finding 24: L3-01 is the only owner of ledger symbols)

**`ledger.api`:**
- **Posting:** `PostingApi`, `PostingBatch`, `JournalDraft`, `JournalLineDraft`, `FundsRequirement`, `AccountRole`,
  `TransactionTypes` (constants generated from the csv).
- **Queries:** `BalanceQuery`, `StatementQuery`, `TrialBalanceQuery`, `BasicStatementsQuery`, `CoaQuery`,
  `PeriodQuery`.
- **`StatementFeed`** (rev 18, for slice 11 §4.6): `read(orgId, receivableNodeId, advanceNodeId)` returns from one SQL
  statement the unmarked posted lines of the two nodes (JE id, line number, transaction type, effective date, source
  document reference, the journal's `statement_excluded`) and both nodes' balances; `mark(orgId, lines, billRef,
  POSTED|EXCLUDED)` inserts into the ledger-owned `je_line_statement_mark` (`org_id`, `je_id`, `line_no`, `bill_ref`,
  `kind`, `marked_at`; PK (`je_id`, `line_no`), insert-only). Only the billing module may call `mark` (ArchUnit).
- **Subledgers:** `SubledgerAccounts` (`openCustomerAccount`, `openEmployeePayable`, `openSupplier`, `openParty`).
- **Guards:** `PeriodGuard` (`lockOpen(orgId, date)`). The transit guard is internal to the engine.
- **SPIs:** `MonthEndBlocker` (with `provider()` and `requiredPostingsMissing(period)`), `OperationalReversalHandler`,
  `PartyAdjustmentHandler` (with `supportedPurposes()`, `prepare`, `apply`), `OpeningItemHandler`.
- **Output providers** (rev 20, spec 25 §0): this slice's reports and dashboard data are delivered as
  `platform.api.output` `ReportProvider` and `IndicatorProvider` implementations (financial, month-end and year-end
  indicators), plus a `DocumentDataProvider` for posted journals (Journal Voucher) and journal drafts read from its
  journal tables (FR-29 §62–§64; L3-07, L3-10).
- **Events** (with the `DomainEvent` envelope): `JournalBatchPosted`, `PeriodClosed`, `PeriodReopened`,
  `CoaNodeAdded`, `YearEndCompleted`, `YearEndInvalidated`.
- **Removed:** `AccountRef`, `AccountRegistryApi`, `AgentBookAccounts`, `Book`, `ChartNode`, `ChartOfAccountQuery`,
  `FixedAccount`, `PostedEntry`, `PostingCommand`, `PostingLine`, `PostingPair`, `ProfitAndLossQuery`,
  **`ReferenceSequenceApi`** and `ReferenceType` (numbering moved to slice 1), `ReverseCommand`, `ReverseResult`,
  `PeriodApi` (replaced by `PeriodQuery` and the period endpoints), and the v1 `AccountType` values.

**`ErrorCode`:**
- **Reuse** the existing codes, with their meaning re-stated (finding 62):

  | Code | Meaning |
  |---|---|
  | `LEDGER_PERIOD_CLOSED` | effective date in a closed period |
  | `LEDGER_ALREADY_REVERSED` | |
  | `LEDGER_UNBALANCED` | |
  | `LEDGER_IDEMPOTENCY_CONFLICT` | same source event key, different payload |
  | `LEDGER_INVALID_POSTING` | recipe or value violation |

- **Add:**
  - 400: `FUTURE_DATED`, `REVERSAL_DATE_INVALID`.
  - 409: `LEDGER_BINDING_MISSING`, `ACCOUNT_NOT_POSTABLE`, `ACCOUNT_IN_USE`, `ACCOUNT_HAS_POSTINGS`,
    `COA_CODE_POOL_EXHAUSTED`, `INSUFFICIENT_FUNDS`, `MONTH_END_BLOCKED`, `PERIOD_NOT_EARLIEST_OPEN`,
    `PERIOD_NOT_LATEST_CLOSED`, `SYSTEM_JE_NOT_REVERSIBLE`, `REVERSAL_NOT_AVAILABLE`, `MANUAL_JOURNAL_NOT_FOR_CASH`,
    `ADJUSTMENT_HANDLER_MISSING`, `OB_CUMULATIVE_FUND_DERIVED`, `OB_INVENTORY_VIA_OPENING_STOCK`, `OB_REVIEW_REQUIRED`, `OB_TRANSIT_NOT_ALLOWED`, `SUPPLIER_RETURN_UNSUPPORTED`,
    `OB_DUPLICATE`, `COA_CODE_UNMAPPED`, `YEAR_END_INCOMPLETE`, `ACCOUNT_RESERVED`, `TRANSIT_CLASS_CONFLICT`,
    `TRANSIT_CLASS_CHANGED` (retryable).
  - `INTEGRATION_MISSING` is shared with slice 2.

**Decisions superseded:** D-001 (one ledger posting contract, v1 shape), D-004 (v1 posting ownership matrix), D-025
(agent ledger), D-048 (cash-account opening balance), D-049 (`ReferenceType` codes), D-051 (cash account list), D-089
(cash transfer without lines). L3-01 records each one with a pointer to this file.

**Fakes:** `FakePostingApi` and the other ledger fakes are re-cut by L3-01, which replaces TF-2 (`fakes.csv`).

## 7. Task cards

| Id | Title | Est. (d) | Prerequisites |
|---|---|---|---|
| L3-01 | Contracts, `ErrorCode`, decisions, fakes, initial transaction-type csv + generated `TransactionTypes` (§6, §4.8) | 2.0 | PI3-01 |
| L3-02 | Schema rewrite, seed generated from the csv, provisional COA and pools; `validate-schema.sh` green | 3.0 | L3-01, LG-1, PI3-00R, PI-04 |
| L3-03 | COA admin, pools, initializer `LEDGER` (COA + periods + balance rows), rollout job, subledgers SPI (§4.1) | 3.0 | L3-02, PI3-05 |
| L3-04 | Role bindings, effective dating, history | 1.5 | L3-03 |
| L3-05 | Posting engine: idempotency, recipes, date rules, resolution, lock order, funds requirements (§4.2) | 4.5 | L3-04, PI3-07 |
| L3-06 | Periods, period and transit guards, month-end blockers, preview and Month-End Readiness Report, reopen, year-end, completion and history (§4.3) | 4.5 | L3-05, PI3-08, PI3-10 |
| L3-07 | Manual journals, party adjustment SPI, manual reversal, statement exclusion (§4.4, §4.5) | 3.0 | L3-05, PI3-08, OP15-01 |
| L3-08 | Operational reversal entry point, JV record, release gate (§4.5) | 1.0 | L3-07 |
| L3-09 | Opening balances: both sources, item identity across nodes, review path, opening item SPI (§4.6) | 3.0 | L3-05, PI3-09 |
| L3-10 | Statement, GL listing, TB, basic I&E and SoFP, consolidation (§4.7); `StatementFeed` (§6) | 3.5 | L3-05, PI3-04, OP15-01 |
| L3-11 | Migration: legacy, mapping, OB import (R6 list), staged reconciliation and evidence (§5) | 3.0 | L3-09, L3-10, PI3-11 |
| L3-12 | Bind the client COA Master (and hand its late-fee seed column to slice 11, D-S3-156) (rev 21: the AE part moves to L3-14, so the COA binding is not held to 6 Jan) | 1.0 | L3-04; client COA Master |
| L3-14 | Diff the AE Master against the csv; supplier-return recipes (§4.8) | 1.0 | L3-12; client AE Master |
| L3-13 | E2E, property tests, concurrency and performance | 2.5 | L3-06, L3-07, L3-09, L3-10 |

**Total: 36.5 ideal days** (rev 22: L3-12 split into L3-12 and L3-14, same total). Critical path L3-01 → 02 → 03 → 04 →
05 → 06/07 → 13: about 19 days.

**Release prerequisites outside this slice:**
- the receipts and PV slices' `OperationalReversalHandler`s;
- the `PartyAdjustmentHandler`s and `OpeningItemHandler`s of the receipts, invoice, supplier, agency and employee
  slices;
- the `MonthEndBlocker`s of billing, inventory and cash & bank;
- the `PeriodGuard` calls of the operational writers in §4.3.

## 8. Acceptance checks

1. **Concurrency:** 1,000 random balanced batches posted concurrently keep `account_balance` = Σ lines, with no
   deadlock. A batch retried with the same key returns the same JEs; with a different payload it conflicts.
2. **Funds checks:** two concurrent payments from one account, each passing alone, cannot both pass when together they
   overdraw it.
3. **Close vs posting:** with a posting and a close running concurrently, either the posting commits first and the
   close then includes it, or the close commits first and the posting is refused with `LEDGER_PERIOD_CLOSED`. No
   posting commits on a stale open-state check (finding N15). The same holds for the operational writers that use
   `PeriodGuard`.
4. **Dates:** future-dated postings are refused, and the caller's transaction rolls back.
5. **Month-end:**
   - the close lists all blockers, including transit items and a deposited but uncleared cheque;
   - it is allowed only for the earliest open period;
   - December closes only when every revenue and expense leaf is zero and the closing chain matches the surplus;
     this is tested with a closing journal, with no activity, and with activity netting to zero on every leaf;
   - an ordinary journal touching Cumulative Fund is refused, while opening stock may post to it;
   - a manual journal on revenue or expense needs purpose ADJUSTMENT, CORRECTION or REVERSAL, a reason and a
     password, and appears in the December close preview; reversing the year's only erroneous entry is allowed;
   - a deposit after a transit rebinding credits the dispatch's original transit node;
   - an org created, or a subledger opened, during or after a classifying binding has the class through derivation;
   - two first postings to the same unused leaf run concurrently without deadlock;
   - an org-scoped posting obtains every class lock it requests, under RLS;
   - reopen is allowed only for the latest closed period, with an active ticket;
   - two transit nodes with offsetting balances block the close;
   - a binding that makes a node transit, concurrent with a posting to it, is serialised.
6. **Manual journals:**
   - draft → review → return → draft → review → post works;
   - posting twice is impossible;
   - a decline stores the user and time;
   - a party line without a handler is refused.
7. **Manual reversal:**
   - one reversal only;
   - an SA backdate earlier than the original's effective date is refused;
   - a reversal of a reversal works.
8. **Operational reversal:** run for a receipt and for a payment voucher, each through its real handler.
   - The operational records are unwound.
   - The JV has its own JV number and monthly reference.
   - The `je_reversal` links exist.
   - A second request for the same document fails.
9. **Opening balances:**
   - posted against Cumulative Fund, for a debit balance and for a credit balance;
   - a second original entry for a monetary account is refused, and the same party item twice is refused;
   - the Operator cannot post once the switch is turned off, even within the cache window;
   - Inventory and Cumulative Fund targets refused;
   - an imported and a manual entry on the same account are both allowed when they are different items, and the same
     item is refused whichever source comes second, including two concurrent submissions;
   - the same instalment cannot be recognised in both Customer Receivable and Instalments Receivable;
   - a manual party entry in a migrated org goes to review and is not posted until approved, whichever arrives first:
     if the manual entry is submitted before the import, the import recognises the item and the approval is then
     refused for that key; a bill line and its schedule line with different printed references are recognised once;
   - opening items created for party accounts.
10. **Bindings:** a rebinding affects only postings effective on or after its date.
11. **Global rollout:** a node added later appears in every org with its global code, and never collides with org
    codes.
12. **Trial Balance:** balances for any org and date, and its closing equals the sum of the statements.
13. **Year-end:**
    - completion is refused before the December close;
    - a reopen concurrent with completion is serialised;
    - reversing the closing journal invalidates the year;
    - re-completion with a supplementary closing journal works;
    - I&E stays correct before, after the reversal and after re-completion;
    - every completion leaves its own history row;
    - a correction after completion follows reopen → correct → supplement → close → complete, with no step refused;
    - a posting racing a global child addition to its parent account is refused or commits before the addition;
    - an org created during a global addition receives the new node.
14. **Locking:**
    - a manual JV post, an operational reversal and a receipt posting running concurrently never deadlock;
    - a second `post` in one transaction is refused, even after a replay;
    - a transit deposit dated in the next period and a close running concurrently are serialised.
15. **New org:** the first posting in a freshly created org succeeds, because its periods and balance rows exist.
16. **Transit:** a correction journal on Cash in Transit concurrent with a close is serialised, and the close sees
    its effect.
17. **Cheque return dates (PO3 R9):** a cheque returned with a bank date in a closed period posts on the entry date in
    the current open period, with the bank date as `reference_date`; with an open period it posts on the bank date; a
    close racing the return is either seen or waits; nothing in the closed period changes. A batch with a February
    return falling back to April and a March draft locks the periods in ascending order; a replay of the same batch
    after a close returns the original JEs; a draft that supplies `effectiveDate` is refused.
18. **Supplier return (PO3 R4):** an Operator posts Dr Supplier Payable / Cr Inventory at original cost against an
    outstanding payable with no ticket; an already-paid or cost-difference return is refused with
    `SUPPLIER_RETURN_UNSUPPORTED`; no receipt or payment is created.
19. **Month-End Readiness Report:** returns the same figures as the close preview for any open period, and exports.
20. **Transition switch (PO3 R11):** a period closes normally with the switch on.

## 9. Open points

| # | Point | Default |
|---|---|---|
| O1 | Final COA (names, codes, categories, pools, cash-flow mapping) | provisional until 2 Jan |
| O2 | AE Master differences from the csv | PO decides each after 6 Jan |
| O3 | ~~Cash-flow class of FD interest~~ | **Closed** (PO3 R10): interest received Operating, by receipt or by authorised GL (FR-23-142); principal placements and withdrawals across the cash-equivalent boundary Investing; transfers within cash equivalents excluded (FR-25-101..103) |
| O4 | ~~Who may post year-end closing~~ | **Closed** (PO4 Q13): OPERATOR, SUPERVISOR or SA |
| O5 | ~~Basic I&E and SoFP in 3.0, beyond the 17 reports of PO3 R5~~ | **Closed** (PO4 Q5): in 3.0; comparatives, Cash Flow and Changes in Funds in 3.1 Phase 1 |
| O6 | ~~Adding subledgers under a ledger with historical direct postings (FR-24-039)~~ | **Closed** (PO4 Q14): refused, even at zero balance |
| O7 | ~~Transition-switch month-end blocker~~ | **Closed** (PO3 R11): not approved; §4.3 |
| O8 | ~~No closing journal when every revenue and expense leaf is already zero at 31 Dec~~ | **Closed** (PO4 Q15): allowed |
| O9 | ~~Restrict manual reclassifications between revenue and expense~~ | **Closed** (PO4 Q16): no further restriction |
| O10 | ~~Staged reconciliation and the 2–8 Jan window~~ | **Closed** (PO4 Q1, Q2): approved; facility by 2 Jan |
