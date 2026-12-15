---
id: CUST-10A
summary: Charge plans - loans, funds, fund categories, recoveries with InstallmentSplitter maths
epic: SW-5
module: customers
tier: 2
sprint: S8
due: 2027-01-07
estimate_days: 3
depends_on: [CUST-3, CUST-6, PI-06, TF-1]
blocks: [CUST-10B, CUST-13, CUST-18]
labels: [v2-rewrite, customers, plans]
spec: specs/03-customers.md
spec_sections: ["5.4", "4.2", "7", "9.1", "9.2", "CUST-10A"]
contracts: [com.softwater.customers.api.event.LoanCreated, com.softwater.customers.api.event.FundCreated, com.softwater.customers.api.event.RecoveryCreated, com.softwater.customers.api.event.PartyAccountChanged, com.softwater.customers.api.event.PartyAccountKind, com.softwater.customers.api.PaymentMethod, com.softwater.identity.api.IncomeAccountQuery, com.softwater.identity.api.CashAccountQuery, com.softwater.platform.api.installment.InstallmentType, com.softwater.platform.api.installment.InstallmentKind, com.softwater.platform.api.error.ErrorCode, com.softwater.platform.api.money.Money]
schema_files: [schema/customers/V4__customers_plans.sql, schema/customers/V1__customers_ids_people.sql]
subtasks:
  - { id: CUST-10A.1, summary: "InstallmentSplitter for all kinds, RemainderPolicy, n=0 rule, InstallmentSplitterTest", estimate_days: 1 }
  - { id: CUST-10A.2, summary: "PlanService, PlanFactory, PlanRepository for loans, funds, recoveries with SYNC events", estimate_days: 1.5 }
  - { id: CUST-10A.3, summary: "Loan, Fund, FundCategory, Recovery controllers (GET and fund-category routes) and fund-category PartyAccountChanged", estimate_days: 0.5 }
---

## Goal

