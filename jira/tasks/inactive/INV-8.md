---
id: INV-8
summary: Complaint workflow with state derivation, complaint logs, contact details and events
epic: SW-6
module: inventory
tier: 2
sprint: S12
due: 2027-02-01
estimate_days: 2.5
depends_on: [CUST-2, INV-6, PI-06, TF-1]
blocks: [INV-9]
labels: [v2-rewrite, inventory]
spec: specs/05-inventory-and-notifications.md
spec_sections: ["A2 R-INV-30..32, R-INV-37..39", "A4.3", "A7 complaint rows", "A8 I12", "INV-8"]
contracts: [com.softwater.customers.api.ComplaintMeterApi, com.softwater.customers.api.ConnectionQuery, com.softwater.customers.api.ConnectionContact, com.softwater.identity.api.UserApi, com.softwater.identity.api.ComplaintMetadataQuery, com.softwater.identity.api.OrgQuery, com.softwater.inventory.api.event.ComplaintCreated, com.softwater.inventory.api.event.ComplaintWorkOrderCreated, com.softwater.inventory.api.event.ComplaintResolved, com.softwater.inventory.api.event.ComplaintClosed, com.softwater.inventory.api.event.ComplaintType, com.softwater.platform.api.event.EventPublisher]
schema_files: [schema/inventory/V1__inventory_schema.sql]
subtasks:
  - { id: INV-8.1, summary: "ComplaintStateResolver, CREATED and CREATED_WORK_ORDER transitions, ComplaintLogWriter", estimate_days: 1 }
  - { id: INV-8.2, summary: "RESOLVED meter calls and CLOSED with synchronous invoice", estimate_days: 1 }
  - { id: INV-8.3, summary: "Contact details, final response, detail view names, Complaint events", estimate_days: 0.5 }
---

## Goal

Complaints and maintenance requests move through CREATED, CREATED_WORK_ORDER, RESOLVED and CLOSED from one endpoint, with an explicit `complaint_log` row per change, meter actions through customers, an optional synchronous invoice on close, and the four `Complaint*` events published for notifications (consumer disabled by default).

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 6 (`publishLocal` for PII), s5
- `specs/00-DECISIONS.md` D-015 (readings are int), D-065 (one `contactDetails` call), D-069 (integer category ids)
- `specs/05-inventory-and-notifications.md` s0.3 rows `ComplaintMeterApi`, `ConnectionQuery`, `ComplaintMetadataQuery`, `OrgQuery`; A2 "Complaint" R-INV-30..32, R-INV-37..39; A3 notes (`complaint.reading integer`, `category_id integer`); A4.3 complaint row and payload sources; A7 complaint rows (IT-API-INV-31..34); A8 I12; C2 IT-INV-CMP-01..07; Assumptions A-INV-06, A-INV-08; card INV-8
- `schema/inventory/V1__inventory_schema.sql` (`complaint`, `complaint_log`, `invoice.complaint_id`)
- `contracts/src/main/java/com/softwater/customers/api/ComplaintMeterApi.java`, `ConnectionQuery.java` (`contactDetails`), `ConnectionContact.java`
- `contracts/src/main/java/com/softwater/identity/api/ComplaintMetadataQuery.java`, `UserApi.java`, `OrgQuery.java`
- `contracts/src/main/java/com/softwater/inventory/api/event/ComplaintCreated.java`, `ComplaintWorkOrderCreated.java`, `ComplaintResolved.java`, `ComplaintClosed.java`, `ComplaintType.java`
- `$V1_REPO/src/inventory-service/src/complaint/complaint.service.ts`, `$V1_REPO/src/inventory-service/src/proxy/impl/connection-service.impl.ts`

## Preconditions

- INV-6 DONE: `InvoiceService.createFor` exists; `./gradlew integrationTest --tests '*InvoiceRunIT'` exits 0.
- Fakes `FakeComplaintMeterApi`, `FakeConnectionQuery` (CUST-2), `FakeUserApi`, `FakeComplaintMetadataQuery`, `FakeOrgQuery`, `FakeEventPublisher` (TF-1); `./gradlew test --tests '*FakeConformanceTest'` exits 0.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-06` provides the real `EventPublisher` and outbox used by integration tests.

## Files to create or modify

Paths: `I/` = `app/src/main/java/com/softwater/inventory/`, `IT/` = `app/src/integrationTest/java/com/softwater/`, `UT/` = `app/src/test/java/com/softwater/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `I/internal/complaint/{ComplaintService,ComplaintStateResolver,ComplaintLogWriter,ComplaintController}.java` | create | workflow |
| `IT/inventory/complaint/ComplaintIT.java` | create | IT-INV-CMP-01..07 |
| `UT/inventory/complaint/ComplaintStateResolverTest.java` | create | R-INV-31 order |
| `IT/inventory/InventoryApiIT.java` | modify | rows IT-API-INV-31..34 |

## Behaviour

