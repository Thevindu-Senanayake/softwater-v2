---
id: BILL-18
summary: Reconnect use case with positive-balance check and reconnect-fee posting handler (P20)
epic: SW-7
module: billing
tier: 2
sprint: S14
due: 2027-02-16
estimate_days: 1
depends_on: [BILL-17, CUST-2, PI-07, TF-1, TF-2]
blocks: [BILL-27B]
labels: [v2-rewrite, billing]
spec: specs/04-billing.md
spec_sections: ["7B R", "7A P20", "BILL-18"]
contracts: [com.softwater.customers.api.ConnectionLifecycleApi, com.softwater.customers.api.ConnectionQuery, com.softwater.customers.api.event.ConnectionReconnected, com.softwater.ledger.api.BalanceQuery, com.softwater.ledger.api.PostingApi, com.softwater.ledger.api.FixedAccount]
schema_files: []
---

## Goal

`POST /connections/{connectionId}/reconnect` reconnects a disconnected connection only when its NORMAL balance is not positive (balance check first, as v1), customers creates the fee row and publishes `ConnectionReconnected` synchronously, and billing's handler posts the reconnect fee when it is above zero.

## Read first

- `specs/00-ARCHITECTURE.md` s4 rule 6 (SYNC), s5 (idempotency)
- `specs/00-DECISIONS.md` D-004, D-011, D-070 (reconnect fees), D-082
- `specs/04-billing.md` s2.7 (key `PLAN:RECONNECT:{reconnectCode}`), s7A pattern and row P20, s7B row R, s10.1b `PC-P20`, s10.2 `IT-R-1`, card BILL-18
- `specs/06-contracts.md` s4.9 (reconnect flow)
- `contracts/src/main/java/com/softwater/customers/api/ConnectionLifecycleApi.java`, `contracts/src/main/java/com/softwater/customers/api/ConnectionQuery.java` (`find`), `contracts/src/main/java/com/softwater/customers/api/event/ConnectionReconnected.java`, `contracts/src/main/java/com/softwater/ledger/api/BalanceQuery.java`
- `$V1_REPO/src/connection-service/src/connection/connection-disconnect-reconnect/connection-disconnect-reconnect.service.ts` (lines 98-190)

## Preconditions

- BILL-17 DONE: `./gradlew integrationTest --tests '*PlanPostingHandlersIT'` exits 0.
- Fakes `FakeConnectionLifecycleApi`, `FakeConnectionQuery` (CUST-2), `FakeBalanceQuery`, `FakePostingApi` (TF-2).
- Also DONE first (added by the 2026-11-17 shared-artefact audit, D-098): `PI-07` provides `@Idempotent` and `IdempotencyCoverageTest`.

## Files to create or modify

Paths: `B/` = `app/src/main/java/com/softwater/billing/`.

| Path | Create/modify | Purpose |
|---|---|---|
| `B/plan/ReconnectConnectionUseCase.java` | create | row R |
| `B/plan/ReconnectController.java` | create | endpoint |
| `B/plan/ReconnectFeePostingHandler.java` | create | P20 |
| `app/src/test/java/com/softwater/billing/PostingRecipesTest.java` | create or modify (BILL-12 and the other posting tasks BILL-13..BILL-21 are not all ordered: create the class if absent, otherwise add rows; on merge keep all rows, D-098) | row `PC-P20` |
| `app/src/integrationTest/java/com/softwater/billing/plan/ReconnectIT.java` | create | `IT-R-1` |

## Behaviour

1. `POST /connections/{connectionId}/reconnect` (`CONNECTION_FULL`, idempotent): `ConnectionQuery.find` (missing: 404 `NOT_FOUND`).
2. `balance = BalanceQuery.balance(orgId, GENERAL, connectionId, Stream.NORMAL)`; `balance > 0`: 400 `CANNOT_RECONNECT_SINCE_BALANCE_IS_POSITIVE` with `params.balance`, no state change.
3. Then `ConnectionLifecycleApi.reconnect(orgId, connectionId, actor)` (customers checks `DEACTIVATED` and answers 400 `CONNECTION_ALREADY_NOT_DISCONNECTED`, creates the fee row, publishes sync `ConnectionReconnected`). Response `ReconnectResult{reconnectId, code, fee}`. Order of checks: balance first.
4. `ReconnectFeePostingHandler` (`@EventListener` + `@Transactional(MANDATORY)`) on `ConnectionReconnected`: only when `fee > 0`, ONE command `sourceType RECONNECT`, `sourceRef reconnectCode`, key `PLAN:RECONNECT:{reconnectCode}`, pair Dr Norm (`AccountRef.connection`) / Cr `INCOME_RECONNECTION` (`403000`), amount `fee`, remark `Connection Reconnection Fee`, `referenceId` = reconnect code, no `withPeriod`; `fee = 0`: no posting.

## Interfaces

- Endpoint `POST /v1/orgs/{orgId}/connections/{connectionId}/reconnect`.
- Consumed SYNC event `ConnectionReconnected`; `PostingApi.post`.

## Acceptance criteria

- [ ] `./gradlew test integrationTest --tests '*PostingRecipesTest' --tests '*ReconnectIT'` exits 0 (`PC-P20`, `IT-R-1` incl. balance check before status check).
- [ ] `E2E-BILL-12` is acceptance of BILL-27B (R3-001), not of this task.

## Tests to write

- `PostingRecipesTest` row `PC-P20` (unit): fee pair; fee 0 gives no command.
- `ReconnectIT` (integration, `IT-R-1`): positive balance gives 400 and no state change; zero balance reconnects and posts the fee; fee 0 posts nothing; balance check precedes the status check.
- The integration tests of this task declare `FakeConnectionLifecycleApi` (CUST-2), `FakeConnectionQuery` (CUST-2), `FakeBalanceQuery` (TF-2), `FakePostingApi` (TF-2) as `@Primary` beans in a nested `@TestConfiguration` and script or assert them there; the real implementations (CUST-6, CUST-7, LG-3, LG-5) are not prerequisites of this task, so the tests behave the same before and after those tasks merge (D-098).

## Out of scope

- Disconnect (customers); billing of reconnect fees in the run (BILL-06/08).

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
