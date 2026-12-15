---
id: BILL-15
summary: Expense vouchers, supplier vouchers and supplier refunds (P9-P11) with reversal
epic: SW-7
module: billing
tier: 2
sprint: S12
due: 2027-02-03
estimate_days: 2
depends_on: [BILL-01, BILL-02, CUST-2, PI-07, TF-1, TF-2]
blocks: [BILL-25, BILL-27B]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["7 P9-P11", "BILL-15"]
contracts: [com.softwater.ledger.api.PostingApi, com.softwater.ledger.api.ReverseCommand, com.softwater.ledger.api.ReferenceSequenceApi, com.softwater.ledger.api.ReferenceType, com.softwater.ledger.api.FixedAccount, com.softwater.identity.api.ExpenseCategoryQuery, com.softwater.identity.api.CashAccountQuery, com.softwater.customers.api.PartyQuery]
schema_files: [schema/billing/V1__billing_schema.sql]
subtasks:
  - { id: BILL-15.1, summary: "VoucherService P9 with reversal and controller", estimate_days: 1 }
  - { id: BILL-15.2, summary: "SupplierVoucherService P10, SupplierRefundService P11, PostingTableIT rows", estimate_days: 1 }
---

## Goal

Billing records expense vouchers, supplier vouchers (with discount received) and supplier refunds (with discount given) with the exact v1 ledger pairs, and reverses each of them once (400 `REVERSED_ALREADY` on a second reversal).

## Read first

- `specs/00-ARCHITECTURE.md` s5 (idempotency, errors)
- `specs/00-DECISIONS.md` D-016, D-082
- `specs/04-billing.md` s2.7 (keys `VOU`, `SUPVOU`, `SUPREF`), s7 introduction (codes; `SUPPLIER_REFUND_ID` 3 digits) and rows P9, P10, P11, s10.1b `PC-P09..PC-P11`, s10.2 I11, card BILL-15
- `schema/billing/V1__billing_schema.sql` (`voucher`, `expense`, `supplier_refund`, `supplier_refund_detail`)
- `contracts/src/main/java/com/softwater/identity/api/ExpenseCategoryQuery.java`, `contracts/src/main/java/com/softwater/identity/api/CashAccountQuery.java`, `contracts/src/main/java/com/softwater/customers/api/PartyQuery.java` (`supplier`), `contracts/src/main/java/com/softwater/ledger/api/FixedAccount.java`
- `$V1_REPO/src/ledger-service/src/voucher/voucher.service.ts` (lines 50-300), `$V1_REPO/src/ledger-service/src/voucher/supplier-voucher/supplier-voucher.service.ts` (lines 86-260), `$V1_REPO/src/ledger-service/src/supplier-refund/supplier-refund.service.ts` (lines 43-230)

## Preconditions

- BILL-01, BILL-02 DONE; fakes `FakeExpenseCategoryQuery`, `FakeCashAccountQuery` (TF-1), `FakePartyQuery` (CUST-2), `FakePostingApi`, `FakeReferenceSequenceApi` (TF-2).
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-07` provides `@Idempotent` and `IdempotencyCoverageTest`.

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/payout/VoucherController.java` | create | endpoints below |
| `B/payout/VoucherService.java` | create | P9 |
| `B/payout/SupplierVoucherService.java` | create | P10 |
| `B/payout/SupplierRefundService.java` | create | P11 |
| repositories in `B/payout/` for `voucher`, `expense`, `supplier_refund`, `supplier_refund_detail` | create | JdbcClient |
| `app/src/test/java/com/softwater/billing/PostingRecipesTest.java` | create or modify (BILL-12 and the other posting tasks BILL-13..BILL-21 are not all ordered: create the class if absent, otherwise add rows; on merge keep all rows, D-098) | rows `PC-P09..PC-P11` |
| `app/src/integrationTest/java/com/softwater/billing/PostingTableIT.java` | create or modify | I11 rows P9-P11 |
| `app/src/integrationTest/java/com/softwater/billing/BillingReadsApiIT.java` | create or modify | `IT-API-BILL-READS-1` cases for `/vouchers`, `/supplier-vouchers`; BILL-12, BILL-14, BILL-15 and BILL-19 add their routes to the same class and are not all ordered: create the class if absent, otherwise add methods; on merge keep all methods (D-098) |

## Behaviour

