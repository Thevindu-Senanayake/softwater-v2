---
id: LG-7
summary: Reference sequences for all 19 ReferenceType values and AGENT book transaction labels
epic: SW-4
module: ledger
tier: 1
sprint: S7
due: 2026-12-31
estimate_days: 2
depends_on: [LG-3, T0-SPIKE-D, TF-1, TF-2]
blocks: [BILL-27A, LG-11, LG-12, LG-8]
labels: [v2-rewrite, ledger, sequences]
spec: specs/02-ledger.md
spec_sections: ["2.15", "2.16", "4.5", "5.7", "6.2", "8 L7", "12 LG-7"]
contracts: [com.softwater.ledger.api.ReferenceSequenceApi, com.softwater.ledger.api.ReferenceType, com.softwater.ledger.api.AgentBookAccounts, com.softwater.ledger.api.PostedEntry, com.softwater.ledger.api.Book]
schema_files: [schema/ledger/V1__ledger_core.sql]
subtasks:
  - { id: LG-7.1, summary: "ReferenceSequenceService and repository with unit, ownership and T-CON-5 tests", estimate_days: 1 }
  - { id: LG-7.2, summary: "AGENT transactionLabel formatting in PostingService with AgentBookIT", estimate_days: 1 }
---

## Goal

The ledger is the single owner of reference codes (`REC-0001`, `OLE-0001`, `INV-0001` ...): `ReferenceSequenceService` implements `ReferenceSequenceApi.next/nextBlock` for all 19 `ReferenceType` values with one atomic statement, fixing the v1 duplicate-code race; AGENT-book postings get the 4-digit `transactionLabel`. Billing has no sequence table (D-023).

## Read first

- `specs/00-ARCHITECTURE.md` s5 (reference sequences), s9 DEV-B09
- `specs/00-DECISIONS.md` D-023, D-024, D-025, D-049, D-081
- `specs/02-ledger.md` s2 items 15, 16; s4.1 (`PostedEntry.transactionLabel`, `AgentBookAccounts`); s4.5; s5.7; s6.2 (SQL); s8 L7; s9.1 U-SEQ-1..5; s9.3 T-CON-5, I-AGT-1..4; s12 card LG-7
- `contracts/src/main/java/com/softwater/ledger/api/ReferenceSequenceApi.java`, `ReferenceType.java` (`prefix()`, `format(long)`), `AgentBookAccounts.java`, `PostedEntry.java`
- `schema/ledger/V1__ledger_core.sql` (`reference_sequence`, `org_sequence`)
- `$V1_REPO/src/ledger-service/src/ledger-service-id-store/ledger-service-id-store.repo.ts` (lines 25-40)
- `$V1_REPO/src/ledger-service/src/common/constants/ledger-service-id-type.ts`
- `$V1_REPO/src/ledger-service/src/agent-ledger/agent-ledger.repo.ts` (lines 13-38)

## Preconditions

