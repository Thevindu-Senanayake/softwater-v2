---
id: BILL-02
summary: Billing calculator value types, quirk flags, ledger remark and posting-key helpers
epic: SW-7
module: billing
tier: 1
sprint: S2
due: 2026-11-27
estimate_days: 2
depends_on: [T0-SPIKE-A]
blocks: [BILL-03, BILL-04, BILL-05, BILL-07, BILL-11, BILL-12, BILL-14, BILL-15, BILL-16, BILL-17, BILL-19, BILL-20, BILL-21, BILL-22]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["2.7", "4.1", "4.2", "7", "BILL-02"]
contracts: [com.softwater.ledger.api.PostingPair, com.softwater.ledger.api.PostingLine, com.softwater.ledger.api.AccountRef, com.softwater.ledger.api.FixedAccount, com.softwater.identity.api.CashAccountQuery, com.softwater.customers.api.ConnectionDetail, com.softwater.platform.api.money.Money, com.softwater.platform.api.time.OperationPeriod]
schema_files: []
subtasks:
  - { id: BILL-02.1, summary: "Flags, BillingSnapshot and result records of s4.1", estimate_days: 1 }
  - { id: BILL-02.2, summary: "LedgerRemarks, AccountRefs, PostingKeys, Pairs with tests", estimate_days: 1 }
---

## Goal

The pure package `billing.calc` holds the input/output records of the calculator and the quirk flag record, and `billing.internal` holds the shared helpers every posting recipe uses (remark builder = v1 `LedgerRemarkUtil`, account references, deterministic posting keys, pair helpers). Later calculator and posting tasks use these types instead of defining their own.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 7 (pure calculators), s5 (money, time)
- `specs/00-DECISIONS.md` D-001 (posting contract), D-014 (money JSON), D-055 (explicit reversal lines), D-056 (per-line connection flag)
- `specs/04-billing.md` s2.1 (ledger symbols), s2.7 (posting keys), s4.1 (types), s4.2 (quirk catalogue Q1-Q12), s7 introduction (`LedgerRemarks` rules), card BILL-02
- `contracts/src/main/java/com/softwater/ledger/api/PostingPair.java`, `PostingLine.java`, `AccountRef.java`, `FixedAccount.java`
- `contracts/src/main/java/com/softwater/identity/api/CashAccountQuery.java` (`CashAccountView`)
- `contracts/src/main/java/com/softwater/platform/api/installment/PostedInstallment.java`, `contracts/src/main/java/com/softwater/customers/api/ChargePlanPosting.java` (`ReconnectPosting`)
- `$V1_REPO/src/libs/common/src/util/LedgerRemarkUtil.ts`

## Preconditions

