---
id: NOT-4
summary: SMS templates, SMS event handlers with recipient rule and the Dialog eSMS adapter
epic: SW-6
module: notifications
tier: 2
sprint: S14
due: 2027-02-15
estimate_days: 3.5
depends_on: [NOT-3, TF-1]
blocks: [NOT-6]
labels: [v2-rewrite, notifications]
spec: specs/05-inventory-and-notifications.md
spec_sections: ["B3", "B4", "B5 DialogEsmsSender", "B7 N5-N6", "NOT-4"]
contracts: [com.softwater.billing.api.event.MeterReadingBilled, com.softwater.billing.api.event.ReceiptPosted, com.softwater.billing.api.event.ReceiptChannel, com.softwater.billing.api.event.AgentDepositPosted, com.softwater.billing.api.event.BillRunCompleted, com.softwater.inventory.api.event.ComplaintCreated, com.softwater.inventory.api.event.ComplaintWorkOrderCreated, com.softwater.inventory.api.event.ComplaintResolved, com.softwater.inventory.api.event.ComplaintClosed, com.softwater.inventory.api.event.ComplaintType, com.softwater.platform.api.crypto.SecretCipher, com.softwater.platform.api.tenant.TenantContext]
schema_files: [schema/notifications/V1__notifications_schema.sql]
subtasks:
  - { id: NOT-4.1, summary: "SmsTemplates with GM-NOT-1..5 fixtures and SmsTemplatesTest", estimate_days: 1 }
  - { id: NOT-4.2, summary: "SmsEventHandlers EV-2..EV-4 with gates, RecipientSelector, SmsHandlersIT", estimate_days: 1 }
  - { id: NOT-4.3, summary: "DialogEsmsSender with redaction and DialogEsmsSenderIT (WireMock)", estimate_days: 1 }
  - { id: NOT-4.4, summary: "EV-6 disabled handler, EV-7 record-only handler, A_NOT_03 test", estimate_days: 0.5 }
---

## Goal

