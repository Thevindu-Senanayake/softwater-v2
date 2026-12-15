---
id: CUST-2
summary: Customers contract fakes (10) in testFixtures with CustomersFakesTest
epic: SW-5
module: customers
tier: 1
sprint: S4
due: 2026-12-11
estimate_days: 3
depends_on: [T0-SPIKE-A, TF-1]
blocks: [BILL-07, BILL-08, BILL-10, BILL-11, BILL-12, BILL-14, BILL-15, BILL-16, BILL-17, BILL-18, BILL-19, BILL-20, BILL-21, BILL-22, BILL-23, BILL-24, BILL-26, BILL-31, INV-4, INV-6, INV-8]
labels: [v2-rewrite, customers, fakes]
spec: specs/03-customers.md
spec_sections: ["4.1", "9", "CUST-2"]
contracts: [com.softwater.customers.api.ConnectionQuery, com.softwater.customers.api.TariffQuery, com.softwater.customers.api.ReadingQuery, com.softwater.customers.api.ChargePlanQuery, com.softwater.customers.api.ChargePlanPosting, com.softwater.customers.api.PartyQuery, com.softwater.customers.api.MeterReadingApi, com.softwater.customers.api.ConnectionLifecycleApi, com.softwater.customers.api.ConnectionSelectionApi, com.softwater.customers.api.ComplaintMeterApi, com.softwater.platform.api.paging.KeysetPage]
schema_files: []
subtasks:
  - { id: CUST-2.1, summary: "FakeConnectionQuery, FakeTariffQuery, FakeReadingQuery with their CustomersFakesTest cases", estimate_days: 1 }
  - { id: CUST-2.2, summary: "FakeChargePlanQuery, FakeChargePlanPosting, FakePartyQuery with their test cases", estimate_days: 1 }
  - { id: CUST-2.3, summary: "FakeMeterReadingApi, lifecycle, selection and complaint fakes; conformance green", estimate_days: 1 }
---

## Goal

Every `customers.api` contract interface has one in-memory scripted fake in the shared `testFixtures` source set, so billing and inventory tasks can test against customers before the real implementations exist (Rule P, D-079). `FakeConformanceTest` (delivered by TF-1) proves each fake implements every method, lives in `com.softwater.customers.testfixtures` and is listed in `specs/fakes.csv`.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 1, s7 (testFixtures layout), s9 DEV-B02
- `specs/00-DECISIONS.md` D-061, D-067, D-079 (fakes: one package, one owner)
- `specs/03-customers.md` s4 introduction (2,000-id chunk rule), s4.1 (interfaces table and "Test doubles" note), s9 intro, card CUST-2 in "Jira-ready task list"
- `specs/06-contracts.md` s10 (Rule P, fakes table row CUST-2, package rule)
- `specs/fakes.csv` (rows with `owner_task` CUST-2)
- `contracts/src/main/java/com/softwater/customers/api/ConnectionQuery.java`, `TariffQuery.java`, `ReadingQuery.java`, `ChargePlanQuery.java`, `ChargePlanPosting.java`, `PartyQuery.java`, `MeterReadingApi.java`, `ConnectionLifecycleApi.java`, `ConnectionSelectionApi.java`, `ComplaintMeterApi.java` (all under `contracts/src/main/java/com/softwater/customers/api/`)
- `contracts/src/main/java/com/softwater/platform/api/paging/KeysetPage.java`

## Preconditions

- T0-SPIKE-A DONE: `bash contracts/compile.sh` prints `javac OK`.
- TF-1 DONE: `./gradlew test --tests '*FakeConformanceTest'` exits 0 for the platform and identity fakes (the test and the `java-test-fixtures` source set exist).

## Files to create or modify