- T0-SPIKE-A DONE: `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=A` exits 0.
- `bash contracts/compile.sh` exits 0.

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`, `BT/` = `app/src/test/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/calc/Flags.java` | create | pure record of Q1-Q11 booleans (no Spring annotation, `calcIsPure`) with a `defaults()` factory returning every flag `true`; BILL-01's `BillingProperties` binds `billing.legacy-quirks.*` and builds it (G-95) |
| `B/calc/BillingSnapshot.java`, `BillResult.java`, `Effects.java`, `PreviousBill.java`, `ScheduledReceipt.java`, `ScheduledAdjustment.java`, `SpecialNotes.java` | create | records of s4.1 |
| `B/calc/Bill.java` | create | record of the columns of `billing.bill` (`schema/billing/V1__billing_schema.sql`), fields only, money as `Money`; BILL-06 adds the R10 methods (G-94) |
| `B/internal/LedgerRemarks.java` | create | `combine`, `cheque`, `date` |
| `B/internal/AccountRefs.java` | create | `connection(id,name)`, `lendingLeg(id,name)`, `cash(CashAccountView)`, `fixed(FixedAccount)` |
| `B/internal/PostingKeys.java` | create | every key format of s2.7 |
| `B/internal/Pairs.java` | create | helpers around `PostingPair.transfer` and `withPeriod` |
| `BT/internal/LedgerRemarksTest.java`, `BT/internal/PostingKeysTest.java`, `BT/calc/QuirkFlagsDefaultTest.java`, `BT/ArchitectureTests.java` | create | tests |

## Behaviour

1. `billing.calc` contains no Spring annotation and no I/O.
2. `Flags` has one boolean per quirk Q1-Q11 with the names of s4.2 (`q1EarlyReturn`, `q2LegacyEndDate`, `q3LegacyPeriod`, `q4ReconnectIncludesCanceled`, `q5NewConnectionLastWins`, `q6SelectorNoStatusCheck`, `q7ReverseAlwaysCanceled`, `q8FixedAccountAliases`, `q10PreviousBillWins`, `q11AgentSubscriptionCheck`; Q9 and Q12 have no flag); every default is `true`.
3. `BillingSnapshot`, `BillResult`, `Effects` have exactly the fields of the s4.1 table.
4. `LedgerRemarks.combine(...)` trims strings, drops null, blank and zero-numeric values, joins the rest with `" / "`.
5. `LedgerRemarks.cheque(ref)` returns `CHEQUE(ref)` or `""` when `ref` is blank.
6. `LedgerRemarks.date(d, wrapper)` returns `wrapper(yyyy-MM-dd)` when a wrapper is given, else the bare ISO date; `d` is a business-date `LocalDate`.
7. `PostingKeys` produces `BILL:{billId}`, `READING:{readingId}`, `REVREAD:{readingId}`, `REVBILL:{billId}`, `REC:{id}`, `REVREC:{id}`, `RECAGT:{id}`, `DEP:{id}`, `DEPREF:{id}`, `SUBREC:{id}`, `SUBREF:{id}`, `VOU:{id}`, `SUPVOU:{id}`, `SUPREF:{id}`, `IAT:{id}`, `INT:{id}`, `INC:{id}`, `FNVOU:{id}`, `UNREC:{receiptId}`, `MIBAL:{referenceId}`, `PLAN:{LOAN|FUND|RECOVERY|CONCESSION|NEWCONN|RECONNECT}:{id}`, `OPENING:{masterId}` and the `REV{...}` reversal form of each.

## Interfaces

- Contract types used, not copied: `PostingPair`, `PostingPair.Leg`, `PostingLine.withPeriod`, `AccountRef.connection/connectionLending/fixed/named/typed`, `FixedAccount`, `CashAccountQuery.CashAccountView`, `Money`, `OperationPeriod`.
- No endpoint, table or event.

## Acceptance criteria

- [ ] `./gradlew test --tests '*ArchitectureTests.calcIsPure'` exits 0 (`billing.calc` imports only `java.*`, `com.softwater.platform.api.*`, `com.softwater.ledger.api.*`, `com.softwater.customers.api.*`, `com.softwater.identity.api.*`).
- [ ] `./gradlew test --tests '*QuirkFlagsDefaultTest'` exits 0 (every Q1-Q11 flag of `Flags` defaults to `true`).
- [ ] `./gradlew test --tests '*LedgerRemarksTest' --tests '*PostingKeysTest'` exits 0.

## Tests to write

- `LedgerRemarksTest` (unit, at least 12 cases): blank, null, zero `Money`, whitespace-only, trimming, cheque present/absent, date with and without wrapper.
- `PostingKeysTest` (unit): one assertion per key format of s2.7.
- `ArchitectureTests.calcIsPure` (ArchUnit).
- `QuirkFlagsDefaultTest` (unit).

## Out of scope

- Calculator algorithms (BILL-03..BILL-06).
- Binding of use-case quirks Q15-Q18 (in `BillingProperties`, BILL-01; consumed by their tasks).

## Assumptions and open questions

- Resolved (D-098): the migrator key is `MIBAL:{referenceId}` (one command per request; v1 posts once after the loop), and spec 04 s2.7 now says so. Implement the single-argument form `MIBAL:{referenceId}`. STOP-AND-ASK: no.
- A-GLB-03: configuration binding details are PROVISIONAL until T0-SPIKE-A. Not STOP-AND-ASK once the spike is DONE.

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
| BILL-02.1 | Flags, BillingSnapshot and result records of s4.1 | 1 d | `./gradlew test --tests '*QuirkFlagsDefaultTest' --tests '*ArchitectureTests.calcIsPure'` exits 0 |
| BILL-02.2 | LedgerRemarks, AccountRefs, PostingKeys, Pairs with tests | 1 d | `./gradlew test --tests '*LedgerRemarksTest' --tests '*PostingKeysTest'` exits 0 |

Zero overlap: each subtask starts after the one above passes its acceptance check.
