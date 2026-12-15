---
id: LG-8
summary: Operator (manual) ledger entries: create, preview, list, approve with sync OperatorEntryApproved
epic: SW-4
module: ledger
tier: 2
sprint: S10
due: 2027-01-22
estimate_days: 3
depends_on: [LG-3, LG-7, PI-06, PI-07, T0-SPIKE-C, TF-1]
blocks: [BILL-27B, LG-11]
labels: [v2-rewrite, ledger, operator-entries]
spec: specs/02-ledger.md
spec_sections: ["2.14", "4.7", "5.6", "7 rows 10-14", "8 L8", "12 LG-8"]
contracts: [com.softwater.ledger.api.event.OperatorEntryApproved, com.softwater.ledger.api.event.ApprovedLine, com.softwater.ledger.api.AccountRegistryApi, com.softwater.ledger.api.PostingApi, com.softwater.ledger.api.ReferenceSequenceApi, com.softwater.ledger.api.ReferenceType, com.softwater.platform.api.event.EventPublisher, com.softwater.platform.api.audit.AuditLog, com.softwater.platform.api.task.TaskRetryHandler, com.softwater.platform.api.security.RequiresPermission, com.softwater.platform.api.idempotency.Idempotent]
schema_files: [schema/ledger/V2__ledger_manual_entries.sql]
subtasks:
  - { id: LG-8.1, summary: "ManualEntryRepository and ManualEntryService create/preview/list/get with unit test", estimate_days: 1 }
  - { id: LG-8.2, summary: "Approve with publishLocal, per-pair posting, audit and ManualEntryIT", estimate_days: 1 }
  - { id: LG-8.3, summary: "OperatorEntryController, DTOs and OperatorEntryApiIT", estimate_days: 1 }
---

## Goal

Operators can stage manual ledger entries, preview them, and have them approved: approval publishes the SYNC event `OperatorEntryApproved` in the same transaction (billing creates invoice adjustments) and posts one command per staged pair; a failing listener rolls back postings and status. Endpoints are rows IT-SEC-LEDG-10..14.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 6 (SYNC delivery), s5 (idempotency D-082), s9 DEV-B04
- `specs/00-DECISIONS.md` D-004 rows 13-14, D-011, D-020, D-057 (`ApprovedLine`), D-090
- `specs/02-ledger.md` s2 item 14, s4.2 error table (`CANNOT_FIND_ACCOUNT`, `ALREADY_APPROVED`, `NOT_FOUND`), s4.7 (`OperatorEntryApproved` row), s5.1 (retry rule), s5.6, s7 rows IT-SEC-LEDG-10..14, s8 L8, s9.3 I-OPE-1..5, s9.5 E2E-LEDG-07, s12 card LG-8, Deviation D-L14, Assumptions A-GLB-02, A-GLB-03
- `specs/06-contracts.md` s5 (event catalogue), s7 (errors), s9 (provisional samples)
- `contracts/src/main/java/com/softwater/ledger/api/event/OperatorEntryApproved.java`, `ApprovedLine.java`
- `contracts/src/main/java/com/softwater/ledger/api/AccountRegistryApi.java`, `PostingApi.java`, `ReferenceSequenceApi.java`
- `contracts/src/main/java/com/softwater/platform/api/task/TaskRetryHandler.java`
- `schema/ledger/V2__ledger_manual_entries.sql`
- `$V1_REPO/src/ledger-service/src/ledger/operator-ledger-entry/operator-ledger-entry.service.ts` (lines 79-100)
- `$V1_REPO/src/ledger-service/src/ledger/operator-ledger-entry/operator-ledger-entry.controller.ts`
- `$V1_REPO/src/ledger-service/src/common/schema/operator-ledger-entry-request.entity.ts`, `operator-ledger-entry.entity.ts`
- `docs/boot4-spike.md` row S0-10 (REST retry mechanism)

## Preconditions

- Tier 2: not in the 2026-12-31 release candidate.
- LG-3, LG-7 DONE: `./gradlew integrationTest --tests '*PostingServiceIT' --tests '*ReferenceSequenceIT'` exits 0.
- PI-07 DONE: `./gradlew integrationTest --tests '*IdempotencyIT' --tests '*AuditIT'` exits 0. T0-SPIKE-C DONE.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-06` provides the real `EventPublisher` and outbox used by integration tests.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/main/java/com/softwater/ledger/internal/manual/{ManualEntryService,ManualEntryRepository,OperatorEntryController}.java` | create | service, `JdbcClient` repository, controller |
| `app/src/main/java/com/softwater/ledger/internal/manual/{OperatorEntryDto,PostingLinePreview}.java` | create | DTOs |
| `app/src/test/java/com/softwater/ledger/` | create | `ManualEntryServiceTest` |
| `app/src/integrationTest/java/com/softwater/ledger/RecordingOperatorEntryListener.java` | create | test double used by `ManualEntryIT` (in the integrationTest source set, D-098) |
| `app/src/integrationTest/java/com/softwater/ledger/{ManualEntryIT,OperatorEntryApiIT}.java` | create | integration tests |

## Behaviour