Committed billing events become SMS deliveries with texts byte-equal to v1: meter reading bill, receipt payment and agent deposit, gated by the org's `sms_settings`, with the v1 recipient rule. The Dialog eSMS adapter sends them with the v1 query contract and never leaks the API key. Complaint events are consumed but send nothing (A-NOT-03).

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 6 (ASYNC delivery)
- `specs/00-DECISIONS.md` D-006, D-010 (events from producers' `api.event` packages)
- `specs/05-inventory-and-notifications.md` s0.2 (`softwater.notifications.sms.complaint.enabled`, `softwater.notifications.sms.dialog.base-url`); B1; B3 (intro, rows EV-2, EV-3, EV-4, EV-6, EV-7, "SMS templates" with GM-NOT-1..5, recipient selection paragraph); B4 first bullet (creation, unique key); B5 `DialogEsmsSender` bullet; B7 N5, N6; C1 UT-NOT-TPL-01..06, UT-NOT-RECIP-01..03; C2 IT-NOT-SMS-01..06, IT-NOT-DIALOG-01..05; C6 PERF-NOT-02; Deviations D-NOT-01, D-NOT-02, D-NOT-06; Assumptions A-INV-10, A-NOT-01, A-NOT-03, A-NOT-04; card NOT-4
- `specs/06-contracts.md` s4.8 (receipts and SMS), s5 (event catalogue)
- `schema/notifications/V1__notifications_schema.sql` (`delivery`, `processed_event`, `sms_settings`)
- `contracts/src/main/java/com/softwater/billing/api/event/MeterReadingBilled.java`, `ReceiptPosted.java`, `ReceiptChannel.java`, `AgentDepositPosted.java`, `BillRunCompleted.java`
- `contracts/src/main/java/com/softwater/inventory/api/event/ComplaintCreated.java`, `contracts/src/main/java/com/softwater/platform/api/crypto/SecretCipher.java`
- `$V1_REPO/src/org-service/src/sms-sender/sms-sender.service.ts` (lines 60-69, 114-127, 178-185, 216-220)

## Preconditions

- NOT-3 DONE: ports `SmsSender`, `SendResult` and `DeliveryIT` green (`./gradlew integrationTest --tests '*DeliveryIT'` exits 0).
- TF-1 DONE: `FakeSecretCipher` exists. Only event records are used; billing and inventory implementations are not needed.

## Files to create or modify

Paths: `N/` = `app/src/main/java/com/softwater/notifications/`, `IT/` = `app/src/integrationTest/java/com/softwater/`, `UT/` = `app/src/test/java/com/softwater/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `N/internal/sms/{SmsTemplates,SmsEventHandlers,RecipientSelector,DialogEsmsSender}.java` | create | templates, handlers, adapter |
| `app/src/test/resources/notifications/sms/GM-NOT-{1..5}.txt` | create | golden strings of B3 |
| `UT/notifications/{SmsTemplatesTest,RecipientSelectorTest}.java` | create | unit tests |
| `IT/notifications/{SmsHandlersIT,DialogEsmsSenderIT}.java` | create | integration tests |

## Behaviour

1. Every handler first inserts into `processed_event(consumer, event_id)` (`ON CONFLICT DO NOTHING`, return if no row), then runs in `TenantContext.runAs(event.orgId())`.
2. EV-2 `MeterReadingBilled` -> template `METER_READING_BILL`, gate `canSend && meterRead`; EV-3 `ReceiptPosted` -> `RECEIPT_PAYMENT`, gate `canSend && bankReceipt|agencyReceipt|cashReceipt` by `channel`; EV-4 `AgentDepositPosted` -> `AGENT_DEPOSIT`, gate `canSend` (no API key -> no delivery, D-NOT-01). Each creates one `delivery` row (`SMS`, `PENDING`), rendered at creation, payload `{message, mask}`, unique `(source_event_id, channel, template, recipient)`.
3. Templates byte-for-byte as B3: `:2` = exactly 2 decimals; readings `:0` integers defaulting to 0 when null; name = `customerName.trim()` or `Sir/Madam`; month names January..December by `billMonth - 1`; `orgSmsName` trimmed for EV-2/EV-3; `AGENT_DEPOSIT` prints raw decimals without trailing zeros or exponent (`5000`, `1500.5`, `-250.5`), no trim of org name, en dash U+2013 before `{orgSmsName}`; `Current Bal` uses `balanceAfter` from the event.
4. R-NOT-RECIP: EV-2/EV-3 use `mobileNumber1` when non-empty else `mobileNumber2`; neither -> log `no mobile number for connection {id}` and no delivery; EV-4 uses `contactNumber` (non-empty, else skip). Agent-collected receipts notify only the customer (A-NOT-04).
5. EV-6 (`Complaint*`): with `softwater.notifications.sms.complaint.enabled=false` (default) the handler only records `processed_event`. EV-7 `BillRunCompleted`: records `processed_event` only.
6. `DialogEsmsSender`: HTTP GET to `softwater.notifications.sms.dialog.base-url` (default path `https://e-sms.dialog.lk/api/v1/message-via-url/create/url-campaign`) with exactly `list`, `message`, `esmsqk`, `source_address`; connect 3 s, read 10 s; API key decrypted with `SecretCipher` only here; full URLs never logged, `esmsqk` redacted; 2xx ok (`providerMessageId` = trimmed body), 429/5xx/IO retryable, other 4xx not retryable.

## Interfaces

- Events consumed: EV-2, EV-3, EV-4, EV-6, EV-7 (records in `contracts/.../billing/api/event` and `.../inventory/api/event`).
- Tables `delivery`, `processed_event`, `sms_settings` (read). Port `SmsSender` implemented by `DialogEsmsSender`.

## Acceptance criteria

- [ ] `./gradlew test --tests '*SmsTemplatesTest' --tests '*RecipientSelectorTest'` exits 0 (UT-NOT-TPL-01..06 compare against the 5 golden files; UT-NOT-RECIP-01..03).
- [ ] `./gradlew integrationTest --tests '*SmsHandlersIT' --tests '*DialogEsmsSenderIT'` exits 0 (duplicate `eventId` -> one delivery; gate matrix 3 channels x flag on/off; deposit without API key -> no delivery; WireMock sees exactly the four query parameters; no captured log line contains the key; `A_NOT_03_complaintHandlerDisabled`).

## Tests to write

- `SmsTemplatesTest` (unit): UT-NOT-TPL-01..06 against `GM-NOT-1..5.txt`.
- `RecipientSelectorTest` (unit): UT-NOT-RECIP-01..03.
- `SmsHandlersIT`: IT-NOT-SMS-01..06 and `A_NOT_03_complaintHandlerDisabled`.
- `DialogEsmsSenderIT` (WireMock): IT-NOT-DIALOG-01..05. PERF-NOT-02 is measured in NOT-6.

## Out of scope

- Complaint message texts (A-NOT-03); SMS at bill issue (not sent in v1); password-reset email (NOT-5).

## Assumptions and open questions

- A-NOT-03 (STOP-AND-ASK before enabling): complaint SMS texts do not exist in v1; the handler ships disabled and records `processed_event` only. STOP-AND-ASK: yes, if anyone asks to enable it.
- A-NOT-01 (ASSUMED-DEFAULT): Dialog contract unchanged since v1; base URL configurable. STOP-AND-ASK: no.
- A-INV-10 (ASSUMED-DEFAULT, D-NOT-06): exact decimals in agent-deposit SMS. STOP-AND-ASK: no.
- A-NOT-04 (ASSUMED-DEFAULT): customer only for agent-collected receipts. STOP-AND-ASK: no.
- Resolved (D-098): `canSend` (B3 gates) is not a column of `sms_settings`; it means `api_key_enc` is not null and `sms_mask` is not blank (same as `apiKeyConfigured` of NOT-1 plus a mask). STOP-AND-ASK: no.

Rule: if an item marked STOP-AND-ASK affects the work, stop and ask the human; never choose silently.

## Rules for the implementer

```
- Do not invent class names, method signatures, table or column names, endpoints, error codes, permissions or events.
  Every symbol you use must exist in contracts/, in schema/*.sql, or in the spec sections listed above. If one is
  missing, stop and write the gap into the Jira comment instead of improvising.
- Do not change contracts/ or schema/ unless this brief lists them under "Files to create or modify".
- Follow specs/00-ARCHITECTURE.md module rules: only call another module through its api package.
- Money is BigDecimal scale 2, never double. Time comes from the injected Clock. IDs and tenant context per 06-contracts.md.
- Write the tests listed here before or together with the code; the task is not done while any acceptance item is red.
- If a source contradicts this brief, the order of authority is: contracts/ and schema/ (compiled and validated) >
  specs/00-DECISIONS.md > specs/06-contracts.md > the module spec > this brief. Report the contradiction, do not pick silently.
- Unverified facts about Spring Boot 4 / Jackson 3 / Modulith 2 are PROVISIONAL until task T0-SPIKE is DONE; do not copy
  version-specific code snippets from specs without checking them against the spike result.
```

## Subtasks

| Id | Summary | Estimate | Acceptance check |
|---|---|---|---|
| NOT-4.1 | SmsTemplates with GM-NOT-1..5 fixtures and SmsTemplatesTest | 1 d | `./gradlew test --tests '*SmsTemplatesTest'` exits 0 |
| NOT-4.2 | SmsEventHandlers EV-2..EV-4 with gates, RecipientSelector, SmsHandlersIT | 1 d | `./gradlew test --tests '*RecipientSelectorTest'` and IT-NOT-SMS-01..06 pass |
| NOT-4.3 | DialogEsmsSender with redaction and DialogEsmsSenderIT (WireMock) | 1 d | `./gradlew integrationTest --tests '*DialogEsmsSenderIT'` exits 0 |
| NOT-4.4 | EV-6 disabled handler, EV-7 record-only handler, A_NOT_03 test | 0.5 d | `./gradlew integrationTest --tests '*SmsHandlersIT'` exits 0 incl. `A_NOT_03_complaintHandlerDisabled` |
