---
id: BILL-20
summary: Credit invoice (P22, no ledger posting) and income (P23, ASSETS-typed credit leg)
epic: SW-7
module: billing
tier: 2
sprint: S14
due: 2027-02-17
estimate_days: 1
depends_on: [BILL-01, BILL-02, CUST-2, PI-07, TF-1, TF-2]
blocks: [BILL-27B]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["7B P22", "7B P23", "BILL-20"]
contracts: [com.softwater.ledger.api.ReferenceSequenceApi, com.softwater.ledger.api.ReferenceType, com.softwater.ledger.api.PostingApi, com.softwater.ledger.api.AccountRef, com.softwater.identity.api.IncomeAccountQuery, com.softwater.identity.api.CashAccountQuery]
schema_files: [schema/billing/V2__billing_plan_postings.sql]
---

## Goal

`POST /credit-invoices` stores a credit invoice with its details and posts nothing (as v1), and `POST /incomes` stores an income and posts one pair from the cash account to the income account typed ASSETS while quirk Q18 is on.

## Read first

- `specs/00-ARCHITECTURE.md` s5 (idempotency)
- `specs/00-DECISIONS.md` D-049 (`CREDIT_INVOICE_ID`, `INCOME_ID`), D-082
- `specs/04-billing.md` s2.7 (key `INC:{id}`), s7B rows P22, P23, s9 (Q18), s10.1b `PC-P23`, s10.2 `IT-P22-1`, card BILL-20
- `schema/billing/V2__billing_plan_postings.sql` (`income`, `credit_invoice`, `credit_invoice_detail`)
- `contracts/src/main/java/com/softwater/identity/api/IncomeAccountQuery.java`, `contracts/src/main/java/com/softwater/identity/api/CashAccountQuery.java`, `contracts/src/main/java/com/softwater/ledger/api/ReferenceType.java`
- `$V1_REPO/src/connection-service/src/credit-invoice/credit-invoice.service.ts` (lines 24-69), `$V1_REPO/src/ledger-service/src/income/income.service.ts` (lines 37-110)

## Preconditions

- BILL-01, BILL-02 DONE; fakes `FakeIncomeAccountQuery`, `FakeCashAccountQuery` (TF-1), `FakePostingApi`, `FakeReferenceSequenceApi` (TF-2).
- Flag `billing.legacy-quirks.q18IncomeLegTypedAssets` (default true) bound in `BillingProperties`.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-07` provides `@Idempotent` and `IdempotencyCoverageTest`.

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/plan/CreditInvoiceController.java`, `B/plan/CreditInvoiceService.java` | create | P22 |
| `B/payout/IncomeController.java`, `B/payout/IncomeService.java` | create | P23 |
| `app/src/test/java/com/softwater/billing/PostingRecipesTest.java` | create or modify (BILL-12 and the other posting tasks BILL-13..BILL-21 are not all ordered: create the class if absent, otherwise add rows; on merge keep all rows, D-098) | rows `PC-P22`, `PC-P23` |
| `app/src/integrationTest/java/com/softwater/billing/plan/CreditInvoiceIT.java`, `app/src/integrationTest/java/com/softwater/billing/payout/IncomeIT.java` | create | integration |

## Behaviour

1. P22 `POST /credit-invoices` (`INVOICE_FULL`, idempotent) body `{connectionId, details:[{type, amountType, amount, description?}]}`; `type` in NEW_CONNECTION_FEE, MATERIAL_CONNECTION, MAINTENANCE_CHARGE, OTHER_CHARGES; `amountType` in LENDING_BALANCE, INSTALLMENTS_ON_THE_NEXT_BILL, CUSTOM_AMOUNT; code `CRINV-nnn` (`CREDIT_INVOICE_ID`); `total = sum(amount)`; stores `credit_invoice` and `credit_invoice_detail` including `description`; answers `201 {id, code}`; no ledger posting. The v1 GET stubs are not ported.
2. P23 `POST /incomes` (`EXPENSE_FULL`, idempotent) body `{amount, paymentMethod, chequeReference?, cashAccountId, incomeAccountId, date:LocalDate, remark}`; code `INC-nnnn` (`INCOME_ID`); stores `billing.income`.
3. P23 pair, `referenceId` = code, key `INC:{id}`, `sourceType INCOME`: Dr cash account (ASSETS, subtype `currentAssetType`) / Cr income account `IncomeAccountQuery.byId` typed ASSETS while `q18IncomeLegTypedAssets` (INCOME when off), no subtype, name = account name; remark `combine(remark, DATE(date), CHEQUE(chequeReference))` with no wrapper on `DATE`.

## Interfaces

- Endpoints `POST /credit-invoices`, `POST /incomes` under `/v1/orgs/{orgId}`.
- Tables `credit_invoice`, `credit_invoice_detail`, `income` (`schema/billing/V2__billing_plan_postings.sql`).

## Acceptance criteria

- [ ] `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*CreditInvoiceIT' --tests '*IncomeIT'` exits 0 (`PC-P22`, `PC-P23` exact income pair incl. ASSETS typing under Q18, `IT-P22-1` zero ledger rows).

## Tests to write

- `PostingRecipesTest` rows `PC-P22` (no command built) and `PC-P23` (pair, typing with Q18 on and off, remark).
- `CreditInvoiceIT` (`IT-P22-1`): rows stored, zero ledger rows, response `{id, code}`.
- `IncomeIT`: income stored, one pair posted, code `INC-0001`.
- The integration tests of this task declare `FakeReferenceSequenceApi` (TF-2), `FakePostingApi` (TF-2), `FakeIncomeAccountQuery` (TF-1), `FakeCashAccountQuery` (TF-1) as `@Primary` beans in a nested `@TestConfiguration` and script or assert them there; the real implementations (LG-3, LG-7, PI-20) are not prerequisites of this task, so the tests behave the same before and after those tasks merge (D-098).

## Out of scope

- Income-account CRUD (identity); budget listing (BILL-25).

## Assumptions and open questions

- A-BIL-14: income credit leg typed ASSETS (flag `q18IncomeLegTypedAssets`). A-BIL-16: response `{id, code}`, `description` stored. Not STOP-AND-ASK.
- Note (this brief): `PC-P22` is named by the card but not listed in s10.1b; default: a row asserting no `PostingCommand` is built. Not STOP-AND-ASK.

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
