---
id: LG-2
summary: Ledger domain model: fixed-account catalogue, account registry and chart seeder
epic: SW-4
module: ledger
tier: 1
sprint: S4
due: 2026-12-11
estimate_days: 3
depends_on: [LG-1, TF-1, TF-2]
blocks: [LG-3, LG-9]
labels: [v2-rewrite, ledger, registry]
spec: specs/02-ledger.md
spec_sections: ["4.1", "4.4", "5.4", "8 L2", "12 LG-2"]
contracts: [com.softwater.ledger.api.AccountRegistryApi, com.softwater.ledger.api.AccountRef, com.softwater.ledger.api.FixedAccount, com.softwater.ledger.api.AccountType, com.softwater.ledger.api.Book, com.softwater.ledger.api.ChartNode, com.softwater.platform.api.tenant.TenantContext, com.softwater.platform.api.id.Ids]
schema_files: [schema/ledger/V1__ledger_core.sql]
subtasks:
  - { id: LG-2.1, summary: "FixedAccountCatalog and named-interface package-info files with unit tests", estimate_days: 1 }
  - { id: LG-2.2, summary: "AccountRepository and AccountRegistryService with AccountRegistryServiceIT", estimate_days: 1 }
  - { id: LG-2.3, summary: "ChartSeeder under advisory lock and LedgerArchitectureTest import rule", estimate_days: 1 }
---

## Goal

The ledger has its account model: `FixedAccountCatalog` (ordered list over `FixedAccount`), `AccountRegistryService` implementing `AccountRegistryApi` over table `account` with `JdbcClient`, and `ChartSeeder` that seeds fixed accounts idempotently under an advisory lock. Billing is the only caller of the registry (D-005); the ledger has no `OrgCreated` listener and never imports identity.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rules 1 and 4 (ledger depends on `platform::api` only; named interfaces), s5 (IDs)
- `specs/00-DECISIONS.md` D-004, D-005 (registry fed by billing), D-058 (income-category map stays in billing), D-081 (`JdbcClient`), D-079
- `specs/02-ledger.md` s2 item 7, s4.1 (`AccountRef`, `FixedAccount` rows), s4.4, s5.4 (catalogue, names first-wins, chart tree), s8 L2, s12 card LG-2
- `specs/06-contracts.md` s3 (provider/consumer matrix), s4 (flows; registry calls)
- `contracts/src/main/java/com/softwater/ledger/api/AccountRegistryApi.java`, `AccountRef.java`, `FixedAccount.java`, `AccountType.java`, `Book.java`, `ChartNode.java`
- `contracts/src/main/java/com/softwater/platform/api/tenant/TenantContext.java`, `contracts/src/main/java/com/softwater/platform/api/id/Ids.java`
- `schema/ledger/V1__ledger_core.sql` (table `account`)
- `$V1_REPO/src/libs/common/src/constants/fixed-account-type.ts` (lines 51-87)
- `$V1_REPO/src/ledger-service/src/chart-of-account/chart-of-account.service.ts`

## Preconditions

