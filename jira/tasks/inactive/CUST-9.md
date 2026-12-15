---
id: CUST-9
summary: ComplaintMeterApi adapter for inventory complaints (meter replace, repair reading)
epic: SW-5
module: customers
tier: 2
sprint: S9
due: 2027-01-13
estimate_days: 1
depends_on: [CUST-7, TF-1]
blocks: [CUST-13]
labels: [v2-rewrite, customers, metering]
spec: specs/03-customers.md
spec_sections: ["5.2.3", "5.3", "4.1", "CUST-9"]
contracts: [com.softwater.customers.api.ComplaintMeterApi, com.softwater.customers.api.ReadingStatus]
schema_files: [schema/customers/V3__customers_metering.sql]
subtasks: []
---

## Goal

Inventory's complaint workflow can replace a connection's meter or record a repair reading through `ComplaintMeterApi`, inside the inventory caller's transaction, reusing the meter and reading services of CUST-7. A rolled-back complaint leaves no customers rows.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 1 (api-only calls), s5 (readings are `int`)
- `specs/00-DECISIONS.md` D-015 (int readings), D-069 (complaint ids)
- `specs/03-customers.md` s4.1 row `ComplaintMeterApi`, s5.2.3 last paragraph (`addMeterForComplaint`, `recordReadingForComplaint`), s5.3 bullet installMeter, card CUST-9
- `specs/06-contracts.md` s3 (matrix row `ComplaintMeterApi`: customers -> inventory)
- `contracts/src/main/java/com/softwater/customers/api/ComplaintMeterApi.java`, `contracts/src/main/java/com/softwater/customers/api/ReadingStatus.java`
- `schema/customers/V3__customers_metering.sql` (`meter_reading.reference_id`, `is_initial`, `status`)
- `$V1_REPO/src/connection-service/src/connected-meter/connected-meter.service.ts` (`createMeterWithReading`), `$V1_REPO/src/connection-service/src/meter-reading/meter-reading.service.ts` (`addMeterReadingByTheComplaint`)

## Preconditions

- CUST-7 DONE (`MeterService.installMeter`, `MeterReadingService`): `./gradlew integrationTest --tests '*MeterReadingIT'` exits 0.
- TF-1 DONE.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/main/java/com/softwater/customers/internal/metering/ComplaintMeterAdapter.java` | create | implements `ComplaintMeterApi`, delegates to `MeterService` / `MeterReadingService` |
| `app/src/integrationTest/java/com/softwater/customers/ComplaintMeterIT.java` | create | three cases |

## Behaviour

1. `addMeterForComplaint(orgId, connectionId, initReading, serialNumber, complaintId, actor)` runs `installMeter` (s5.3) with reading status `REPLACED` and `reference_id = complaintId`; returns `MeterChangeResult(connectedMeterId, waterMeterId, readingId)`.
2. `recordReadingForComplaint(orgId, connectionId, reading, actor, complaintId)` inserts a reading with status `REPAIRED`, `is_initial = true`, `reference_id = complaintId`, and no `meter_reading_rate` rows.
3. Both methods join the caller's transaction (no new transaction); a caller rollback removes every row they wrote.
4. Reading values are `int`.

## Interfaces

- `ComplaintMeterApi` (`contracts/src/main/java/com/softwater/customers/api/ComplaintMeterApi.java`).
- Tables `water_meter`, `connected_meter`, `meter_reading` (`schema/customers/V3__customers_metering.sql`).

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*ComplaintMeterIT'` exits 0 with `replaceMeter`, `repairReading` (readings are ints) and `rollsBackWithCaller` (a rolled-back caller leaves nothing).

## Tests to write

- `ComplaintMeterIT.replaceMeter` (integration): new active meter, previous meter inactive, reading REPLACED with `reference_id` = complaint id.
- `ComplaintMeterIT.repairReading` (integration): reading REPAIRED, `is_initial = true`, no rate rows, int value.
- `ComplaintMeterIT.rollsBackWithCaller` (integration): caller transaction rolled back -> no new rows.

## Out of scope

- The complaint workflow itself (inventory, spec 05); meter and reading rules owned by CUST-7.

## Assumptions and open questions

- s4.1 names `MeterReadingService` as implementer of `ComplaintMeterApi`, card CUST-9 names `ComplaintMeterAdapter`; this brief follows the card (the adapter delegates to `MeterReadingService`). Not STOP-AND-ASK.
- `complaintId` is a `long` in the contract while `reference_id` is text; store its decimal string form. Not STOP-AND-ASK (column type fixed by the schema file).
- Tier 2: depends on tier-2 CUST-7.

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

None: estimate 1 d (< 2 d); the task is one PR checked by `./gradlew integrationTest --tests '*ComplaintMeterIT'`.
