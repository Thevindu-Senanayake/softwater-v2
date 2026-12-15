---
id: CUST-15
summary: Customers golden-master extractors and replays G1..G9, migration mapping rows, D-CUST registry seeds
epic: SW-5
module: customers
tier: 2
sprint: S16
due: 2027-03-02
estimate_days: 5
depends_on: [CUST-10B, CUST-5, TF-1, TM-03, TM-04, TM-06A]
blocks: []
labels: [v2-rewrite, customers, golden-master, migration]
spec: specs/03-customers.md
spec_sections: ["9.4", "2.1", "Deviations", "CUST-15"]
contracts: []
schema_files: [schema/customers/V1__customers_ids_people.sql, schema/customers/V2__customers_tariff_connection.sql, schema/customers/V3__customers_metering.sql, schema/customers/V4__customers_plans.sql, schema/customers/V5__customers_rls.sql]
subtasks:
  - { id: CUST-15.1, summary: "Customers rows in the mapping CSVs, validate-mapping PASS and MappingCoversSchemaIT", estimate_days: 1.5 }
  - { id: CUST-15.2, summary: "G1 reading rates, G2 plan headers and G5 NIC extract and replay", estimate_days: 1.5 }
  - { id: CUST-15.3, summary: "G3, G4, G6, G7, G8, G9 extracts, replays and reports", estimate_days: 1.5 }
  - { id: CUST-15.4, summary: "D-CUST registry seeds in diff-decisions.yml and check-diff-decisions PASS", estimate_days: 0.5 }
---

## Goal

The customers part of the v1 -> v2 data migration is mapped table by table, and nine golden-master hooks replay anonymised v1 data through the pure customers calculators so every difference is classified `BUG_V2 | BUG_V1 | INTENTIONAL`. Every behavioural deviation D-CUST-nn has its registry seed. **External input EXT-1 must exist before this task starts (STOP-AND-ASK).**

## Read first

- `specs/00-ARCHITECTURE.md` s6 (CI jobs `mapping-validate`), s8 item 5 (golden-master cases)
- `specs/00-DECISIONS.md` D-063 (`billTaskId` -> `bill_run_id`), D-073 (mapping CSVs), D-084 (deviation ids checked against the diff-decision log), D-092 (external inputs gate tier 2), D-096, D-097
- `specs/03-customers.md` s2.1 (tables and column decisions), s9.4 (G1..G9 table), Deviations (D-CUST-01..14 with registry kinds), Assumptions A-CUS-03, A-CUS-08, card CUST-15
- `specs/07-testing-and-migration.md` s2.4..s2.8 (scenario, fixture schema, replay harness, diff tool, diff-decisions log), s3.4 (mapping files), s9.2 rows TM-03, TM-04, TM-06A and EXT-1
- `specs/06-contracts.md` s6.5 rule 8 (mapping coverage), s11 A-EXT-01
- `schema/customers/V1__customers_ids_people.sql` .. `schema/customers/V5__customers_rls.sql`, `schema/mapping/v1-to-v2.csv`, `schema/mapping/not-migrated.csv`, `schema/mapping/generated-columns.csv`
- `tools/validate-mapping.sh`, `tools/check-diff-decisions.js`

## Preconditions

- **EXT-1** (anonymised v1 MySQL snapshot, owner role ops): `test -f docs/inputs/EXT-1.md` exits 0; until then this task is tier 2 and must not start.
- CUST-5 (`TariffCalculator`), CUST-10B (all plan kinds, `InstallmentSplitter`) DONE.
- TM-03, TM-04 (snapshot and capture tool), TM-06A (mapping tooling) DONE; TF-1 DONE.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `golden-master/customers/{g1..g9}/*` | create | extract SQL, scenario and expected fixtures per hook |
| `schema/mapping/v1-to-v2.csv` | modify | customers rows |
| `schema/mapping/not-migrated.csv` | modify | customers rows (dropped `current_posted_installment`) |
| `schema/mapping/generated-columns.csv` | modify | customers v2-only columns |
| `golden-master/decisions/diff-decisions.yml` | modify | `registry:` seed `{specId: 03, kind, decisions, rationale}` per D-CUST id |
| `app/src/integrationTest/java/com/softwater/customers/MappingCoversSchemaIT.java` | create | mapping covers the migrated schema |
| replay tests `GoldenMasterG1..G9` (package `com.softwater.customers`, source set per `specs/07-testing-and-migration.md` s2.6) | create | replays |

No `tools/migrate-customers` is created (D-029: `tools/migrate` is the only migration tool).

## Behaviour

