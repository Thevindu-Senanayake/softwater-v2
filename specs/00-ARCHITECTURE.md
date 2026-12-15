# Softwater v2 - canonical architecture (source of truth)

Every other spec in `specs/` MUST conform to this file. Contract signatures live in `contracts/` and are explained in
`06-contracts.md`; reasons are in `00-DECISIONS.md` (D-nnn). A spec that needs to deviate must say so under
`## Deviations`, and the deviation must be registered in section 9 below; unregistered deviations fail review.

## 1. Goal and scope
Re-create the Softwater water-utility ERP (legacy: NestJS + TypeORM + MySQL, repo `softwater-backend`) as a Spring Boot
**modular monolith** on Postgres. v2 is **behaviour-equal to v1 first**; behaviour changes only through the decision log
(`07-testing-and-migration.md`, "Diff decisions").

Target date for a release candidate: **2026-12-31** (a target, not a commitment; the verifier judged the full scope infeasible
by that date). Release tiers and calendar: see `08-delivery-plan.md` (to be written later); the task graph (prerequisites, estimates, earliest finish) is `specs/task-dag.csv` (D-091), the single input of the delivery planner. Cutover of real tenants requires
one clean shadow billing cycle (testing spec) and is planned there.

## 2. Technology (exact versions are pinned on repo creation day in `gradle/libs.versions.toml` and `app/README`)
- Java 21; Spring Boot **4.x** (latest GA patch on the day the repo is created; do not start on 3.x); Spring Framework 7, Spring Modulith 2.x, Spring Security 7 (OAuth2 resource server), Spring Batch 6, Jackson 3, Hibernate 7, Gradle (Kotlin DSL). **Data access (D-081)**: ledger and billing use Spring `JdbcClient` / `NamedParameterJdbcTemplate` with plain SQL text and `batchUpdate` (no jOOQ, no code generation, no Spring Data JDBC, no JPA in ledger; billing bill-run, posting and read-model code is JDBC too); JPA/Hibernate (entities, Spring Data JPA repositories) is allowed in identity, customers, inventory and notifications; a module never mixes the two in one repository class.
- Every Boot-4-specific code sample in the specs is **PROVISIONAL** until the spike task that covers it (`T0-SPIKE-A..E`, criteria S0-1..S0-21 in `06-contracts.md` s9, D-080) passes and records its result in `docs/boot4-spike.md`.
- Postgres 16, one cluster, **one schema per module**, `numeric(20,2)` for money, `timestamptz`, `integer` for meter readings.
- Redis: **not required in v2.0** (in-process Caffeine caches; no application rate limiting - ingress/gateway concern). Redis may be introduced later only as cache, never as source of truth or durable queue.
- Outbox table `outbox.event`. v2.0 relays it with an in-process poller through the `ExternalEventSink` port; Debezium + Kafka are introduced behind the same port only when a real consumer exists (Phase 8).
- Tests: Gradle `java-test-fixtures` source set `app/src/testFixtures/java/com/softwater/<m>/testfixtures/` for every `Fake<Interface>`, `MutableBusinessClock` and builders (D-079); JUnit Jupiter 6 (D-099), AssertJ, Testcontainers (Postgres; Kafka only in Phase 8 tests), Spring Boot Test, REST Assured or MockMvc, jqwik, ArchUnit, Spring Modulith `ApplicationModules.verify()`, WireMock, k6.
- Observability: OpenTelemetry, Micrometer + Prometheus, structured JSON logs.

