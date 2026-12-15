---
id: BILL-13
summary: Unrecognized-receipt settlement P14 with byte-exact remark and 409 on second settle
epic: SW-7
module: billing
tier: 2
sprint: S14
due: 2027-02-18
estimate_days: 1
depends_on: [BILL-12, TF-1]
blocks: [BILL-27B]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["7 P14", "BILL-13"]
contracts: [com.softwater.ledger.api.PostingApi, com.softwater.ledger.api.BalanceQuery, com.softwater.ledger.api.ReferenceSequenceApi, com.softwater.ledger.api.ReferenceType, com.softwater.ledger.api.FixedAccount, com.softwater.identity.api.CashAccountQuery]
schema_files: [schema/billing/V1__billing_schema.sql]
---

## Goal

An unrecognized receipt (P2) can be settled against a connection: the settlement columns are set on `billing.connection_receipt`, one ledger pair moves the amount from `200000` to the connection with the v1 remark byte-for-byte, and the receipt stays SCHEDULE so the next bill run consumes it. A second settlement is rejected with 409 (D-047).

## Read first

- `specs/00-ARCHITECTURE.md` s5 (idempotency, errors)
- `specs/00-DECISIONS.md` D-047 (settlement), D-082
- `specs/04-billing.md` s7 row P14 and "P14 in detail" steps 1-7, s10.1b `PC-P14`, s10.2 `IT-P14`, `IT-P14-double`, Deviations D-BIL-09, card BILL-13
- `schema/billing/V1__billing_schema.sql` (`connection_receipt` settlement columns `unrecognized_receipt_settle_code`, `unrecognized_receipt_settle_date`, `unrecognized_receipt_remark`, `unrecognized_receipt_settled_by`)
- `contracts/src/main/java/com/softwater/ledger/api/ReferenceType.java` (`UNRECOGNIZED_SETTLE_RECEIPT_ID`), `contracts/src/main/java/com/softwater/ledger/api/BalanceQuery.java`, `contracts/src/main/java/com/softwater/identity/api/CashAccountQuery.java`
- `$V1_REPO/src/ledger-service/src/connection-receipt/receipt-unrecognized.service.ts` (lines 52-138), `$V1_REPO/src/ledger-service/src/connection-receipt/receipt-unrecognized.controller.ts` (lines 22-37)

## Preconditions

- BILL-12 DONE: `./gradlew integrationTest --tests '*ReceiptReversalIT'` exits 0; `ReceiptRepository` and `LedgerRemarks` exist.
- Fakes as BILL-12: `FakePostingApi`, `FakeReferenceSequenceApi`, `FakeBalanceQuery` (TF-2), `FakeCashAccountQuery` (TF-1).

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/receipt/UnrecognizedReceiptController.java` | create | two endpoints |
| `B/receipt/UnrecognizedSettlementService.java` | create | steps 1-7 |
| `B/receipt/UnrecognizedRemark.java` | create | constant `UNRECOGNIZED_SETTLE_REMARK_TEMPLATE` |
| `app/src/test/java/com/softwater/billing/PostingRecipesTest.java` | create or modify (BILL-12 and the other posting tasks BILL-13..BILL-21 are not all ordered: create the class if absent, otherwise add rows; on merge keep all rows, D-098) | row `PC-P14` |
| `app/src/integrationTest/java/com/softwater/billing/receipt/UnrecognizedSettlementIT.java` | create | `IT-P14`, `IT-P14-double` |

## Behaviour

`POST /receipt-unrecognized` (`CONNECTION_RECEIPT_FULL`, idempotent) body `{receiptId, connectionId, remark?}`:
1. `code = ReferenceSequenceApi.next(orgId, UNRECOGNIZED_SETTLE_RECEIPT_ID)` (prefix `" UN/REC-"` with a leading space, 4 digits).
2. Load the receipt (missing: 404 `NOT_FOUND`); `unrecognized_receipt_settle_code` already set: 409 `CONFLICT`, nothing written. A receipt that has a connection may be settled (no check).
3. Set `unrecognized_receipt_settle_code = code`, `unrecognized_receipt_settle_date = now`, `unrecognized_receipt_remark = remark`, `unrecognized_receipt_settled_by = actor`, `connection_id = request.connectionId`; receipt status unchanged (`SCHEDULE`).
4. `cashAccount = CashAccountQuery.byId(receipt.cash_account_id)`; `accDetails = [name, accountCode, type]` non-empty values joined with `' / '`.
5. `remark = combine("Receipt Account - " + accDetails + ",\n        \n      Settled Date – " + y + " - " + m + " - " + d + ", Remark " + (remark ?? "-"), DATE(unrecognizedPaymentDate))`: literal line breaks, 8 and 6 leading spaces, en dash `–`, kept byte-for-byte in `UNRECOGNIZED_SETTLE_REMARK_TEMPLATE`; `y/m/d` = year, month 1-12 unpadded, day of the settle date in the business zone.
6. ONE pair without `withPeriod`: Dr `FixedAccount.LIABILITY_RECEIPT_UNRECOGNIZED` (`200000`, LIABILITY) / Cr connection NORMAL (`AccountRef.connection(connectionId, connectionId)`), amount `receipt.amount`, `referenceId = code`, `sourceType "UNRECOGNIZED_SETTLE"`, `sourceRef = code`, key `UNREC:{receiptId}`.
7. `GET /receipt-unrecognized/balance` (`CONNECTION_RECEIPT_FULL`) = `BalanceQuery.balance(orgId, GENERAL, "200000", Stream.NORMAL)`, missing `0.00`, returned as a Money string.

## Interfaces

- Endpoints `POST /receipt-unrecognized`, `GET /receipt-unrecognized/balance` under `/v1/orgs/{orgId}`.
- Table `billing.connection_receipt` (no `receipt_unrecognized` table).

## Acceptance criteria

- [ ] `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*UnrecognizedSettlementIT'` exits 0 (`PC-P14` remark byte-for-byte, `IT-P14`, `IT-P14-double`).
- [ ] `E2E-BILL-13` is acceptance of BILL-27B (R3-001), not of this task.

## Tests to write

- `PostingRecipesTest` row `PC-P14` (unit): remark template byte-for-byte (en dash, line breaks, spaces), pair accounts and reference.
- `UnrecognizedSettlementIT` (integration): `IT-P14` settlement columns set, one pair Dr `200000` / Cr connection, balance endpoint reflects it; `IT-P14-double` second settle 409 `CONFLICT`, nothing written.
- The integration tests of this task declare `FakePostingApi` (TF-2), `FakeBalanceQuery` (TF-2), `FakeReferenceSequenceApi` (TF-2), `FakeCashAccountQuery` (TF-1) as `@Primary` beans in a nested `@TestConfiguration` and script or assert them there; the real implementations (LG-3, LG-5, LG-7, PI-20) are not prerequisites of this task, so the tests behave the same before and after those tasks merge (D-098).

## Out of scope

- A separate `receipt_unrecognized` table (D-047).
- Bill-run consumption of the receipt (BILL-08).

## Assumptions and open questions

- A-BIL-02: second settlement rejected with 409 `CONFLICT` (D-047). A-BIL-23: settling a receipt that has a connection is allowed. A-BIL-09: balance stream NORMAL. None STOP-AND-ASK.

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
