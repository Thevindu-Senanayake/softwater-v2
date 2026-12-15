---
id: CUST-17
summary: Customers end-to-end suite E2E-CUST-01..14 with test hooks and query-count header
epic: SW-5
module: customers
tier: 2
sprint: S11
due: 2027-01-29
estimate_days: 3
depends_on: [CUST-13, CUST-14, T0-SPIKE-E, TF-1]
blocks: [INV-9, TM-11B]
labels: [v2-rewrite, customers, e2e]
spec: specs/03-customers.md
spec_sections: ["9.3", "9.5", "CUST-17"]
contracts: [com.softwater.customers.api.MeterReadingApi, com.softwater.customers.api.ChargePlanPosting, com.softwater.customers.api.ChargePlanQuery, com.softwater.customers.api.ConnectionLifecycleApi]
schema_files: []
subtasks:
  - { id: CUST-17.1, summary: "TestHooksController, QueryCountHeaderFilter, billing stub listener and E2E-CUST-01..05", estimate_days: 1 }
  - { id: CUST-17.2, summary: "E2E-CUST-06..10", estimate_days: 1 }
  - { id: CUST-17.3, summary: "E2E-CUST-11..14", estimate_days: 1 }
---

## Goal

The full application is exercised black-box through REST for the 14 customers scenarios of s9.3 (customer and connection lifecycle, metering, plans, concessions, tenancy, mobile bulk read, posting/unposting, idempotency, premises shifting, transfer, OBSERVER role, 501 route), with billing replaced by a stub listener and a profile-`e2e` hook controller for the internal contracts.

## Read first

- `specs/00-ARCHITECTURE.md` s5 (tenancy semantics, idempotency D-082), s8 item 4 (E2E tests)
- `specs/00-DECISIONS.md` D-030 (test id scheme), D-046 (test-only endpoints), D-082
- `specs/03-customers.md` s9.3 (header: `TestHooksController`, stub listener; table E2E-CUST-01..14), s9.5 (budget for E2E-CUST-08), s7 (endpoints used), card CUST-17
- `specs/07-testing-and-migration.md` s1.2 (directory and naming conventions), s1.8 (multi-tenancy testing)
- `specs/06-contracts.md` s9 row S0-20 (`QueryCountAssert`)
- `contracts/src/main/java/com/softwater/customers/api/MeterReadingApi.java`, `ChargePlanPosting.java`, `ChargePlanQuery.java`, `ConnectionLifecycleApi.java` (same folder)

## Preconditions

- CUST-13 DONE (all REST endpoints): `./gradlew integrationTest --tests '*CustomersApiIT'` exits 0.
- CUST-14 DONE (`BillingContractStub`): `./gradlew test --tests '*CustomersEventContractTest'` exits 0.
- T0-SPIKE-E DONE (`QueryCountAssert`); TF-1 DONE.

## Files to create or modify

