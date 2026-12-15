---
id: CUST-7
summary: Metering and lifecycle - MeterReadingApi, ReadingQuery, ConnectionLifecycleApi, meter endpoints
epic: SW-5
module: customers
tier: 2
sprint: S9
due: 2027-01-11
estimate_days: 4.5
depends_on: [CUST-5, CUST-6, PI-06, T0-SPIKE-E, TF-1]
blocks: [BILL-27A, CUST-13, CUST-16, CUST-9]
labels: [v2-rewrite, customers, metering]
spec: specs/03-customers.md
spec_sections: ["5.2", "5.3", "5.9", "6", "7", "9.2", "CUST-7"]
contracts: [com.softwater.customers.api.MeterReadingApi, com.softwater.customers.api.ReadingQuery, com.softwater.customers.api.ConnectionLifecycleApi, com.softwater.customers.api.ReadingView, com.softwater.customers.api.ReadingStatus, com.softwater.customers.api.RateBreakdown, com.softwater.customers.api.event.MeterInstalled, com.softwater.customers.api.event.MeterReadingRecorded, com.softwater.customers.api.event.MeterReadingReversed, com.softwater.customers.api.event.ConnectionReconnected, com.softwater.customers.api.event.ConnectionStatusChanged, com.softwater.platform.api.time.BusinessClock, com.softwater.platform.api.error.ErrorCode]
schema_files: [schema/customers/V3__customers_metering.sql, schema/customers/V2__customers_tariff_connection.sql]
subtasks:
  - { id: CUST-7.1, summary: "MeterService installMeter and LifecycleStateMachineTest", estimate_days: 1 }
  - { id: CUST-7.2, summary: "MeterReadingService record, preview, reverse, recordMigrated with MeterReadingIT", estimate_days: 1.5 }
  - { id: CUST-7.3, summary: "ConnectionLifecycleService disconnect and reconnect with reconnect fee", estimate_days: 1 }
  - { id: CUST-7.4, summary: "ReadingQueryRepository (LATERAL, latestValuesAsOf), Meter/Reading controllers, coverage endpoints, ReadingQueryIT and API ITs", estimate_days: 1 }
---

## Goal

Meters can be installed, readings recorded (idempotent on `readingId`), previewed and reversed through `MeterReadingApi`, connections disconnected and reconnected through `ConnectionLifecycleApi` (with a scheduled reconnect fee), and billing reads readings through `ReadingQuery` with bounded statement counts. Billing's reading entry and reconnect use case (spec 04) call these contracts inside billing's transaction (D-002).

## Read first

- `specs/00-ARCHITECTURE.md` s4 rules 1, 6, s5 (readings are `int`, time from `BusinessClock`)
- `specs/00-DECISIONS.md` D-002 (reading flow), D-015 (int readings), D-031 (preview), D-070 (reconnect fees), D-078 (`latestValuesAsOf`)
- `specs/03-customers.md` s4.1 rows `ReadingQuery`, `MeterReadingApi`, `ConnectionLifecycleApi`, s4.2 rows `ConnectionReconnected`, `MeterInstalled`, `MeterReadingRecorded/Reversed`, s5.2 (5.2.1 record check order, 5.2.2 preview, 5.2.3 reverse and `recordMigrated`), s5.3 (state diagram, installMeter, disconnect, reconnect), s5.9 `ReadingQuery.latestValuesAsOf`, s6 items 1, 3, 6, s7 rows `/connections/{id}/meters*`, `/readings*`, `/readings/consumption`, `/disconnect` (`IT-API-CUST-17..22`), s9.1 `LifecycleStateMachineTest`, s9.2 `MeterReadingIT`, `IT-RDG-ASOF-1`, s10 (metrics, spans, audit), card CUST-7
- `specs/06-contracts.md` s4 flows (reading entry, reconnect), s5 rows of the events above, s7 (`METER_NOT_FOUND`, `METER_NOT_ACTIVE`, `NO_PREVIOUS_METER_READING_FOUND`, `REVERSED_ALREADY`, `CONNECTION_ALREADY_DISCONNECTED`, `CONNECTION_ALREADY_NOT_DISCONNECTED`, `INVALID_READING_DIFFERENCE`)
- `contracts/src/main/java/com/softwater/customers/api/MeterReadingApi.java`, `ReadingQuery.java`, `ConnectionLifecycleApi.java`, `ReadingView.java`, `ReadingStatus.java` (same folder), event records under `contracts/src/main/java/com/softwater/customers/api/event/`
- `schema/customers/V3__customers_metering.sql` (`water_meter`, `connected_meter`, `meter_reading`, `meter_reading_rate`, `connection_reconnect`, `ix_meter_reading_conn_latest`, `ux_connected_meter_one_active`)
- `$V1_REPO/src/connection-service/src/meter-reading/meter-reading.service.ts` (`create`, `getConsumptionAmount`, lines 931-1000 preview), `$V1_REPO/src/connection-service/src/meter-reading/meter-reading.repo.ts` (lines 367-381), `$V1_REPO/src/connection-service/src/connection/connection-disconnect-reconnect/connection-disconnect-reconnect.service.ts`, `$V1_REPO/src/connection-service/src/connected-meter/connected-meter.service.ts`, `$V1_REPO/src/connection-service/src/water-meter/water-meter.service.ts`, `$V1_REPO/src/connection-service/src/common/schema/meter-reading.entity.ts`

