# 24 — Softwater 3.0: SMS and Notification Management

Status: DRAFT rev 4 (2026-12-14), after review rounds 1–3 (S14-R1-1..4, S14-R2-1..2, S14-R3-1..2 accepted); rev 4
also the carry-over rule (spec 26). Slice 14 of the 3.0 spec rewrite. Depends on slices 1–13 (`11-…` to
`23-sw3-service-requests.md`).
Release target: 3.0 go-live **2027-01-31**.

## 0. Relation to existing specs

**Requirements:**
- Client: FR-28 (SMS & Notification Management), with the events of FR-06 (welcome), FR-12/FR-14 (bills), FR-15
  (receipts), FR-16 (agency), FR-10 (service requests).
- PO1: Q31 (keep the current SMS provider, also for OTP; EN, SI and TA templates managed by the System
  Administrator).
- PO2: Priority 03 (SMS templates).
- PO3: §1.2 (Priority 03 by **15 January 2027**), R5 (the minimum report set has no SMS report).

**Replaces** the notification part of `05-inventory-and-notifications.md` (NOT-1..NOT-6, held in
`sw3-held-baseline.csv`). Kept from it, adapted: the delivery engine (claim with `skip locked`, backoff, dead
messages; B4), consumer idempotency, masking of numbers and keys, the v1 golden texts GM-NOT-1..5 as the seeded English
texts of the bill, receipt and agent deposit messages until Priority 03. Dropped: v1 task notifications (3.0 bill tasks
and invoice batches report their own status in their slices), the password-reset email (D-S3-01: reset is by OTP SMS),
the per-channel v1 flags of `sms_settings` (replaced by the event register), the 90-day deletion of sent messages
(FR-28-286..289 keep history).

**Task disposition:** the held rows `NOT-*` are WITHDRAWN and replaced by NT14-01..12 (S14-R1-4):

| Held card (spec 05) | 3.0 card | Note |
|---|---|---|
| NOT-1 skeleton, SMS settings | NT14-01, NT14-02, NT14-03 | provider key stays in slice 1's adapter (PI3-13); `sms_settings` replaced by the register |
| NOT-2 task notifications | — | dropped: bill tasks and invoice batches show their own status (slices 5, 11) |
| NOT-3 delivery engine | NT14-04 | kept and adapted (§4.5) |
| NOT-4 templates, handlers, Dialog adapter | NT14-03, NT14-05..07, NT14-11 | adapter is PI3-13 |
| NOT-5 password-reset email | — | dropped: D-S3-01 (OTP SMS) |
| NOT-6 e2e and hardening | NT14-12 | |

**This slice owns:** the SMS event register and its availability; sender IDs; recipient resolution; message templates
in EN, SI and TA (other than OTP); automatic and manual sending; the delivery engine; failure handling and duplicate
prevention; SMS sending history; in-app notifications and their history; the Notification Bar; notification contact
messages; configuration history; usage figures.

**Does not own:**

| Item | Owner |
|---|---|
| OTP generation, verification, its templates and synchronous sending; the `SmsGateway` provider adapter; notification contacts (max 5) | slice 1 (D-S3-01, D-S3-11) |
| The business events, their eligibility and the data in each message | each publishing slice (FR-28-004, -311) |
| Pre-billing confirmations, matured cheque warning, Bill Task pending issues | slice 11 §4.2 |
| Supplier advance shown during settlement | slice 7 §4.3 |
| Month-end blockers and their screen | slice 3 §4.3 |
| Cash and bank warnings on its screens | slice 4 |
| Agency low balance warning in the Agent screens | slice 12 §4.3 |
| Dashboard presentation (FR-28-312) | outputs slice; this slice supplies the Notification Bar data |
| Meter Reading App warnings (FR-28-219..223) | slice 11 §4.4 and §4.5 (the app shows them) |

**Amendments to agreed slices** (additive, in the same commit, each marked in its spec):

