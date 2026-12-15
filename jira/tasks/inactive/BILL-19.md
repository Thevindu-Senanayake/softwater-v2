---
id: BILL-19
summary: Fund voucher (P21) create and list with fund-category snapshot and one ledger pair
epic: SW-7
module: billing
tier: 2
sprint: S13
due: 2027-02-08
estimate_days: 1
depends_on: [BILL-01, BILL-02, CUST-2, PI-07, TF-1, TF-2]
blocks: [BILL-25, BILL-27B]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["7B P21", "BILL-19"]
contracts: [com.softwater.customers.api.PartyQuery, com.softwater.identity.api.CashAccountQuery, com.softwater.ledger.api.PostingApi, com.softwater.ledger.api.ReferenceSequenceApi, com.softwater.ledger.api.ReferenceType, com.softwater.ledger.api.AccountRef]
schema_files: [schema/billing/V2__billing_plan_postings.sql]
---

## Goal

`POST /fund-vouchers/{fundCategoryId}` stores a fund voucher with the fund-category snapshot and posts one pair from the fund-category liability to the cash account; errors propagate exactly as in v1 and success returns an empty body (D-088). `GET` lists the vouchers of a category.

## Read first

- `specs/00-ARCHITECTURE.md` s5 (idempotency, paging)
- `specs/00-DECISIONS.md` D-049 (`ReferenceType.FUND_VOUCHER`), D-050 (`PartyQuery.fundCategory`), D-082, D-088 (fund voucher errors)
- `specs/04-billing.md` s2.7 (key `FNVOU:{id}`), s7B header and row P21, s10.1b `PC-P21`, s10.2 `IT-P21-1`, `IT-P21-2`, card BILL-19
- `schema/billing/V2__billing_plan_postings.sql` (`fund_voucher`)
- `contracts/src/main/java/com/softwater/customers/api/PartyQuery.java` (`fundCategory`, `FundCategoryView`), `contracts/src/main/java/com/softwater/identity/api/CashAccountQuery.java`, `contracts/src/main/java/com/softwater/ledger/api/ReferenceType.java`
- `$V1_REPO/src/connection-service/src/fund-category/fund-voucher/fund-voucher.service.ts` (lines 35-126; 40 and 110)

## Preconditions

- BILL-01, BILL-02 DONE; fakes `FakePartyQuery` (CUST-2), `FakeCashAccountQuery` (TF-1), `FakePostingApi`, `FakeReferenceSequenceApi` (TF-2).
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-07` provides `@Idempotent` and `IdempotencyCoverageTest`.

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/plan/FundVoucherController.java` | create | POST and GET |
| `B/plan/FundVoucherService.java` | create | P21 |
| `B/plan/FundVoucherRepository.java` | create | JdbcClient on `billing.fund_voucher` |
| `app/src/test/java/com/softwater/billing/PostingRecipesTest.java` | create or modify (BILL-12 and the other posting tasks BILL-13..BILL-21 are not all ordered: create the class if absent, otherwise add rows; on merge keep all rows, D-098) | row `PC-P21` |
| `app/src/integrationTest/java/com/softwater/billing/plan/FundVoucherIT.java` | create | `IT-P21-1`, `IT-P21-2` |
| `app/src/integrationTest/java/com/softwater/billing/BillingReadsApiIT.java` | create or modify | `IT-API-BILL-READS-1` cases for `/fund-vouchers`; BILL-12, BILL-14, BILL-15 and BILL-19 add their routes to the same class and are not all ordered: create the class if absent, otherwise add methods; on merge keep all methods (D-098) |

## Behaviour

1. `POST /fund-vouchers/{fundCategoryId}` (`FUND_FULL`, idempotent) body `{cashAccountId, paymentMethod, reason, chequeReference, amount, remark, payeeAccountNumber, payeeName}`; one transaction.
2. Code `FNVOU-nnn` (`ReferenceType.FUND_VOUCHER`, 3 digits).
3. Fund category snapshot from `PartyQuery.fundCategory(orgId, fundCategoryId)` to `FundCategoryView(id, fundCode, name)`; unknown id: 404 `NOT_FOUND`, nothing stored.
4. ONE pair, `referenceId` = code: Dr `AccountRef.named(fundCategoryCode, LIABILITY, fundCategoryName)` / Cr cash account (`CashAccountQuery.byId`, ASSETS, subtype `currentAssetType`), amount; remark = `["Fund Voucher", payeeName, payeeAccountNumber, remark]` non-empty values joined with `" / "` (not `combine`); `sourceType FUND_VOUCHER`; key `FNVOU:{id}`.
5. Any ledger or lookup failure propagates and nothing is stored; success returns an empty body.
6. `GET /fund-vouchers/{fundCategoryId}?from&to&page&pageSize` (`FUND_READ`) answers `{count, data}`.
- Read endpoints (spec 04 s7): `GET /fund-vouchers?page&pageSize` and `GET /fund-vouchers/{id}` (`FUND_READ`), newest first, 404 `NOT_FOUND`.

## Interfaces

- Endpoints `POST /fund-vouchers/{fundCategoryId}`, `GET /fund-vouchers/{fundCategoryId}`.
- Table `billing.fund_voucher` (`schema/billing/V2__billing_plan_postings.sql`).

## Acceptance criteria

- [ ] `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*FundVoucherIT'` exits 0 (`PC-P21`, `IT-P21-1`, `IT-P21-2`: errors propagate, empty success body, D-088).
- [ ] `E2E-BILL-16` is acceptance of BILL-27B (R3-001), not of this task.
- [ ] `./gradlew integrationTest --tests '*BillingReadsApiIT'` exits 0 for the fund-voucher cases.

## Tests to write

- `PostingRecipesTest` row `PC-P21` (unit): pair accounts, remark join.
- `FundVoucherIT` (integration): `IT-P21-1` wrong cash account rolls back, voucher not stored; `IT-P21-2` unknown fund category 404, ledger failure propagated and nothing stored, success empty body.
- `IT-API-BILL-READS-1` (`BillingReadsApiIT`, fund-voucher cases): paging, tenant isolation, 404.
- The integration tests of this task declare `FakePartyQuery` (CUST-2), `FakeCashAccountQuery` (TF-1), `FakePostingApi` (TF-2), `FakeReferenceSequenceApi` (TF-2) as `@Primary` beans in a nested `@TestConfiguration` and script or assert them there; the real implementations (CUST-12, LG-3, LG-7, PI-20) are not prerequisites of this task, so the tests behave the same before and after those tasks merge (D-098).

## Out of scope

- Fund-category CRUD (customers); budget listing of fund vouchers (BILL-25).

## Assumptions and open questions

- A-BIL-24, A-BIL-25: CONFIRMED (D-049, D-050). A-BIL-17: withdrawn (D-088). No open item.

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

None: the estimate (1 d) is below 2 days (09 s2 item 12); the task is one pull request.
