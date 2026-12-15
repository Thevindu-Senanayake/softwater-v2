---
id: LG-1
summary: Ledger Flyway verification: V1..V4 on Postgres 16 with LedgerSchemaIT
epic: SW2-3
module: ledger
release: 3.0
sprint: W03
due: 2026-12-29
estimate_days: 2
depends_on: [PI-02]
blocks: [L3-02]
labels: [v2-rewrite, ledger, schema]
spec: specs/02-ledger.md
spec_sections: ["3", "6", "6.1", "8 L1", "12 LG-1"]
contracts: []
schema_files: [schema/ledger/V1__ledger_core.sql, schema/ledger/V2__ledger_manual_entries.sql, schema/ledger/V3__ledger_integrity.sql, schema/ledger/V4__ledger_rls.sql, schema/modules.txt]
subtasks:
  - { id: LG-1.1, summary: "Flyway order, balance trigger and compat exemption tests", estimate_days: 1 }
  - { id: LG-1.2, summary: "Immutability, app-role privileges, AGENT zero amount and RLS fail-closed tests", estimate_days: 1 }
---

## Goal

The four ledger migrations already in `schema/ledger/` are proven on an empty PostgreSQL 16 by `LedgerSchemaIT`: they apply after platform, the pair-balance trigger, immutability guards, AGENT zero-amount rule and fail-closed RLS behave as 02 s6 says. Defects found in the SQL are fixed here; no Java production code is written.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 5 (RLS), s6 (Flyway rule, roles `softwater_owner`/`softwater_app`)
- `specs/00-DECISIONS.md` D-007 (per-module Flyway), D-024 (AGENT zero amounts), D-026 (compat switch), D-059 (`forbid_change`), D-060 (`check-schema.sh` rules), D-077
- `specs/02-ledger.md` s3 rows 10-17, s6 (incl. "Notes that the SQL cannot say" 1-5), s6.1, s8 L1, s12 card LG-1, Assumptions A-LED-09, A-LED-11
- `specs/06-contracts.md` s6 (database migration contract, s6.5 schema-check rules)
- `schema/ledger/V1__ledger_core.sql`, `schema/ledger/V2__ledger_manual_entries.sql`, `schema/ledger/V3__ledger_integrity.sql`, `schema/ledger/V4__ledger_rls.sql`
- `schema/platform/V1__platform_baseline.sql` (`current_org()`, `enable_tenant_rls`, `grant_app`, `forbid_change`)
- `schema/modules.txt`

## Preconditions

- PI-02 DONE: `./gradlew integrationTest --tests '*DatabaseBaselineIT'` exits 0 and `bash tools/ci/check-schema.sh` exists and exits 0.
- `bash tools/validate-schema.sh` prints `SCHEMA VALIDATION: PASS`.
- `grep -x ledger schema/modules.txt` prints `ledger` (already true; add the line only if missing).

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `schema/ledger/V1__ledger_core.sql` .. `schema/ledger/V4__ledger_rls.sql` | modify (only to fix a defect found by the tests) | ledger DDL |
| `schema/modules.txt` | modify (only if `ledger` is missing) | module list |
| `app/src/integrationTest/java/com/softwater/ledger/LedgerSchemaIT.java` | create | schema integration test |

## Behaviour

1. Flyway for module `ledger` uses history table `ledger.flyway_schema_history`, location `db/migration/ledger`, versions V1..V4, applied after `platform` and `identity`.
2. A raw `INSERT` of a GENERAL pair whose debit and credit differ fails with SQLSTATE `23514` (statement trigger `trg_pairs_balanced`, function `ledger.check_pairs_balanced`).
3. The same unbalanced pair inside a `journal_entry` with `compat_unbalanced = true` is accepted (trigger skips flagged and `is_migrated` entries).
4. `UPDATE` or `DELETE` on `journal_line`, `journal_entry`, `ledger_transaction`, `reversal_marker` fails (immutability triggers via `platform.forbid_change()`, SQLSTATE 42501), also as role `softwater_app` (privileges revoked in V3).
5. A `journal_line` with amount 0 and `book = 'AGENT'` inserts; amount 0 with `book = 'GENERAL'` fails (`check (amount >= 0 and (amount > 0 or book = 'AGENT'))`).
6. Without `app.org_id`, `select count(*)` returns 0 on each of the 11 ledger tables and an insert fails (fail closed through `platform.current_org()`).

## Interfaces

- Tables (all 11): `account`, `fiscal_period`, `org_sequence`, `ledger_transaction`, `journal_entry`, `journal_line`, `account_balance`, `reversal_marker`, `reference_sequence` (V1); `operator_entry_request`, `operator_entry_line` (V2).
- Postgres settings `app.org_id`, `app.scope`; roles `softwater_owner`, `softwater_app`.
- No contract symbol, endpoint or event.

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*LedgerSchemaIT'` exits 0 (all seven methods below on Postgres 16).
- [ ] `bash tools/ci/check-schema.sh` exits 0 for `schema/ledger`.
- [ ] `bash tools/validate-schema.sh` prints `SCHEMA VALIDATION: PASS`.

## Tests to write

`LedgerSchemaIT` (integration, Testcontainers Postgres 16, real per-module Flyway):
- `flywayAppliesAfterPlatform` - V1..V4 applied after platform; 11 tables and the V1 indexes exist.
- `unbalancedPairRejected23514` - Behaviour 2.
- `compatFlaggedEntryExempt` - Behaviour 3.
- `journalTablesImmutable` - Behaviour 4 as owner.
- `agentZeroAmountAllowed` - Behaviour 5 (both cases).
- `rlsFailsClosed` - Behaviour 6 for every table.
- `appRoleCannotDeleteJournal` - Behaviour 4 as `softwater_app`.

## Out of scope

- Any Java production code (LG-2 onwards).
- Platform SQL and helpers (PI-02).
- Migration mapping rows (LG-12).

## Assumptions and open questions

- A-LED-09 (02 Assumptions): `fiscal_period.year between 2000 and 2100` covers all migrated rows. Default: keep the check. STOP-AND-ASK: no.
- A-LED-11 (02 Assumptions): CLOSED by D-059/D-060; `platform.forbid_change()` takes no arguments and raises 42501. STOP-AND-ASK: no.
- If a test shows a defect that needs a new migration file instead of an edit (for example after the files were applied to a shared database), stop and ask: 00 s6 forbids gaps and out-of-order versions. STOP-AND-ASK: yes.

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
| LG-1.1 | Flyway order, balance trigger and compat exemption tests | 1 d | `./gradlew integrationTest --tests '*LedgerSchemaIT.flywayAppliesAfterPlatform' --tests '*LedgerSchemaIT.unbalancedPairRejected23514' --tests '*LedgerSchemaIT.compatFlaggedEntryExempt'` exits 0 |
| LG-1.2 | Immutability, app-role privileges, AGENT zero amount and RLS fail-closed tests | 1 d | `./gradlew integrationTest --tests '*LedgerSchemaIT'` exits 0 and `bash tools/ci/check-schema.sh` exits 0 |

Sum of subtask estimates = 2 d.