| Slice | Change | Card |
|---|---|---|
| 1 (rev 19) | `SmsGateway.send` takes `clientRef` (S14-R1-3). `platform.api.attention`: `AttentionSource` and `AttentionItem` (§4.8); slice 1's own source for approval requests not yet processed and tickets that cannot close (FR-28-239, -245..248). The user welcome SMS consumer of `UserRegistered` moves to this slice; PI3-13 keeps the adapter and the OTP templates. `OtpSmsSent(userId, purpose, outcome)` (ASYNC, never the code) feeds the onboarding history. The `SmsGateway.send` result is the record of §4.5. | PI3-01, PI3-10, PI3-13 |
| 2 (rev 21) | `CustomerAccountRegistered` carries `registrationSource` (`INDIVIDUAL`, `BULK`, `MIGRATION`); §4.2 "after commit" names this slice's welcome events | C2-07 |
| 4 (rev 5) | New event `BankMovementCompleted(accountId, direction IN or OUT, amount, effectiveDate, sourceKind, sourceRef)`: published by an immediate FTV with a bank account on either side, a cash deposit, and a cheque clearance; **never** by a cheque deposit or a dispatch (FR-28-057..059) | CB4-04, CB4-05, CB4-06 |
| 6 (rev 8) | `AgencyTopUpRequestDeclined(requestId, agencyId, requestNo, reason)` event (S14-R2-2) | RC6-09 |
| 6 (rev 6) | `AttentionSource` for PENDING agency top-up requests | RC6-09 |
| 10 (rev 5) | `StockWarningRaised(itemId, warehouseId, kind LOW_STOCK, OUT_OF_STOCK or REORDER, usableQty)` published by the movement transaction that takes the usable quantity across the threshold (once per crossing); `AttentionSource` for current stock warnings and PENDING_APPROVAL requests | IV10-10, IV10-11 |
| 11 (rev 5) | `BillClosed(billId, statementVersionId, versionNo)` payload (S14-R1-1) |  MB11-08 |
| 11 (rev 4) | `AttentionSource` for billing: zones with Open Bills, zones without a COMPLETED task for the previous Billing Month, open statement discrepancies, billing month-end blockers (FR-28-195..198) | MB11-13 |
| 12 (rev 4) | `AttentionSource` for PENDING subscription requests (SA) and the low balance condition (the Agent) | AG12-09 |
| 13 (rev 3) | `AttentionSource` for overdue SRs; the settings `sr.sms.registration` and `sr.sms.closure` are withdrawn: availability is the event register's (§4.1) | SR13-10 |

## 1. Decisions

| ID | Decision | Source |
|---|---|---|
| D-S3-129 | **An SMS is a record of a committed business event.** It is created only by an ASYNC consumer of the publisher's outbox event (or a manual send), so a rolled-back transaction never sends (FR-28-011..013). Sending never changes a business record. | FR-28-003..014, -265..269 |
| D-S3-130 | **Rendered once, kept forever.** The text is rendered when the message row is created, from the owner's query data at that moment, and never re-rendered; history keeps the recipient number, sender, text and status as sent; nothing is deleted in 3.0. | FR-28-045, -107, -286..289 |
| D-S3-131 | **One automatic message per (event, source record, version, recipient)**, enforced by a unique key; manual sends are separate rows with their own idempotency key and method MANUAL. | FR-28-147, -282..285 |
| D-S3-132 | **The event register decides availability.** Global rows with an SA-editable `enabled`; mandatory events (user welcome) cannot be disabled; an `approval_required` event cannot be enabled until the PO decision is recorded; OTP is outside the register (slice 1). Disabling an event changes no business behaviour. | FR-28-025..030, -267 |
| D-S3-133 | **Recipients come from registered records only:** the customer account's primary mobile (slice 2), the user's mobile (slice 1, Agents included), the org's notification contacts for the event's topic (slice 1). No fallback number; an unusable number gives a SKIPPED row with the reason. | FR-28-036..047, -051..054 |
| D-S3-134 | **Conditions are live, notifications are history.** The Notification Bar shows conditions computed by their owners (`AttentionSource`); viewing never resolves them. In-app notifications are stored history rows with per-user read marks. | FR-28-185..198, -291..294 |
| D-S3-135 | **Sender IDs:** "Softwater" (setting `sms_sender_mask`, slice 1) for user and customer welcome; every other event uses the org's sender (`sms.org_sender_mask`, falling back to "Softwater" until the org's mask is registered with the provider). | FR-28-031..035 |
| D-S3-136 | **Customer language** is the org's `default_sms_language` (slice 1 `org`, EN, SI or TA; default EN) until a customer preference is specified; users and Agents use their own `sms_language` (slice 1). A missing template in that language falls back to EN. | PO1 Q31, FR-28 §60.3 |

## 2. Scope