1. P9 `POST /vouchers` (`EXPENSE_FULL`, idempotent), per expense line: Dr expense category account (`ExpenseCategoryQuery.byId`, EXPENSE, subtype `type`), period = `expense.operationYear/Month` / Cr cash account; one entry per voucher, shared reference `voucherCode`; `totalAmount = sum(amount)`, `totalPaid = totalAmount`, discount 0.
2. P10 `POST /supplier-vouchers` (`EXPENSE_FULL`), per line: Dr supplier liability `supplierAccountCode` (`PartyQuery.supplier`) amount `paidAmount` / Cr cash account amount `paidAmount`; extra pair when `discountReceived != 0`: Dr supplier liability / Cr `FixedAccount.INCOME_DISCOUNT_RECEIVED` (`413000`) amount `discountReceived`; `amount = paid + discount`.
3. P11 `POST /supplier-refunds` (`EXPENSE_FULL`), per detail: Dr cash account amount `receivedAmount` / Cr supplier liability `supplier.accountCode`; extra pair when `discountGiven != 0`: Dr `FixedAccount.EXPENSE_DISCOUNT_GIVEN` (`599001`) / Cr supplier liability.
4. Reversal `POST /vouchers/{id}/reverse`, `POST /supplier-vouchers/{id}/reverse`, `POST /supplier-refunds/{id}/reverse` (`VOUCHER_REVERSAL`, idempotent) via `PostingApi.reverse`; already reversed: 400 `REVERSED_ALREADY`.
5. Codes from `ReferenceSequenceApi.next` (`VOUCHER_ID`, `SUPPLIER_REFUND_ID`), keys `VOU:{id}`, `SUPVOU:{id}`, `SUPREF:{id}` and their `REV` forms, `sourceRef = code`.
6. Reads (`GET` lists and `GET .../{id}`) use `EXPENSE_READ` and `page/pageSize`.
- Read endpoints (spec 04 s7): `GET /vouchers` and `GET /supplier-vouchers` (each `?page&pageSize` and `/{id}`, `EXPENSE_READ`), newest first, 404 `NOT_FOUND` (v1 `GET voucher`; `GET voucher-supplier` paged, `$V1_REPO/src/ledger-service/src/voucher/supplier-voucher/supplier-voucher.controller.ts` lines 35-44).

## Interfaces

- Endpoints `/vouchers`, `/supplier-vouchers`, `/supplier-refunds` (`POST`, `GET`, `POST .../{id}/reverse`).
- Tables `voucher`, `expense`, `supplier_refund`, `supplier_refund_detail`.

## Acceptance criteria

- [ ] `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*PostingTableIT'` exits 0 (`PC-P09..PC-P11`, I11 rows P9-P11, voucher reversal twice gives 400 `REVERSED_ALREADY`).
- [ ] `./gradlew integrationTest --tests '*BillingReadsApiIT'` exits 0 for the voucher and supplier-voucher cases.

## Tests to write

- `PostingRecipesTest` rows `PC-P09` (voucher), `PC-P10` (supplier voucher with and without discount), `PC-P11` (supplier refund with and without discount).
- `PostingTableIT` rows P9-P11 and the double-reversal case.
- `IT-API-BILL-READS-1` (`BillingReadsApiIT`, voucher cases): paging, tenant isolation, 404.
- The integration tests of this task declare `FakePostingApi` (TF-2), `FakeReferenceSequenceApi` (TF-2), `FakeExpenseCategoryQuery` (TF-1), `FakeCashAccountQuery` (TF-1), `FakePartyQuery` (CUST-2) as `@Primary` beans in a nested `@TestConfiguration` and script or assert them there; the real implementations (CUST-12, LG-3, LG-7, PI-20) are not prerequisites of this task, so the tests behave the same before and after those tasks merge (D-098).

## Out of scope

- GRN data (inventory); expense-category CRUD (identity).

## Assumptions and open questions

- A-BIL-03: P9 (line level) and P11 have not been compared with v1 line by line (P10 discount account CONFIRMED). STOP-AND-ASK on any mismatch found between the v1 sources above and rows P9/P11.
- A-BIL-28: v2 reversal routes `POST .../{id}/reverse`. Not STOP-AND-ASK.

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
| BILL-15.1 | VoucherService P9 with reversal and controller | 1 d | `PC-P09` row of `PostingRecipesTest` exits 0 |
| BILL-15.2 | SupplierVoucherService P10, SupplierRefundService P11, PostingTableIT rows | 1 d | `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*PostingTableIT'` exits 0 |

Zero overlap: each subtask starts after the one above passes its acceptance check.