1. `create(orgId, List<OperatorEntryDto>, user)`: one `ReferenceSequenceApi.next(OPERATOR_LEDGER_ENTRY)` code (`OLE-0001`); request row `PENDING`, `request_id = entries[0].requestId`, remark of entries[0]; per DTO one staged pair built as v1 `preview` (debit line: `debit=amount`, `isLending = metaDebit.connection ? isDebitAccountLending : false`, `connection = metaDebit.connection ? !isDebitAccountLending : false`; credit line analogous; `referenceId` = request code; `accountType = connection ? ASSETS : first digit of code`; periods from DTO). REST answers 201 `{requestId, code}`.
2. Account metadata via `AccountRegistryApi.find`; absent => `BusinessException(CANNOT_FIND_ACCOUNT, accountNumber)` (400).
3. `preview` returns `[PostingLinePreview, PostingLinePreview]` for one DTO and writes nothing (no `@Idempotent`).
4. List: order `createdAt DESC`, paged, `createdBy`/`approvedBy` as `{id, displayName}`; get: entries sorted `createdAt ASC` then `debit DESC`; an id of another tenant => 404 `NOT_FOUND`.
5. `approve(orgId, id, user, isApproved)` in one transaction: status APPROVED => `ALREADY_APPROVED` (400); a REJECTED request may later be approved; set APPROVED/REJECTED and `approvedBy`; on approve `EventPublisher.publishLocal(OperatorEntryApproved)` then one `PostingApi.post` per staged pair (own transaction number), `operatorEntry=true`, staged periods (fallback per s2.6), key `OPE:<requestId>:<pairNo>`, `sourceType=OPERATOR_ENTRY`, `sourceRef=<code>`; `AuditLog.record("OPERATOR_ENTRY_APPROVE", ...)`. REST answers 204.
6. A listener exception rolls back the postings and the status change.
7. Create (row 10) and approve (row 14) carry `@Idempotent(required=true)`; the REST layer retries approval at most twice with the S0-10 mechanism (PROVISIONAL), tested with `FakeTaskRetryHandler`.
8. Permissions: create/preview `OPERATOR_LEDGER_ENTRY_FULL`, list/get `OPERATOR_LEDGER_ENTRY_READ`, approve `OPERATOR_LEDGER_ENTRY_APPROVE`.

## Interfaces

- Endpoints IT-SEC-LEDG-10..14 under `/v1/orgs/{orgId}/operator-ledger` (02 s7).
- Event `OperatorEntryApproved(requestId, code, approvedBy, lines: ApprovedLine[])` SYNC via `publishLocal`, no outbox.
- Tables `operator_entry_request`, `operator_entry_line` (`schema/ledger/V2__ledger_manual_entries.sql`) plus postings through `PostingApi`.

## Acceptance criteria

- [ ] `./gradlew test --tests '*ManualEntryServiceTest'` exits 0.
- [ ] `./gradlew integrationTest --tests '*ManualEntryIT'` exits 0 (I-OPE-1..5: unknown account => 400 `CANNOT_FIND_ACCOUNT`; approve twice => 400 `ALREADY_APPROVED`; a listener exception rolls back postings AND status).
- [ ] `./gradlew integrationTest --tests '*OperatorEntryApiIT'` exits 0 (`IT-SEC-LEDG-10..14` permissions, E2E-LEDG-07).

## Tests to write

- `ManualEntryServiceTest` (unit, `FakeEventPublisher` failure injection, `FakeAuditLog`, `FakeTaskRetryHandler`): preview math, `ALREADY_APPROVED`, REJECTED then approved.
- `ManualEntryIT`: I-OPE-1 (create => PENDING), I-OPE-2 (preview math), I-OPE-3 (approve posts N transactions), I-OPE-4 (`ALREADY_APPROVED`), I-OPE-5 (listener exception rolls back posting and status).
- `OperatorEntryApiIT`: `IT-SEC-LEDG-10..14` (401/403/2xx), E2E-LEDG-07 (missing `Idempotency-Key` => 400; replay returns first response; OBSERVER `GET` 200 and approve 403 `FORBIDDEN`).

## Out of scope

- Billing's invoice-adjustment listener (spec 04 s7C).
- Chart, P&L and statement endpoints (LG-6, LG-9).

## Assumptions and open questions

- Resolved (D-098): `RecordingOperatorEntryListener` lives in the `integrationTest` source set next to `ManualEntryIT`, its only user (06 s10: no source set depends on `test.output`); the unit test `ManualEntryServiceTest` does not need it. STOP-AND-ASK: no.
- A-GLB-02 (02): front end sends `Idempotency-Key`. STOP-AND-ASK: no.
- A-GLB-03 (02): approval retry mechanism PROVISIONAL until `docs/boot4-spike.md` row S0-10 is PASS; do not copy a `@Retryable` sample before then. STOP-AND-ASK: yes.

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
| LG-8.1 | ManualEntryRepository and ManualEntryService create/preview/list/get with unit test | 1 d | `./gradlew test --tests '*ManualEntryServiceTest'` exits 0 for create and preview cases |
| LG-8.2 | Approve with publishLocal, per-pair posting, audit and ManualEntryIT | 1 d | `./gradlew integrationTest --tests '*ManualEntryIT'` exits 0 |
| LG-8.3 | OperatorEntryController, DTOs and OperatorEntryApiIT | 1 d | `./gradlew integrationTest --tests '*OperatorEntryApiIT'` exits 0 |

Sum of subtask estimates = 3 d.