Loans, funds and recoveries can be created for a connection with v1-exact header and installment maths (quirks Q4..Q6 kept or fixed per decision), and fund categories can be defined. Each plan publishes its SYNC creation event inside the creating transaction, so billing's posting failure rolls the plan back. Concessions and the asynchronous bulk jobs follow in CUST-10B.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rules 6 (SYNC delivery), 7 (pure `InstallmentSplitter`), s5 (money scale 2 HALF_UP)
- `specs/00-DECISIONS.md` D-003 (installment selection is billing's), D-041 (plan-creation event payloads), D-050 (fund category), D-064 (async creation responses)
- `specs/03-customers.md` s5.4 "Creation maths" table, Q4, Q5, Q6, examples L1, F1, R1, s4.2 rows `LoanCreated`, `FundCreated`, `RecoveryCreated`, `PartyAccountChanged` (fund category), s7 rows `POST /loans` .. `GET /recoveries` (`IT-API-CUST-28..33`, `-37`, `-38`), s9.1 row `InstallmentSplitterTest`, s9.2 bullets `PlanAtomicityIT`, Deviations D-CUST-05, D-CUST-06, Assumptions A-CUS-04, A-CUS-05, A-CUS-06, card CUST-10A
- `specs/06-contracts.md` s4.4 (plan creation flow), s5 rows `LoanCreated`, `FundCreated`, `RecoveryCreated`, s7 (`INVALID_INSTALLMENT_COUNT` 422)
- `contracts/src/main/java/com/softwater/customers/api/event/LoanCreated.java`, `FundCreated.java`, `RecoveryCreated.java`, `PartyAccountChanged.java` (same folder), `contracts/src/main/java/com/softwater/customers/api/PaymentMethod.java`
- `contracts/src/main/java/com/softwater/identity/api/IncomeAccountQuery.java`, `contracts/src/main/java/com/softwater/identity/api/CashAccountQuery.java`
- `schema/customers/V4__customers_plans.sql` (`loan`, `fund`, `fund_category`, `recovery`, `plan_installment`), `schema/customers/V1__customers_ids_people.sql` (`common_id_store`)
- `$V1_REPO/src/connection-service/src/loan/loan.service.ts` (lines 194-375), `$V1_REPO/src/connection-service/src/fund/fund.service.ts` (lines 211-300), `$V1_REPO/src/connection-service/src/recovery/recovery.service.ts` (lines 225-330), `$V1_REPO/src/connection-service/src/fund-category/fund-category.service.ts`

## Preconditions

- CUST-3 DONE (`CodeAllocator`), CUST-6 DONE (connections, NEW_CONNECTION part of `InstallmentSplitter`): `./gradlew integrationTest --tests '*ConnectionServiceIT'` exits 0.
- TF-1 DONE: `FakeIncomeAccountQuery`, `FakeCashAccountQuery`, `FakeEventPublisher` exist.
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-06` provides the real `EventPublisher` and outbox used by integration tests.

## Files to create or modify

Paths: `C/` = `app/src/main/java/com/softwater/customers/internal/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `C/plans/InstallmentSplitter.java` | modify | add LOAN, FUND, CONCESSION, RECOVERY maths and `RemainderPolicy` |
| `C/plans/{PlanService,PlanFactory,PlanRepository}.java` | create | plan creation and SQL |
| `C/web/{LoanController,FundController,FundCategoryController,RecoveryController}.java` | create | GET routes and the fund-category routes of Behaviour 9; the `POST /loans|funds|recoveries` handlers are added by CUST-10B (D-098) |
| `app/src/test/java/com/softwater/customers/internal/plans/InstallmentSplitterTest.java` | create | unit |
| `app/src/integrationTest/java/com/softwater/customers/{PlanServiceIT,PlanAtomicityIT,FundCategoryByIdApiIT}.java` | create | integration (`FundCategoryByIdApiIT` = IT-API-CUST-52) |

## Behaviour

1. `InstallmentSplitter.split(PlanInput)` (pure) emits rows in `seq` order: `SERVICE_CHARGE #0` (if service > 0), `DOCUMENT_CHARGE #0` (if doc > 0), `DOWN_PAYMENT #0` (if down > 0), then `INSTALLMENT #1..#n`.
2. LOAN: `discount = loanAmount - recoveredAmount`; `recovered = loanAmount - discount`; `interest = interestPercentage != null ? n * (recovered * interestPercentage / 100) : prior`; `gross = recovered + interest`; `net = gross + doc + service`; `a = (gross - down) / n`. FUND: `net = fundAmount + doc + service`; `a = fundAmount / n` (Q4: down payment NOT subtracted). CONCESSION: `net = concessionAmount + doc + service`; `a = (concessionAmount - down) / n`. RECOVERY: `net = charge + doc + service`; `a = (charge - down) / n`.
3. Rounding (Q5): `RemainderPolicy { LEGACY_ROUND_EACH (default), LAST_ABSORBS_REMAINDER }`; legacy `a = HALF_UP(x, 2)` for every installment (D-CUST-05).
4. `n = 0` (Q6): `n >= 1` required when `(base - down) > 0`; `n = 0` allowed only when `base == down`; otherwise 422 `INVALID_INSTALLMENT_COUNT` (D-CUST-06).
5. Examples: L1 loan 10000, recovered 10000, 2 %, n 10, service 250, doc 150, down 1000 -> interest 2000.00, gross 12000.00, net 12400.00, `a` 1100.00, rows SERVICE 250 #0, DOCUMENT 150 #0, DOWN 1000 #0, INSTALLMENT 1100 #1..#10. F1 fund 12000, n 12, down 2000 -> net 12000.00, rows DOWN 2000 + 12 x 1000. R1 recovery 10000, n 3, down 0 -> `a` 3333.33 x 3 (sum 9999.99 < net).
6. Creation per connection writes the header (`loan`/`fund`/`recovery`) and its `plan_installment` rows, code from `CodeAllocator` (`LO-`, `FU-`, `RECV-`); for several connections codes are allocated as one block in `premises_number asc` order (the i-th plan gets `start + i`).
7. Per plan `EventPublisher.publishLocal(LoanCreated | FundCreated | RecoveryCreated)` in the same transaction; `FundCreated.creditAccountCode/Name` = fund category `fund_code`/`name`; `RecoveryCreated.creditAccountCode/Name` resolved through `IncomeAccountQuery` from `variable_income_account_id`. A throwing listener rolls back header, installments and the id-store increment.
8. Fund category create: `fund_code` from FUND_CATEGORY_ID (`202nnn`); `publishLocal(PartyAccountChanged(FUND_CATEGORY, DEFINED, code fund_code, name name))`.
9. Endpoints of this task (base `/v1/orgs/{orgId}`, s7): `GET /loans?connectionId&status&page&pageSize`, `GET /loans/{id}` (`LOAN_READ`); `GET /funds`, `GET /funds/{id}` (`FUND_READ`); `POST /fund-categories` (`FUND_FULL`, `@Idempotent(required = true)`), `GET /fund-categories` (`FUND_READ`); `GET /recoveries`, `GET /recoveries/{id}` (`RECOVERY_READ`). `POST /loans`, `POST /funds`, `POST /recoveries` are asynchronous jobs (`202 {taskId}`, s7, A-CUS-06) and are added by CUST-10B on top of `PlanService`; this task does not expose them. Metric `customers.plan.created{kind}`.
- Coverage endpoints (spec 03 s7): `GET /fund-categories/{id}` (`FUND_READ`) returns `FundCategoryView`; `PATCH /fund-categories/{id}` (`FUND_FULL`, `@Idempotent`) with `{name, description}` returns 204, never changes `fund_code`, and publishes `PartyAccountChanged` when `name` changes; 404 `NOT_FOUND` for an unknown id or another tenant (v1 `$V1_REPO/src/connection-service/src/fund-category/fund-category.service.ts` lines 57-75).

## Interfaces

- Events `LoanCreated`, `FundCreated`, `RecoveryCreated`, `PartyAccountChanged` (SYNC, `publishLocal`).
- `IncomeAccountQuery`, `CashAccountQuery` (identity api); `PaymentMethod`.
- Tables `loan`, `fund`, `fund_category`, `recovery`, `plan_installment`, `common_id_store`.

## Acceptance criteria

- [ ] `./gradlew test --tests '*InstallmentSplitterTest'` exits 0 (L1, F1, R1, n=0 rules, both `RemainderPolicy` values).
- [ ] `./gradlew integrationTest --tests '*PlanServiceIT' --tests '*PlanAtomicityIT'` exits 0 (each plan publishes its SYNC event via `publishLocal`; a throwing listener leaves no `loan`, `plan_installment` or id-store increment).
- [ ] `./gradlew integrationTest --tests '*FundCategoryByIdApiIT'` exits 0 (`IT-API-CUST-52`).

## Tests to write

- `InstallmentSplitterTest` (unit): L1, F1, R1; n=0 rules; both `RemainderPolicy` values; 20 random plans: `sum(rows) == net` for LOAN/CONCESSION/RECOVERY/NEW_CONNECTION under `LAST_ABSORBS_REMAINDER`.
- `PlanServiceIT` (integration): loan, fund, recovery creation with exact rows and codes; events with credit account fields; fund-category `PartyAccountChanged`; block codes in premises order.
- `PlanAtomicityIT` (integration): a stub listener throwing on `LoanCreated` leaves no `loan`, no `plan_installment`, no id-store increment.
- `IT-API-CUST-52` (`FundCategoryByIdApiIT`): GET by id, PATCH name publishes `PartyAccountChanged`, PATCH description only publishes nothing, foreign id gives 404.
- `PlanServiceIT` declares `FakeIncomeAccountQuery` and `FakeCashAccountQuery` (TF-1) as `@Primary` beans in a nested `@TestConfiguration` and scripts the income and cash accounts there; the real identity implementation (PI-20) is not a prerequisite of this task (D-098).

## Out of scope

- Concessions, background jobs, `TaskRetryHandler` (CUST-10B); `loadScheduled`/`markPosted` (CUST-11); due-selection and ledger posting (billing); `IT-IDEM-CUST-2` (CUST-13); `E2E-CUST-04` (CUST-17); `PartyQuery.fundCategory` (CUST-18).

## Assumptions and open questions

- Resolved (D-098): `POST /loans|funds|recoveries` are `202 {taskId}` jobs (s7, A-CUS-06) and are added by CUST-10B; this task delivers `PlanService` (tested directly by `PlanServiceIT` and `PlanAtomicityIT`), the GET routes and the fund-category routes. STOP-AND-ASK: no.
- `PlanAtomicityIT` in s9.2 also asserts "the task ends ERROR"; that part needs the job runner and belongs to CUST-10B (`PlanJobRetryIT`). Not STOP-AND-ASK.
- A-CUS-04 (Q4 kept), A-CUS-05 (`LEGACY_ROUND_EACH`), A-CUS-12 (R1 stays unsettled). None STOP-AND-ASK.
- Resolved (D-098): `PlanAtomicityIT` uses the real SYNC `EventPublisher` dispatch of PI-06, an ancestor of this task (`specs/task-dag.csv`). STOP-AND-ASK: no.
- Tier 2: planned after the RC (capacity).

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
| CUST-10A.1 | InstallmentSplitter for all kinds, RemainderPolicy, n=0 rule, InstallmentSplitterTest | 1 d | `./gradlew test --tests '*InstallmentSplitterTest'` exits 0 |
| CUST-10A.2 | PlanService, PlanFactory, PlanRepository for loans, funds, recoveries with SYNC events | 1.5 d | `./gradlew integrationTest --tests '*PlanServiceIT' --tests '*PlanAtomicityIT'` exits 0 |
| CUST-10A.3 | Loan, Fund, FundCategory, Recovery controllers (GET and fund-category routes) and fund-category PartyAccountChanged | 0.5 d | fund-category and GET cases of `PlanServiceIT` pass and `./gradlew integrationTest --tests '*FundCategoryByIdApiIT'` exits 0 |