## Preconditions

- CUST-5 DONE (`TariffCalculator`, `TariffService`): `./gradlew test --tests '*TariffCalculatorTest'` exits 0.
- CUST-6 DONE (connections, `CodeAllocator` use): `./gradlew integrationTest --tests '*ConnectionServiceIT'` exits 0.
- TF-1 DONE (`MutableBusinessClock`, `FakeEventPublisher`).
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-06` provides the real `EventPublisher` and outbox used by integration tests; `T0-SPIKE-E` provides `QueryCountAssert` (app/src/testFixtures/java/com/softwater/testsupport/QueryCountAssert.java).

## Files to create or modify

Paths: `C/` = `app/src/main/java/com/softwater/customers/internal/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `C/metering/MeterService.java` | create | installMeter, meter lists |
| `C/metering/MeterReadingService.java` | create | implements `MeterReadingApi` |
| `C/metering/ReadingQueryRepository.java` | create | implements `ReadingQuery` |
| `C/connection/ConnectionLifecycleService.java` | create | implements `ConnectionLifecycleApi` |
| `C/web/MeterController.java`, `C/web/ReadingController.java` | create | endpoints |
| `app/src/test/java/com/softwater/customers/internal/connection/LifecycleStateMachineTest.java` | create | unit |
| `app/src/integrationTest/java/com/softwater/customers/{MeterReadingIT,ReadingQueryIT}.java` | create | integration |
| `app/src/integrationTest/java/com/softwater/customers/QueryCountIT.java` | modify | `latestByConnection(2000,3)` <= 3, `latestValuesAsOf(2000)` = 1 |
| `app/src/integrationTest/java/com/softwater/customers/{MeterListApiIT,MeterByIdsApiIT,WithLatestReadingsApiIT}.java` | create | `IT-API-CUST-45`, `IT-API-CUST-46`, `IT-API-CUST-15` |
| `app/src/test/resources/readonly-posts.txt` | modify (created by PI-07) | add `POST /meters/by-ids` and `POST /connections/with-latest-readings` (read-only POSTs, no `@Idempotent`) |

## Behaviour