| Area | In 3.0 | Not in 3.0 |
|---|---|---|
| SMS events | the register of §4.1, enable/disable, templates EN/SI/TA, sender IDs | per-org availability (O2), SMS credit, packages, charging (FR-28 §60.9) |
| Sending | automatic, manual for bills, receipts and APCs, retry with backoff, dead messages and their manual retry | delivery reports unless the provider gives them (O4); marketing or bulk broadcasts |
| In-app | notifications per role, org, agency or user; read marks; Notification Bar | push to mobile apps (3.1 Phase 2) |
| History | SMS history, notification history, configuration history, usage figures | the FR-28-295 reports beyond the history lists (PO3 R5; 3.1) |

## 3. Data model (schema `notifications`)

Replaces `schema/notifications/V1..V2` with `V1__notifications_baseline.sql` and `V2__notifications_rls.sql` (the
precondition of spec 11 §0 applies). Standard tenant RLS unless stated.

| Table | Columns and rules |
|---|---|
| `sms_event` | **Global reference.** `code` PK, `module`, `trigger_event`, `recipient_kind` (`CUSTOMER`, `USER`, `AGENT`, `ORG_CONTACTS`), `contact_topic`, `sender_kind` (`SOFTWATER`, `ORG`), `enabled`, `mandatory`, `manual_allowed`, `approval_required` (an event that may not be enabled until the PO decision is recorded in `approval_ref`; S14-R3-1), `approval_ref`, `description`. Seeded with §4.1. |
| `sms_template` | **Global reference.** `event_code`, `variant` (e.g. `NORMAL`, `RED`, `PROVISIONAL`), `language` (`EN`, `SI`, `TA`), `body`, `version`, `active`. One active row per (event, variant, language). Placeholders from the event's whitelist only. |
| `sms_message` | `id`, `org_id` (platform sentinel for platform events), `event_code`, `variant`, `method` (`AUTO`, `MANUAL`), `source_type`, `source_id`, `source_version` (not null; 0 for a source without versions, S14-R3-2), `source_ref` (the document number), `recipient_kind`, `recipient_id`, `mobile` (as sent), `sender`, `language`, `text`, `segments`, `status` (`QUEUED`, `SENDING`, `SENT`, `FAILED`, `DEAD`, `UNKNOWN`, `SKIPPED`), `skip_reason`, `attempts`, `next_attempt_at`, `last_error` (masked), `provider_message_id`, `delivered_at` (O4), `send_started_at`, `requested_by` (MANUAL), `idempotency_key` (MANUAL), `created_at`, `sent_at`. Unique (`event_code`, `source_type`, `source_id`, `source_version`, `recipient_kind`, `recipient_id`) where `method = AUTO`; unique (`org_id`, `idempotency_key`) where MANUAL. Append-only apart from the delivery columns. |
| `onboarding_sms` | Platform table (no tenant): `user_id`, `purpose` (`SIGN_UP`, `PASSWORD_RESET`), `outcome`, `at`, from `OtpSmsSent`; never a code or a text. |
| `notification` | `id`, `org_id` (null = platform), `audience_roles` (set), `agency_id` (agency-restricted rows), `user_id` (one user), `kind`, `title`, `body`, `record_type`, `record_id`, `source_event_id`, `created_at`. Unique (`kind`, `source_event_id`). RLS: tenant rows by org; rows with `agency_id` in the agency-restricted family (slice 1 rev 18). |
| `notification_read` | `notification_id`, `user_id`, `read_at`. PK both. |
| `processed_event` | Consumer idempotency, as in v1 (`consumer`, `event_id`); listed in `schema/rls-exceptions.txt`. |
| `notification_config_change` | Append-only: `object` (`EVENT`, `TEMPLATE`, `SETTING`), `key`, `before jsonb`, `after jsonb`, `by`, `at` (FR-28-305..307). Contact changes stay in slice 1's history. |

## 4. Behaviour

### 4.1 Event register (FR-28 §5, §10–§30)