1. R-INV-31, evaluated in order: `id` and (`invoiceDetails` non-empty or `continueWithoutInvoice`) -> `CLOSED`; `id` and `solutionType` -> `RESOLVED`; `id`, `workOrderId` and `employeeId` -> `CREATED_WORK_ORDER`; `categoryId` and `connectionId` -> `CREATED`; else 422 `COMPLAINT_STATE_UNDETERMINED`.
2. R-INV-32: CREATED inserts (`requestedByEmployeeId`, `type` COMPLAINT|MAINTENANCE, `description`, `categoryId` int, `connectionId`); CREATED_WORK_ORDER sets `workOrderId`, `employeeId`, `workOrderDescription`; RESOLVED sets `solutionType`, `solutionId`, `reading` (int), `serialNumber`: `NEW_METER` -> `ComplaintMeterApi.addMeterForComplaint(orgId, connectionId, int initReading, serialNumber, complaintId, actor)`, `METER_REPAIRED` and `FIXED_USING_REPAIR_KIT` -> `recordReadingForComplaint(orgId, connectionId, int reading, actor, complaintId)`, `OTHER` nothing.
3. CLOSED without `continueWithoutInvoice` creates the invoice synchronously via `InvoiceService.createFor` with N = 1 and `complaint_id` set (R-INV-37), same transaction.
4. Every state change appends exactly one `complaint_log` row with the full snapshot, status `created` on insert and `edited` otherwise, in the same transaction.
5. `POST /complaints` (`COMPLAINT_FULL`, `@Idempotent`) returns `{id, currentStatus, contactNumber?, mobileNumber1?, mobileNumber2?, fixedLineNumber?}`; `GET /complaints[/{id}]` (`COMPLAINT_READ`) detail view with category names via `ComplaintMetadataQuery.supportiveData` (Integer ids) and names via `UserApi.displayNames`.
6. `GET /complaints/{id}/connection-contact-details` and `PATCH /complaints/{id}/response?response=CONTACTED_AND_INFORMED|NOT_ANSWERED|UNABLE_TO_CONTACT` (`@Idempotent`, sets `finalResponse`) return contact details from ONE `ConnectionQuery.contactDetails(orgId, [connectionId])` call (`contactNumber` = customer `mobileNumber1`).
7. Events `ComplaintCreated`, `ComplaintWorkOrderCreated`, `ComplaintResolved`, `ComplaintClosed` published with `publishLocal` in the complaint transaction; payload `complaintId, connectionId, type, int categoryId, customerName, mobileNumber1, mobileNumber2, orgSmsName` (`OrgQuery.getById(orgId).smsName()`), contact fields from the same single `contactDetails` call.

## Interfaces

- Endpoints `POST /complaints`, `GET /complaints`, `GET /complaints/{id}`, `GET /complaints/{id}/connection-contact-details`, `PATCH /complaints/{id}/response`.
- Tables `complaint`, `complaint_log`, `invoice`. Events: the four `Complaint*` records (local).

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*ComplaintIT'` exits 0 (each transition appends exactly one log row, `created` then `edited`; `reading` is an int in API, entity, DDL and `ComplaintMeterApi` calls; CLOSED with details creates an invoice with `complaint_id` set; `PATCH .../response` carries `@Idempotent`; contact details and event payloads come from exactly ONE `contactDetails` call, asserted on `FakeConnectionQuery`).
- [ ] `./gradlew test --tests '*ComplaintStateResolverTest'` exits 0.

## Tests to write

- `ComplaintStateResolverTest` (unit): the five R-INV-31 outcomes and their precedence.
- `ComplaintIT`: IT-INV-CMP-01..07 (derivation, transitions, log rows, `FakeComplaintMeterApi` int readings, CLOSED with and without invoice, final response).
- `InventoryApiIT`: IT-API-INV-31..34. E2E-INV-03 is written in INV-9.
- The integration tests of this task declare `FakeComplaintMeterApi` (CUST-2), `FakeConnectionQuery` (CUST-2), `FakeUserApi` (TF-1), `FakeComplaintMetadataQuery` (TF-1), `FakeOrgQuery` (TF-1) as `@Primary` beans in a nested `@TestConfiguration` and script or assert them there; the real implementations (CUST-6, CUST-9, PI-10, PI-12, PI-15) are not prerequisites of this task, so the tests behave the same before and after those tasks merge (D-098).

## Out of scope

- Complaint SMS message texts and the notifications consumer (A-NOT-03, NOT-4); CUST-9/CUST-19 real implementations.

## Assumptions and open questions

- A-INV-06 (ASSUMED-DEFAULT): complaint SMS stays off (`softwater.notifications.sms.complaint.enabled=false`); this task only publishes events. STOP-AND-ASK: no.
- A-INV-08 (confirmed, D-069): integer category ids. STOP-AND-ASK: no.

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
| INV-8.1 | ComplaintStateResolver, CREATED and CREATED_WORK_ORDER transitions, ComplaintLogWriter | 1 d | `./gradlew test --tests '*ComplaintStateResolverTest'` exits 0 and IT-INV-CMP-01..03 pass |
| INV-8.2 | RESOLVED meter calls and CLOSED with synchronous invoice | 1 d | IT-INV-CMP-04..06 pass |
| INV-8.3 | Contact details, final response, detail view names, Complaint events | 0.5 d | `./gradlew integrationTest --tests '*ComplaintIT'` exits 0 |