- LG-3 DONE: `./gradlew integrationTest --tests '*PostingServiceIT'` exits 0.
- T0-SPIKE-D DONE (row S0-17 PASS); TF-1, TF-2 DONE: `./gradlew test --tests '*FakeConformanceTest'` exits 0.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/main/java/com/softwater/ledger/internal/sequence/ReferenceSequenceService.java` | create | implements `ReferenceSequenceApi` |
| `app/src/main/java/com/softwater/ledger/internal/sequence/ReferenceSequenceRepository.java` | create | `JdbcClient`, SQL of 02 s6.2 |
| `app/src/main/java/com/softwater/ledger/internal/posting/PostingService.java` | modify | AGENT `transactionLabel` zero-padded to 4 |
| `app/src/test/java/com/softwater/ledger/` | create | `ReferenceSequenceTest`, `ReferenceSequenceOwnershipTest` |
| `app/src/integrationTest/java/com/softwater/ledger/{ReferenceSequenceIT,AgentBookIT}.java` | create | integration tests |

## Behaviour

1. `next(orgId, type)` runs one `insert into ledger.reference_sequence(org_id, type, prefix, next_id) values (...) on conflict (org_id, type) do update set next_id = ledger.reference_sequence.next_id + :n returning next_id - :n as first_id` with n = 1 and returns `type.format(first_id)`.
2. `nextBlock(orgId, type, count)` reserves `count` consecutive codes atomically; `count` outside 1..100,000 => `BusinessException(VALIDATION_ERROR)` (D-098).
3. Format = `prefix + zeroPad(n, digits)`: default 4 digits, `SUPPLIER_REFUND_ID` 3, `SUBSCRIPTION_RETURN_ID` 0 (no padding), `FUND_VOUCHER`/`CREDIT_INVOICE_ID`/`METER_READING_AND_BALANCE_MIGRATOR` 3; longer numbers are not truncated; a leading-space prefix (`" UN/REC-"`) is kept. Output equals `ReferenceType.format`.
4. `TRANSACTION_ID` and `AGENT_TRANSACTION_ID` exist only for migration seeding; no v2 code calls `next` for them (transaction numbers come from `org_sequence`).
5. AGENT book: `PostedEntry.transactionLabel` = `txn_no` zero-padded to 4 (`"0001"`); GENERAL label is the plain number; one transaction number for all pairs of a command; zero pairs stored; stream key `(account, false, false)`.
6. No file under `schema/billing` defines `id_sequence`.

## Interfaces

- `ReferenceSequenceApi.next`, `nextBlock` (`contracts/src/main/java/com/softwater/ledger/api/ReferenceSequenceApi.java`).
- Tables `reference_sequence`, `org_sequence` (`schema/ledger/V1__ledger_core.sql`). No endpoint, no event.

## Acceptance criteria

- [ ] `./gradlew test --tests '*ReferenceSequenceTest'` exits 0 (U-SEQ-1..5, formats equal `ReferenceType.format`).
- [ ] `./gradlew integrationTest --tests '*ReferenceSequenceIT' --tests '*AgentBookIT'` exits 0 (T-CON-5: 64 threads x 100 `next()` => 6,400 unique contiguous codes; AGENT label `0001`; I-AGT-1..4).
- [ ] `./gradlew test --tests '*ReferenceSequenceOwnershipTest'` exits 0 (greps `schema/billing` for `id_sequence` and fails if present).

## Tests to write

- `ReferenceSequenceTest` (unit): U-SEQ-1..4 (`REC-0007`, `SUP_REF-007`, `REF_AGT_SUB12`, `INV-12345`, `" UN/REC-0001"`, block of 3 from next_id 5 => `INV-0005..0007`); U-SEQ-5 (all 19 prefixes/digits equal the v1 table; `FNVOU-007`, `CRINV-1000`, `MI_BAL-001`).
- `ReferenceSequenceIT`: T-CON-5.
- `AgentBookIT`: I-AGT-1..3 (numbering `0001`, zero pairs kept, stream independent of lending), I-AGT-4 (zero-commission pair stored).
- `ReferenceSequenceOwnershipTest`.

## Out of scope

- Billing use of the codes (spec 04); customers/inventory/identity id stores.
- Migration seeding of `reference_sequence` (LG-12).

## Assumptions and open questions

- Resolved (D-098): 02 s4.5 fixes the range 1..100,000 for `nextBlock` but not the error for a value outside it; it is `BusinessException(VALIDATION_ERROR)` (400), the code used for every other invalid argument. STOP-AND-ASK: no.
- OQ-2 (this brief): 02 s8 L7 names the class `ReferenceSequenceImpl`, the s12 card names `ReferenceSequenceService`. Default: `ReferenceSequenceService` (card). STOP-AND-ASK: no.
- A-GLB-03 (02): `JdbcClient` under RLS PROVISIONAL until S0-17 PASS. STOP-AND-ASK: yes.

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
| LG-7.1 | ReferenceSequenceService and repository with unit, ownership and T-CON-5 tests | 1 d | `./gradlew test --tests '*ReferenceSequenceTest' --tests '*ReferenceSequenceOwnershipTest'` and `./gradlew integrationTest --tests '*ReferenceSequenceIT'` exit 0 |
| LG-7.2 | AGENT transactionLabel formatting in PostingService with AgentBookIT | 1 d | `./gradlew integrationTest --tests '*AgentBookIT'` exits 0 |

Sum of subtask estimates = 2 d.