Seeded rows (codes are this slice's; "topic" is a slice 1 contact topic):

| Code | Trigger (publisher) | Recipient | Sender | Default | Manual |
|---|---|---|---|---|---|
| `USER_WELCOME` | `UserRegistered` (slice 1) | the user | SOFTWATER | on, mandatory | no |
| `CUSTOMER_WELCOME` | `CustomerAccountRegistered`, source INDIVIDUAL (slice 2) | customer | SOFTWATER | on | no |
| `CUSTOMER_WELCOME_BULK` | the same, source BULK | customer | SOFTWATER | **off** (FR-28-086..088) | no |
| `BILL_CLOSED` | `BillClosed` (slice 11) of statement version 1 only, variant NORMAL or RED from the bill | customer | ORG | on | yes |
| `BILL_CORRECTED` | `BillClosed` of a statement version n > 1, the only automatic path for a correction | customer | ORG | off, `approval_required` until the PO decision (FR-28 §17, §60.6; O3) | yes (latest version) |
| `RECEIPT_ISSUED` | `ReceiptIssued` (slice 6), confirmed customer receipts (water and non-water) | customer | ORG | on | yes |
| `RECEIPT_PROVISIONAL` | `ReceiptIssued`, provisional cheque receipts; text says "received, subject to realisation", never "settled" | customer | ORG | off (FR-28 §60.5) | no |
| `RECEIPT_CONFIRMED` | `ReceiptConfirmed` (slice 6), the original receipt number | customer | ORG | off (FR-28 §60.5) | no |
| `AGENCY_PAYMENT` | `AgencyPaymentConfirmed` (slice 12): credited amount, service charge and subscription fee shown apart | customer | ORG | on | yes |
| `AGENCY_TOPUP_REQUESTED` | `AgencyTopUpRequested` (slice 6), "pending", never "approved" | the org's active OPERATOR and SUPERVISOR users (the roles that verify and decide requests, slice 6 §4.6), and in addition the org contacts of topic AGENCY_TOP_UP (S14-R2-1) | ORG | on | no |
| `AGENCY_TOPUP_CONFIRMED` | `AgencyWalletToppedUp` (slice 12), direct or by request; credited amount and receipt number | the Agent; and org contacts, topic AGENCY_TOP_UP | ORG | on | no |
| `SR_REGISTERED` | `ServiceRequestRegistered` (slice 13), SRs with an account only | customer | ORG | off until Priority 03 (O3) | no |
| `SR_CLOSED` | `ServiceRequestClosed` (slice 13), SRs with an account only | customer | ORG | off until Priority 03 (O3) | no |
| `ORG_LOW_STOCK` | `StockWarningRaised` (slice 10) | org contacts, topic LOW_STOCK | ORG | on | no |
| `ORG_BANK_MOVEMENT` | `BankMovementCompleted` (slice 4) | org contacts, topic BANK_MOVEMENT | ORG | on | no |
| `ORG_BILLING_DONE` | `BillTaskCompleted` (slice 11), the task, not each bill (FR-28-060) | org contacts, topic BILL_GENERATION_DONE | ORG | on | no |

- SA edits `enabled` (not for mandatory rows), templates and sender settings; each change → `notification_config_change`
  (FR-28-305..308). OPERATOR and SUPERVISOR read; nobody else.
- Subscription events and support ticket events send no SMS: they are in-app only (§4.7; FR-28-152..155, -179..183).
- No SMS for SR resolutions, inventory or billing warnings, supplier advances or approvals (FR-28-176..178, §59).

### 4.2 Templates (FR-28 §46)

Each event has a placeholder whitelist (for example `BILL_CLOSED`: account number, name, Billing Month, previous
balance, payments, charges, statement balance, due date, overdue; `RECEIPT_ISSUED`: receipt number, date, amount,
account number, balance after). A template with an unknown placeholder is refused (`TEMPLATE_INVALID`). EN texts are
seeded from the v1 golden texts GM-NOT-1..5 where an event exists in v1 and from plain texts otherwise; SI and TA start
as copies marked `active = false` until Priority 03 (NT14-11). Segments are counted per GSM-7 or UCS-2 (SI and TA) for
usage.

### 4.3 Automatic sending (FR-28 §47, §50; D-S3-129..131, -133)

For each trigger event, an ASYNC consumer in this module, after its `processed_event` check:
1. Reads the event's row; disabled → nothing (no row). An event with `source = CARRY_OVER` or `carryOver = true`
   (spec 26 §4.6) → nothing, no SMS and no in-app row.
2. Resolves the recipients (D-S3-133), as they stand when the consumer runs: customer → slice 2
   `CustomerAccountQuery.profile` primary mobile (`recipient_id` = account id); user and Agent → slice 1 user
   (`recipient_id` = user id); users by role → one message per ACTIVE user of the org with that role (`recipient_id`
   = user id); org contacts → **one message per contact** registered for the event's topic
   (`recipient_id` = contact id; S14-R1-2). A later contact or mobile change never alters rows already created. No
   usable number → a `SKIPPED` row (`NO_VALID_MOBILE`) for that recipient (FR-28-040, -280); no contacts for the
   topic → nothing.
3. Reads the message data from the owner's query by the event's ids; for a bill, exactly the statement version the
   event names (`BillClosed.statementVersionId`, `source_version = versionNo`; S14-R1-1). It sends that version unless
   a later version of the bill already exists when the consumer runs (FR-28-108: never a superseded amount as the
   latest) → `SKIPPED` `SOURCE_CHANGED`; a receipt reversed before the consumer runs is skipped the same way
   (FR-28-126). Other sources: slice 6 receipt profile, slice 12 APC, slice 13 SR, slice 4 movement, slice 10 item.
4. Renders the template and inserts one `sms_message` (`QUEUED`) per recipient under the AUTO unique key; a duplicate
   key means it was already created and nothing happens (FR-28-283).

Reprints, downloads and views publish no event and so never send (FR-28-269, -284).

### 4.4 Manual sending (FR-28 §16, §19, §48)

`POST /v1/orgs/{org}/sms/manual {eventCode, sourceId, idempotencyKey}` (OPERATOR, SUPERVISOR in scope; SA): only for
events with `manual_allowed`; the source must be eligible now: a CLOSED bill (its latest statement version,
FR-28-105), an issued, confirmed, not reversed receipt, a completed APC. Same recipient rules and rendering; `method =
MANUAL`, `requested_by`; nothing in the source changes (FR-28-103, -118). A disabled event still allows a manual send.

### 4.5 Delivery engine (FR-28 §49; v1 B4 kept)

- `SmsDispatcher` (every 2 s, single-flight per node) claims `QUEUED` and due `FAILED` rows: `select … where status in
  ('QUEUED','FAILED') and next_attempt_at <= now() order by next_attempt_at limit 100 for update skip locked`, across
  tenants under `runAsPlatform`, each row then under `runAs(orgId)`.
- **No blind resend** (S14-R1-3): before calling the provider it commits `SENDING` and `send_started_at` in its own
  short transaction. It then calls slice 1 `SmsGateway.send(clientRef = message id, sender, mobile, text, unicode)` →
  `SmsSendResult(status ACCEPTED, RETRYABLE_FAILURE or PERMANENT_FAILURE, providerMessageId, errorCode)` (the adapter
  passes `clientRef` to the provider where it supports one) and records the outcome in another short transaction:
  ACCEPTED → `SENT`; RETRYABLE → `FAILED` with backoff `min(30 min, 30 s × 2^(attempts−1)) ± 20 %`; PERMANENT or 6
  attempts → `DEAD`. A provider 429 stops the batch and honours `Retry-After`. RETRYABLE is returned only when the
  adapter knows the provider did not accept the message (connection refused, HTTP 5xx before acceptance); a timeout
  after the request was sent is ambiguous and is reported as PERMANENT with `errorCode = AMBIGUOUS` → `UNKNOWN`.
- A row left in `SENDING` for more than 5 minutes (a crash between the call and the outcome) becomes `UNKNOWN`, never
  `QUEUED`. `UNKNOWN` rows are never resent automatically; they are listed for the SA, who may retry one explicitly
  (accepting a possible duplicate) or close it as sent.
- `SENT` means accepted by the provider; `delivered_at` only if the provider reports delivery (O4; FR-28-277).
- `last_error` never holds keys or more than the last 3 digits of a number. Lists show the number masked except to SA.
- `POST …/sms/{id}/retry` (SA, OPERATOR in scope) puts a `DEAD` message back to `QUEUED` once more; `UNKNOWN` only
  by the SA; never for `SENT`.
- A failure never touches the business record (FR-28-278..280). Metrics: sent, failed, dead, lag (alert: lag > 120 s
  for 5 min, dead > 0).

### 4.6 History and usage (FR-28 §51, §54)

`GET …/sms` filters by event, method, status, date, recipient, source reference, sender (FR-28-296); `GET
/v1/platform/sms` for SA across orgs and the onboarding history (`onboarding_sms`, no codes, FR-28-290). Usage: counts
and segments by org, event and status, success and failure apart (FR-28-298/299). Agents see none of it.

### 4.7 In-app notifications (FR-28 §24–§26, §32, §34, §37, §41, §52)

Consumers create `notification` rows (unique per kind and event):

| Kind | Trigger | Audience |
|---|---|---|
| `TOPUP_REQUESTED` | `AgencyTopUpRequested` | OPERATOR and SUPERVISOR of the org |
| `TOPUP_CONFIRMED`, `TOPUP_DECLINED` | `AgencyWalletToppedUp`; `AgencyTopUpRequestDeclined` (slice 6 rev 8, S14-R2-2), with the decline reason | the Agent (agency row) |
| `SUBSCRIPTION_REQUESTED` | `SubscriptionRequestSubmitted` | SA (platform row) |
| `SUBSCRIPTION_APPROVED` | `SubscriptionPaymentApproved` | the Agent (agency-restricted row) |
| `BILL_TASK_COMPLETED` | `BillTaskCompleted` | OPERATOR and SUPERVISOR of the org |
| `STATEMENT_DISCREPANCY` | `StatementDiscrepancy` | SA and the org's OPERATOR (FR-28-213..218) |
| `TICKET_STATUS` | `SupportTicketStatusChanged` | the ticket's requester and the SA |

`GET /v1/notifications` lists the rows whose audience matches the principal (role, org or admin scope, agency, user)
with read marks; `POST …/{id}/read` marks one. The link opens the record through its own endpoint and permissions
(FR-28-188, -304). Rows are never deleted; a row describes the event, not the current state (FR-28-293).

### 4.8 Notification Bar (FR-28 §33; D-S3-134)

`platform.api.attention.AttentionSource.items(principal)` → `AttentionItem(kind, count, severity, title, link)`. Every
source filters by the principal's scope itself. `GET /v1/notification-bar` returns the unread in-app count and the
items of every source, each source with a 2 s budget (a slow source is shown as unavailable, never blocking the bar).

| Source (owner) | Items |
|---|---|
| slice 1 | approval requests PENDING or APPROVED_NOT_PROCESSED (SA); tickets blocked from closing, with the requests (FR-28-239, -245..248) |
| slice 6 | PENDING agency top-up requests (OPERATOR, SUPERVISOR; FR-28-136, -192) |
| slice 10 | low, out-of-stock, reorder, near-expiry and expired items; PENDING_APPROVAL requests (SA) (FR-28-224..230) |
| slice 11 | zones with Open Bills; zones without a COMPLETED task for the previous Billing Month; open discrepancies; billing month-end blockers (FR-28-195..198) |
| slice 12 | PENDING subscription requests (SA); low balance (the Agent; FR-28-156..163) |
| slice 13 | overdue SRs (FR-28-240..244) |

An item disappears only when its owner's condition is resolved (FR-28-193, -197).

## 5. Migration rules (handoff to the migration slice)

- v1 SMS history (`delivery` rows) is not migrated; v1 settings flags are not mapped (the register starts from §4.1
  defaults; O2).
- At go-live the user welcome SMS goes out through `USER_WELCOME` (slice 1 §5); migrated customer accounts carry
  source MIGRATION and get no welcome SMS.

## 6. Contracts (task NT14-01)

**`notifications.api`** (module `notifications`):
- **Queries:** `SmsHistoryQuery`, `NotificationQuery`, `NotificationBarQuery`.
- **Consumes:** `UserRegistered`, `OtpSmsSent`, `SupportTicketStatusChanged` (slice 1); `CustomerAccountRegistered`
  (slice 2); `BankMovementCompleted` (slice 4); `ReceiptIssued`, `ReceiptConfirmed`, `AgencyTopUpRequested`,
  `AgencyTopUpRequestDeclined` (slice 6); `StockWarningRaised` (slice 10); `BillTaskCompleted`, `BillClosed`,
  `StatementDiscrepancy` (slice 11); `AgencyPaymentConfirmed`, `AgencyWalletToppedUp`, `SubscriptionRequestSubmitted`,
  `SubscriptionPaymentApproved` (slice 12); `ServiceRequestRegistered`, `ServiceRequestClosed` (slice 13).
- **Calls:** slice 1 `SmsGateway`, `SettingsQuery`, user and contact queries; the owners' queries of §4.3.
- **Settings:** `sms.org_sender_mask` (ORG, SA, null). The customer language is slice 1's `org.default_sms_language`.
- **`ErrorCode`:** 404 `SMS_SOURCE_NOT_FOUND`; 409 `SMS_SOURCE_NOT_ELIGIBLE`, `SMS_EVENT_MANDATORY`,
  `SMS_EVENT_NOT_APPROVED` (enabling an `approval_required` event without `approval_ref`), `SMS_NOT_RETRYABLE`; 422
  `TEMPLATE_INVALID`.
- **Removed:** the v1 contracts of spec 05 part B (task notification endpoints, `sms_settings`, email ports).

## 7. Task cards

| Card | Scope | Days | Prerequisites |
|---|---|---|---|
| NT14-01 | Contracts, `AttentionSource` (with PI3-01), `ErrorCode`, settings, fakes (§6) | 1.0 | PI3-01 |
| NT14-02 | Schema baseline, seeds, RLS; `validate-schema.sh` green (§3) | 1.5 | NT14-01, PI3-04 |
| NT14-03 | Event register, templates, placeholder check, configuration history (§4.1, §4.2) | 2.0 | NT14-02, PI3-09 |
| NT14-04 | Delivery engine and dispatcher on `SmsGateway`, retry, masking, metrics (§4.5) | 2.5 | NT14-02, PI3-13 |
| NT14-05 | Recipient resolution and the consumer framework; user and customer welcome (§4.3) | 2.0 | NT14-03, NT14-04, C2-07 |
| NT14-06 | Bill, receipt, APC and top-up messages; manual sending (§4.3, §4.4) | 2.5 | NT14-05, MB11-08, RC6-09, AG12-06 |
| NT14-07 | SR, low stock, bank movement and billing-done messages (§4.1) | 1.5 | NT14-05, SR13-09, IV10-10, CB4-06, MB11-08 |
| NT14-08 | In-app notifications and read marks (§4.7) | 1.5 | NT14-02, AG12-08 |
| NT14-09 | Notification Bar and the attention sources in the owners' modules (§4.8) | 2.5 | NT14-01, PI3-10, RC6-09, IV10-11, MB11-13, AG12-09, SR13-10 |
| NT14-10 | History, onboarding history, usage (§4.6) | 1.5 | NT14-06 |
| NT14-11 | Priority 03 templates EN/SI/TA reconciled into the seeds (with PI3-15) | 0.5 | NT14-03; client input Priority 03 (by 15 Jan) |
| NT14-12 | E2E and hardening (§8) | 1.5 | NT14-07, NT14-09, NT14-10 |

**Total: 20.5 ideal days.**

## 8. Acceptance

1. **Committed only:** a receipt rolled back sends nothing; a committed one sends one message with its number.
2. **No duplicate:** the same event delivered twice gives one row; a reprint sends nothing; a manual send is a second,
   MANUAL row.
3. **Provisional:** a provisional cheque receipt never sends `RECEIPT_ISSUED`; with `RECEIPT_PROVISIONAL` on, its
   text has no settlement wording.
4. **Bill:** only `BillClosed` sends; an Open Bill sends nothing; a corrected bill keeps the old message unchanged and
   a manual send uses the latest version.
5. **Disabled event:** off → no row and no change to the business flow; `USER_WELCOME` cannot be disabled.
6. **No number:** a customer without a valid primary mobile → one SKIPPED row; the registration succeeds.
7. **Retries:** a provider failure retries with backoff, ends DEAD after 6, and a manual retry sends once.
8. **Bank:** a cheque deposit sends nothing; its clearance sends `ORG_BANK_MOVEMENT` to the BANK_MOVEMENT contacts.
9. **Bar:** viewing an item keeps it until the owner resolves the condition; an Agent never sees another agency's
   rows; subscription rows reach only the SA and that Agent.
10. **History:** a later mobile change leaves the history number unchanged; OTP codes appear nowhere.

## 9. Open points (each has a default and does not block a card)

| # | Point | Default |
|---|---|---|
| O1 | Customer language preference (FR-28 §60.3) | the org's `default_sms_language` (D-S3-136) |
| O2 | Per-org event availability (FR-28 §60.2) | global availability only |
| O3 | SR, bill-correction and cheque-related SMS (FR-28 §60.5, §60.6) | off until Priority 03 and PO decision |
| O4 | Delivery reports from the provider (FR-28-277) | `SENT` = accepted; `delivered_at` stays null |
| O5 | Org sender IDs registration with the provider (FR-28 §60.1) | "Softwater" until registered |
| O6 | FR-28-295 reports | history lists in 3.0; reports in 3.1 (PO3 R5) |