1. `record(RecordReadingCommand)` checks in order: connection exists in org with a tariff else `NOT_FOUND`; active connected meter else 400 `METER_NOT_ACTIVE`; latest reading of that meter (newest by `created_at desc, id desc`, `status <> 'REVERSED'`; INSTALLED, REPLACED, REPAIRED, UNINSTALLED, REINSTALLED, MIGRATED are baselines) else 400 `NO_PREVIOUS_METER_READING_FOUND`; `diff = value - latest.value`, `diff < 0` -> 422 `INVALID_READING_DIFFERENCE`; tariff of the connection now (`BusinessClock`), `TariffCalculator.calculate(rates, diff, strictLegacy)`; insert `meter_reading` (status as requested, default `READ`) and `meter_reading_rate` rows exactly as calculated; `publish(MeterReadingRecorded)` (informational); return `RecordedReading`.
2. Same `readingId` again -> stored result with `alreadyExisted = true`, no writes. Client-supplied rates are not accepted here (billing recomputes, D-CUST-04).
3. `preview(orgId, connectionId, reading)` returns `consumptionCharge`, `fixedRental`, `consumption`; `rates` contains rows only for the zero-difference special case (D-031); throws `NO_PREVIOUS_METER_READING_FOUND`, `METER_NOT_ACTIVE`, `INVALID_READING_DIFFERENCE`.
4. `reverse(orgId, billCode, remark, actor)`: reading with `reference_id = billCode` (newest if several) -> `status = REVERSED`, `reference_id = 'REV/' + billCode`, `reversed_at/by`, `reverse_remark`; `publish(MeterReadingReversed)`; already reversed -> 400 `REVERSED_ALREADY`; none -> `NOT_FOUND`. `recordMigrated` inserts a `MIGRATED` baseline (value = initialReading, given `reference_id`).
5. `installMeter` (one transaction): deactivate the current active connected meter (its water meter status unchanged, QUIRK); new `water_meter ACTIVE`; `connection.active_status = ACTIVE` unconditionally (QUIRK: also reactivates DEACTIVATED); new `connected_meter`; reading `{value = initReading, estimated = false, status INSTALLED}` or `REPLACED` with `reference_id = complaintId`; `publish(MeterInstalled)` and `publish(ConnectionStatusChanged)` when the status changed. Two concurrent installs leave one active meter (`ux_connected_meter_one_active`).
6. `disconnect`: already `DEACTIVATED` -> 400 `CONNECTION_ALREADY_DISCONNECTED`; no active meter -> 400 `METER_NOT_FOUND`; else connection `DEACTIVATED`, connected meter `is_active = false`, water meter `UNINSTALLED`, reading `{UNINSTALLED, value = latest non-REVERSED value}`.
7. `reconnect` (billing checks the balance first): connection not `DEACTIVATED` -> 400 `CONNECTION_ALREADY_NOT_DISCONNECTED`; connection `ACTIVE`; reactivate the connected meter with `max(updated_at)`, water meter `ACTIVE`, reading `{REINSTALLED, latest value}`; allocate `RECON-xxx`; insert `connection_reconnect {amount = tariff.reconnect_price, status SCHEDULE}`; `publishLocal(ConnectionReconnected)` (fee may be 0); return `ReconnectResult`.
8. `ReadingQuery.latestByConnection(ids, n)` uses the LATERAL query of s6 item 3 (`status <> 'REVERSED'`, `ix_meter_reading_conn_latest`) then one select for rates and one for meter serials (<= 3 statements); never loads all readings of a connection. `latestForConnection` and `byReferenceIds` per the contract.
9. `latestValuesAsOf(orgId, ids, asOf)`: `select distinct on (connection_id) ... order by connection_id, created_at desc, id desc` with `created_at <= asOf` (`asOf` null = no limit); reversed readings NOT excluded; connections without readings absent; <= 2,000 ids; 1 statement.
10. Endpoints (base `/v1/orgs/{orgId}`): `POST /connections/{id}/meters` (`CONNECTION_FULL`, `@Idempotent`, `{waterMeter{serialNumber, initReading}, replaceReference?}` -> 201 `{connectedMeterId, waterMeterId}`); `GET /connections/{id}/meters`, `/meters/active`, `/readings?page&pageSize` (`{latest, count, data[]}` newest first), `/readings/latest`, `/readings/latest-three`, `/readings/consumption?reading=` (`RateBreakdown` preview) (`CONNECTION_READ`); `POST /connections/{id}/disconnect` (`CONNECTION_FULL`, `@Idempotent`, 204). `AuditLog.record` for disconnect, reconnect and reading reversal; metric `customers.reading.recorded`; spans `record`.
- Coverage endpoints (spec 03 s7, DEV-B19): `GET /meters?page&pageSize` returns `{count, data:[WaterMeterView{id, serialNumber, initReading, createdAt}]}` ordered by `created_at desc, id desc` for the tenant (v1 `GET water-meter`, `$V1_REPO/src/connection-service/src/water-meter/water-meter.service.ts` lines 19-21). `POST /meters/by-ids` with `{ids}` (1..2,000 entries, read-only POST listed in `readonly-posts.txt`) returns the tenant's meters among those ids, omitting unknown or foreign ids without error; 400 `VALIDATION_ERROR` for an empty list or more than 2,000 ids (v1 `POST water-meter/byIds`, `$V1_REPO/src/connection-service/src/water-meter/water-meter.repo.ts` lines 18-22).
- `POST /connections/with-latest-readings` (`IT-API-CUST-15`, moved from CUST-6, D-098): `{connectionIds[<=2000]}` (read-only POST) returns connections with customer name/picture, active meter and latest reading, as spec 03 s7 states.

## Interfaces