## 3. Modules and schemas
| Module | Package | Schema (owner of tables) | Owns | Replaces v1 |
|---|---|---|---|---|
| platform | `platform` | `platform`, plus platform-owned technical schemas `outbox`, `migration`, `ops` | tenancy, security, error model, outbox, idempotency, audit, id/time/money/paging types, file storage and crypto ports, Spring Batch and Modulith event tables (`platform.batch_*`, `platform.event_publication`) | libs, util |
| identity | `identity` | `identity` | users, roles, permissions, orgs, packages, org settings, bill print config, geography, complaint metadata, **cash/bank accounts, expense categories, income accounts (masters)** | auth-user-service (users), org-service, org-meta-service |
| ledger | `ledger` | `ledger` | accounts and registry, chart, fiscal periods, journal entries/lines (GENERAL and AGENT books), balances, reference sequences, operator entries, pure ledger P&L | ledger core |
| customers | `customers` | `customers` | customers, agents, employees, suppliers (profile), connections, meters, readings, tariffs, concessions, funds, loans, recoveries, new-connection payments and their installment data, beneficiaries, committee | connection-service + customer parts of auth-user-service |
| inventory | `inventory` | `inventory` | products, units, stock, purchase orders, GRN, GRN returns, GIN, invoices and their installment data, complaints | inventory-service |
| billing | `billing` | `billing` | bill runs, bills, discounts, notes, adjustments, penalties, receipts, refunds, deposits, vouchers, cash transfers/interest, income, fund vouchers, credit invoices, balance migrator, ALL plan-creation and master-account ledger postings, ledger registry feeding, budget/dashboard/agent report/production-cost read models, `LedgerDirectory` | ledger-service (non-core) + posting parts of connection-service/org-service |
| notifications | `notifications` | `notifications` | task notifications, SMS/e-mail templates, delivery log, retries, providers; consumes events only | email, sms-sender, org-notification |

No other schema may be created without a decision entry (D-007).

## 4. Module rules (enforced in CI)
1. A module may call another module only through `com.softwater.<m>.api`, `com.softwater.<m>.api.event` (and `api.spi` for SPIs). Everything else is package-private or `internal`. `contracts/` is the only place where these packages' types are defined.
2. No module reads or writes another module's tables. No cross-schema joins or FKs in application code or DDL; the single exception is `identity.role_permission.permission -> platform.permission(name)` (platform is the shared kernel).
3. Cross-module reactions use domain events with the delivery classes of rule 6; synchronous reads go through `api` query interfaces.
4. **Allowed dependency edges** (the machine copy is `app/src/test/resources/allowed-edges.csv`, compared by `AllowedEdgesTest`; the table is acyclic; topological order = platform, identity, ledger, customers, inventory, billing, notifications):