Paths: `E/` = `app/src/e2eTest/java/com/softwater/customers/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `E/E2eCust01.java` .. `E/E2eCust14.java` | create | one class per scenario |
| `E/TestHooksController.java` | create | profile `e2e` only; calls `MeterReadingApi`, `ChargePlanPosting`, `ConnectionLifecycleApi` |
| `E/QueryCountHeaderFilter.java` | create | profile `e2e` only; writes header `X-Query-Count` using `QueryCountAssert` |

## Behaviour

1. E2E-CUST-01: admin sets id prefixes; customer; tariff R1; connection with beneficiaries, one document, connection payment (org setting on, `connection_payment` 5000, n 5, down 1000) -> `C...` ids, PENDING, installments DOWN 1000 + 5 x 800; stub observes `NewConnectionPaymentCreated` and `PartyAccountChanged`.
2. E2E-CUST-02: install meter (init 100) -> ACTIVE, reading INSTALLED; readings via hook: 105 (100/150), 120 (350/150).
3. E2E-CUST-03: disconnect -> DEACTIVATED, UNINSTALLED reading; again -> 400 `CONNECTION_ALREADY_DISCONNECTED`; reconnect through the hook after the stub reports balance 0 -> ACTIVE, REINSTALLED, `RECON-001` fee = `tariff.reconnect_price`, `ConnectionReconnected` observed.
4. E2E-CUST-04: bulk loan on `{categories:[tariff], primaryConnectionsOnly:true}` for 3 connections -> `202 {taskId}`, task SUCCESS, loans `LO-001..LO-003` in premises order, installments per L1; `loadScheduled` returns them; `markPosted` of all installments -> `posted_amount` 12,400.00, parent leaves `loadScheduled`.
5. E2E-CUST-05: concession created PENDING (not in `loadScheduled`); approve -> in `loadScheduled`; reject path; re-approve -> 400 `ALREADY_APPROVED`; forced posting failure -> 200 empty body, status unchanged; flag `approve-swallows-errors=false` -> 5xx.
6. E2E-CUST-06: NIC `853261234V` -> `newNic 198532601234`; duplicate NIC 400; image add/update/remove writes `customer_log`; search returns `C... | name | nic | newNic`.
7. E2E-CUST-07: org B JWT cannot see or modify org A connection, plan, tariff, reading (404); path org mismatch 403 `FORBIDDEN_ORG`.
8. E2E-CUST-08: `with-latest-readings` for 1,500 ids within the s9.5 budget and <= 4 SQL statements read from header `X-Query-Count`.
9. E2E-CUST-09: `markPosted` installments + reconnect fee for a bill id, then `unpostByBills` -> state identical to before.
10. E2E-CUST-10: idempotency replay on connection create and loan create (`IT-IDEM-CUST-1/2` through HTTP).
11. E2E-CUST-11: create at an occupied premises number -> run shifts, `connection_log` has one `edited` row per shifted id; a gap ends the run.
12. E2E-CUST-12: transfer: same customer 409; foreign-org customer 404 `CUSTOMER_NOT_FOUND`; inactive connection 409; success updates `cus_id` and emits `PartyAccountChanged(RENAMED)`.
13. E2E-CUST-13: OBSERVER role can GET customers, connections, tariffs, loans (200); every POST/PATCH/DELETE -> 403.
14. E2E-CUST-14: `DELETE /connections/{id}` with an `Idempotency-Key` -> 501 `NOT_IMPLEMENTED`; without the key -> 400 `VALIDATION_ERROR`.
15. `TestHooksController` and `QueryCountHeaderFilter` are active only under profile `e2e` and live only in the e2eTest source set.

## Interfaces

- REST endpoints of `specs/03-customers.md` s7; hook endpoints of `TestHooksController` (test-only, profile `e2e`); header `X-Query-Count`.

## Acceptance criteria

- [ ] `./gradlew e2eTest --tests '*E2eCust*'` exits 0 (all 14 scenarios of s9.3).

## Tests to write

- `E2eCust01` .. `E2eCust14` (e2e, REST Assured, full app): one scenario each, Behaviour 1..14.

## Out of scope

- Billing scenarios (spec 04, BILL-27A/B); system scenarios (spec 07 s8); performance assertions other than the E2E-CUST-08 statement count.

## Assumptions and open questions

- The hook routes and payloads of `TestHooksController` are not specified; they are test-only and internal to this suite. Not STOP-AND-ASK.
- E2E-CUST-08 "within the s9.5 budget" has no time figure for `with-latest-readings` in s9.5 and D-083 forbids clock thresholds on shared runners; only the `X-Query-Count` <= 4 check is asserted. STOP-AND-ASK if a time assertion is required.
- E2E-CUST-05 "forced posting failure" needs a switchable failing stub listener; reuse `BillingContractStub` behaviour from CUST-14 in the e2e source set. Not STOP-AND-ASK.
- Tier 2: depends on tier-2 CUST-13, CUST-14.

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
| CUST-17.1 | TestHooksController, QueryCountHeaderFilter, billing stub listener and E2E-CUST-01..05 | 1 d | `./gradlew e2eTest --tests '*E2eCust01' --tests '*E2eCust02' --tests '*E2eCust03' --tests '*E2eCust04' --tests '*E2eCust05'` exits 0 |
| CUST-17.2 | E2E-CUST-06..10 | 1 d | `./gradlew e2eTest --tests '*E2eCust06' --tests '*E2eCust07' --tests '*E2eCust08' --tests '*E2eCust09' --tests '*E2eCust10'` exits 0 |
| CUST-17.3 | E2E-CUST-11..14 | 1 d | `./gradlew e2eTest --tests '*E2eCust*'` exits 0 |
