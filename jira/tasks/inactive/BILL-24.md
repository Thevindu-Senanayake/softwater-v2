---
id: BILL-24
summary: Bill discounts, special notes and next-installments preview endpoints
epic: SW-7
module: billing
tier: 2
sprint: S14
due: 2027-02-18
estimate_days: 1
depends_on: [BILL-01, BILL-05, CUST-2, PI-07, TF-1, TF-2, TF-4]
blocks: [BILL-27B]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["8", "8.1", "BILL-24"]
contracts: [com.softwater.customers.api.ChargePlanQuery, com.softwater.inventory.api.InvoiceBillingApi, com.softwater.platform.api.installment.InstallmentSource, com.softwater.platform.api.installment.InstallmentLine]
schema_files: [schema/billing/V1__billing_schema.sql]
---

## Goal

Users can enable bill discounts per org, set a discount per connection, edit the five special-note boxes, and preview which installments the next bill will carry for a connection, computed by the same `InstallmentSelector` the bill run uses.

## Read first

- `specs/00-ARCHITECTURE.md` s5 (idempotency, paging)
- `specs/00-DECISIONS.md` D-003 (single selector), D-082, D-BIL-08 in `specs/04-billing.md` Deviations
- `specs/04-billing.md` s8 (row `GET /connections/{connectionId}/next-installments`), s8.1, s10.2 I15, I16, card BILL-24
- `schema/billing/V1__billing_schema.sql` (`bill_discount_setting`, `bill_discount` with unique `(org_id, connection_id)`, `bill_special_note`)
- `contracts/src/main/java/com/softwater/customers/api/ChargePlanQuery.java` (`loadScheduled`), `contracts/src/main/java/com/softwater/inventory/api/InvoiceBillingApi.java` (`loadScheduled`)
- `$V1_REPO/src/ledger-service/src/bill-discount/bill-discount.service.ts`, `$V1_REPO/src/ledger-service/src/bill-discount/bill-discount.controller.ts`, `$V1_REPO/src/ledger-service/src/bill-special-note/bill-special-note.service.ts`, `$V1_REPO/src/ledger-service/src/bill-special-note/bill-special-note.controller.ts`

## Preconditions

- BILL-01 and BILL-05 DONE (`InstallmentSelector`); fakes `FakeChargePlanQuery` (CUST-2), `FakeInvoiceBillingApi` (TF-4).
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-07` provides `@Idempotent` and `IdempotencyCoverageTest`.

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/adjust/BillDiscountController.java`, `B/adjust/BillDiscountService.java` | create | discount endpoints |
| `B/adjust/BillSpecialNoteController.java`, `B/adjust/BillSpecialNoteService.java` | create | special note |
| `B/bill/NextInstallmentsController.java` | create | preview |
| `app/src/integrationTest/java/com/softwater/billing/adjust/BillDiscountIT.java`, `SpecialNoteIT.java`, `app/src/integrationTest/java/com/softwater/billing/bill/NextInstallmentsIT.java` | create | I15, I16, preview |

## Behaviour

1. `PUT /bill-discounts/setting` (`BILL_DISCOUNT_FULL`, idempotent) `{enabled}` upserts `bill_discount_setting`.
2. `PUT /bill-discounts/{connectionId}` (`BILL_DISCOUNT_FULL`, idempotent) `{discount}` upserts `bill_discount`; a second value for the same `(org_id, connection_id)` is an update.
3. `GET /bill-discounts` (`BILL_DISCOUNT_READ`) answers `{setting, data}` paged.
4. `PUT /bill-special-note` (`BILL_FULL`, idempotent): five text boxes + `enabled`; `GET /bill-special-note` (`BILL_READ`).
5. `GET /connections/{connectionId}/next-installments` (`BILL_READ`): `ChargePlanQuery.loadScheduled` + `InvoiceBillingApi.loadScheduled`, each source through `InstallmentSelector.select`; the output equals the selector output.
6. No REST endpoint creates `bill_adjustment` rows.
7. Discount disabled: the next run uses 0 (C29, consumed by BILL-08); notes are copied into bills only when enabled.

## Interfaces

- Endpoints `PUT /bill-discounts/setting`, `PUT /bill-discounts/{connectionId}`, `GET /bill-discounts`, `PUT/GET /bill-special-note`, `GET /connections/{connectionId}/next-installments`.
- Tables `bill_discount_setting`, `bill_discount`, `bill_special_note`.

## Acceptance criteria

- [ ] `./gradlew integrationTest --tests '*BillDiscountIT' --tests '*SpecialNoteIT' --tests '*NextInstallmentsIT'` exits 0 (I15, I16, next-installments equals `InstallmentSelector` output).

## Tests to write

- `BillDiscountIT` (I15): set org setting, set per-connection discount, list, duplicate is an update, disabled gives 0 in the next run.
- `SpecialNoteIT` (I16): `PUT/GET /bill-special-note`; notes copied only when enabled.
- `NextInstallmentsIT`: response equals `InstallmentSelector.select` over the fake sources.
- The integration tests of this task declare `FakeChargePlanQuery` (CUST-2), `FakeInvoiceBillingApi` (TF-4) as `@Primary` beans in a nested `@TestConfiguration` and script or assert them there; the real implementations (CUST-11, INV-7) are not prerequisites of this task, so the tests behave the same before and after those tasks merge (D-098).

## Out of scope

- User-created adjustments (none in v1).
- Bill-run consumption of discounts and notes (BILL-08).

## Assumptions and open questions

None - all facts are fixed by the sources above.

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