| Module | May depend on (module :: named interface) |
|---|---|
| platform | none |
| identity | platform::api |
| ledger | platform::api |
| customers | platform::api, identity::api, identity::events |
| inventory | platform::api, identity::api, ledger::api, customers::api |
| billing | platform::api, identity::api, identity::events, ledger::api, ledger::events, customers::api, customers::events, inventory::api |
| notifications | platform::api, identity::events, billing::events, inventory::events |

   Named interfaces: every `platform.api.*` package and `<m>.api` = `api` (platform's packages all share the name `api`), `<m>.api.event` = `events`. SPIs are declared in the DEFINING module's `api` and implemented downstream: `ledger.api.spi.LedgerDirectory` (implemented by billing), `identity.api.GeographyReferenceGuard` (customers), platform SPIs `PrincipalLoader`/`OrgResolver` (identity), `PrincipalEnricher` (customers), `TaskRetryHandler` (billing, inventory, customers). `ApplicationModules.verify()` is satisfied by `@ApplicationModule(allowedDependencies = ...)` in each `app/.../<m>/package-info.java` generated from this table, `@NamedInterface` `package-info.java` files in `app` (see `contracts/README.md`), `AllowedEdgesTest`, and a day-2 `ModularityTests` run on empty module stubs.
5. Every tenant table has `org_id uuid not null` and Postgres RLS created by `call platform.enable_tenant_rls('<schema>.<table>')`; the tenant filter sets `app.org_id`; `platform.current_org()` makes an empty context return zero rows without error. Hand-written policies are forbidden.
6. **Event delivery classes**: SYNC = plain `@EventListener` + `@Transactional(MANDATORY)` in the producer's transaction (failure rolls the producer back; never `@Async`); ASYNC = `@ApplicationModuleListener` after commit, at-least-once, handler idempotent by `eventId`. `EventPublisher.publish` writes the outbox and publishes in-process; `publishLocal` publishes in-process only (events with PII). One transaction may span modules inside the monolith; no sagas, XA or distributed transactions.
7. Controllers are thin; business logic in application services; pure calculators (`BillCalculator`, `TariffCalculator`, `InstallmentSelector`, `InstallmentSplitter`, `InvoiceCalculator`, `FinancialPeriods`) have **no I/O** and are unit-testable.
8. Enforced by `ModularityTests`, `AllowedEdgesTest`, `ArchitectureTests`, `schema-check` (Flyway rules), `contracts-javac`.

## 5. Cross-cutting conventions
- **Money**: `platform.api.money.Money` (scale 2, HALF_UP), never `double`/`float`. JSON: string with 2 decimals, input accepts string or number (D-014). Inventory quantities: string up to 4 decimals. Meter readings, consumption: `int` (D-015).
- **IDs**: `uuid` v7 (`Ids.newId()`) for new aggregates; `bigint identity` for ledger journal tables; v1 business ids (`connection.id`, codes, `complaint.id`) keep their v1 type. Organisation id is `java.util.UUID` everywhere; the v1 code `ORG<n>` is `identity.org.code`.
- **Time**: `Instant`/`timestamptz` UTC; business dates `LocalDate`; business zone `Asia/Colombo` (single zone, D-033); financial period = calendar year/month computed only by `FinancialPeriods`; inject `Clock`/`BusinessClock`, never `Instant.now()` in domain code.
- **API**: REST JSON `/v1/...`, OpenAPI from code, RFC 7807 problem+json with stable `code` (v1 fields `code`, `known`, `params`, `timestamp` kept). Pagination: `page` (1-based) and `pageSize` (default 20, max 200), response `{count,data}`; keyset `{data,nextCursor}`. No endpoint returns an unbounded list except the bounded Deviations DEV-A01..A12 of section 9.
- **Errors**: one `ErrorCode` enum owned by spec 01 (`06-contracts.md` s7). V1-named codes keep v1 statuses (400; `NOT_FOUND` 404; `UNEXPECTED_ERROR` 500); new codes use 400/401/403/404/409/422/501 semantically.
- **Tenancy semantics**: path org mismatch => 403 `FORBIDDEN_ORG`; resource id of another tenant inside the caller's own org => 404 `NOT_FOUND`; blank/`undefined` org => 400 `INVALID_ORG`.
- **Auth**: OIDC JWT resource server; roles/permissions from v1 `role.const.ts`/`permission.const.ts`; default deny; annotations `@RequiresPermission`, `@RequiresRole`, `@Authenticated`, `@PublicEndpoint` only.
- **Idempotency (one rule, D-082)**: every handler method mapped with `POST`, `PUT`, `PATCH` or `DELETE` carries `@Idempotent(required = true)` (platform mechanism only, header `Idempotency-Key`, 400 `VALIDATION_ERROR` when missing), with exactly two exception classes: (1) a **read-only POST** (searches, reports, print and preview calls that change no row) carries no annotation and its method+path is listed in `app/src/test/resources/readonly-posts.txt`; (2) a **`@PublicEndpoint` authentication handler** (today only `AuthController.login` and `AuthController.loginAgent`, `POST /v1/auth/login*`, 01 s4.9) carries no annotation and is not on the read-only list, because it writes an audit row (R3-006). `GET` never carries it. The verb decides, not the verb's meaning: a plain `PATCH` edit is idempotency-keyed too. `IdempotencyCoverageTest` (ArchUnit plus OpenAPI scan, delivered by PI-07) fails when a non-GET handler lacks the annotation and is neither on the list nor annotated `@PublicEndpoint`, or a listed or `@PublicEndpoint` handler is annotated `@Idempotent`, or a listed handler writes a row (`ReadOnlyPostNoWriteIT` runs each listed call against a write-spy datasource). Specs 01, 03, 04, 05 and 06 s7a only refer to this rule. Ledger postings additionally carry a deterministic business `idempotencyKey`. v1 had no idempotency mechanism (a search of `softwater-backend/src` finds none), so no v1 behaviour contradicts the rule.
- **Reference sequences**: ledger owns the ledger code sequences (`ReferenceSequenceApi`); customers, inventory and identity keep their own v1 stores; no `platform.document_sequence`.
- **Soft delete**: master data only; never ledger rows.
- **Events**: class name = domain noun + past participle (`BillIssued`, `OrgCreated`), no module prefix, unique across the code base, in the producer's `api.event` package (several producers => platform shared-kernel event); JSON carries `eventId`, `orgId`, `occurredAt`, `schemaVersion`, `eventType` = simple class name. Catalogue: `06-contracts.md` s5.
- **Logging**: no PII in logs; include `orgId`, `traceId`. **Secrets**: never committed; env vars; `.env.example` only.

## 6. Database and Flyway rule (D-007)
- One Flyway instance per module: schema `<module>`, history table `<schema>.flyway_schema_history`, location `db/migration/<module>`, plain integer versions `V1__name.sql`, `V2__name.sql` (no gaps, no repeatables, no out-of-order). Spring's Flyway autoconfiguration is disabled; `platform.ModuleFlywayRunner` migrates modules in the fixed order **platform, identity, ledger, customers, inventory, billing, notifications**.
- DDL source of truth: real files `softwater-backend-v2/schema/<module>/V<n>__<name>.sql` (names in `06-contracts.md` s6.4), copied to the classpath by Gradle. Specs reference the files; they do not duplicate DDL.
- Roles: `softwater_owner` (runs Flyway, owns objects) and `softwater_app` (runtime, not owner, no BYPASSRLS), created by `docker/postgres/init/01-roles.sql` and the ops runbook, never by migrations. Every tenant table calls `platform.enable_tenant_rls`, every migration file that creates a table calls `call platform.grant_app('<schema>')` after its last `create table` of that schema (exact rule 4 of `06-contracts.md` s6.5; `migration` and `ops` exempt; RLS-only and guard migrations need none, D-077).
- CI jobs: `contracts-javac`; `schema-check` (rules in `06-contracts.md` s6.5: duplicate or colliding versions, missing RLS, cross-schema references, hand-written policies); `schema-validate` (`tools/validate-schema.sh`, all files applied to Postgres 16); `mapping-validate` (`tools/validate-mapping.sh`, rule 8 of s6.5); `brief-lint` (`tools/lint-briefs.js`). `spring.jpa.hibernate.ddl-auto` is `validate`/`none`.

## 7. Repository layout (`softwater-backend-v2/`)
```
specs/                      <- these instruction files, task-dag.csv (task graph, D-091), fakes.csv (fake owners, D-079)
contracts/                  <- cross-module API, plain Java 21, compiles with javac and no classpath (gradle project :contracts)
schema/                     <- SQL migrations per module: schema/<module>/V<n>__<name>.sql, modules.txt, rls-exceptions.txt
  mapping/                  <- v1 -> v2 mapping CSVs: v1-entities.csv, v1-to-v2.csv, not-migrated.csv, generated-columns.csv
app/                        <- Spring Boot app (single deployable)
  src/testFixtures/java/com/softwater/<m>/testfixtures/  <- every Fake<Interface> (D-079), MutableBusinessClock, TestPrincipals
  src/main/java/com/softwater/{platform,identity,ledger,customers,inventory,billing,notifications}/ (api package-info files + internal)
  src/main/resources/       <- db/migration is generated from ../schema
  src/test/java/...         <- unit + module tests (+ allowed-edges.csv)
  src/integrationTest/java  <- Testcontainers integration tests
  src/e2eTest/java          <- full-app black-box tests
golden-master/              <- fixtures captured from v1 + diff tool
tools/                      <- migrate (the only migration tool), reconcile, ci/check-schema.sh,
                               validate-schema.sh (applies schema/ to Postgres 16), validate-mapping.sh (mapping coverage),
                               lint-briefs.js (lints jira/tasks/*.md against specs/09-task-brief-template.md)
jira/tasks/                 <- one task brief per Jira issue, format fixed by specs/09-task-brief-template.md
docs/                       <- boot4-spike.md and operational docs
.github/workflows/          <- CI
```

## 8. Definition of done (applies to every module)
1. All behaviour in the module spec implemented; every endpoint documented in OpenAPI, with a permission and (if state-changing) `@Idempotent`.
2. `contracts/compile.sh` (plain `javac --release 21`) passes and the module implements/uses contracts without copying them.
3. `schema-check` passes and migrations run on an empty DB and on a migrated copy; no `ddl-auto`; RLS tests prove isolation.
4. Unit + integration + e2e tests (`E2E-<MODULE>-nn`) from the module's test spec exist and pass; `ModularityTests`, `AllowedEdgesTest`, `ArchitectureTests` pass; no unregistered deviation.
5. Golden-master cases for the module pass or have a logged decision.
6. Metrics, traces and audit entries exist for key operations.
7. The module's task briefs exist in `jira/tasks/` and pass `brief-lint`. No TODO/FIXME without a Jira key; no commented-out code; the spec's `## Assumptions and unknowns` section is current and no STOP-AND-ASK item is open for shipped behaviour.

## 8a. Acceptance rule (normative, D-083)
Every acceptance item of every task card is exactly one of: (a) a **command** with a pass condition on its exit code (`./gradlew ...` exits 0, `bash tools/...` prints `PASS` and exits 0, a script named in the card exits 0), or (b) a **named test** (class and method or test id) that fails when the behaviour is wrong, or (c) a **human gate**: a row `HG-n` of the human-gates table in `06-resolutions.md` Part G.3 naming the approver role and the artefact the approver signs (a file committed under `docs/signoff/HG-n.md` stating approver role and date; `test -f docs/signoff/HG-n.md` exits 0 is then the mechanical check). Forbidden in acceptance items: "met or recorded", "no open findings", "fully ticked", "green or documented", "recorded in the PR", and any threshold test whose outcome depends on a shared CI runner clock without a stored baseline and a tolerance (use `check-perf-baseline.sh`: fails when a measured p95 exceeds 120 % of the stored value; the first run writes the baseline in a separate commit). `tools/lint-briefs.js` rejects the forbidden phrases.

## 9. Deviations register (approved)
| Id | Deviation | Reason / decision |
|---|---|---|
| DEV-A01 | Keyset page limit up to 1,500 on `POST /bills/print` and `/bills/by-billing-zones` | bill print chunk; D-027 |
| DEV-A02 | `GET /reports/stock` CSV streamed, hard cap 200,000 rows | D-027 |
| DEV-A03 | Reference-data lists `@AllowUnbounded(max=5000)` (geography, 01 s5.7) | D-027 |
| DEV-A04 | Internal API bulk arguments and keyset `limit` up to 2,000 (not REST) | v1 `CHUNK_SIZE`; D-027 |
| DEV-A05 | `GET .../user-roles` up to 500 rows | D-027 |
| DEV-A06 | `POST /connections/with-latest-readings` up to 2,000 ids | D-027 |
| DEV-A07 | `ConnectionSelectionApi.resolve` up to 20,000 results | invoice runs; D-027 |
| DEV-A08 | `BillableFilter.excludeConnectionIds` up to 5,000 | D-027 |
| DEV-A09 | `POST /agent/report/receipt` response up to 20,000 rows | D-053 |
| DEV-A10 | Request arrays of mobile reading batch and balance migrator up to 200 items | D-053 |
| DEV-A11 | Master-data lists (cash accounts, expense categories, income accounts) up to 1,000 rows | D-053 |
| DEV-A12 | `POST /connection-report/connection-directory`, `/connection-balance`, `/connection-lending-balance` answer at most 20,000 rows (400 `VALIDATION_ERROR` above; v1 was unbounded); `ConnectionReportFilter.onlyConnectionIds` up to 20,000 ids | D-078; DEFAULT-NEEDS-HUMAN (product and ops: largest organisation connection count) |
| DEV-B01 | Platform-scope escape hatch `app.scope='ALL'` with ArchUnit allow-list (`06-contracts.md` s8a, includes inventory StockReconciliationJob and notifications DeliveryDispatcher/DeliveryRetentionJob) | login, outbox, jobs, migrations (01 s9.1; D-066) |
| DEV-B02 | `testFixtures` source set shared by all test sets | 01 s9.2 |
| DEV-B03 | In-process Caffeine caches | 01 s9.4; Redis dropped (D-028) |
| DEV-B04 | SYNC same-transaction events between modules | atomic ledger postings (D-011) |
| DEV-B05 | Edges beyond the original graph: billing -> inventory, inventory -> customers/identity/ledger, notifications -> producers' events | D-006 |
| DEV-B06 | `customers.connection.id` is text | v1 `connection.entity.ts:28-29` |
| DEV-B07 | Budget, dashboard, agent report, production-cost P&L live in billing; ledger keeps pure P&L | D-004 |
| DEV-B08 | Inverse dependency via SPI `LedgerDirectory` | D-004 |
| DEV-B09 | Reference sequences for ledger codes live in ledger | D-023 |
| DEV-B10 | Chunk-transactional bill run with isolate/cancel compensation | 04 D4 |
| DEV-B11 | Single cross-schema FK identity -> platform.permission | D-006 |
| DEV-B12 | Platform-owned schemas `outbox`, `migration`, `ops` | D-007 |
| DEV-B13 | Per-module Flyway instances instead of one | D-007 |
| DEV-B14 | `migrate run --mode reload` disables the three ledger immutability triggers in one transaction (owner role is not a superuser). Guards: only `NOT_CUTOVER` organisations, only the migration tool, verify before commit, audit row, ArchUnit ban outside `tools/migrate` | D-074 |
| DEV-B15 | One `customers.plan_installment` table instead of five v1 installment tables (was 03 DEV-1) | removes five copies; behaviour identical; migration is a union |
| DEV-B16 | `fund_voucher`, `credit_invoice`, balance migrator, reconnect use case, reading entry, `withBalance` listings and the ledger-reading connection facades live in billing (was 03 DEV-2) | `customers` must not depend on `ledger` or `billing`; D-078 |
| DEV-B17 | Default-deny permissions where v1 had empty `@RequirePermissions()` (was 03 DEV-6) | security; D-040, A-PRM-01 |
| DEV-B18 | v1 `GET /connections/{id}?withLendingAndNormalBalance=true` becomes `GET /connections/{id}/balances` (billing); `GET /connections/{id}` ignores the flag | one path, one handler (D-051 rule against parameter-split mappings); D-078; DEFAULT-NEEDS-HUMAN (front-end) |
| DEV-B19 | v1 unbounded lists `GET water-meter` and `GET connection/all/only-id` become `GET /meters` (page, max 200) and `GET /connections/ids` (keyset, max 2,000) | s5 rule "no endpoint returns an unbounded list"; found by the v1 route coverage audit (`specs/10-v1-coverage.md`); DEFAULT-NEEDS-HUMAN (front-end) |
| DEV-B20 | v1 per-kind installment routes become one route each: five `POST <kind>-installment/:id/bills` -> `POST /plans/{kind}/installments/{id}/add-to-bill` (customers); six `GET <kind>-installment/installments-on-next-bill/:connectionId` -> `GET /connections/{connectionId}/next-installments` (billing, spec 04 s8) | one handler per behaviour; same business rules as v1 `SuperInstallmentService` and the per-kind `getInstallmentOnNextInvoice`; DEFAULT-NEEDS-HUMAN (front-end) |

Behavioural deviations from v1 are not architecture deviations; they carry ids of the namespaces `D-PI-<nn>` (01), `D-L<n>` (02), `D-CUST-<nn>` (03), `D-BIL-<nn>` (04; its list `D2..D9` is renamed `D-BIL-02..D-BIL-09`, new ones continue at `D-BIL-10`), `D-INV-<nn>` and `D-NOT-<nn>` (05), `D-TM-<n>` (07 `D1..D6`), and every one has an entry in the section `registry:` of `golden-master/decisions/diff-decisions.yml` (`{id, specId, kind: intentional|quirk-kept|not-observable|withdrawn, observable, decisions: [GM-D-nnnn...], rationale}`, D-097; an observable `intentional` entry lists at least one decision id of 07 s2.8). `node tools/check-diff-decisions.js` (owner 07 TM-09) extracts all such ids from specs 01-05 and 07 and exits 1 when one has no entry or an entry has no spec id (D-084). Architecture-level deviations use only the `DEV-` ids of this table; a spec may not invent local `DEV-n` ids.

## 10. Assumptions policy (mandatory in every spec)
Each of specs 01-05 and 07 ends with `## Assumptions and unknowns`, a table: `Id (A-<MODULE>-nn) | Unverified fact | Why unverified | Default | Marker | Owner | Affected tasks`. Marker `ASSUMED-DEFAULT`: implement the default behind a named property or isolated class and name a test after the id. Marker `STOP-AND-ASK`: the implementer must not guess; stop the task, record the question in the table and raise it to the architect. A spec containing an unverified fact outside this table fails review. Seed list: `06-contracts.md` s11.

## 11. Spec index
- `00-ARCHITECTURE.md` (this file), `00-DECISIONS.md` (decision log)
- `01-platform-and-identity.md`, `02-ledger.md`, `03-customers.md`, `04-billing.md`, `05-inventory-and-notifications.md`
- `06-contracts.md` (normative cross-module contracts; source in `contracts/`), `06-reconciliation-patches.md` (per-spec patch list, to be applied then archived), `06-resolutions.md` (answers to the specs' requests to the architect)
- `07-testing-and-migration.md`, `specs/task-dag.csv` (generated by `node specs/task-dag.js`), `specs/fakes.csv`, `08-delivery-plan.md` (to be written later: release tiers, calendar, shadow run and cutover, owner of 07 s5 and task TM-15, D-075), `09-task-brief-template.md` (format of every Jira task brief; linted by `tools/lint-briefs.js`)
- `11-sw3-platform-and-identity.md` (Softwater 3.0 slice 1; replaces the identity half of spec 01, see its section 0)
- `12-sw3-customer-master.md` (Softwater 3.0 slice 2; replaces most of spec 03, see its section 0)
- `13-sw3-ledger-foundation.md` (Softwater 3.0 slice 3; replaces spec 02 except LG-1, see its section 0)
- `99-verification-report.md` (independent verifier, before reconciliation)

Build order: contracts first, spike A (`T0-SPIKE-A`), then spikes B-E and the platform skeleton, then the fakes (TF-1, TF-2, CUST-2, TF-4), then identity and ledger in parallel, customers, inventory, billing, notifications; the binding order is `specs/task-dag.csv`; per-task prerequisite rule in `06-contracts.md` s10.
