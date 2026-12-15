---
id: NOT-5
summary: Password-reset email from PasswordResetRequested via the SendGrid adapter
epic: SW-6
module: notifications
tier: 2
sprint: S14
due: 2027-02-19
estimate_days: 1
depends_on: [NOT-3, TF-1]
blocks: [NOT-6]
labels: [v2-rewrite, notifications]
spec: specs/05-inventory-and-notifications.md
spec_sections: ["B3 EV-5", "B3 PASSWORD_RESET", "B5 SendGridEmailSender", "B7 N7", "NOT-5"]
contracts: [com.softwater.identity.api.event.PasswordResetRequested, com.softwater.platform.api.tenant.TenantContext]
schema_files: [schema/notifications/V1__notifications_schema.sql]
---

## Goal

When identity publishes `PasswordResetRequested`, notifications sends the v1 SendGrid dynamic-template password-reset email through the delivery engine, and a send failure is recorded in `delivery` instead of being swallowed as in v1.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 6 (ASYNC delivery, `publishLocal`)
- `specs/00-DECISIONS.md` D-006, D-010
- `specs/05-inventory-and-notifications.md` B1 row `email.service.ts`; B3 intro and row EV-5, paragraph `PASSWORD_RESET` email; B4 (delivery rows, outcomes); B5 `SendGridEmailSender` bullet; B7 N7; C2 IT-NOT-MAIL-01..03; Assumptions A-NOT-02; card NOT-5
- `schema/notifications/V1__notifications_schema.sql` (`delivery`, `processed_event`)
- `contracts/src/main/java/com/softwater/identity/api/event/PasswordResetRequested.java`
- `$V1_REPO/src/auth-user-service/src/email/email.service.ts`

## Preconditions

- NOT-3 DONE: port `EmailSender`, records `EmailMessage`, `SendResult` and the delivery engine exist; `./gradlew integrationTest --tests '*DeliveryIT'` exits 0.
- TF-1 DONE.

## Files to create or modify

Paths: `N/` = `app/src/main/java/com/softwater/notifications/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `N/internal/email/EmailTemplates.java` | create | template id, sender, category, dynamic data |
| `N/internal/email/PasswordResetHandler.java` | create | EV-5 handler creating one EMAIL delivery |
| `N/internal/email/SendGridEmailSender.java` | create | `EmailSender` adapter |
| `app/src/integrationTest/java/com/softwater/notifications/MailIT.java` | create | IT-NOT-MAIL-01..03 |

## Behaviour

1. EV-5 handler: `processed_event` check first (return when the event id was seen), then `runAs(event.orgId())`, then one `delivery` row (`channel=EMAIL`, template `PASSWORD_RESET`, recipient = `email`).
2. Email: template id from `EMAIL_SENDGRID_PASSWORD_RESET_TEMPLATE`, `from = EMAIL_SENDGRID_SENDER_MAIL`, `to = email`, category `PASSWORD_RESET`, dynamic data `{resetUrl, name, orgName}`; `orgName` = event `orgName`, or `Softwater` when null or blank.
3. `SendGridEmailSender` uses `com.sendgrid:sendgrid-java` with API key `EMAIL_SENDGRID_API_KEY`; 2xx ok (`X-Message-Id` header as provider id); 429/5xx retryable; other 4xx not retryable. Failures are recorded in `delivery` per the B4 outcomes.

## Interfaces

- Event consumed `identity.api.event.PasswordResetRequested` (`userId, email, name, resetUrl, orgName`).
- Tables `delivery`, `processed_event`. Port `EmailSender` implemented by `SendGridEmailSender`. Env `EMAIL_SENDGRID_API_KEY`, `EMAIL_SENDGRID_SENDER_MAIL`, `EMAIL_SENDGRID_PASSWORD_RESET_TEMPLATE`.

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*MailIT'` exits 0 (IT-NOT-MAIL-01..03: WireMock request contains `template_id`, `from`, `to`, `categories=["PASSWORD_RESET"]`, `dynamic_template_data` `{resetUrl,name,orgName}`; blank `orgName` -> `Softwater`).

## Tests to write

- `MailIT` (integration, WireMock on the SendGrid base URL): IT-NOT-MAIL-01 payload fields, -02 `orgName` fallback `Softwater`, -03 provider failure recorded in `delivery`.

## Out of scope

- Other email templates; SMS (NOT-4); the identity side that publishes the event.

## Assumptions and open questions

- A-NOT-02 (ASSUMED-DEFAULT): SendGrid dynamic template and env names unchanged from v1. STOP-AND-ASK: no.
- OQ-1 (this brief): the card does not name the property that points the SendGrid client at WireMock. Default: a base-URL property under `softwater.notifications` mirroring the Dialog one. STOP-AND-ASK: no.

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

None: the estimate is 1 d (below the 2-day threshold).