Paths: `TF/` = `app/src/testFixtures/java/com/softwater/customers/testfixtures/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `TF/FakeConnectionQuery.java` | create | incl. `pageReport` (keyset over scripted list) and `documentCounts` |
| `TF/FakeTariffQuery.java` | create | scripted tariffs |
| `TF/FakeReadingQuery.java` | create | incl. `latestValuesAsOf` filtering scripted readings by `asOf` |
| `TF/FakeChargePlanQuery.java` | create | scripted `InstallmentSource` lists and reconnect fees |
| `TF/FakeChargePlanPosting.java` | create | records `MarkPostedCommand` and `unpostByBills` calls |
| `TF/FakePartyQuery.java` | create | scripted customers, agents, suppliers, fund categories |
| `TF/FakeMeterReadingApi.java` | create | scripted `RecordedReading`s, idempotent on `readingId` |
| `TF/FakeConnectionLifecycleApi.java` | create | records calls, scripted `ReconnectResult` |
| `TF/FakeConnectionSelectionApi.java` | create | scripted `ConnectionRef` lists |
| `TF/FakeComplaintMeterApi.java` | create | records calls, scripted `MeterChangeResult` |
| `app/src/test/java/com/softwater/customers/testfixtures/CustomersFakesTest.java` | create | behaviour of the fakes |

## Behaviour

1. Each fake implements every abstract method of its interface with in-memory, scripted data (setters or builder methods on the fake); no persistence, no Spring context.
2. `FakeChargePlanPosting` records every `MarkPostedCommand` passed to `markPosted` and every `(orgId, billIds)` passed to `unpostByBills`, readable by the test.
3. `FakeMeterReadingApi.record` returns the scripted `RecordedReading`; a second call with the same `readingId` returns the stored result with `alreadyExisted = true` and records no new reading.
4. `FakeConnectionQuery.pageReport` pages its scripted rows by keyset `(premises_number asc, id asc)` with an opaque cursor and `limit`; `documentCounts` returns the scripted `ConnectionDocCounts` (zeros for an unknown id, s5.9).
5. `FakeReadingQuery.latestValuesAsOf` returns, per connection, the value of the newest scripted reading with `createdAt <= asOf` (`asOf` null = no limit); connections without readings are absent.
6. Collections larger than 2,000 ids throw `IllegalArgumentException("chunk too large")` (s4 introduction).

## Interfaces

- The ten interfaces of `contracts/src/main/java/com/softwater/customers/api/` listed in the front matter, with their nested records (`MarkPostedCommand`, `ReconnectPosting`, `RecordReadingCommand`, `RecordedReading`, `ConnectionSearchOptions`, `ConnectionRef`, `MeterChangeResult`, `FundCategoryView`).
- Fake class names and package exactly as `specs/fakes.csv` rows owned by CUST-2.

## Acceptance criteria

- [ ] `./gradlew test --tests '*FakeConformanceTest'` exits 0 for the customers package (each fake implements every abstract method, lives in `com.softwater.customers.testfixtures`, is listed in `specs/fakes.csv`).
- [ ] `./gradlew test --tests '*CustomersFakesTest'` exits 0 (scripted returns, recorded `MarkPostedCommand` and `unpostByBills` calls).

## Tests to write

- `CustomersFakesTest` (unit): one method per fake asserting its scripted return; `chargePlanPostingRecordsCalls` (Behaviour 2); `meterReadingApiIdempotentOnReadingId` (Behaviour 3); `connectionQueryPageReportKeyset` (Behaviour 4); `readingQueryLatestValuesAsOf` (Behaviour 5); `chunkTooLarge` (Behaviour 6).
- `FakeConformanceTest` exists (TF-1); this task makes it pass for the ten customers fakes.

## Out of scope

- Real persistence and implementations (CUST-3..CUST-19); platform and identity fakes (TF-1); ledger fakes (TF-2).

## Assumptions and open questions

- The spec does not fix the scripting API of the fakes (method names for loading scripted data). Default: plain `put`/`add` methods on each fake, named after the contract method they feed; not STOP-AND-ASK because the fakes are test code only and consumers adapt to the delivered API.
- The 2,000-id chunk rule (Behaviour 6) is stated for the real implementations in s4; applying it in the fakes keeps consumers honest. Not STOP-AND-ASK.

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
| CUST-2.1 | FakeConnectionQuery, FakeTariffQuery, FakeReadingQuery with their CustomersFakesTest cases | 1 d | `./gradlew test --tests '*CustomersFakesTest'` exits 0 for the three fakes |
| CUST-2.2 | FakeChargePlanQuery, FakeChargePlanPosting, FakePartyQuery with their test cases | 1 d | `chargePlanPostingRecordsCalls` and the party/plan cases pass |
| CUST-2.3 | FakeMeterReadingApi, lifecycle, selection and complaint fakes; conformance green | 1 d | `./gradlew test --tests '*FakeConformanceTest' --tests '*CustomersFakesTest'` exits 0 |