- Implements `MeterReadingApi`, `ReadingQuery`, `ConnectionLifecycleApi` (contract paths in Read first).
- Events `MeterInstalled`, `ConnectionStatusChanged`, `MeterReadingRecorded`, `MeterReadingReversed` (ASYNC); `ConnectionReconnected` (SYNC).
- Tables of `schema/customers/V3__customers_metering.sql`; `customers.connection.active_status`.

## Acceptance criteria

- [ ] `./gradlew test --tests '*LifecycleStateMachineTest'` exits 0.
- [ ] `./gradlew integrationTest --tests '*MeterReadingIT'` exits 0 (validation order; idempotent on `readingId` with 10 threads -> 1 row; `reverse` sets `REV/<billCode>` and `REVERSED_ALREADY`; `preview` returns rate rows only for the zero-difference case; reconnect inserts a SCHEDULE fee and publishes `ConnectionReconnected` via `publishLocal`).
- [ ] `./gradlew integrationTest --tests '*ReadingQueryIT'` exits 0 (`latestByConnection(2000,3)` <= 3 statements; `IT-RDG-ASOF-1`: value of the newest reading with `created_at <= asOf`, reversed readings included, `asOf` null = no limit, connections without readings absent, 1 statement).
- [ ] `./gradlew integrationTest --tests '*MeterListApiIT' --tests '*MeterByIdsApiIT'` exits 0 (`IT-API-CUST-45`, `IT-API-CUST-46`).
- [ ] `./gradlew integrationTest --tests '*WithLatestReadingsApiIT'` exits 0 (`IT-API-CUST-15`).

## Tests to write

- `LifecycleStateMachineTest` (unit): every transition of the s5.3 diagram including the forbidden ones and the installMeter reactivation quirk.
- `MeterReadingIT` (integration/concurrency): check order of Behaviour 1; 10 threads same `readingId` -> 1 row; reverse and `REVERSED_ALREADY`; preview rows; two concurrent `installMeter` -> one active meter; disconnect errors; reconnect fee and event.
- `ReadingQueryIT` (integration): statement count of `latestByConnection`; `IT-RDG-ASOF-1`.
- `IT-API-CUST-45` (`MeterListApiIT`): page sizes and order; rows of another tenant never appear.
- `IT-API-CUST-46` (`MeterByIdsApiIT`): mixed known, unknown and foreign ids return only the known tenant rows; 0 and 2,001 ids give 400.

## Out of scope

- Bill closing, ledger pairs, SMS, open-bill rule `NO_OPEN_BILL`, `POST /meter-readings*`, `POST /connections/{id}/reconnect` (billing, spec 04); `ComplaintMeterApi` (CUST-9); `markPosted` of reconnect fees (CUST-11); `E2E-CUST-02`, `-03` (CUST-17).

## Assumptions and open questions

- A-CUS-11 / D-031: preview returns rate rows only for zero difference. A-CUS-16: `latestValuesAsOf` includes reversed readings. Neither STOP-AND-ASK.
- s4.1 says `MeterReadingService` also implements `ComplaintMeterApi`, while card CUST-9 creates `ComplaintMeterAdapter`; this task does not implement `ComplaintMeterApi`. Not STOP-AND-ASK.
- Resolved (D-098): statement counts use `QueryCountAssert` (T0-SPIKE-E) and the SYNC/ASYNC event assertions the real `EventPublisher` (PI-06); both are ancestors of this task. STOP-AND-ASK: no.
- Tier 2: planned after the RC (capacity, `specs/08-delivery-plan.md`).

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
| CUST-7.1 | MeterService installMeter and LifecycleStateMachineTest | 1 d | `./gradlew test --tests '*LifecycleStateMachineTest'` exits 0 |
| CUST-7.2 | MeterReadingService record, preview, reverse, recordMigrated with MeterReadingIT | 1.5 d | `MeterReadingIT` record/preview/reverse cases pass |
| CUST-7.3 | ConnectionLifecycleService disconnect and reconnect with reconnect fee | 1 d | `MeterReadingIT` disconnect and reconnect cases pass; `./gradlew integrationTest --tests '*MeterReadingIT'` exits 0 |
| CUST-7.4 | ReadingQueryRepository (LATERAL, latestValuesAsOf), Meter/Reading controllers, coverage endpoints, ReadingQueryIT and API ITs | 1 d | `./gradlew integrationTest --tests '*ReadingQueryIT' --tests '*MeterListApiIT' --tests '*MeterByIdsApiIT' --tests '*WithLatestReadingsApiIT'` exits 0 |
