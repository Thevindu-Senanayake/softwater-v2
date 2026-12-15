---
id: NOT-1
summary: Notifications module skeleton, Flyway and RLS wiring, SMS settings with encrypted API key
epic: SW-6
module: notifications
tier: 1
sprint: S5
due: 2026-12-18
estimate_days: 2.5
depends_on: [PI-02, PI-07, T0-SPIKE-B, TF-1]
blocks: [NOT-2, NOT-3]
labels: [v2-rewrite, notifications]
spec: specs/05-inventory-and-notifications.md
spec_sections: ["B2", "B5 SmsSettingsService", "B6 sms-settings rows", "B7 N1, N3", "NOT-1"]
contracts: [com.softwater.platform.api.crypto.SecretCipher, com.softwater.platform.api.security.Role, com.softwater.platform.api.security.RequiresRole, com.softwater.platform.api.idempotency.Idempotent, com.softwater.platform.api.tenant.TenantContext]
schema_files: [schema/notifications/V1__notifications_schema.sql, schema/notifications/V2__notifications_rls.sql]
subtasks:
  - { id: NOT-1.1, summary: "Module package-info, Flyway V1..V2, NotificationsRlsIT", estimate_days: 1 }
  - { id: NOT-1.2, summary: "SmsSettings, SmsSettingsService (encrypt, clear, keep), SmsSettingsController", estimate_days: 1 }
  - { id: NOT-1.3, summary: "SmsSettingsIT with log capture and API rows IT-API-NOT-03..04", estimate_days: 0.5 }
---

## Goal

