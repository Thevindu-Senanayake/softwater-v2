---
id: CUST-18
summary: PartyQuery fund-category lookup (fundCategory, fundCategories) as set-based queries
epic: SW-5
module: customers
tier: 2
sprint: S17
due: 2027-03-11
estimate_days: 0.5
depends_on: [CUST-10A, CUST-12, T0-SPIKE-E, TF-1]
blocks: []
labels: [v2-rewrite, customers]
spec: specs/03-customers.md
spec_sections: ["4.1", "CUST-18"]
contracts: [com.softwater.customers.api.PartyQuery]
schema_files: [schema/customers/V4__customers_plans.sql]
subtasks: []
---

## Goal

Billing can resolve fund categories (`FundCategoryView(id, fundCode, name)`) through `PartyQuery.fundCategory` and the set-based `fundCategories`, for example to name the credit account of a fund posting (D-050).

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 1 (api-only calls)
- `specs/00-DECISIONS.md` D-050 (fund category lookup)
- `specs/03-customers.md` s4 intro (2,000-id chunks, caller's transaction), s4.1 row `PartyQuery` (`fundCategory`, `fundCategories` -> `FundCategoryView(id, fundCode, name)`), card CUST-18
- `contracts/src/main/java/com/softwater/customers/api/PartyQuery.java` (`FundCategoryView`, `fundCategory`, `fundCategories`)
- `schema/customers/V4__customers_plans.sql` (`fund_category`)

## Preconditions

- CUST-10A DONE (fund categories exist): `./gradlew integrationTest --tests '*PlanServiceIT'` exits 0.
- TF-1 DONE.
- `PartyQueryService` exists: CUST-12 is DONE (prerequisite added, D-098).
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `T0-SPIKE-E` provides `QueryCountAssert` (app/src/testFixtures/java/com/softwater/testsupport/QueryCountAssert.java).

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/main/java/com/softwater/customers/internal/people/PartyQueryService.java` | modify | add `fundCategory`, `fundCategories` |
| `app/src/integrationTest/java/com/softwater/customers/PartyQueryIT.java` | modify | add the two test methods |

## Behaviour

1. `fundCategory(orgId, id)` returns `Optional<FundCategoryView(id, fund_code, name)>`; unknown or soft-deleted id -> empty Optional.
2. `fundCategories(orgId, ids)` returns `Map<UUID, FundCategoryView>` in 1 statement; soft-deleted rows excluded; missing ids omitted; more than 2,000 ids -> `IllegalArgumentException("chunk too large")`.
3. Both run in the caller's transaction under RLS.

## Interfaces

- `PartyQuery.fundCategory`, `PartyQuery.fundCategories` (`contracts/src/main/java/com/softwater/customers/api/PartyQuery.java`).
- Table `customers.fund_category` (read only).

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*PartyQueryIT'` exits 0 with `fundCategoryFound` (unknown id gives empty Optional) and `fundCategoriesOneStatement` (`fundCategories(100)` = 1 statement).

## Tests to write

- `PartyQueryIT.fundCategoryFound` (integration): found, unknown and soft-deleted cases.
- `PartyQueryIT.fundCategoriesOneStatement` (integration): 100 ids, 1 statement, missing ids omitted.

## Out of scope

- Fund category CRUD and `PartyAccountChanged(FUND_CATEGORY)` (CUST-10A); other `PartyQuery` methods (CUST-12).

## Assumptions and open questions

- Resolved (D-098): CUST-12 is a prerequisite; this task only adds `fundCategory` and `fundCategories` to the existing `PartyQueryService`. CUST-12 itself waits for A-CUS-02.
- Resolved (D-098): `fundCategoriesOneStatement` uses `QueryCountAssert` of T0-SPIKE-E, an ancestor of this task. STOP-AND-ASK: no.
- Tier 2: depends on tier-2 CUST-10A.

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

None: estimate 0.5 d (< 2 d); checked by `./gradlew integrationTest --tests '*PartyQueryIT'`.