- LG-1 DONE: `./gradlew integrationTest --tests '*LedgerSchemaIT'` exits 0.
- TF-1 and TF-2 DONE: `./gradlew test --tests '*FakeConformanceTest'` exits 0.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/main/java/com/softwater/ledger/internal/account/FixedAccountCatalog.java` | create | ordered list over `FixedAccount` |
| `app/src/main/java/com/softwater/ledger/internal/account/AccountRepository.java` | create | `JdbcClient` SQL on `ledger.account` |
| `app/src/main/java/com/softwater/ledger/internal/account/AccountRegistryService.java` | create | implements `AccountRegistryApi` |
| `app/src/main/java/com/softwater/ledger/internal/account/ChartSeeder.java` | create | fixed-account seeding |
| `app/src/main/java/com/softwater/ledger/api/package-info.java` | modify (created by T0-SPIKE-B; content must equal this cell) | `@NamedInterface("api")` |
| `app/src/main/java/com/softwater/ledger/api/event/package-info.java` | modify (created by T0-SPIKE-B; content must equal this cell) | `@NamedInterface("events")` |
| `app/src/main/java/com/softwater/ledger/api/spi/package-info.java` | create | SPI package marker |
| `app/src/test/java/com/softwater/ledger/` | create | `FixedAccountCatalogTest`, `ChartSeederTest`, `LedgerArchitectureTest` |
| `app/src/integrationTest/java/com/softwater/ledger/AccountRegistryServiceIT.java` | create | registry IT |

## Behaviour

1. `FixedAccountCatalog` lists the 34 `FixedAccount` constants in declaration order (32 distinct codes); the name of a code is the first constant for it (`FixedAccount.ofCode`): `412000` -> `INCOME_NEW_CONNECTION`, `450000` -> `INCOME_CASH_INTEREST`.
2. `register(orgId, book, ref, parentCode, leaf)` is an idempotent upsert on `(org_id, book, code)` that updates `name`, `parent_code`, `is_leaf` and sets `active = true`.
3. `rename` changes the name; `deactivate` sets `active = false` and keeps the row (history); `find` returns the `AccountRef` or empty.
4. `seedFixedAccounts(orgId)` inserts every `FixedAccount` code once (names per Behaviour 1) and the static chart skeleton parents of 02 s5.4, inside `pg_advisory_xact_lock(hashtextextended('ledger-seed:' || orgId, 0))`; a second or concurrent call inserts nothing.
5. `ChartSeeder` is called by `seedFixedAccounts` and (in LG-9) lazily by `ChartOfAccountQuery.tree`.
6. No class in `com.softwater.ledger` imports `com.softwater.identity`; no `OrgCreated` listener exists.
7. Data access is `JdbcClient` with SQL text blocks; no JPA, no jOOQ.

## Interfaces

- `AccountRegistryApi` (`register`, `rename`, `deactivate`, `seedFixedAccounts`, `find`) - `contracts/src/main/java/com/softwater/ledger/api/AccountRegistryApi.java`.
- Table `ledger.account` (`schema/ledger/V1__ledger_core.sql`). No endpoint (registry has no REST surface, 02 s7), no event.

## Acceptance criteria

- [ ] `./gradlew test --tests '*FixedAccountCatalogTest' --tests '*ChartSeederTest'` exits 0 (34 constants, 32 distinct codes, `412000` named `INCOME_NEW_CONNECTION`, `450000` named `INCOME_CASH_INTEREST`).
- [ ] `./gradlew integrationTest --tests '*AccountRegistryServiceIT'` exits 0 (`seedFixedAccounts` twice leaves the count unchanged; `register` is an idempotent upsert; `deactivate` keeps history).
- [ ] `./gradlew test --tests '*LedgerArchitectureTest'` exits 0 (`ledgerImportsOnlyPlatform`) and `! grep -rn "com.softwater.identity" app/src/main/java/com/softwater/ledger` exits 0.

## Tests to write

- `FixedAccountCatalogTest` (unit) - U-ACC-1: fixed-code detection via `FixedAccount.isFixedCode`, counts, first-wins names.
- `ChartSeederTest` (unit) - U-CHART-1 part: seed set equals the catalogue codes plus the s5.4 skeleton parents.
- `AccountRegistryServiceIT` (integration) - I-REG-1 (upsert + parent/child), I-REG-2 (seed twice no-op; two concurrent seeds create each code once), I-REG-3 (rename/deactivate keep history).
- `LedgerArchitectureTest.ledgerImportsOnlyPlatform` (ArchUnit).

## Out of scope

- Chart tree query and P&L (LG-9).
- Billing listeners that call the registry (spec 04).
- Account upsert on the posting hot path (LG-3).

## Assumptions and open questions

- OQ-1 (this brief): 02 s5.4 does not list the `parent_code`/`is_leaf` values written for fixed codes. Default: derive them from the s5.4 tree (top-level codes `parent_code` null; `599001` under `503000`, non-leaf per its `clickable=false`; `is_leaf` = clickable flag); `403000` and `410000` are seeded but not placed in the tree. STOP-AND-ASK: yes, if the tree in s5.4 cannot be expressed with these values.
- A-GLB-03 (02 Assumptions): `JdbcClient` behaviour under RLS is PROVISIONAL until `docs/boot4-spike.md` row S0-17 is PASS. STOP-AND-ASK: yes, only for version-specific snippets.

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
| LG-2.1 | FixedAccountCatalog and named-interface package-info files with unit tests | 1 d | `./gradlew test --tests '*FixedAccountCatalogTest'` exits 0 |
| LG-2.2 | AccountRepository and AccountRegistryService with AccountRegistryServiceIT | 1 d | `./gradlew integrationTest --tests '*AccountRegistryServiceIT'` exits 0 (I-REG-1, I-REG-3) |
| LG-2.3 | ChartSeeder under advisory lock and LedgerArchitectureTest import rule | 1 d | `./gradlew test --tests '*ChartSeederTest' --tests '*LedgerArchitectureTest'` exits 0 and I-REG-2 passes |

Sum of subtask estimates = 3 d.