1. Mapping: the five v1 tables `loan_installment`, `fund_installment`, `concession_installment`, `recovery_installment`, `connection_payment_installment` map to `plan_installment`; no tariff version column; v1 `billTaskId` -> `bill_run_id` copied unchanged (A-CUS-08); `current_posted_installment` columns are listed as not migrated (A-CUS-03).
2. G1: 5,000 `READ` readings with rate rows and tariff rates at reading date replayed through `TariffCalculator.calculate`; rows and totals identical to the cent; mismatches grouped Q1 / Q2 / other.
3. G2: `loan`, `fund`, `concession`, `recovery`, `connection_payment` with children replayed through `InstallmentSplitter`; `net_amount`, `interest_amount`, installment count/types/amounts identical; Q4/Q5 classified.
4. G3: installments by `billTaskId` / `postedAt` extracted for billing's `InstallmentSelector` tests (C31-C39); customers supplies the extract only.
5. G4: all id-store rows and every code through `CodeAllocator`; all codes match `LEGACY`; truncation collisions reported.
6. G5: `customer.nic, newNic, salutation` through `NicConverter`; 100 % identical.
7. G6: invariant checker over `connection`, `connection_log`, `connected_meter`, `meter_reading`: <= 1 active meter per connection; ACTIVE implies an active meter; violations form a data-quality report.
8. G7: connection payment amount/service/document/net as `BigDecimal` sum; string-concatenated v1 rows classified under D-CUST-12.
9. G8: `premises_number` duplicates/gaps report per org; the shifter keeps relative order.
10. G9: 2,000 random connections, v1 `getLatestReadingsForConnections` vs `latestByConnection`; identical ids and order.
11. Every D-CUST id of the Deviations table (01..08, 10..14; 09 withdrawn) has a registry seed with the listed `kind`.

## Interfaces

- `schema/mapping/*.csv` (format per `specs/07-testing-and-migration.md` s3.4), `golden-master/decisions/diff-decisions.yml` (s2.8).
- Pure classes `TariffCalculator`, `InstallmentSplitter`, `CodeAllocator`/`LegacyCodeFormatter`, `NicConverter`, `PremisesNumberShifter`.

## Acceptance criteria

- [ ] `bash tools/validate-mapping.sh` prints `MAPPING VALIDATION: PASS` (exit 0).
- [ ] `./gradlew integrationTest --tests '*MappingCoversSchemaIT'` exits 0 (job `mapping-validate`; every table of `customers.yml` exists in the migrated schema, check-schema rule 8).
- [ ] `./gradlew test --tests '*GoldenMasterG*'` exits 0 on the fixtures.
- [ ] `node tools/check-diff-decisions.js --spec 03` exits 0 (every D-CUST id has a registry entry).

## Tests to write

- `GoldenMasterG1` .. `GoldenMasterG9` (golden master): one class per hook, Behaviour 2..10, run on the committed fixtures.
- `MappingCoversSchemaIT` (integration): every customers table of the mapping exists in the migrated schema.

## Out of scope

- Running against production data; the capture tool and snapshot pipeline (TM-03, TM-04); billing's selector tests C31-C39 (spec 04); `tools/migrate` load code (spec 07).

## Assumptions and open questions

- **A-EXT-01 STOP-AND-ASK**: the anonymised v1 snapshot (EXT-1) does not exist yet (`docs/` is absent in the repository); the task cannot start without it.
- Acceptance item 2 names `customers.yml`, but `specs/07-testing-and-migration.md` s3.4 and D-073 define the mapping as CSV files; no `customers.yml` exists in `schema/mapping/`. STOP-AND-ASK which artefact `MappingCoversSchemaIT` reads.
- A-CUS-03, A-CUS-08 (CONFIRMED). Not STOP-AND-ASK.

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
| CUST-15.1 | Customers rows in the mapping CSVs, validate-mapping PASS and MappingCoversSchemaIT | 1.5 d | `bash tools/validate-mapping.sh` prints `MAPPING VALIDATION: PASS`; `MappingCoversSchemaIT` exits 0 |
| CUST-15.2 | G1 reading rates, G2 plan headers and G5 NIC extract and replay | 1.5 d | `./gradlew test --tests '*GoldenMasterG1' --tests '*GoldenMasterG2' --tests '*GoldenMasterG5'` exits 0 |
| CUST-15.3 | G3, G4, G6, G7, G8, G9 extracts, replays and reports | 1.5 d | `./gradlew test --tests '*GoldenMasterG*'` exits 0 |
| CUST-15.4 | D-CUST registry seeds in diff-decisions.yml and check-diff-decisions PASS | 0.5 d | `node tools/check-diff-decisions.js --spec 03` exits 0 |