The `com.softwater.notifications` module exists with its Modulith edges (platform API and producers' events only), its two Flyway migrations apply with tenant isolation proven, and admins can read and update per-org SMS settings whose API key is stored encrypted and never returned (D-NOT-03).

## Read first

- `specs/00-ARCHITECTURE.md` s3 (modules and schemas), s4 (module rules, edges), s5 (idempotency), s6 (Flyway rule)
- `specs/00-DECISIONS.md` D-006 (module dependency graph), D-007 (one Flyway per module), D-060 (`processed_event` RLS exception), D-082
- `specs/05-inventory-and-notifications.md` s0.3 notifications table; B1 (v1 mapping rows `sms-sender-setup.service.ts`); B2 (files, notes); B5 last bullet (`SmsSettingsService.encryptAndSave`); B6 common rules and rows `GET /sms-settings`, `PUT /sms-settings` (IT-API-NOT-03..04); B7 N1, N3; C2 IT-NOT-RLS-01, IT-NOT-SET-01..04; Deviations D-NOT-03; card NOT-1
- `specs/06-contracts.md` s6 (migration contract), s8 (`runAs`)
- `schema/notifications/V1__notifications_schema.sql` (`sms_settings` columns), `schema/notifications/V2__notifications_rls.sql`, `schema/rls-exceptions.txt`
- `contracts/src/main/java/com/softwater/platform/api/crypto/SecretCipher.java`, `contracts/src/main/java/com/softwater/platform/api/security/RequiresRole.java`, `contracts/src/main/java/com/softwater/platform/api/idempotency/Idempotent.java`
- `$V1_REPO/src/org-service/src/sms-sender/sms-sender-setup.service.ts`

## Preconditions

- PI-02 DONE: `ModuleFlywayRunner` and `platform.enable_tenant_rls`/`grant_app` exist; `bash tools/validate-schema.sh` prints `SCHEMA VALIDATION: PASS`.
- PI-07 DONE: `./gradlew test --tests '*IdempotencyCoverageTest'` exits 0.
- TF-1 DONE: `FakeSecretCipher` exists; `./gradlew test --tests '*FakeConformanceTest'` exits 0.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `T0-SPIKE-B` provides `ModularityTests` and `AllowedEdgesTest` (app/src/test/java/com/softwater/architecture/).

## Files to create or modify

Paths: `N/` = `app/src/main/java/com/softwater/notifications/`, `IT/` = `app/src/integrationTest/java/com/softwater/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `N/package-info.java` | modify (stub created by T0-SPIKE-A, `@ApplicationModule` set by PI-01; content must equal this cell) | `@ApplicationModule(allowedDependencies={"platform::api","identity::events","billing::events","inventory::events"})` |
| `N/internal/sms/{SmsSettingsService,SmsSettingsController,SmsSettings}.java` | create | settings |
| `IT/notifications/NotificationsRlsIT.java` | create | IT-NOT-RLS-01, Flyway history |
| `IT/notifications/SmsSettingsIT.java` | create | IT-NOT-SET-01..04 |
| `IT/notifications/NotificationsApiIT.java` | create | rows IT-API-NOT-03..04 (later tasks add rows) |

## Behaviour

1. Packages `com.softwater.notifications.internal.{task,sms,email,delivery,port}`; no `notifications.api` package exists.
2. Flyway applies notifications V1, V2; `notifications.flyway_schema_history` has versions 1, 2 with success. RLS on `task_notification`, `sms_settings`, `delivery`; `processed_event` has no `org_id`.
3. `GET /sms-settings` (`@RequiresRole(Role.ADMIN)`) returns `{apiKeyConfigured, smsMask, agencyReceipt, bankReceipt, cashReceipt, complainCreate, complainAttend, complainClosed, maintenanceRequestCreate, maintenanceRequestAttend, maintenanceRequestClosed, meterRead}`; creates an empty row on first read.
4. `PUT /sms-settings` (`@RequiresRole(Role.ADMIN)`, `@Idempotent(required=true)`) takes the same fields plus optional `apiKey`: empty string clears `api_key_enc`, absent keeps it, a value is stored with `SecretCipher.encrypt`; invalid body 400 `VALIDATION_ERROR`; response as GET.
5. The API key never appears in any JSON response or captured log line.

## Interfaces

- Endpoints `GET /sms-settings`, `PUT /sms-settings` under `/v1/orgs/{orgId}`.
- Table `notifications.sms_settings` (`schema/notifications/V1__notifications_schema.sql`). No events.

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*NotificationsRlsIT' --tests '*SmsSettingsIT'` exits 0 (IT-NOT-RLS-01; IT-NOT-SET-01..04; GET never contains the key in JSON or in captured logs; `notifications.flyway_schema_history` has versions 1,2 with success).
- [ ] `./gradlew test --tests '*AllowedEdgesTest' --tests '*ModularityTests'` exits 0.

## Tests to write

- `NotificationsRlsIT`: IT-NOT-RLS-01 (second tenant sees zero rows) and the history check.
- `SmsSettingsIT`: IT-NOT-SET-01..04 (first read creates row, update with key -> `apiKeyConfigured=true`, empty string clears, absent keeps; log capture without key).
- `NotificationsApiIT`: IT-API-NOT-03..04 (role check, `Idempotency-Key` on PUT).

## Out of scope

- Sending, templates and delivery (NOT-3, NOT-4); task notifications (NOT-2).

## Assumptions and open questions

- Resolved (D-098): `ModularityTests` and `AllowedEdgesTest` are created by T0-SPIKE-B, a prerequisite of this task (`specs/task-dag.csv`). STOP-AND-ASK: no.
- Resolved (D-098): `403 FORBIDDEN_ORG` is produced by the global `TenantAccessFilter` (PI-10) and asserted per endpoint by TM-13's authorization matrix; `NotificationsApiIT` asserts only the cross-tenant 404 `NOT_FOUND` (RLS).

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
| NOT-1.1 | Module package-info, Flyway V1..V2, NotificationsRlsIT | 1 d | `./gradlew integrationTest --tests '*NotificationsRlsIT'` exits 0 |
| NOT-1.2 | SmsSettings, SmsSettingsService (encrypt, clear, keep), SmsSettingsController | 1 d | IT-NOT-SET-01..04 methods of `SmsSettingsIT` pass |
| NOT-1.3 | SmsSettingsIT with log capture and API rows IT-API-NOT-03..04 | 0.5 d | `./gradlew integrationTest --tests '*SmsSettingsIT' --tests '*NotificationsApiIT'` exits 0 |
