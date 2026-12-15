---
id: CUST-14
summary: Billing contract stub listeners and CustomersEventContractTest for customers events
epic: SW-5
module: customers
tier: 2
sprint: S10
due: 2027-01-22
estimate_days: 1
depends_on: [CUST-10B, TF-1]
blocks: [CUST-17]
labels: [v2-rewrite, customers, contract-test]
spec: specs/03-customers.md
spec_sections: ["4.2", "9.1", "CUST-14"]
contracts: [com.softwater.customers.api.event.NewConnectionPaymentCreated, com.softwater.customers.api.event.LoanCreated, com.softwater.customers.api.event.FundCreated, com.softwater.customers.api.event.RecoveryCreated, com.softwater.customers.api.event.ConcessionApproved, com.softwater.customers.api.event.ConnectionReconnected, com.softwater.customers.api.event.PartyAccountChanged, com.softwater.customers.api.event.ConnectionCreated, com.softwater.customers.api.event.ConnectionUpdated, com.softwater.customers.api.event.ConnectionStatusChanged, com.softwater.customers.api.event.CustomerCreated, com.softwater.customers.api.event.CustomerUpdated, com.softwater.customers.api.event.MeterInstalled, com.softwater.customers.api.event.TariffChanged, com.softwater.customers.api.event.MeterReadingRecorded, com.softwater.customers.api.event.MeterReadingReversed, com.softwater.platform.api.event.DomainEvent]
schema_files: []
subtasks: []
---

## Goal

A test-only billing stub listens to the six SYNC plan events and `PartyAccountChanged` exactly as billing will (`@EventListener` + `@Transactional(MANDATORY)`), proving every payload carries the fields billing needs and that a failing listener rolls the customers producer back. `CustomersEventContractTest` (C11) pins the shape of every customers event record.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 6 (SYNC delivery class), s5 (event naming and JSON fields)
- `specs/00-DECISIONS.md` D-010 (event catalogue rules), D-011 (delivery classes), D-041 (plan-creation event payloads)
- `specs/03-customers.md` s4.2 (events table with delivery and billing action; `schemaVersion` from `DomainEvent`), s9.1 row `CustomersEventContractTest` (C11), card CUST-14
- `specs/06-contracts.md` s4.4 (plan creation flow), s5 (event catalogue rows of customers)
- every record under `contracts/src/main/java/com/softwater/customers/api/event/` named in the front matter, `contracts/src/main/java/com/softwater/platform/api/event/DomainEvent.java`

## Preconditions

- CUST-10B DONE (producers of `LoanCreated`, `FundCreated`, `RecoveryCreated`, `ConcessionApproved`; CUST-6 produces `NewConnectionPaymentCreated`): `./gradlew integrationTest --tests '*ConcessionApproveIT'` exits 0.
- TF-1 DONE (`FakeEventPublisher`).

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/test/java/com/softwater/customers/BillingContractStub.java` | create | stub listeners (test source set only) |
| `app/src/test/java/com/softwater/customers/CustomersEventContractTest.java` | create | contract test C11 |

## Behaviour

1. `BillingContractStub` declares one `@EventListener` + `@Transactional(MANDATORY)` method per SYNC event: `NewConnectionPaymentCreated`, `LoanCreated`, `FundCreated`, `RecoveryCreated`, `ConcessionApproved`, `ConnectionReconnected`, plus `PartyAccountChanged`; each records the received event and can be switched to throw.
2. For each of these events the test asserts that every field of the s4.2 row and the `specs/06-contracts.md` s5 payload column is non-null in a producer-built event (`FundCreated.creditAccountCode/Name` = fund category `fund_code`/`name`; `RecoveryCreated.creditAccountCode/Name` from `IncomeAccountQuery`).
3. With the stub switched to throw, the producer transaction rolls back (no plan header, no installments) - `stubThrowingRollsBackProducer`.
4. C11: every customers event record of s4.2 is built with a full payload; `eventType()` equals the simple class name; `schemaVersion()` equals 1.

## Interfaces

- Event records of `contracts/src/main/java/com/softwater/customers/api/event/` and `DomainEvent`.
- No production code changes.

## Acceptance criteria

- [ ] `./gradlew test --tests '*CustomersEventContractTest'` exits 0, including `stubThrowingRollsBackProducer`.

## Tests to write

- `CustomersEventContractTest` (contract): `everyEventHasFullPayload` (Behaviour 4, all 16 records), `syncPayloadsCarryBillingFields` (Behaviour 2), `stubThrowingRollsBackProducer` (Behaviour 3).

## Out of scope

- Real billing listeners (`PartyAccountListener`, plan posting recipes, spec 04); `ConnectionReconnected` producer behaviour (CUST-7).

## Assumptions and open questions

- `stubThrowingRollsBackProducer` needs a producer transaction against the database, while the acceptance command runs `./gradlew test` (unit source set). STOP-AND-ASK if the `test` source set has no database access; the alternative is moving this method to `integrationTest`, which changes the acceptance command.
- `ConnectionReconnected` is produced by CUST-7, which is not a prerequisite; its payload is checked from the record only (card: "event records only"). Not STOP-AND-ASK.
- Tier 2: depends on tier-2 CUST-10B.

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

None: estimate 1 d (< 2 d); checked by `./gradlew test --tests '*CustomersEventContractTest'`.
