# 01 — Platform and Identity (implementation spec)

Status: reconciled (patch list P01-1..P01-23 of `06-reconciliation-patches.md` applied; round 3 = `06-resolutions.md` Part G.7.1 and D-077..D-094 applied; see "Reconciliation log" at the end).
Authority order: `00-ARCHITECTURE.md` > `06-contracts.md` + `contracts/` > `00-DECISIONS.md` (D-nnn) > this file. This file never
defines a type that exists in `contracts/`; it names it (simple name + package) and specifies the behaviour of its implementation.
DDL is not embedded: the SQL files under `schema/platform/` and `schema/identity/` are the single source of truth (section 3).
Modules covered: `platform` (shared kernel + infrastructure) and `identity` (users, roles, orgs, org settings,
bill print config, geography, complaint reference data, **cash/bank accounts, expense categories, income accounts**).
Legacy repo (read-only, never modified): environment variable `V1_REPO` (default: the sibling folder `../softwater-backend` of this repository; D-086, A-OPS-04). All v1 paths below are relative to `$V1_REPO/src`;
a task brief that cites a v1 file lists it as `$V1_REPO/src/<path>` under `Read first`. If `$V1_REPO/src` does not exist the implementer stops and reports it.

Read sections 0 and 1 first. Then execute the task cards of section 6 (T0-SPIKE-A..E, TF-1, PI-01..PI-20) in dependency order; section 11 is
the Jira summary. The binding order is the `prerequisites` column of `specs/task-dag.csv` (D-091); a task starts only when its prerequisites are merged (rules P, P2, P3 of `06-contracts.md` s10).

Global conventions for this spec: org id is `java.util.UUID` (D-012); `{orgId}` in URLs and the token claim `orgId` carry the org
**code** (`ORG<n>`); money JSON is a string with 2 decimals (D-014); pagination is `page` (1-based) + `pageSize`, response
`{count,data}` (D-017); errors only from `ErrorCode` (`06-contracts.md` s7); idempotency per `00-ARCHITECTURE.md` s5 (D-082); permissions never blank (D-022).

---------------------------------------------------------------------------------------------------

## 0. Findings about v1 that drive this spec (verified in code)

| # | Finding (v1) | Evidence | v2 consequence |
|---|---|---|---|
| F1 | `@RequirePermissions` / `@RequireRole` only set metadata. `PrivilegeGuard` and `RoleGuard` are **never registered** (`grep PrivilegeGuard` finds no use outside `libs/common/src/guards`). Only `JwtGuard` (authentication) is applied, on 118 handlers; 49 of 105 controllers have no `@UseGuards` at all (e.g. `UserController`, `PackageController`, all org-meta controllers). | `libs/common/src/guards/privilege.guard.ts`, `auth-user-service/src/user/user.controller.ts` | v2 **enforces** authentication, tenant isolation and permissions on every endpoint (default deny). This is an intentional behaviour change (D-PI-01). |
| F2 | `GET /orgs` returns every org to any authenticated user (name/address `LIKE`). | `org-service/src/org/org.controller.ts` `findAll` | v2 restricts to ADMIN/OBSERVER; others get only their own org (D-PI-02). |
| F3 | `POST /:orgId/mustChargeForNewConnections?value=false` sets `true` (`Boolean("false")`). | `org-service/src/org/org.service.ts` | v2 parses `true`/`false` strictly (D-PI-03). |
| F4 | Org id is a string `ORG<n>` generated from `OrgIdStore` (`prefix='ORG'`, `nextId`). It is the `:orgId` URL param and the Firebase custom claim `orgId`. ADMIN users have no org claim. OBSERVER users are cross-org read users stored with `orgId=''`. | `org-service/src/org/org-id-store/*`, `auth-user-service/src/user/user.service.ts` | v2: `identity.org.id` is a `java.util.UUID` (D-012); `identity.org.code` keeps `ORG<n>`; URL param `{orgId}` and token claim `orgId` carry the **code**. |
| F5 | Authorization model: ADMIN = all permissions; OBSERVER = every permission whose name ends with `READ` plus `OPERATOR_LEDGER_ENTRY_FULL`; USER/AGENT = permissions of `userRole`. Guard semantics: ADMIN passes; otherwise the user needs **any** one of the listed permissions. | `auth-user-service/src/common/strategies/firebase_auth.strategy.ts`, `libs/common/src/guards/privilege.guard.ts` | Re-implemented exactly in v2 (section 4.5). |
| F6 | Auth flow: client signs in with Firebase, calls `POST /auth/login {idToken}`, server verifies the ID token, looks up the user by Firebase uid, creates a Firebase **custom token** with claims `{admin, orgId}`; client re-signs in with it, then sends the Firebase ID token as `Bearer`. | `auth-user-service/src/auth/auth.service.ts` | v2 keeps Firebase Authentication as the OIDC IdP (D-PI-04). Spring validates the Firebase ID token as a JWT; `/auth/login` keeps working for the existing front-end. |
| F7 | `user_role` is one table with 65 boolean columns (one per `Permission`). | `auth-user-service/src/common/schema/user-role.entity.ts` | Normalised into `identity.role` + `identity.role_permission`. |
| F8 | Bill print config is one table with 141 embedded `BillParam` fields (x, y, enabled each = 423 columns). | `org-service/src/common/schema/bill-print-detail.entity.ts` | Normalised into `bill_print_config` + `bill_print_param` rows keyed by field name. |
| F9 | Complaint category/solution/work-order-action lists are seeded lazily by `findAll()` when the table is empty. They are global (no `orgId`). | `org-meta-service/src/complaint-*/*.service.ts` | Seeded by Flyway; read-only endpoint. |
| F10 | `Organization` has non-null columns `registrationNumberOfDepartmentBR`, `divisionalSecretariat`, `accountId` that `CreateOrgDto` does not set. | `organization.entity.ts`, `dto/create-org.dto.ts` | v2: `not null default ''`, optional in the DTO (see assumption A-IDN-01). |
| F11 | Request body limit 50 MB, request timeout 360 s, CORS `*`. | `main.ts` | v2: 10 MB default, 30 s default timeout, CORS allowlist (section 4.4). |
| F12 | Error body: `{code, known:true, params?, status?, timestamp, path?, stack?}`; HTTP 400 for every `ErrorCode` except `NOT_FOUND` (404). Unknown exceptions: 500 `{code:500,...}`. `stack`/`path` only for principals holding `READ_ERROR_STACK`. | `libs/common/src/exceptions/error-with-code.exception.ts`, `filter/internel-server-error.handler.ts` | Kept (D-PI-05), wrapped as RFC 7807. |

### Decision log for this spec (ids D-PI-01..D-PI-08 of the spec-01 namespace `D-PI-nn`, D-084 as amended; distinct from the global D-nnn log of `00-DECISIONS.md`; D-PI-05 = D-016)
- **D-PI-01** Enforce authn/authz/tenant isolation on all endpoints; the golden-master/e2e harness must send valid tokens.
- **D-PI-02** `GET /v1/orgs` is ADMIN/OBSERVER only for the full list; other roles receive a one-element list (their org).
- **D-PI-03** Boolean query parameters are parsed strictly (`true|false`, case-insensitive), otherwise 400 `VALIDATION_ERROR`.
- **D-PI-04** Firebase Authentication stays the IdP for v2.0. A later IdP change only touches `IdentityProviderPort` + `JwtDecoder` config.
- **D-PI-05** Keep v1 HTTP status semantics for v1 error codes (400, `NOT_FOUND` 404) so existing clients keep working. New v2-only codes use correct statuses (409/403/401).
- **D-PI-06** Tenant-scoped URLs are `/v1/orgs/{orgId}/...` (v1 had `/:orgId/...`). A v1→v2 path map is in section 5.1 for the front-end team and the diff harness.
- **D-PI-07** Reads of geography/complaint reference data are allowed to any authenticated principal of the org; writes need `META_FULL`.
- **D-PI-08** `isReader` (meter reader flag) stays on the user.

---------------------------------------------------------------------------------------------------

## 1. Scope and v1 source mapping

### 1.1 In scope
`platform`: tenancy, security, errors, money/ids/clock/paging types, outbox, idempotency, audit, file storage and crypto ports, per-module Flyway runner, observability, build, CI, architecture tests, Testcontainers base classes.
`identity`: auth endpoints, users, observers, roles/permissions, orgs, packages, org settings and notices, bill print config, geography (post office, area, state(=village), street, GN division, billing zone, valve), complaint reference data, and the account masters (cash/bank accounts, expense categories, income accounts; D-004 row 16).

### 1.2 Out of scope here (owned by other specs)
| v1 piece | Goes to |
|---|---|
| `auth-user-service`: customer, customer-id-store, customer-log, agent, employee, supplier, auth-service-id-store | `03-customers.md` (they call `identity.api.UserApi`) |
| Ledger registry feeding, opening-balance posting of a new cash account, `LedgerDirectory`, listings of cash accounts/agents/suppliers WITH balance (`withBalance`) | `04-billing.md` (D-004 rows 15-18, 22; D-048). Identity only owns the masters and publishes `AccountDefined/Renamed/Deactivated` |
| `org-service`: org-notification, sms-sender (+ `sms_api_entity`) | `05-inventory-and-notifications.md` (uses `platform.api.crypto.SecretCipher` from this spec) |
| `auth-user-service/email` (SendGrid) | `05-...` (consumes `PasswordResetRequested`) |
| `org-meta-service/billing-zone` endpoint `with-open-bill-count` | `04-billing.md` (identity must not depend on billing) |
| `util/financial-year-util.ts` | `platform.api.time.FinancialPeriods` (pure, in `contracts/`; unit tests U-PER-* are in PI-03 of this spec); callers are `04-billing.md` and `05-...` |
| `util/firebase_storage.util.ts` | `platform.api.files.FileStorage` port + Firebase adapter (PI-18 of this spec); signed-URL users are 03/05 |
| `libs/common/constants/fixed-account-type.ts`, ledger enums | `02-ledger.md` (`FixedAccount`, `AccountType`) |

Moved INTO this spec by D-004 row 16 / D-005 (they were "out of scope, Q1" in the first draft): `org-service` `income-account`,
`expense-category`, `current-asset-account-service` and the account-code part of `org-service-id-store`
(section 5.9, `schema/identity/V4__identity_account_masters.sql`, task PI-20).

### 1.3 v1 file → v2 class map
| v1 file | v2 class / artefact |
|---|---|
| `libs/common/src/constants/role.const.ts` | `platform.api.security.Role` (USER, ADMIN, AGENT, OBSERVER) |
| `libs/common/src/constants/permission.const.ts` | `platform.api.security.Permission` (65 values, same names) + `platform.permission` table |
| `libs/common/src/constants/Error-code.enum.ts` | `platform.api.error.ErrorCode` (31 v1 codes of `Error-code.enum.ts:7-37` plus `INVALID_ORG` and the v2 codes: 78 in total, section 4.6) |
| `libs/common/src/exceptions/error-with-code.exception.ts` | `platform.api.error.BusinessException` |
| `libs/common/src/exceptions/invalid-org.exception.ts` | `ErrorCode.INVALID_ORG` |
| `libs/common/src/filter/internel-server-error.handler.ts` | `platform.internal.web.GlobalExceptionHandler` (`@RestControllerAdvice`) |
| `libs/common/src/guards/org-id.guard.ts` | `platform.internal.tenant.TenantAccessFilter` |
| `libs/common/src/guards/privilege.guard.ts`, `role.guard.ts` | `platform.internal.security.PermissionAuthorizationManager` |
| `libs/common/src/guards/jwt-auth.guard.ts`, `strategies/jwt.strategy.ts`, `auth-user-service/.../firebase_auth.strategy.ts` | `platform.internal.security.FirebaseJwtAuthenticationConverter` + `SecurityConfig` |
| `libs/common/src/decorators/require_permissions.decorator.ts` / `require_role.decorator.ts` | `@RequiresPermission(any=...)`, `@RequiresRole(...)` |
| `libs/common/src/decorators/org-id.decorator.ts`, `current_user.decorator.ts` | `@CurrentOrg UUID`, `@CurrentUser UserPrincipal` argument resolvers |
| `libs/common/src/decorators/paginate_props.decorator.ts`, `util/PaginateUtil.ts`, `constants/paginate-props.interface.ts` | `platform.api.paging.PageRequest`, `PageResponse`, `KeysetPage` |
| `libs/common/src/decorators/required-query.decoratior.ts` | Bean Validation (`@RequestParam(required=true)`) |
| `libs/common/src/models/user-principal.ts`, `firebase-user.ts` | `platform.api.security.UserPrincipal` |
| `libs/common/src/interceptor/timeout.interceptor.ts` | `spring.mvc.async.request-timeout` + `@RequestTimeout` (section 4.4) |
| `libs/common/src/schema/with-date.super.entity.ts` | `identity.internal.persistence.AuditedEntity` (created_at, updated_at, deleted_at) |
| `libs/common/src/util/ObjectUtil.ts`, `ArrayUtil.ts` | not ported (Java stdlib) |
| `util/Timer.ts` | Micrometer `Timer` / `@Observed` |
| `auth-user-service/.../auth.controller.ts`, `auth.service.ts` | `identity.internal.web.AuthController`, `identity.internal.application.AuthService` |
| `auth-user-service/.../user.controller.ts`, `observer.controller.ts`, `user.service.ts`, `user.repo.ts` | `UserController`, `ObserverController`, `UserService`, `UserRepository` |
| `auth-user-service/.../user-role.*` | `RoleController`, `RoleService`, `RoleRepository` |
| `auth-user-service/.../common/schema/user.entity.ts`, `user-role.entity.ts` | `identity.app_user`, `identity.role`, `identity.role_permission` |
| `org-service/.../org/*` | `OrgController`, `OrgService`, `OrgRepository` |
| `org-service/.../package/*` | `PackageController` (read-only), `identity.package` |
| `org-service/.../org-bill-print/*`, `bill-print-detail.entity.ts` | `BillPrintController`, `BillPrintService`, `identity.bill_print_config/param/field` |
| `org-meta-service/.../{post-office,area,state,street,gn-division,valve,billing-zone}/*` | `GeographyController`s + services, tables in section 3 |
| `org-meta-service/.../complaint-{category,solution,work-order-action,all}/*` | `ComplaintReferenceController`, seeded tables |
| `org-service/.../{current-asset-account-service,expense-category,income-account}/*`, `org-service-id-store/*` | `CashAccountController`, `ExpenseCategoryController`, `IncomeAccountController`, `AccountMasterService`, `AccountCodeAllocator` (calls `identity.next_account_code`), `CashAccountQueryImpl`, `ExpenseCategoryQueryImpl`, `IncomeAccountQueryImpl`; tables `identity.cash_account/expense_category/income_account/account_code_store` |
| `libs/common/src/util/NotificationUtil.ts` `getTaskId` | `platform.api.id.TaskIds` (contract) |
| `util/financial-year-util.ts` | `platform.api.time.FinancialPeriods` (contract) |
| `util/firebase_storage.util.ts` | `platform.api.files.FileStorage` + `platform.internal.files.FirebaseFileStorage` (PI-18), `FakeFileStorage` (testFixtures, owner TF-1) |

### 1.4 v1 → v2 data mapping (requirements for PI-17)
| v1 table (MySQL) | v2 table (Postgres) | Transformation |
|---|---|---|
| `organization` | `identity.org` | `id` (varchar `ORG1`) → `code`; new uuid v7 `id`; `packageId` → `package_id`; booleans nullable→defaults; `paymentStatus` kept |
| `package` | `identity.package` | `rental` int → numeric(20,2) |
| `org_id_store` | `identity.org_code_seq` | `setval(seq, nextId)`; sequence continues from `nextId` |
| `bill_print` + embedded columns (`<FIELD>x`, `<FIELD>y`, `<FIELD>enabled`) | `bill_print_config` + `bill_print_param` | unpivot 141 fields; skip rows where all of x=0,y=0,enabled=false |
| `user` | `identity.app_user` | `orgId=''` → `org_id null`; `firebaseUserId` → `firebase_uid`; `userRole` FK → `role_id`; keep v1 uuid as `id` |
| `user_role` | `identity.role` + `identity.role_permission` | each boolean column `true` → one `role_permission` row |
| `post_office`, `area`, `state`, `street`, `gn_division`, `billing_zone`, `valve` | same names under `identity` | keep v1 uuids; `orgId` string → org uuid via `org.code`; soft-deleted rows kept with `deleted_at` |
| `complaint_category`, `complaint_solution`, `complaint_work_order_action` | same | v1 rows replace seeds if names differ; otherwise skip |
| `current_asset_account` | `identity.cash_account` | `id` kept; `orgId` -> org uuid; `accountType` kept; `accountCode` kept (unique per org is new, see A-IDN-09); `cash/cheque/eTransfer/card` kept; `openingBalance` decimal kept; `deletedAt` kept |
| `expense_category` | `identity.expense_category` | `id` kept; `description` null -> `''` |
| `income_account` | `identity.income_account` | `id` kept; `createdBy` (user uuid string) -> `created_by uuid` |
| `org_service_id_store` (`orgId`,`type`,`nextId`,`prefix`) | `identity.account_code_store` (`org_id`,`store_type`,`next_id`) | copy `type` string unchanged (including v1 `OTHER_ID_ID`); `prefix` is looked up in `identity.account_code_type`; rows of types without a prefix mapping are anomalies |
| `complaint_category` (int id) | `identity.complaint_category` (`id` integer) | id kept as the v1 integer (D-069); no `legacy_id` |

Requirements, not a tool: the mapping is implemented as `schema/mapping/v1-to-v2.csv (identity rows)` (owner: `07-testing-and-migration.md`, the only
migration tool, D-029). Mandatory rules for that file: org `ORG<n>` -> `identity.org.code` plus a generated uuid recorded in `migration.id_map`;
`firebaseUserId` -> `firebase_uid`; entity `BillPrint` -> table `identity.bill_print_config` + `bill_print_param`; user ids and geography ids keep their v1 uuids.

---------------------------------------------------------------------------------------------------

## 2. Module layout, public API, events

### 2.1 Packages
```
com.softwater
  SoftwaterApplication                         (@SpringBootApplication, @ConfigurationPropertiesScan)
  platform
    api (from :contracts)  tenant, security, error, event, task, money, id, paging, idempotency, time, audit, files, crypto, installment
    internal               tenant, security, web, event, outbox, idempotency, audit, files, crypto, config, observability, flyway
  identity
    api (from :contracts)  OrgQuery, UserApi, RoleQuery, GeographyQuery, BillPrintQuery, GeographyReferenceGuard (SPI),
                           CashAccountQuery, ExpenseCategoryQuery, IncomeAccountQuery, ComplaintMetadataQuery + enums
    api.event (contracts)  OrgCreated, OrgUpdated, OrgNoticeChanged, UserCreated, UserUpdated, RoleChanged, PasswordResetRequested,
                           AccountDefined, AccountRenamed, AccountDeactivated (+ AccountMasterKind)
    internal
      web          AuthController, OrgController, PackageController, UserController, ObserverController, RoleController, BillPrintController,
                   GeographyControllers..., ComplaintReferenceController, CashAccountController, ExpenseCategoryController, IncomeAccountController + DTOs
      application  AuthService, OrgService, UserService, RoleService, BillPrintService, GeographyService, AccountMasterService, AccountCodeAllocator,
                   PrincipalLoaderImpl, OrgResolverImpl, and the *QueryImpl / UserApiImpl classes of section 2.3
      domain       Org, AppUser, Role records/value objects (no Spring/JPA imports), BillPrintField enum
      persistence  JPA entities + Spring Data repositories
      idp          IdentityProviderPort, FirebaseIdentityProvider
```
Module metadata lives in `app`, not in `contracts/` (`contracts/README.md` rule 3) and is PROVISIONAL until T0-SPIKE-B (S0-4):
- `app/src/main/java/com/softwater/<m>/package-info.java`: `@ApplicationModule(allowedDependencies = {...})` generated from the table of `00-ARCHITECTURE.md` s4
  (platform: `{}`; identity: `{"platform::api"}`; the full machine copy is `app/src/test/resources/allowed-edges.csv`, compared by `AllowedEdgesTest`).
- `app/src/main/java/com/softwater/<m>/api/package-info.java` = `@NamedInterface("api")`; `.../api/event/package-info.java` = `@NamedInterface("events")`;
  **every** `platform.api.*` sub-package (tenant, security, error, event, task, money, id, paging, idempotency, time, audit, files, crypto, installment)
  = `@NamedInterface("api")` so they merge into the single interface `platform::api` (T0-SPIKE-B, S0-4). The old per-package names `platform::api-tenant` etc. do not exist.
- `internal` packages are never named interfaces. There is no `OrgId` type anywhere (D-012).

### 2.2 Platform public API
The signatures are the compilable source in `contracts/src/main/java/com/softwater/platform/api/**`; they are NOT repeated here (C-1).
Package inventory (`06-contracts.md` s2) and who implements what in this spec:

| Package (contracts) | Types | Implementation in `platform.internal` (task) |
|---|---|---|
| `tenant` | `TenantContext` (`currentOrg, requireOrg, isPlatformScope, zoneId, runAs x2, runAsPlatform x2`), `OrgResolver` (+`OrgRef`) | `TenantContextImpl`, `TenantAwareDataSource`, `TenantTransactionSupport` (PI-04); `OrgResolver` is implemented by identity (`OrgResolverImpl`, PI-10) |
| `security` | `Role`, `Permission` (65), `UserPrincipal` (`orgId` UUID), `CurrentPrincipal`, `PrincipalLoader`, `PrincipalEnricher`, `RequiresPermission`, `RequiresRole`, `Authenticated`, `PublicEndpoint` | `CurrentPrincipalImpl`, `PermissionAuthorizationManager`, `FirebaseJwtAuthenticationConverter`, `SecurityConfig` (PI-05); `PrincipalLoader` by identity (PI-11); `PrincipalEnricher` by customers |
| `error` | `ErrorCode` (78 codes), `BusinessException`, `NotFoundException` | `GlobalExceptionHandler`, `ProblemFactory` (PI-03) |
| `event` | `DomainEvent` (`eventType()`), `AggregateEvent`, `EventPublisher` (`publish`, `publishLocal`), `EventEnvelope`, `ExternalEventSink`, `BackgroundTaskStatusChanged` | `EventPublisherImpl`, `OutboxRepository`, `OutboxPoller`, `LoggingExternalEventSink` (PI-06) |
| `task` | `TaskRetryHandler` | none in platform (implemented by billing, inventory, customers) |
| `money` | `Money` (accessor `amount()`; `plus, minus, negate, abs, times, dividedBy, max, min, sum, signum`) | `MoneyModule` (Jackson 3, PROVISIONAL), Hibernate converter (PROVISIONAL) (PI-03) |
| `id` | `Ids` (UUID v7), `TaskIds` | none (pure); unit tests in PI-03 |
| `paging` | `PageRequest`, `PageResponse`, `KeysetPage`, `AllowUnbounded(max, deviation)` | `PageRequestArgumentResolver` (PI-03) |
| `idempotency` | `Idempotent` | `IdempotencyInterceptor`, `IdempotencyStore`, `IdempotencyCleaner` (PI-07) |
| `time` | `BusinessClock`, `FinancialPeriods`, `OperationPeriod` | `BusinessClockImpl`, `ClockConfig` (PI-03); `FinancialPeriods` is pure: unit tests U-PER-001..006 (PI-03) |
| `audit` | `AuditLog`, `AuditEntry` | `AuditLogImpl` (PI-07) |
| `files` | `FileStorage` | `FirebaseFileStorage` (PI-18); `FakeFileStorage` in testFixtures (TF-1) |
| `crypto` | `SecretCipher` | `AesGcmSecretCipher` (PI-19); `FakeSecretCipher` in testFixtures (TF-1) |
| `installment` | `PostedStatus, InstallmentType, InstallmentKind, InstallmentLine, InstallmentSource, PostedInstallment` | none (DTOs for customers, inventory, billing) |

Rules that bind every module (D-014, D-017, C-4): `Money` is never `double`/`float`; JSON output of money is a string with exactly 2 decimals, input accepts a JSON
string or number (section 4.7); `PageRequest` rejects `page<1`, `pageSize<1`, `pageSize>200`; `@AllowUnbounded` must name a bound and an approved Deviation id.
If an implementation needs a platform symbol that is not in `contracts/`, it is a contract change (C-10) - raise it as a request, never add the symbol locally.
Fakes (D-079, `06-contracts.md` s10): ONE package rule, `app/src/testFixtures/java/com/softwater/<m>/testfixtures/` (package `com.softwater.<m>.testfixtures`, `<m>` = the module that DEFINES the interface). Task TF-1 (section 6) owns every
platform and identity fake (21 fakes, machine copy `specs/fakes.csv`); the real-implementation task keeps its fake in sync in the same pull request when a contract changes (`FakeConformanceTest`). No other card of this spec creates a `Fake*` class in `testFixtures`.

### 2.3 Identity public API
Signatures: `contracts/src/main/java/com/softwater/identity/api/**` (not repeated). Implementations, behaviour notes and consumers:

| Contract | Implementation (task) | Behaviour notes | Consumers (`06-contracts.md` s3) |
|---|---|---|---|
| `OrgQuery` (`getByCode`, `getById`, `getName`, `getSettings`) | `OrgQueryImpl` (PI-10) | `getByCode`/`getById` throw `NotFoundException`; `getSettings` cached in Caffeine for 60 s, evicted on `OrgUpdated`; `OrgSettings.mustChargeForNewConnections()` replaces the old `OrgSettingsQuery` | customers, billing |
| `UserApi` (`create`, `update`, `find`, `findAll`, `displayNames`, `sendPasswordReset`) | `UserApiImpl` (PI-12) | `create` = IdP find-or-create by email, claims, DB row, mail only if `sendInvite`; `displayNames` = id -> display name (missing ids absent); `findAll` max 2,000 ids (DEV-A04) else `IllegalArgumentException("chunk too large")` | customers, billing, inventory |
| `RoleQuery.permissionsOf` | `RoleQueryImpl` (PI-11) | permissions of a role id of the current org | platform (internal use) |
| `GeographyQuery` (7 bulk lookups + `allBillingZones`) | `GeographyQueryImpl` (PI-15) | missing ids absent from the map; only rows of the current org; soft-deleted rows absent; each bulk argument max 2,000 ids (DEV-A04) | customers, billing |
| `BillPrintQuery.get(orgId)` | `BillPrintQueryImpl` (PI-14) | returns all 141 params in `sort_order` (`BillPrintView.params`), creates the default config if none | billing |
| `GeographyReferenceGuard` (SPI) | implemented by customers | asked before every geography delete (section 5.7) | identity (caller) |
| `CashAccountQuery` (`byId`, `byIds`, `list(orgId)`), `ExpenseCategoryQuery`, `IncomeAccountQuery` (`byId`, `byIds`) | `*QueryImpl` (PI-20) | `active` = `deleted_at is null`; `CashAccountView.type` = `CashAccountType`, `currentAssetType` = `CurrentAssetAccountType.of(type)` | customers, billing, inventory (`ExpenseCategoryQuery`) |
| `ComplaintMetadataQuery.supportiveData` | `ComplaintMetadataQueryImpl` (PI-15) | `supportiveData(orgId, Collection<Integer> categoryIds, Collection<UUID> solutionIds, Collection<UUID> workOrderActionIds)`: category ids are integers (D-069); names for the given ids; missing ids absent | inventory |

### 2.4 Events (identity and platform; catalogue of record: `06-contracts.md` s5)
All records live in `contracts/`; they implement `DomainEvent` (`eventId, orgId, occurredAt` first; `eventType()` = simple class name; `schemaVersion=1`).
SYNC = plain `@EventListener` + `@Transactional(MANDATORY)` in the producer's transaction; ASYNC = `@ApplicationModuleListener` after commit (D-011).

| Event (`identity.api.event`) | Payload after eventId, orgId, occurredAt | Delivery | Outbox / call | Published by | Consumers |
|---|---|---|---|---|---|
| `OrgCreated` | `orgCode, name, packageId` | SYNC + ASYNC | yes / `publish` | `POST /v1/orgs` | billing (sync seed of ledger accounts), audit |
| `OrgUpdated` | `orgCode` | ASYNC | yes | org PATCH, settings POSTs | identity/platform caches |
| `OrgNoticeChanged` | `paymentStatus, specialNotice, noteExpiredDate (LocalDate)` | ASYNC | yes | `PATCH /v1/orgs/{orgId}/notices` | none in v2.0 |
| `UserCreated` | `userId, role, email` | ASYNC | yes | user/observer create | audit |
| `UserUpdated` | `userId` | ASYNC | yes | user/observer update | principal cache eviction |
| `RoleChanged` | `roleId, permissions` | ASYNC | yes | role create/update/delete | principal cache eviction |
| `PasswordResetRequested` | `userId, email, name, resetUrl, orgName` | ASYNC | **no / `publishLocal`** (contains a reset link) | user create, reset-password | notifications (e-mail template `PASSWORD_RESET`) |
| `AccountDefined` | `kind, masterId, accountCode, accountName, ledgerAccountType (1..5), subtype, openingBalance, openingReferenceId, createdBy` | SYNC | no / `publishLocal` | account master create (section 5.9) | billing (`AccountMasterListener`) |
| `AccountRenamed` | `kind, masterId, accountCode, newName` | SYNC | no | account master rename | billing |
| `AccountDeactivated` | `kind, masterId, accountCode` | SYNC | no | expense/income account delete | billing |

Platform event `BackgroundTaskStatusChanged` (shared kernel) is defined in contracts and produced by billing, inventory and customers; platform only provides `EventPublisher`.
Delivery of `OrgCreated` to the sync listener means: if the billing seed fails, `POST /v1/orgs` rolls back (D-011).


---------------------------------------------------------------------------------------------------

## 3. Data model (Flyway)

The SQL files are the single source of truth. This section does not embed DDL; it lists the files and the rules that cannot be read from SQL.

### 3.0 Flyway conventions (normative copy: `00-ARCHITECTURE.md` s6 and `06-contracts.md` s6.1-6.5; summary only)
- One Flyway instance per module: schema = module name, history table `<schema>.flyway_schema_history`, location `classpath:db/migration/<module>`, plain integer
  versions `V1__name.sql`, `V2__name.sql` (strictly increasing, no gaps, no repeatable `R__`), `outOfOrder=false`, `validateOnMigrate=true`, `baselineOnMigrate=false`,
  `cleanDisabled=true`. Spring's Flyway autoconfiguration is disabled (`spring.flyway.enabled=false`); `platform.internal.flyway.ModuleFlywayRunner` migrates the modules
  in the order of `schema/modules.txt` (platform, identity, ledger, customers, inventory, billing, notifications) and `ModuleCatalog.ORDER` equals that file.
- Source files: `softwater-backend-v2/schema/<module>/V<n>__<snake_name>.sql`, copied to the classpath by the Gradle task `copyMigrations`. Only this spec's modules are
  authored here: `schema/platform/` and `schema/identity/`. `schema/modules.txt` and `schema/rls-exceptions.txt` list the apply order and the tables exempt from the RLS rules.
- Roles `softwater_owner` (runs Flyway, owns objects) and `softwater_app` (runtime, not owner, no BYPASSRLS) are created by `docker/postgres/init/01-roles.sql`
  (local, Testcontainers; idempotent, throw-away dev passwords) and by the ops runbook in production. Migrations never create roles or hand-written policies.
- A module's SQL references only its own schema and `platform` objects; single allowed cross-schema FK: `identity.role_permission.permission -> platform.permission(name)` (DEV-B11).
- Every tenant table: `org_id uuid not null` and `call platform.enable_tenant_rls('<schema>.<table>')`. Rule 4 of `06-contracts.md` s6.5 as reworded by D-077: every migration file that contains `create table <S>.<t>` also contains
  `call platform.grant_app('<S>')` on a line after the last `create table <S>.` of that file, for every schema `<S>` it creates tables in; files without `create table` need no `grant_app`; schemas `migration` and `ops` are exempt.
- `spring.jpa.hibernate.ddl-auto` is `validate` (`none` in prod), never `update` (that `validate` accepts the committed DDL is PROVISIONAL until T0-SPIKE-D, S0-16). CI job `schema-check` (`tools/ci/check-schema.sh`, rules in `06-contracts.md` s6.5) enforces all of this.

### 3.1 Platform files (`schema/platform/`)
| File | Purpose | Tables / objects created |
|---|---|---|
| [`V1__platform_baseline.sql`](../schema/platform/V1__platform_baseline.sql) | helpers of `06-contracts.md` s6.3 plus the restriction registry; permission lookup; idempotency; audit; outbox | schemas `platform`, `outbox`; functions `platform.current_org()`, `platform.is_platform_scope()`, `platform.forbid_change()`; procedures `platform.enable_tenant_rls(regclass)`, `platform.grant_app(text)`, `platform.restrict_app(regclass,text)`; tables `platform.app_restriction`, `platform.permission` (65 rows), `platform.idempotency_key`, `platform.audit_log`, `outbox.event` |
| [`V2__platform_modulith_events.sql`](../schema/platform/V2__platform_modulith_events.sql) | Spring Modulith JDBC event publication registry (T0-SPIKE-B, S0-8 re-checks the columns) | `platform.event_publication`, `platform.event_publication_archive` |
| [`V3__platform_batch.sql`](../schema/platform/V3__platform_batch.sql) | Spring Batch 6 repository with prefix `platform.batch_` (D-100; T0-SPIKE-C, S0-9 re-checks) | `platform.batch_job_instance`, `_job_execution`, `_job_execution_params`, `_step_execution`, `_step_execution_context`, `_job_execution_context`, 3 sequences |
| [`V4__platform_tooling_schemas.sql`](../schema/platform/V4__platform_tooling_schemas.sql) | tooling schemas (07 s3.1, s7.5); no grants on `migration` | schemas `migration`, `ops`; `migration.run/id_map/checkpoint/anomaly/org_state`, `ops.drill_marker` |

Behaviour of the helpers (verified by running the files on PostgreSQL 16, then by `DatabaseBaselineIT`):
- `current_org()` returns NULL for an unset or empty `app.org_id` (never raises); `is_platform_scope()` is true only for `app.scope = 'ALL'`.
- `enable_tenant_rls` fails if the table has no `org_id`, enables and FORCES RLS and (re)creates policy `tenant_isolation` with `using` and `with check` = `org_id = current_org() or is_platform_scope()`.
- `grant_app(schema)` raises a readable error if `softwater_app` does not exist; grants usage and DML; sets default privileges; never exposes `flyway_schema_history`; and **re-applies the restrictions**
  of `platform.app_restriction` and of every table that carries a `platform.forbid_change()` trigger (APPEND_ONLY = no update/delete/truncate; NO_DELETE; READ_ONLY). Reason: the helper
  re-grants DML on every table, so a one-time `revoke` in an earlier migration would be undone by any later `grant_app` call. `restrict_app(table, mode)` registers and applies a restriction.
- `audit_log` and `outbox.event` have a hand-written policy (nullable `org_id`: login failures and platform actions are written without tenant) and are listed in `schema/rls-exceptions.txt`.
  `INSERT ... RETURNING` must not be used for rows with a null `org_id` (the select side of the policy hides them).
- `idempotency_key.org_id` is not null: requests without a tenant (ADMIN-level `POST /v1/orgs`, `POST /v1/observers`) use the sentinel org `00000000-0000-0000-0000-000000000000` (section 4.9).

### 3.2 Identity files (`schema/identity/`)
| File | Purpose | Tables / objects created |
|---|---|---|
| [`V1__identity_baseline.sql`](../schema/identity/V1__identity_baseline.sql) | users, roles, orgs, packages, bill print, geography, complaint reference tables | `identity.package`, `org_code_seq`, `org`, `role`, `role_permission`, `app_user`, `bill_print_field`, `bill_print_config`, `bill_print_param`, `post_office`, `area`, `state`, `street`, `gn_division`, `billing_zone`, `valve`, `complaint_category`, `complaint_solution`, `complaint_work_order_action` |
| [`V2__identity_seed_reference.sql`](../schema/identity/V2__identity_seed_reference.sql) | v1 lazy seeds as fixed rows | 3 complaint categories (integer ids 1..3), 2 solutions, 4 work-order actions |
| [`V3__identity_bill_print_fields.sql`](../schema/identity/V3__identity_bill_print_fields.sql) | the 141 bill print field names in v1 entity order (checked: `grep -A1 "Column(() => BillParam"` on `bill-print-detail.entity.ts` gives the same 141 names in the same order) | rows of `identity.bill_print_field` (`sort_order` 1..141) |
| [`V4__identity_account_masters.sql`](../schema/identity/V4__identity_account_masters.sql) | account masters and code allocation (D-004 row 16) | `identity.account_code_type` (13 prefixes), `account_code_store`, `cash_account`, `expense_category`, `income_account`, function `identity.next_account_code(uuid, text)` |

Rules not visible in SQL:
- Tenancy: `role`, `role_permission`, `bill_print_*`, geography and the four account tables use the standard policy. `identity.org` has no `org_id` (its key is the tenant): hand-written policy
  (read own row or platform scope; write only in platform scope), listed in `rls-exceptions.txt`. `identity.app_user.org_id` is nullable (ADMIN, OBSERVER): standard policy, listed in
  `rls-exceptions.txt` for the not-null rule. Global reference tables (`package`, `bill_print_field`, `complaint_*`, `account_code_type`) have no RLS and are restricted to read-only
  (`package`: no delete) for `softwater_app`.
- `complaint_category.id` is an `integer` as in v1 (`complaint-category.entity.ts`, increment; D-069). The contract uses `Integer` category ids.
- Account codes: `identity.next_account_code(org, store_type)` returns the v1 format (prefix + 3-digit zero padded counter below 999, else prefix + counter) and advances the counter atomically
  (v1 read and incremented in two unlocked statements). The prefix table is `identity.account_code_type`: `CASH_ACCOUNT` 101, `BANK_ACCOUNT` 102, `INVENTORY` 103, `FIXED_ASSETS` 105,
  `INCOME_OPERATION_ID` 430, `INCOME_NON_OPERATION_ID` 450, expense types 501..506 (`PRODUCTION_ID, ADMINISTRATION_ID, MARKETING_ID, FINANCE_ID, MAINTENANCE_ID, OTHER_ID_ID`),
  `CURRENT_ASSET_ACCOUNT_INITIAL_BALANCE` `IN_BAL-` (source: `org-service/src/common/constants/OrgServiceIdType.ts`).
- Identity columns that v1 had as plain `decimal`/`datetime` are `numeric(20,2)` / `timestamptz` (D-014, 00 s2).

### 3.3 Entity rules (JPA, identity only)
- `spring.jpa.open-in-view=false`, `hibernate.jdbc.time_zone=UTC`, `hibernate.default_schema` unset (entities declare `@Table(schema="identity", name=...)`), `spring.jpa.hibernate.ddl-auto=validate`, second-level cache off. PROVISIONAL until T0-SPIKE-D: the property names `spring.jpa.open-in-view`, `hibernate.jdbc.time_zone` and the second-level-cache switch are confirmed by S0-18; that `ddl-auto=validate` accepts the committed DDL (uuid, `numeric(20,2)` through the `Money` converter, `timestamptz`, identity columns) is confirmed by S0-16.
- Soft delete: `@SQLRestriction("deleted_at is null")` on entities with `deleted_at`; delete = `update ... set deleted_at = now()`.
- IDs assigned in application with `Ids.newId()`; no DB defaults for uuid ids.
- `updated_at` maintained by `@PreUpdate`.
- Every module's tests run on the real migrated schema (Testcontainers Postgres 16); H2 is forbidden.

---------------------------------------------------------------------------------------------------

## 4. Platform components (behaviour, exact)

### 4.1 Build (`settings.gradle.kts`, `app/build.gradle.kts`, `gradle/libs.versions.toml`) - owner of D-039
Versions: see `gradle/libs.versions.toml` and `docs/boot4-spike.md`. They are pinned on repository creation day by tasks **T0-SPIKE-A..E** (`06-contracts.md` s9; A pins the BOM and the test stack, B-E pin what they verify) (Spring Boot 4.0.x or newer GA patch,
Spring Framework 7, Spring Modulith 2.x, Spring Batch 6, Spring Security 7, Hibernate 7, Jackson 3, springdoc 3.x, Flyway matching the Boot BOM, Testcontainers 2.x, JDK 21;
`00-ARCHITECTURE.md` s2, D-008). **Every Boot-specific snippet in this section and in sections 4.2-4.14 is `PROVISIONAL (06-contracts s9)`**: do not copy starter names, property
names or class names into code until `docs/boot4-spike.md` confirms them (assumption A-GLB-03). Spike that confirms each group: starters, Jackson 3, Security 7, springdoc, test stack = A; Modulith and events = B; Batch, retry, Testcontainers = C;
Hibernate/JPA properties, `ddl-auto=validate`, JDBC, Flyway runner, `TenantAwareDataSource` = D; Micrometer/OTLP/structured-log property names (4.11), datasource-proxy, pitest and test-retry plugins = E.

This spec owns (D-039, P01-14): `settings.gradle.kts`, `app/build.gradle.kts`, `gradle/libs.versions.toml`, `gradle.properties`, the source sets `integrationTest` and `e2eTest` (registered once, with
`testFixtures` classpaths; `07-testing-and-migration.md` task TM-01 only extends), the JaCoCo gates, CI stage one (4.13), the Gradle task `copyMigrations` and the CI jobs `contracts-javac` and `brief-lint` (`schema-check` and `schema-validate` are PI-02's, 06 s6.5; `mapping-validate` is TM-00's; D-098).

`settings.gradle.kts` (stable Gradle API): `rootProject.name = "softwater-backend-v2"; include(":contracts"); include(":app")` (tools projects are added by `07`).
`app/build.gradle.kts` consumes `implementation(project(":contracts"))` and applies the plugins `java`, `java-test-fixtures`, `jacoco`, the Spring Boot plugin and dependency management.

Capabilities the build must provide (artifact coordinates are recorded by the spike, not here):
| Capability | Used by |
|---|---|
| Spring MVC, Bean Validation, Spring Security + OAuth2 resource server, Spring Data JPA, Actuator, Cache + Caffeine | platform, identity, customers, inventory, notifications |
| JDBC (spring-boot-starter-jdbc: JdbcClient, NamedParameterJdbcTemplate) | ledger, billing (D-081; verified by S0-17) |
| Flyway core + PostgreSQL support (used by `ModuleFlywayRunner`, not by autoconfiguration), PostgreSQL JDBC | platform.internal.flyway |
| Spring Modulith (core, JDBC event registry, test), Spring Batch 6 (+ test) | events, batch jobs of other modules |
| Micrometer Prometheus registry, Micrometer tracing bridge OTel, OTLP exporter, springdoc 3.x | observability, OpenAPI |
| `firebase-admin`, UUID v7 is **not** a dependency (`Ids` is in `contracts/`) | identity.idp, platform.files |
| Test: JUnit Jupiter 6 (D-099), AssertJ, Testcontainers (Postgres), ArchUnit, jqwik, WireMock, REST Assured, `spring-security-test` | testFixtures / test / e2eTest |
| **Not included**: Redis starter or client (D-028), Kafka (Phase 8), jOOQ, Spring Data JDBC, any code generator (D-081) | - |

Data access rule (D-081): identity, customers, inventory and notifications use JPA (platform has no entities; its internals use `JdbcClient`); ledger and billing use `JdbcClient` / `NamedParameterJdbcTemplate` with plain SQL in text blocks
(`batchUpdate` for multi-row inserts). A repository class never mixes JPA and JDBC.

Source sets and gates (Gradle; PROVISIONAL only where it touches Boot plugin APIs):
```kotlin
val integrationTest: SourceSet by sourceSets.creating {
  compileClasspath += sourceSets.main.get().output + sourceSets.testFixtures.get().output
  runtimeClasspath += sourceSets.main.get().output + sourceSets.testFixtures.get().output
}
val e2eTest: SourceSet by sourceSets.creating {
  compileClasspath += sourceSets.main.get().output + sourceSets.testFixtures.get().output
  runtimeClasspath += sourceSets.main.get().output + sourceSets.testFixtures.get().output
}
// configurations integrationTestImplementation/e2eTestImplementation extend testImplementation (and ...RuntimeOnly extend testRuntimeOnly)
tasks.register<Test>("integrationTest") { /* testClassesDirs/classpath from the source set, shouldRunAfter(test) */ }
tasks.register<Test>("e2eTest")         { /* same, shouldRunAfter("integrationTest") */ }
tasks.check { dependsOn("integrationTest", "e2eTest") }
tasks.register<Copy>("copyMigrations") { /* from("../schema/<module>") into "db/migration/<module>" on the main resources output, for every line of ../schema/modules.txt */ }
tasks.processResources { dependsOn("copyMigrations") }
```
JaCoCo gates (D-039, `jacocoTestCoverageVerification`): 75 % line overall; 85 % line for `com.softwater.platform.*` and `com.softwater.identity.*`; 90 % line / 85 % branch for
`com.softwater.ledger.internal.posting|balance` and `com.softwater.billing.calc` (those two are configured when the owning modules land); PIT targets `com.softwater.billing.calc.*`
and `com.softwater.ledger.internal.posting.*` (configured by 07 TM-01; the pitest and test-retry plugin wiring itself comes from T0-SPIKE-E, S0-21).

Local infrastructure: `docker-compose.yml` at the repo root with `postgres:16` (init directory `docker/postgres/init` containing `01-roles.sql`, database `softwater`) and, in an optional
profile, `grafana/otel-lgtm`. There is no Redis service.

### 4.2 Configuration (`application.yml`, profiles `local`, `test`, `prod`) - PROVISIONAL property names (Boot 4)
Confirmed by: `spring.jpa.*` and `hibernate.*` = T0-SPIKE-D (S0-16, S0-18); `management.*`, OTLP and `logging.structured.*` = T0-SPIKE-E (S0-19); `spring.batch.*` = C (S0-9); `spring.modulith.*` = B (S0-8); the rest = A.
```yaml
spring:
  datasource:                     # runtime: softwater_app (RLS enforced); wrapped by TenantAwareDataSource
    url: ${DB_URL}
    username: ${DB_APP_USER}
    password: ${DB_APP_PASSWORD}
    hikari: { maximum-pool-size: 20, minimum-idle: 5, connection-timeout: 5000, leak-detection-threshold: 20000 }
  flyway: { enabled: false }      # per-module instances are built by platform.internal.flyway.ModuleFlywayRunner (06-contracts s6.2)
  jpa: { open-in-view: false, hibernate: { ddl-auto: validate }, properties: { hibernate.jdbc.time_zone: UTC } }
  mvc: { async: { request-timeout: 30s } }
  servlet: { multipart: { max-file-size: 10MB, max-request-size: 10MB } }
  modulith: { events: { jdbc: { schema-initialization: { enabled: false } } } }   # table platform.event_publication comes from schema/platform/V2
  batch: { jdbc: { initialize-schema: never, table-prefix: platform.batch_ }, job: { enabled: false } }
  jackson: { default-property-inclusion: non_null }
server:
  tomcat: { connection-timeout: 20s, max-http-form-post-size: 10MB }
  max-http-request-header-size: 16KB
  shutdown: graceful
management:
  endpoints: { web: { exposure: { include: health,info,prometheus } } }
  endpoint: { health: { probes: { enabled: true } } }
  tracing: { sampling: { probability: 0.1 } }
logging.structured.format.console: ecs
softwater:
  business-zone: Asia/Colombo
  migration:                      # used only by ModuleFlywayRunner (role softwater_owner)
    url: ${DB_URL}
    user: ${DB_OWNER_USER}
    password: ${DB_OWNER_PASSWORD}
  security:
    firebase-project-id: ${FIREBASE_PROJECT_ID}
    jwk-set-uri: https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com
    allowed-origins: ${ALLOWED_ORIGINS}                  # comma separated; no wildcard in prod
    public-paths: [/v1/auth/login, /v1/auth/login/agent, /actuator/health/**]
    principal-cache-ttl: 60s
  identity:
    allow-shared-idp-email: false                        # A-IDN-11
  outbox: { poll-interval: 500ms, batch-size: 100, max-attempts: 10, mode: poller }   # mode cdc disables the poller (Phase 8)
  idempotency: { ttl: 24h }
  http: { default-page-size: 20, max-page-size: 200 }
  storage: { signed-url-ttl: PT15M }                     # D-035, A-OPS-01
```
Not configured in v2.0 (D-028): Redis connection, application-level rate limiting (a gateway/ingress concern, A-OPS-03). Secrets (DB passwords, Firebase service account JSON path
`GOOGLE_APPLICATION_CREDENTIALS`, the AES key `SOFTWATER_SECRET_KEY`, SendGrid) come only from environment; ship `.env.example` with keys and empty values. `.gitignore` must contain `.env*` except `.env.example`.

### 4.3 Tenancy (`platform.internal.tenant`) - normative semantics: `06-contracts.md` s8 (D-019); the `DelegatingDataSource` wrapper is PROVISIONAL until T0-SPIKE-D (S0-7)
1. `TenantContextImpl` keeps a thread-local **stack** of scopes `(UUID orgId | null, platform)`; `runAs(org, work)` pushes, executes and pops in `finally`; `currentOrg/requireOrg/isPlatformScope/zoneId`
   read the top of the stack (`zoneId()` returns `BusinessClock.zone()`, D-033). The context is propagated to `@Async`/executor threads with Micrometer context propagation.
   Virtual threads are not used for DB work in v2.0.
2. **Transaction-aware switching.** If a transaction is active when a scope is pushed or popped, the platform issues
   `select set_config('app.org_id', ?, true), set_config('app.scope', ?, true)` on that transaction's connection (values of the new top of stack; empty string when none). The platform transaction
   manager wrapper registers, for every new transaction, a first statement with the current top-of-stack values; so a Spring Batch chunk wrapped by `TenantStepListener` and `@Transactional`
   methods called inside `runAs` both see the right tenant. `TenantAwareDataSource` (a `DelegatingDataSource` around Hikari, `@Primary`) sets **session-level** values
   (`set_config(..., false)`) at every checkout for statements outside transactions; transaction-local values override them inside a transaction. Flyway uses its own plain datasource from `softwater.migration.*`.
3. `TenantAccessFilter extends OncePerRequestFilter` (created in PI-10, after `OrgResolverImpl`), ordered after the Spring Security bearer-token filter:
   - Matches `/v1/orgs/{orgId}/**` (not `/v1/orgs`, `/v1/orgs/one`, `/v1/orgs/current`).
   - `orgId` of `"undefined"`, `"null"` or blank -> 400 `INVALID_ORG` (v1 `OrgIDGuard`).
   - Resolve the code with `OrgResolver.resolveCode` under `runAsPlatform`; unknown -> 404 `NOT_FOUND` (entity `org`).
   - Authorization: role `ADMIN` or `OBSERVER` -> passes (OBSERVER relies on its permission set: READ permissions + `OPERATOR_LEDGER_ENTRY_FULL`, A-IDN-02); other roles -> `principal.orgId` must equal the resolved org, else **403 `FORBIDDEN_ORG`** (D-018).
   - Sets the tenant for the request (the resolved org); clears it in `finally`. For non-org-scoped authenticated requests (`/v1/orgs/one`, `/v1/auth/user/me`) the tenant is the principal's org when `principal.orgId != null`.
   - **Foreign resource id inside the caller's own org -> 404 `NOT_FOUND`** (never 403): RLS makes the row invisible and repositories raise `NotFoundException` (test I-TEN-006, I-TEN-007).
4. Batch/async work uses `TenantContext.runAs(org, ...)` per chunk; Spring Batch jobs carry `orgId` as a job parameter and `TenantStepListener` wraps each chunk. It is the bean `tenantStepListener` (a Spring Batch chunk listener); module job configurations attach it by bean name without importing `platform.internal` (D-098).
5. `runAsPlatform` is the only way to read across tenants (DEV-B01). Call sites are the ArchUnit allow-list of `06-contracts.md` s8a (4.14 rule 9): `identity.internal.application.{PrincipalLoaderImpl, OrgResolverImpl, OrgService, AuthService}`,
   `platform.internal.outbox.OutboxPoller`, `platform.internal.idempotency.IdempotencyCleaner`, `platform.internal.flyway.ModuleFlywayRunner`, `inventory.internal.stock.StockReconciliationJob`, `notifications.internal.delivery.{DeliveryDispatcher, DeliveryRetentionJob}`, `ledger.internal.ops.BalanceDriftJob` (D-098), and the migration tool (outside `app`). Platform scope is used only to enumerate or claim rows of the caller's own module. The earlier additions (`OrgQueryImpl`, `OutboxRetentionJob`, `IdempotencyStore`) are NOT on the list: they run in the caller's tenant or inside the cleaner/poller.
6. Known limitation (document in README): a SQL injection could `set_config('app.scope','ALL')`; mitigated by parameterised queries only (ArchUnit forbids string concatenation into `createNativeQuery`/`JdbcTemplate` outside `platform.internal`).
7. Required tests (06 s8 item 6): I-RLS-RUNAS-1 (runAs inside an open transaction switches tenant), -2 (nested runAs restores), -3 (batch chunk per tenant), -4 (runAsPlatform allow-list), -5 (no context => zero rows, no error).

### 4.4 Security and HTTP (`platform.internal.security`, `platform.internal.web`) - PROVISIONAL (Spring Security 7; T0-SPIKE-A, S0-11)
- `SecurityFilterChain`: stateless, CSRF disabled, OAuth2 resource server with a JWK-set decoder for `jwk-set-uri`; validator = issuer `https://securetoken.google.com/{projectId}` + audience `{projectId}` + not expired.
  `anyRequest().authenticated()`; permit only `softwater.security.public-paths` (which must match the endpoints annotated `@PublicEndpoint`). Swagger UI and `/v3/api-docs` are public only in profile `local`.
- `FirebaseJwtAuthenticationConverter`: reads `sub` (IdP subject), `email`, custom claim `orgId` (string, may be absent/empty) -> `PrincipalLoader.load(sub, orgCodeClaim)`; user not found/deleted -> 401 `UNAUTHENTICATED`.
  The authentication holds the `UserPrincipal`; authorities = `ROLE_<role>` + `PERM_<permission>`.
- `PrincipalLoaderImpl` (identity), under `runAsPlatform`: `identity.app_user` joined to `identity.org` by `firebase_uid` and (if the claim is non-empty) org code, `deleted_at is null`; permissions per v1 (F5):
  - `ADMIN` -> all 65; `OBSERVER` -> every permission with `isRead()` (28) + `OPERATOR_LEDGER_ENTRY_FULL` (total 29); others -> the `role_permission` rows of `role_id` (empty set if none).
  - Cached in Caffeine (`softwater.security.principal-cache-ttl`), key `(sub, orgCode)`, evicted by listeners on `UserUpdated` and `RoleChanged`.
- `@RequiresPermission(any={A,B})` -> allowed if `principal.hasAny(A,B)` (ADMIN always). `@RequiresRole(...)` -> `principal.role in list` (ADMIN is **not** implicitly allowed for role checks, v1 `RoleGuard`).
  `@Authenticated` -> any authenticated principal; `@PublicEndpoint` -> no token. Class- or method-level, method wins. Implemented with an `AuthorizationManager` advisor (PROVISIONAL, S0-11).
  **Default deny**: a handler with none of the four markers is rejected by ArchUnit rule 11 at build time and answered 403 at runtime. Spring's `@PreAuthorize` is not used (D-022, rule 12).
- Failed authorization -> 403 `FORBIDDEN`; missing/invalid token -> 401 `UNAUTHENTICATED`; both rendered as problem+json.
- CORS: `CorsConfigurationSource` from `softwater.security.allowed-origins` (exact origins), methods `GET,POST,PUT,PATCH,DELETE,OPTIONS`, headers `Authorization,Content-Type,Idempotency-Key`, `allowCredentials=false`, max-age 1800 s. Profile `local` adds `http://localhost:*`.
- Default request timeout 30 s; endpoints that may run longer declare `@RequestTimeout(seconds=120)` (platform-internal annotation implemented via a `DeferredResult` wrapper); anything longer is a batch job returning 202.
- Security headers: framework defaults + `Strict-Transport-Security` (prod), `X-Content-Type-Options`.
- Password-reset `origin` validation: must exactly match an entry of `allowed-origins`, else 400 `ORIGIN_NOT_ALLOWED`.

### 4.5 Errors (`platform.internal.web.GlobalExceptionHandler`, RFC 7807)
Response (`Content-Type: application/problem+json`):
```json
{ "type":"https://softwater.app/problems/<CODE>", "title":"<CODE>", "status":400, "detail":"...",
  "code":"EMAIL_ALREADY_EXIST", "known":true, "params":{"email":"a@b.c"},
  "timestamp":"2026-11-20T10:15:30Z", "traceId":"...", "path":null, "stack":null }
```
- `code`, `known`, `params`, `timestamp` are the v1 fields (clients keep working). `path` and `stack` are populated only when the principal has `READ_ERROR_STACK` (v1 behaviour).
- Mapping: `BusinessException` → `code.httpStatus()`; `MethodArgumentNotValidException`/`ConstraintViolationException`/`HttpMessageNotReadableException`/`MissingServletRequestParameterException` → 400 `VALIDATION_ERROR` with `params.fields = [{field, message}]`; `AccessDeniedException` → 403; `AuthenticationException` → 401; `OptimisticLockingFailureException` → 409 `CONCURRENT_MODIFICATION`; `DataIntegrityViolationException` → 409 `CONFLICT` (never leak SQL); `NoResourceFoundException` → 404 `NOT_FOUND`; anything else → 500 `UNEXPECTED_ERROR` (log with trace id, no message leak).
- Never log request bodies; never log `Authorization`.

### 4.6 `ErrorCode` (owner: this spec; generated table: `06-contracts.md` s7)
Source: `contracts/src/main/java/com/softwater/platform/api/error/ErrorCode.java` (78 codes: the 31 v1 values of `libs/common/src/constants/Error-code.enum.ts:7-37`, plus `INVALID_ORG`
from v1 `InvalidOrgException`, plus 46 v2 codes). The table is not repeated here; `06-contracts.md` s7 is generated from the enum and is the reference for every module spec.
Status policy (D-016, D-005 of this spec): v1-named codes keep the v1 HTTP status (400; `NOT_FOUND` 404; `UNEXPECTED_ERROR` 500) so existing clients keep working; v2-new codes use 400
validation, 401, 403, 404, 409 state conflict, 422 business rule, 501. Removed codes (must not appear anywhere): `PERIOD_CLOSED`, `UNBALANCED_ENTRY` (replaced by `LEDGER_PERIOD_CLOSED`,
`LEDGER_UNBALANCED`), `ORG_MISMATCH` (-> `FORBIDDEN_ORG`), `IDEMPOTENCY_KEY_REQUIRED`, `PAGE_SIZE_TOO_LARGE` (-> `VALIDATION_ERROR`). A module spec may use only members of this enum; a new code is a PR to
`ErrorCode.java` + `06-contracts.md` s7 + `ErrorCodeTest`. `ErrorCodeTest` (U-ERR-001) asserts: the 31 v1 names equal the hard-coded v1 list; v1 codes have status 400/404/500 only (`NOT_FOUND` 404,
`UNEXPECTED_ERROR` 500, the rest 400); names are unique; the enum has 78 members and equals the table of `06-contracts.md` s7 (U-ERR-007 `ErrorTableSyncTest`).
`UNEXPECTED_ERROR` is 500 for real faults; module specs say where v1 deliberately returned 400.

### 4.7 Types
- `Money`: contract type (`platform.api.money.Money`, scale 2, HALF_UP, accessor `amount()`). JSON: output is a **string with exactly 2 decimals** (`"12.50"`); input accepts a JSON string or number; a non-numeric string is
  400 `VALIDATION_ERROR` (D-014, assumption A-GLB-01). `MoneyModule` is a Jackson 3 module (`tools.jackson`) and the Hibernate 7 `AttributeConverter<Money,BigDecimal>`: PROVISIONAL until S0-6 (Jackson 3, T0-SPIKE-A) and S0-16 (Hibernate converter, T0-SPIKE-D) confirm the APIs.
  `double`/`float` for money is forbidden everywhere. Meter readings and counts are JSON numbers (integers); inventory quantities are strings with up to 4 decimals (not this module).
- `Ids.newId()`: UUID v7 (contract implementation, no library); test asserts uniqueness, version nibble `7`, non-decreasing order within one JVM. `TaskIds.next()` is in `[0, 1_000_000_000]`.
- `BusinessClock`: bean wrapping `java.time.Clock` (system UTC in prod; `MutableBusinessClock` in testFixtures, owner TF-1). `today()` and `currentPeriod()` use `softwater.business-zone` (Asia/Colombo, D-033).
- Pagination: `PageRequest` is built by an argument resolver from query params `page` (1-based, default 1) and `pageSize` (default 20, max 200). `all=true` is accepted **only** on handlers annotated
  `@AllowUnbounded(max, deviation)`, capped at `max`; `@AllowUnbounded` must name a Deviation id from `00-ARCHITECTURE.md` s9 (ArchUnit rule 13 fails otherwise); without it `all=true` is 400 `VALIDATION_ERROR`.
  Responses use `PageResponse{count,data}`; keyset endpoints use `KeysetPage{data,nextCursor}`.

### 4.8 Outbox and events (`platform.internal.outbox`, `platform.internal.event`)
- `EventPublisherImpl` implements `platform.api.event.EventPublisher`. Both methods run with `Propagation.MANDATORY` (outside a transaction: `IllegalTransactionStateException`).
  - `publish(event)`: (1) inserts an `outbox.event` row in the CURRENT transaction (`id=eventId`, `org_id`, `event_type=eventType()`, `schema_version`, `payload` = Jackson JSON, `trace_id` from the current span; `aggregate_type`/`aggregate_id`
    from `AggregateEvent` when implemented, otherwise `aggregate_type = eventType()` and `aggregate_id = eventId`, as the contract Javadoc states); (2) publishes the event to Spring listeners.
  - `publishLocal(event)`: step (2) only, no outbox row (events with PII or reset links, and the SYNC events marked outbox=no).
  - Delivery classes (D-011): plain `@EventListener` + `@Transactional(MANDATORY)` listeners run inline in the publisher's transaction and their failure rolls the producer back (never `@Async`; ArchUnit `syncEventsMustNotBeAsync`);
    `@ApplicationModuleListener` listeners run after commit, at-least-once, with the Modulith registry `platform.event_publication`; ASYNC handlers are idempotent by `eventId`.
- `OutboxPoller` (`@Scheduled(fixedDelayString="${softwater.outbox.poll-interval}")`, platform scope): `select ... from outbox.event where published_at is null order by created_at limit :batch for update skip locked`; for each row build an
  `EventEnvelope` and call `ExternalEventSink.send`; v2.0 sink = `LoggingExternalEventSink` (+ counter), rows get `published_at=now()`. On failure increment `attempts`, store `last_error`; after `max-attempts` stop retrying
  and count `softwater.outbox.dead`. When `softwater.outbox.mode=cdc` (Phase 8, Debezium) the poller is disabled; publishers never change.
- Metrics: `softwater.outbox.pending` (gauge), `softwater.outbox.lag.seconds` (age of oldest unpublished), `softwater.outbox.published` and `softwater.outbox.dead` (counters).
- Retention: `OutboxRetentionJob` deletes rows with `published_at < now() - interval '14 days'` daily, executed by the `OutboxPoller` class in its platform-scope transaction (no separate allow-listed class).

### 4.9 Idempotency (`platform.internal.idempotency`) - the only mechanism for all modules (D-020)
`IdempotencyInterceptor` for handlers annotated `@Idempotent` (every other spec uses exactly this mechanism and the contract attribute `required`; module-specific "key required" codes do not exist):
1. Require header `Idempotency-Key` (1..128 chars, `[A-Za-z0-9_\-:.]`), else 400 `VALIDATION_ERROR` (never a module-specific code). Hash = SHA-256 of `method + path + normalized (canonical JSON) body`.
2. `insert ... on conflict (org_id,key) do nothing`; if inserted -> `IN_PROGRESS`, proceed. `org_id` is the tenant of the request; requests without a tenant (ADMIN-level calls) use the sentinel org
   `00000000-0000-0000-0000-000000000000` and the store runs `runAs(sentinel)` (a normal tenant scope, not platform scope, so `IdempotencyStore` is not on the allow-list).
3. Existing `COMPLETED` with the same hash -> replay stored status/body with header `Idempotent-Replay: true`. Different hash -> 409 `IDEMPOTENCY_KEY_REUSED`. `IN_PROGRESS` -> 409 `REQUEST_IN_PROGRESS` (`Retry-After: 1`).
4. On handler success store the response (status < 500) and mark `COMPLETED`; on exception delete the row (the client may retry).
5. `IdempotencyCleaner` deletes expired rows hourly (platform scope).
Applicability: 00 s5 (D-082): every POST/PUT/PATCH/DELETE handler except the two exception classes of 00 s5: the read-only POSTs of `app/src/test/resources/readonly-posts.txt` and the `@PublicEndpoint` authentication handlers (`POST /v1/auth/login`, `POST /v1/auth/login/agent`; they write an audit row, so they are not read-only POSTs, R3-006). This spec has no read-only POST. PI-07 delivers the two checks
`IdempotencyCoverageTest` (a non-GET handler without the annotation that is neither on the list nor annotated `@PublicEndpoint` fails; a listed or `@PublicEndpoint` handler that is annotated `@Idempotent` fails) and `ReadOnlyPostNoWriteIT` (each listed call runs against a write-spy datasource and must write no row),
and creates `readonly-posts.txt`. Ledger postings additionally carry a deterministic business `idempotencyKey` (02/04/05).

### 4.10 Audit (`platform.internal.audit`)
`AuditLogImpl` implements `platform.api.audit.AuditLog.record(action, entityType, entityId, details)`: inserts into `platform.audit_log` in the caller's transaction with actor (`CurrentPrincipal`) and `traceId`; no `RETURNING`.
Identity records: `ORG_CREATED`, `ORG_UPDATED`, `ORG_NOTICE_UPDATED`, `ORG_SETTING_CHANGED`, `USER_CREATED`, `USER_UPDATED`, `USER_PASSWORD_RESET_REQUESTED`, `ROLE_CREATED`, `ROLE_UPDATED`, `ROLE_DELETED`,
`BILL_PRINT_UPDATED`, `GEOGRAPHY_CREATED/UPDATED/DELETED`, `ACCOUNT_MASTER_CREATED/UPDATED/DELETED`, `AUTH_LOGIN`, `AUTH_LOGIN_FAILED`. `details` never contains secrets or full emails (mask `a***@domain`).

### 4.11 Observability - PROVISIONAL property names (Micrometer, OTLP, structured logs) until T0-SPIKE-E (S0-19) records them in `docs/boot4-spike.md`
- Micrometer common tags `application=softwater`, `env`; HTTP server metrics with percentile histograms (`management.metrics.distribution.percentiles-histogram.http.server.requests=true`).
- Traces via OTLP (`management.otlp.tracing.endpoint=${OTLP_ENDPOINT}`); spans for outbox poll, IdP calls (`idp.firebase.*`), principal load.
- MDC keys `orgId`, `userId`, `traceId` added by a servlet filter; JSON logs (ECS). PII rule: never log email/phone/NIC.
- Custom metrics: `softwater.auth.failures{reason}`, `softwater.principal.cache{result=hit|miss}`, `softwater.tenant.set.seconds`, `softwater.idp.calls{op,outcome}`.
- Health: `/actuator/health/liveness`, `/readiness` (database only; no cache store in the probe); `/actuator/prometheus` protected by network policy (not a public path).

### 4.12 OpenAPI (PROVISIONAL, springdoc 3.x; T0-SPIKE-A, S0-12)
`OpenAPI` bean: title "Softwater API", version `v1`, security scheme `bearerAuth` (JWT), global header documentation `Idempotency-Key` on `@Idempotent` operations, problem+json schema `Problem` on 4xx/5xx.
`GET /v3/api-docs` is dumped by Gradle task `generateOpenApiDocs` to `app/openapi/openapi.json`, committed; CI fails if the regenerated output differs (contract drift check).

### 4.13 CI (`.github/workflows/ci.yml`) - stage one of the target pipeline in `07-testing-and-migration.md` s1.4 (precedence: 07 s1.4 is the target, this file is its first stage, D-039)
Required jobs (branch protection: all required):
| Job | Runs | Fails when |
|---|---|---|
| `contracts-javac` | `contracts/compile.sh` (plain `javac --release 21`, no classpath) | any javac diagnostic; any file under `contracts/` importing a non-JDK type |
| `schema-validate` | `bash tools/validate-schema.sh` (all modules on a real Postgres 16) | the script does not end with `SCHEMA VALIDATION: PASS` |
| `schema-check` | `tools/ci/check-schema.sh` (rules 1-7 of `06-contracts.md` s6.5) before any test job | duplicate/gapped versions, missing RLS call, a file with `create table <S>.` and no later `call platform.grant_app('<S>')` (rule 4, D-077), cross-schema reference, hand-written policy outside `schema/rls-exceptions.txt`, `create role`, `modules.txt` != `ModuleCatalog.ORDER` |
| `unit-and-architecture` | `./gradlew test` | any unit test, `ModularityTests`, `AllowedEdgesTest`, `ArchitectureTests` |
| `integration` | `./gradlew integrationTest` (Docker for Testcontainers) | any integration test |
| `e2e` | `./gradlew e2eTest jacocoTestReport jacocoTestCoverageVerification`, needs the two jobs above | any e2e test, coverage gate of 4.1 |
| `contract-and-migrations` | `generateOpenApiDocs` + `git diff --exit-code app/openapi/openapi.json`; `flywayRepeatabilityCheck` (custom task: migrate an empty DB with `ModuleFlywayRunner` twice, second run = no-op, then validate every module) | OpenAPI drift; migration not repeatable |
| `security` | gitleaks, trivy filesystem scan (HIGH, CRITICAL, unfixed ignored; action versions pinned by tag, not `@master`) | any finding |
Workflow skeleton (PROVISIONAL action versions): `actions/checkout`, `actions/setup-java` (temurin 21, gradle cache), `./gradlew <task> --no-daemon`, `actions/upload-artifact` for `app/build/reports`.
Local and CI databases get their roles only from `docker/postgres/init/01-roles.sql`.

### 4.14 Architecture tests (`app/src/test/java/com/softwater/architecture`)
`ModularityTests`: `ApplicationModules.of(SoftwaterApplication.class)`; `verify()`; the module identifiers equal exactly the seven modules of `00-ARCHITECTURE.md` s3 (relaxed to the existing ones until all stubs exist - day-2 run on empty
module stubs, T0-SPIKE-B S0-4); `writeDocumentation()` produces PlantUML. `AllowedEdgesTest` compares the declared edges with `app/src/test/resources/allowed-edges.csv`.
`ArchitectureTests` (ArchUnit, `@AnalyzeClasses(packages="com.softwater", importOptions=DoNotIncludeTests)`):
1. No class of another module accesses `<m>.internal` (for every module).
2. `@RestController` classes reside in `..internal.web..`.
3. `..internal.web..` classes do not depend on `..persistence..`.
4. `..domain..` classes do not depend on `org.springframework..`, `jakarta.persistence..`, `java.sql..`, `org.hibernate..`.
5. No call to `Instant.now()`, `LocalDate.now()`, `LocalDateTime.now()`, `System.currentTimeMillis()` outside `platform.internal.config` (clock bean) - inject `Clock`/`BusinessClock`.
6. No field injection (`@Autowired` on fields).
7. In `billing|ledger|inventory|customers` no field of type `double`/`float` (identity is exempt: bill print coordinates are `double`).
8. `@Entity` classes declare `@Table(schema="<module>")` equal to their module package name.
9. Only the allow-listed classes of 06-contracts s8a (4.3 item 5) call `TenantContext.runAsPlatform`.
10. `platform.internal..` is not accessed from other modules.
11. Every public handler method of a controller carries exactly one of `@RequiresPermission`, `@RequiresRole`, `@Authenticated`, `@PublicEndpoint` (`@PublicEndpoint` only on `AuthController.login*`).
12. No use of `@PreAuthorize` / `@PostAuthorize` / `@Secured` anywhere.
13. Every `@AllowUnbounded` names a `deviation()` that appears in `00-ARCHITECTURE.md` s9 (the test reads that file).
14. Every handler mapped to POST/PUT/PATCH/DELETE carries `@Idempotent(required = true)`, except the `@PublicEndpoint` authentication handlers `AuthController.login*` and the read-only POSTs listed in `app/src/test/resources/readonly-posts.txt` (the two exception classes of 00 s5, D-082; the complete check is `IdempotencyCoverageTest`, PI-07).
15. `syncEventsMustNotBeAsync`: no `@Async` on a method annotated `@EventListener`.
`DatabaseRlsTest` (integration) asserts that every table of the module schemas with an `org_id` column has `relrowsecurity`, `relforcerowsecurity` and at least one policy, except the tables of `schema/rls-exceptions.txt`.

### 4.15 File storage and crypto (PI-18, PI-19)
- `FileStorage` (`platform.api.files`): adapter `FirebaseFileStorage` (same provider as v1, `util/firebase_storage.util.ts`; bucket from env `FIREBASE_STORAGE_BUCKET`). Object key = `{orgId}/{key}` (the adapter prefixes the org uuid; a key containing `..` or a leading `/` is
  400 `VALIDATION_ERROR`). `signedUrl(orgId, key, ttl)` default ttl `softwater.storage.signed-url-ttl` = `PT15M` (D-035, A-OPS-01). `FakeFileStorage` (in-memory, testFixtures, owner TF-1) is used by every other module's tests (C-8).
- `SecretCipher` (`platform.api.crypto`): `AesGcmSecretCipher`, AES-256-GCM, key from env `SOFTWATER_SECRET_KEY` (Base64 of 32 bytes; startup fails if missing or of another length), random 12-byte IV per call, output `Base64(iv || ciphertext || tag)`;
  `decrypt` of a tampered value throws `BusinessException(UNEXPECTED_ERROR)` without leaking content. Key rotation is out of scope for v2.0 (A-PLT-06). `FakeSecretCipher` (reversible, testFixtures, owner TF-1) for other modules' tests.

---------------------------------------------------------------------------------------------------

## 5. Identity endpoints

Conventions: all under `/v1`, JSON, problem+json errors, `{orgId}` = org code (e.g. `ORG12`). Permission column uses "any of" semantics (`@RequiresPermission(any=...)`; ADMIN always passes; `ROLE ADMIN` = `@RequiresRole(ADMIN)`, where ADMIN passes only because it is in the list).
`AUTHN` = `@Authenticated` (any authenticated principal of that org). `public` = `@PublicEndpoint`. Pagination: query `page` (1-based) + `pageSize` (max 200), response `{count,data}` (`PageResponse`). Money in JSON is a string with 2 decimals.
Idempotency: per 00 s5 (D-082), see 4.9 (in this section every POST/PUT/PATCH/DELETE row except `/v1/auth/login*`; header `Idempotency-Key`, missing -> 400 `VALIDATION_ERROR`). Column "Test id": one `IT-API-IDEN-nn` per row (class `IdentityApiIT`, table in 7.2). Every row can also answer 401 `UNAUTHENTICATED`, 403 `FORBIDDEN`, 403 `FORBIDDEN_ORG` (path org of
another tenant), 400 `INVALID_ORG` (blank/`undefined`/`null` path org), 404 `NOT_FOUND` (unknown org code or a resource id of another tenant inside the caller's org), 400 `VALIDATION_ERROR`; these are not repeated per row. Only members of `ErrorCode` appear below.

### 5.1 v1 → v2 path map
| v1 | v2 |
|---|---|
| `POST /auth/login`, `POST /auth/login/agent`, `GET /auth/user/me` | same under `/v1` |
| `POST /orgs`, `PATCH /orgs/:orgId`, `PATCH /orgs/:orgId/notices`, `GET /orgs/one`, `GET /orgs` | same under `/v1` |
| `POST|GET /orgs/:orgId/mustChargeForNewConnections` | `POST|GET /v1/orgs/{orgId}/settings/must-charge-for-new-connections` |
| `POST /orgs/:orgId/enableMigration` | `POST /v1/orgs/{orgId}/settings/enable-migration` |
| `GET /packages` | `GET /v1/packages` |
| `/:orgId/users[...]` | `/v1/orgs/{orgId}/users[...]` |
| `/observers[...]` | `/v1/observers[...]` |
| `/:orgId/user-role[...]` | `/v1/orgs/{orgId}/user-roles[...]` |
| `/:orgId/org-bill-print` (POST/GET) | `PUT|GET /v1/orgs/{orgId}/bill-print` |
| `/:orgId/{post-offices,areas,states,streets,gn-division,billing-zone,valve}` | `/v1/orgs/{orgId}/{post-offices,areas,states,streets,gn-divisions,billing-zones,valves}` |
| `GET /complaint-all` | `GET /v1/complaint-all` |
| `/:orgId/cash-account-service[...]` | `/v1/orgs/{orgId}/cash-accounts[...]` |
| `/:orgId/expense-category[...]` | `/v1/orgs/{orgId}/expense-categories[...]` |
| `/:orgId/income-account[...]` | `/v1/orgs/{orgId}/income-accounts[...]` |

### 5.2 Auth
| Method & path | Permission | Request | Response | Behaviour / errors | Test id |
|---|---|---|---|---|---|
| `POST /v1/auth/login` | public | `{ "idToken": "<firebase id token>" }` (`@NotBlank`) | `200 {customToken, userDetails: UserPrincipalDto}` | Verify ID token via IdP; find user by Firebase uid (platform scope); claims `{admin: role==ADMIN, orgId: user org code or ""}`; `createCustomToken`. Invalid token → 401 `UNAUTHENTICATED`; no user → 401. Audit `AUTH_LOGIN`/`AUTH_LOGIN_FAILED`. | IT-API-IDEN-01 |
| `POST /v1/auth/login/agent` | public | same | same | Same, additionally `role` must be `AGENT`, else 401 `UNAUTHENTICATED` (`params.reason="role"`). | IT-API-IDEN-02 |
| `GET /v1/auth/user/me` | AUTHN | – | `UserPrincipalDto` + enrichment map (`PrincipalEnricher`s; customers adds `agentSubscriptionCode`, `agentCode`, `serviceCharge` for AGENT) | `UserPrincipalDto = {id,email,name,permissions[],role,orgId(code)}` (field names as v1). | IT-API-IDEN-03 |

### 5.3 Organisations and settings
| Method & path | Permission | Request | Response | Behaviour / errors | Test id |
|---|---|---|---|---|---|
| `POST /v1/orgs` (`@Idempotent`) | ROLE ADMIN | `CreateOrgRequest`: required non-blank `name,nameSinhala,smsName,address,addressSinhala,postalCode,telephoneNumber,mobileNumber,authorizedOfficerType,authorizedOfficerName,authorizedOfficerNIC`; optional `packageId,enableMigration,requireMobileNumberInConnectionForm,requireAddress,requireNicCustomerForm,registrationNumberOfDepartmentBR,divisionalSecretariat,accountId` | `201 { "id": "ORG13" }` (code, as v1) | Next code from `identity.org_code_seq` (`'ORG'||nextval`). In ONE transaction (platform scope): insert org, default `bill_print_config` (297×210, font 14), `publish(OrgCreated)` (outbox + SYNC listeners, billing seeds the ledger accounts), audit. Unknown `packageId` → 400 `VALIDATION_ERROR`. | IT-API-IDEN-04 |
| `PATCH /v1/orgs/{orgId}` | ROLE ADMIN | `CreateOrgRequest` (all fields optional; only provided fields change) | `204` | Publishes `OrgUpdated`, evicts settings cache. | IT-API-IDEN-05 |
| `PATCH /v1/orgs/{orgId}/notices` | ROLE ADMIN | `{paymentStatus?, specialNotice?, noteExpiredDate?}` (null clears) | `200 {paymentStatus, specialNotice, noteExpiredDate}` | Enum `INVOICE_ISSUED|UNDER_THE_WARNING|PAYMENT_EXPIRED`; publishes `OrgNoticeChanged`. | IT-API-IDEN-06 |
| `GET /v1/orgs/one?orgId=` | AUTHN | `orgId` query only honoured for ADMIN/OBSERVER; others always get their own org | `200 OrgDto` incl. `package` | v1 `findOne`. | IT-API-IDEN-07 |
| `GET /v1/orgs?keyword=&page=&pageSize=` | AUTHN | – | `PageResponse<OrgDto>` | ADMIN/OBSERVER: all (name/address `ilike %keyword%`); others: only own org (D-PI-02). | IT-API-IDEN-08 |
| `GET /v1/orgs/{orgId}/settings` | AUTHN | – | `OrgSettings` JSON (`mustChargeForNewConnections,enableMigration,requireMobileNumberInConnectionForm,requireNicCustomerForm,requireAddress`) | New in v2 (replaces ad-hoc getters). | IT-API-IDEN-09 |
| `GET /v1/orgs/{orgId}/settings/must-charge-for-new-connections` | AUTHN | – | `200 true|false` | v1 compat. | IT-API-IDEN-10 |
| `POST /v1/orgs/{orgId}/settings/must-charge-for-new-connections?value=true|false` | META_FULL | – | `204` | D-PI-03 strict parse; audit `ORG_SETTING_CHANGED`. | IT-API-IDEN-11 |
| `POST /v1/orgs/{orgId}/settings/enable-migration?value=true|false` | ROLE ADMIN | – | `204` | D-PI-03; audit. | IT-API-IDEN-12 |
| `GET /v1/packages` | AUTHN | – | `200 PackageDto[]` | v1 `findAll`; POST/PATCH/DELETE of v1 were stubs and are NOT ported. | IT-API-IDEN-13 |

### 5.4 Users and observers
`UserRequest`: `name` (`@NotBlank`), `email` (`@Email @NotBlank`), `isReader` (default false), `mobileNumber1..3`, `fixedLineNumber`, `address`, `roleId` (required for `USER`; must belong to the org).
| Method & path | Permission | Response | Behaviour / errors | Test id |
|---|---|---|---|---|
| `POST /v1/orgs/{orgId}/users?origin=` (`@Idempotent`) | USER_FULL | `201 {id}` | Order: (1) validate `origin` ∈ allowed-origins (`ORIGIN_NOT_ALLOWED`); (2) `idp.findOrCreateUser(email,name)` (emailVerified=true), remember `createdNow`; (3) `idp.setClaims(uid, admin=false, orgCode)`; (4) insert `app_user(role=USER)`; (5) `publish(UserCreated)` and `publishLocal(PasswordResetRequested)` (reset link generated by `idp.generatePasswordResetLink(email, origin)`; no outbox row) in the same transaction; audit. If step 4/5 fails and `createdNow`, delete the IdP user (compensation); respond 500 `UNEXPECTED_ERROR`. Duplicate email within the org (case-insensitive, non-deleted) → 400 `EMAIL_ALREADY_EXIST`; with `softwater.identity.allow-shared-idp-email=false` (default, A-IDN-11) an existing IdP user whose `orgId` claim names a different non-empty org gives the same error. Cross-org `roleId` → 400 `VALIDATION_ERROR`. | IT-API-IDEN-14 |
| `PATCH /v1/orgs/{orgId}/users/{id}` | USER_FULL | `204` | Update fields. If email changed and user has `firebase_uid`: `idp.updateEmail`, restore old email on later failure (v1). Update claims + display name. Role stays `USER`. Publishes `UserUpdated` (cache eviction). | IT-API-IDEN-15 |
| `POST /v1/orgs/{orgId}/users/reset-password?userId=&origin=` | CHANGE_OTHER_USER_PASSWORD | `204` | `publishLocal(PasswordResetRequested)`; `origin` default = request `Origin` header; must be allowed. User must belong to the org (else 404). | IT-API-IDEN-16 |
| `GET /v1/orgs/{orgId}/users?page=&pageSize=` | USER_FULL | `PageResponse<UserDto>` | role `USER` AND `role_id is not null` (v1 filter). | IT-API-IDEN-17 |
| `GET /v1/orgs/{orgId}/users/{id}` | USER_READ | `UserDto` (+`roleId`) | 404 if not in org. | IT-API-IDEN-18 |
| `POST /v1/observers` (`@Idempotent`) | ROLE ADMIN | `201 {id}` | Same as user create but `role=OBSERVER`, `org_id=null`, claims `orgId=""`. | IT-API-IDEN-19 |
| `PATCH /v1/observers/{id}` | ROLE ADMIN | `204` | Same as user update with role OBSERVER. | IT-API-IDEN-20 |
| `POST /v1/observers/reset-password?userId=&origin=` | ROLE ADMIN | `204` | – | IT-API-IDEN-21 |
| `GET /v1/observers` , `GET /v1/observers/{id}` | ROLE ADMIN | list / item | role OBSERVER. | IT-API-IDEN-22 |
Agents, employees, customers and suppliers create their login via `UserApi.create` (role AGENT or USER) from the customers module.

### 5.5 Roles
`RoleRequest {name: @NotBlank, permissions: @NotNull Set<Permission>}`; `RoleDto {id,name,permissions[],orgId}` (orgId = code).
| Method & path | Permission | Behaviour / errors | Test id |
|---|---|---|---|
| `POST /v1/orgs/{orgId}/user-roles` | ROLE_FULL | `201 {id}`; unknown permission string → 400 `VALIDATION_ERROR`; publishes `RoleChanged`; audit. | IT-API-IDEN-23 |
| `GET /v1/orgs/{orgId}/user-roles` | ROLE_FULL, ROLE_READ | `RoleDto[]` (org roles; `@AllowUnbounded(max=500, deviation="DEV-A05")`; more than 500 → 400 `VALIDATION_ERROR`). | IT-API-IDEN-24 |
| `GET /v1/orgs/{orgId}/user-roles/{id}` | ROLE_FULL, ROLE_READ | `RoleDto`; 404 if not in org. | IT-API-IDEN-25 |
| `PATCH /v1/orgs/{orgId}/user-roles/{id}` | ROLE_FULL | Replace name/permissions (missing `permissions` = empty set, as v1); `RoleChanged`. | IT-API-IDEN-26 |
| `DELETE /v1/orgs/{orgId}/user-roles/{id}` | ROLE_FULL | `204`; role with users → 409 `ROLE_IN_USE`; hard delete (`role_permission` cascades). | IT-API-IDEN-27 |

### 5.6 Bill print config
| Method & path | Permission | Behaviour / errors | Test id |
|---|---|---|---|
| `GET /v1/orgs/{orgId}/bill-print` | BILL_READ, BILL_FULL, META_READ, META_FULL | Returns `{billPrintParams:[{index,name,x,y,enabled}], width, height, fontSize}` with **all 141 fields** in `bill_print_field.sort_order`; missing rows default `x=0,y=0,enabled=false`; `index` = 1-based sort_order. Creates the default config (297×210, font 14) if none exists. | IT-API-IDEN-28 |
| `PUT /v1/orgs/{orgId}/bill-print` | META_FULL | Body `{billPrintParams:[{name,x,y,enabled}], width, height, fontSize}`; `width/height` rounded to int (v1 `Math.round`); unknown `name` → 400 `VALIDATION_ERROR`; upsert provided params only (others unchanged); `x/y` default 0, `enabled` default false when null (v1); audit `BILL_PRINT_UPDATED`. `204`. | IT-API-IDEN-29 |

### 5.7 Geography (7 resources)
Common: each of the seven resources has `POST /{resource}`, `GET /{resource}` (list), `GET /{resource}/{id}`, `PATCH /{resource}/{id}` and `DELETE /{resource}/{id}` under `/v1/orgs/{orgId}` (v1 `org-meta-service/src/{post-office,area,state,street,gn-division,billing-zone,valve}/*.controller.ts`); list endpoints are unpaged reference data with `@AllowUnbounded(max=5000, deviation="DEV-A03")` (more than 5000 rows → 400 `VALIDATION_ERROR`); `GET` = AUTHN (D-PI-07); `POST/PATCH/DELETE` = META_FULL; `POST` returns `201 {id}`; `DELETE` is soft; `{id}` not in org → 404.
| Resource path | Create/Update body (all `@NotBlank`) | List query | List item shape | Delete rule | Test id |
|---|---|---|---|---|---|
| `/post-offices` | `{name, code}` | – | `{id,name,code}` | `HAS_CHILDREN` if areas exist | IT-API-IDEN-30 |
| `/areas` | `{name, postOfficeId}` | `superId` = postOfficeId | `{id,name,postOffice?:{id,name,code}}` (`postOffice` embedded only when `superId` absent) | `HAS_CHILDREN` if states exist | IT-API-IDEN-31 |
| `/states` (villages) | `{name, areaId}` | `superId` = areaId | `{id,name,area?:{...}}` | `HAS_CHILDREN` if streets exist | IT-API-IDEN-32 |
| `/streets` | `{name, stateId}` | `superId` = stateId | `{id,name,state?:{...}}` | – | IT-API-IDEN-33 |
| `/gn-divisions` | `{name, divisionNumber, description}` | – | all fields | – | IT-API-IDEN-34 |
| `/billing-zones` | `{name, description}` | – | all fields | – | IT-API-IDEN-35 |
| `/valves` | `{name, description}` | – | all fields | – | IT-API-IDEN-36 |
Parent id must exist in the same org (else 400 `VALIDATION_ERROR`). Before delete, every registered `GeographyReferenceGuard` is asked; referenced → 409 `CONFLICT` (`params.references=true`). `PATCH` on area/state replaces only `name` and the parent (v1 behaviour); other resources replace all fields. Billing zone `with-open-bill-count` lives in billing.

### 5.8 Complaint reference data
`GET /v1/complaint-all` (AUTHN) → `{complaintWorkOrderAction:[{id,name}], complaintSolution:[{id,name}], complaintCategory:[{id,name}]}`. Read-only. Category ids are integers as in v1 (D-069); solution and work-order ids are uuids. Test id: IT-API-IDEN-48.

### 5.9 Account masters (cash/bank accounts, expense categories, income accounts) - D-004 row 16, D-005, D-048
v1 sources: `org-service/src/current-asset-account-service/*` (`:orgId/cash-account-service`), `expense-category/*` (`:orgId/expense-category`), `income-account/*` (`:orgId/income-account`), `org-service-id-store/*`,
entities in `org-service/src/common/schema`. v1 controllers declare **no permissions** (`current-asset-account.controller.ts:21`, `expense-category.controller.ts:16`, `income-account.controller.ts:11`), so per D-040 / A-PRM-01 the default is:
cash accounts `CASH_ACCOUNT_FULL`/`CASH_ACCOUNT_READ`; expense categories and income accounts `EXPENSE_FULL`/`EXPENSE_READ`. Tables: `identity.cash_account`, `expense_category`, `income_account`, `account_code_store` (`schema/identity/V4`).
Identity owns the masters and publishes the events; it posts nothing and calls no ledger code. The collection `GET /v1/orgs/{orgId}/cash-accounts` (both variants, with and without `withBalance`) is served by billing (04 s8A, D-051); identity serves `POST`, `GET /{id}`, `PATCH /{id}` and (for the other two masters) `DELETE /{id}`. `CashAccountQuery.list(orgId)` (contract, at most 1,000 rows, DEV-A11, ordered by account code) gives other modules the list.

Request bodies (all money as string with 2 decimals):
- `CashAccountRequest`: `name` (`@NotBlank`, <=100), `accountNumber` (`@NotBlank`, <=50), `branchName` (<=100), `branchCode` (<=100), `branchContactNumber` (<=20), `accountType` (`@NotNull`, `CashAccountType` = PRIMARY|CASHIER|SAVING|CURRENT|FIXED),
  `cash` (default true), `cheque`, `eTransfer`, `card` (default false), `openingBalance` (optional, >= 0), `description` (<=200).
- `ExpenseCategoryRequest`: create `type` (`@NotNull`, `ExpenseCategoryType`), `name` (`@NotBlank`), `description` (default `""`); update: `name` (`@NotBlank`), `description` (v1 `UpdateExpenseCategoryDto`).
- `IncomeAccountRequest`: create `type` (`@NotNull`, `IncomeCategoryType` = OPERATION|NON_OPERATION), `name` (`@NotBlank`), `description`; update: `name`, `description` (A-IDN-07).

| Method & path | Permission | Response | Behaviour / errors | Test id |
|---|---|---|---|---|
| `POST /v1/orgs/{orgId}/cash-accounts` (`@Idempotent`) | CASH_ACCOUNT_FULL | `201 {id, accountCode}` | One transaction: (1) code = `identity.next_account_code(org, store)` with store `CASH_ACCOUNT` (101) for PRIMARY/CASHIER and `BANK_ACCOUNT` (102) for SAVING/CURRENT/FIXED (v1 `getIdTypeForCurrentAssets`); (2) insert row; (3) if `openingBalance` is non-null and non-zero (v1 `if (openingBalance)`): `openingReferenceId` = `next_account_code(org,'CURRENT_ASSET_ACCOUNT_INITIAL_BALANCE')` (`IN_BAL-001`, v1 `:75-79`); (4) `publishLocal(AccountDefined{kind=CASH_ACCOUNT, ledgerAccountType=1, subtype=CurrentAssetAccountType.of(type).name(), accountName = name + " " + accountNumber (v1 getName), openingBalance (ZERO when none), openingReferenceId (null when none), createdBy})`; (5) audit `ACCOUNT_MASTER_CREATED`. A failing SYNC listener (billing's opening-balance posting) rolls the whole creation back. Negative opening balance -> 400 `VALIDATION_ERROR`. | IT-API-IDEN-37 |
| `GET /v1/orgs/{orgId}/cash-accounts/{id}` | CASH_ACCOUNT_FULL, CASH_ACCOUNT_READ | `CashAccountDto` | 404 `NOT_FOUND` if not in the org. | IT-API-IDEN-38 |
| `PATCH /v1/orgs/{orgId}/cash-accounts/{id}` (`@Idempotent`) | CASH_ACCOUNT_FULL | `204` | Partial update; `accountType` is ignored (v1 `delete dto.accountType`) and `accountCode` never changes; `openingBalance` is stored but never posted (v1 parity, A-IDN-06); if `name` or `accountNumber` changes: `publishLocal(AccountRenamed{newName = name + " " + accountNumber})`. There is no DELETE (v1 `remove()` is a stub). | IT-API-IDEN-39 |
| `POST /v1/orgs/{orgId}/expense-categories` (`@Idempotent`) | EXPENSE_FULL | `201 {id, accountCode}` | Code from store `PRODUCTION_ID|ADMINISTRATION_ID|MARKETING_ID|FINANCE_ID|MAINTENANCE_ID|OTHER_ID_ID` (prefix 501..506) per `type`; `publishLocal(AccountDefined{kind=EXPENSE_CATEGORY, ledgerAccountType=5, subtype=type, accountName=name, openingBalance=ZERO})`. | IT-API-IDEN-40 |
| `GET /v1/orgs/{orgId}/expense-categories`, `GET .../{id}` | EXPENSE_FULL, EXPENSE_READ | list / item | list `@AllowUnbounded(max=1000, deviation="DEV-A11")`. | IT-API-IDEN-41 |
| `PATCH /v1/orgs/{orgId}/expense-categories/{id}` (`@Idempotent`) | EXPENSE_FULL | `204` | Updates `name`, `description`; `publishLocal(AccountRenamed)` if the name changed. | IT-API-IDEN-42 |
| `DELETE /v1/orgs/{orgId}/expense-categories/{id}` (`@Idempotent`) | EXPENSE_FULL | `204` | Soft delete (v1 `softDelete`) with the org check v1 lacked; `publishLocal(AccountDeactivated)`. | IT-API-IDEN-43 |
| `POST /v1/orgs/{orgId}/income-accounts` (`@Idempotent`) | EXPENSE_FULL | `201 {id, accountCode}` | Code from `INCOME_OPERATION_ID` (430) / `INCOME_NON_OPERATION_ID` (450); `created_by` = caller; `publishLocal(AccountDefined{kind=INCOME_ACCOUNT, ledgerAccountType=4, subtype=type, accountName=name})`. | IT-API-IDEN-44 |
| `GET /v1/orgs/{orgId}/income-accounts`, `GET .../{id}` | EXPENSE_FULL, EXPENSE_READ | list / item | as expense categories. | IT-API-IDEN-45 |
| `PATCH /v1/orgs/{orgId}/income-accounts/{id}` (`@Idempotent`) | EXPENSE_FULL | `204` | Updates `name`, `description`; a different `type` -> 400 `VALIDATION_ERROR` (the code prefix is bound to the type, A-IDN-07); `AccountRenamed` if the name changed. | IT-API-IDEN-46 |
| `DELETE /v1/orgs/{orgId}/income-accounts/{id}` (`@Idempotent`) | EXPENSE_FULL | `204` | Soft delete; `AccountDeactivated`. | IT-API-IDEN-47 |
Code uniqueness: `(org_id, account_code)` is unique in v2; v1 had no constraint (A-IDN-09). Concurrency: two simultaneous creates of the same kind get distinct codes (atomic counter), unlike v1's read-then-increment.

---------------------------------------------------------------------------------------------------

## 6. Task cards (execute in dependency order; section 11 has the Jira summary table)

Conventions for every task: package root `com.softwater`; each task is one PR and ends with `./gradlew check` green plus the checks named in its acceptance list; no TODO/FIXME without a Jira key; contract types are used, never copied (C-1).
Path shorthand: `MAIN` = `app/src/main/java/com/softwater`, `RES` = `app/src/main/resources`, `TEST` = `app/src/test/java/com/softwater`, `IT` = `app/src/integrationTest/java/com/softwater`, `E2E` = `app/src/e2eTest/java/com/softwater`,
`FIX` = `app/src/testFixtures/java/com/softwater`, `SQL` = `schema` (repository root). Rule P (`06-contracts.md` s10): a task starts only when its prerequisites are merged or replaced by the owner's `Fake<Interface>`. "Spec" lines link to sections of this file.
Estimates are ideal engineering days for one agent session plus review.

### T0-SPIKE-A - Build, Boot 4, Jackson 3, Security 7, OpenAPI, test stack (1.5 d)
- Prerequisites: none (`bash contracts/compile.sh` exits 0). Gates PI-01, TF-1, the other four spikes and every task whose csv prerequisites list it.
- Rules common to T0-SPIKE-A..E (D-080, `06-contracts.md` s9): append only the rows of this spike's criteria to `docs/boot4-spike.md` (versions pinned with date, result `PASS` or `WAIVED D-nnn`, evidence command, required spec changes); pin the versions used in
  `gradle/libs.versions.toml` with the pin date; a failing criterion is NOT fixed inside the spike: its doc row names the replacement and the spec sections to change, and the row becomes `WAIVED` only through a new decision id present in `00-DECISIONS.md`.
  Mechanical gate: `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=<letter>` exits 0 (the test reads `docs/boot4-spike.md`: every row of the spike's criteria is `PASS` or `WAIVED D-nnn` with the id present in `00-DECISIONS.md`, and every named test class exists and is green).
- Create: Gradle skeleton (`settings.gradle.kts` with `:contracts` and `:app`, `app/build.gradle.kts`, `gradle/libs.versions.toml`), 7 module stubs `MAIN/<m>/package-info.java`, `TEST/spike/Boot4SpikeReportTest.java`, `SchemaRulesSpikeTest` (rules 1-6 of 06 s6.5), `JacksonMoneySpikeTest`, `SecuritySpikeIT`, `OpenApiSpikeIT`,
  `MockBeanReplacementSpikeTest`, `RestAssuredSpikeIT`, `WireMockSpikeIT`, `JqwikSpikeTest`, `ArchUnitSpikeTest`, WireMock JWKS fixture, `docs/boot4-spike.md`.
- Behaviour: criteria (verbatim from 06 s9):

| # | Criterion |
|---|---|
| S0-1 | `./gradlew build` is green on a skeleton with 7 empty modules, JDK 21, Boot 4.x, Modulith 2.x, Batch 6, Security 7, Hibernate 7, Flyway, Testcontainers 2.x, ArchUnit, jqwik, springdoc 3.x; `gradle/libs.versions.toml` pins every version with the pin date; `docs/boot4-spike.md` lists them. |
| S0-2 | `bash contracts/compile.sh` exits 0 and `app` depends on project `:contracts` (`./gradlew :app:dependencies` lists it); the six rules (1-6) of 06 s6.5 are implemented in `SchemaRulesSpikeTest` and report 0 violations on `schema/` (PI-02 re-uses them in `tools/ci/check-schema.sh`). |
| S0-6 | `JacksonMoneySpikeTest`: the Jackson 3 module serialises `Money` as `"12.50"`, reads `12.5` and `"12.5"`, rejects `"abc"` with HTTP 400 and problem+json `code=VALIDATION_ERROR`; `Instant` and `OffsetDateTime` serialise as ISO-8601 strings. |
| S0-11 | `SecuritySpikeIT`: the resource server accepts a Firebase-style JWT (issuer + audience) against a WireMock JWKS; a method annotated `@RequiresPermission` is enforced through an `AuthorizationManager`; a missing token gives 401 and a missing permission 403, both `application/problem+json`. |
| S0-12 | `OpenApiSpikeIT`: springdoc 3.x serves `/v3/api-docs` containing the path of a probe controller; `MockBeanReplacementSpikeTest` uses the replacement for `@MockBean`/`@SpyBean` named in `docs/boot4-spike.md`. |
| S0-13 | Test-stack compatibility with Boot 4 and Jackson 3, one green class each: `RestAssuredSpikeIT` (POST JSON, assert body), `WireMockSpikeIT` (stub a JWKS and a JSON body), `JqwikSpikeTest` (one property, 1,000 tries), `ArchUnitSpikeTest` (one rule). A library that fails is replaced in the doc by the working alternative and the affected spec sections are listed. |

- Endpoints / events / tables: none (probe controller in tests only).
- Acceptance: (1) `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=A` exits 0; (2) `./gradlew build` exits 0; (3) `bash contracts/compile.sh` exits 0.
- Tests to write: `Boot4SpikeReportTest`, `SchemaRulesSpikeTest`, `JacksonMoneySpikeTest`, `SecuritySpikeIT`, `OpenApiSpikeIT`, `MockBeanReplacementSpikeTest`, `RestAssuredSpikeIT`, `WireMockSpikeIT`, `JqwikSpikeTest`, `ArchUnitSpikeTest`.
- Out of scope: any business endpoint; module code.
- Spec: 4.1, 4.4, 4.7, 4.12; `06-contracts.md` s9.

### T0-SPIKE-B - Modulith and events (1.0 d)
- Prerequisites: T0-SPIKE-A. Gates PI-06 (and TM-02 of 07).
- Rules common to T0-SPIKE-A..E (D-080, `06-contracts.md` s9): append only the rows of this spike's criteria to `docs/boot4-spike.md` (versions pinned with date, result `PASS` or `WAIVED D-nnn`, evidence command, required spec changes); pin the versions used in
  `gradle/libs.versions.toml` with the pin date; a failing criterion is NOT fixed inside the spike: its doc row names the replacement and the spec sections to change, and the row becomes `WAIVED` only through a new decision id present in `00-DECISIONS.md`.
  Mechanical gate: `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=<letter>` exits 0 (the test reads `docs/boot4-spike.md`: every row of the spike's criteria is `PASS` or `WAIVED D-nnn` with the id present in `00-DECISIONS.md`, and every named test class exists and is green).
- Create: `app/src/test/resources/allowed-edges.csv` (copy of 00 s4), `TEST/architecture/{ModularityTests,ModularityNegativeTest,AllowedEdgesTest}.java`, `IT/spike/ModulithEventsSpikeIT.java`, the `@NamedInterface` `package-info.java` files of every `platform.api.*` package and of `<m>.api`, `<m>.api.event` (2.1). PI-01 does not create these files.
- Behaviour: criteria (verbatim from 06 s9):

| # | Criterion |
|---|---|
| S0-4 | `ModularityTests`: `ApplicationModules.of(SoftwaterApplication.class).verify()` passes with the allowed-edges table; `ModularityNegativeTest` (a class importing `billing.internal` from `customers`) makes `verify()` throw; `@NamedInterface("api")` on several `platform.api.*` packages merges into one interface `platform::api`; an `api` package split between the `contracts` jar and `app` works. |
| S0-5 | `AllowedEdgesTest` reads `app/src/test/resources/allowed-edges.csv` (copy of 00 s4) and equals the actual module graph. |
| S0-8 | `ModulithEventsSpikeIT`: `@ApplicationModuleListener` runs after commit; the JDBC event-publication table is `platform.event_publication` and its columns equal `schema/platform/V2__platform_modulith_events.sql` (diff recorded, mismatches listed as required changes to V2); a plain `@EventListener` + `@Transactional(MANDATORY)` runs in the publisher's transaction and its exception rolls the publisher back. |

- Endpoints / events / tables: `platform.event_publication` (read only, diff against V2).
- Acceptance: (1) `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=B` exits 0; (2) `./gradlew test --tests '*ModularityTests' --tests '*AllowedEdgesTest' --tests '*ModularityNegativeTest'` exits 0 (`ModularityNegativeTest` asserts that `verify()` throws).
- Tests to write: `ModularityTests`, `ModularityNegativeTest`, `AllowedEdgesTest`, `ModulithEventsSpikeIT`.
- Out of scope: module code. Spec: 2.1, 4.8, 4.14; 05 I1; `06-contracts.md` s9.

### T0-SPIKE-C - Batch 6, retry, Testcontainers 2 (1.5 d)
- Prerequisites: T0-SPIKE-A. Gates (in other specs) LG-6, LG-8, BILL-08..BILL-10, TM-01.
- Rules common to T0-SPIKE-A..E (D-080, `06-contracts.md` s9): append only the rows of this spike's criteria to `docs/boot4-spike.md` (versions pinned with date, result `PASS` or `WAIVED D-nnn`, evidence command, required spec changes); pin the versions used in
  `gradle/libs.versions.toml` with the pin date; a failing criterion is NOT fixed inside the spike: its doc row names the replacement and the spec sections to change, and the row becomes `WAIVED` only through a new decision id present in `00-DECISIONS.md`.
  Mechanical gate: `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=<letter>` exits 0 (the test reads `docs/boot4-spike.md`: every row of the spike's criteria is `PASS` or `WAIVED D-nnn` with the id present in `00-DECISIONS.md`, and every named test class exists and is green).
- Create: `IT/spike/{BatchTenantSpikeIT,BatchControlSpikeIT,TestcontainersSpikeIT}.java`, `TEST/spike/RetrySpikeTest.java`. `FIX/testsupport/PostgresTestContainer.java` is created later by PI-01 with the Testcontainers 2 class and package names this spike records in S0-15 (they replace the 1.x snippet of 07 s1.5); the spike does not create or edit it (D-098).
- Behaviour: criteria (verbatim from 06 s9):

| # | Criterion |
|---|---|
| S0-9 | `BatchTenantSpikeIT`: Spring Batch 6 uses table prefix `platform.batch_` and its DDL equals `schema/platform/V3__platform_batch.sql` (diff recorded); a partitioned step (`TaskExecutorPartitionHandler` or its named successor) runs two partitions, each inside `TenantStepListener`, writing rows for two organisations that RLS keeps apart. |
| S0-10 | The retry API is named (Framework 7 core retry or Spring Retry) and `RetrySpikeTest` shows 3 attempts with backoff then success, and a non-retryable exception is not retried; the doc lists the lines of 02 s5.1 and 04 s5.3 to change. |
| S0-14 | `BatchControlSpikeIT`: `JobOperator.stop` on a running chunked job ends it in status STOPPED between chunks (bill-run cancel, BILL-10); restart of a FAILED execution resumes after the last committed chunk; `JobLauncherTestUtils` (or its named successor) launches a job in a test (07 s1.4). |
| S0-15 | `TestcontainersSpikeIT` with Testcontainers 2.x: starts `postgres:16` using the class and package names recorded in the doc (they replace the 1.x-style `new PostgreSQLContainer<>("postgres:16")` of 07 s1.5, which is PROVISIONAL), runs `docker/postgres/init/01-roles.sql`; the `KafkaContainer` class name is recorded (not started). |

- Endpoints / events / tables: `platform.batch_*` (diff against V3).
- Acceptance: (1) `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=C` exits 0; (2) `./gradlew integrationTest --tests '*BatchTenantSpikeIT' --tests '*BatchControlSpikeIT' --tests '*TestcontainersSpikeIT'` exits 0.
- Tests to write: `BatchTenantSpikeIT`, `BatchControlSpikeIT`, `RetrySpikeTest`, `TestcontainersSpikeIT`.
- Out of scope: the bill-run job (BILL-08). Spec: 04 s5.2, s5.3; 02 s5.1; 07 s1.4, s1.5; `06-contracts.md` s9.

### T0-SPIKE-D - Hibernate 7, JDBC, Flyway, ddl validate (1.5 d)
- Prerequisites: T0-SPIKE-A. Gates PI-02, PI-04, PI-09 (and LG-3, LG-5, LG-7, BILL-08).
- Rules common to T0-SPIKE-A..E (D-080, `06-contracts.md` s9): append only the rows of this spike's criteria to `docs/boot4-spike.md` (versions pinned with date, result `PASS` or `WAIVED D-nnn`, evidence command, required spec changes); pin the versions used in
  `gradle/libs.versions.toml` with the pin date; a failing criterion is NOT fixed inside the spike: its doc row names the replacement and the spec sections to change, and the row becomes `WAIVED` only through a new decision id present in `00-DECISIONS.md`.
  Mechanical gate: `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=<letter>` exits 0 (the test reads `docs/boot4-spike.md`: every row of the spike's criteria is `PASS` or `WAIVED D-nnn` with the id present in `00-DECISIONS.md`, and every named test class exists and is green).
- Create: `IT/spike/{FlywaySpikeIT,TenantRunAsSpikeIT,HibernateConverterSpikeIT,JdbcClientSpikeIT,JpaPropertiesSpikeIT}.java`, a prototype of `TenantAwareDataSource` and the transaction wrapper in `MAIN/platform/internal/tenant/` (PI-04 hardens them), sample entities under `IT/spike/`.
- Behaviour: criteria (verbatim from 06 s9):

| # | Criterion |
|---|---|
| S0-3 | `FlywaySpikeIT`: the per-module runner migrates an empty Postgres 16 container in the fixed order; seven `<schema>.flyway_schema_history` tables exist; adding a `V2` file to platform after identity `V1` is applied does not fail validation; two migrations with the same version in one module fail `SchemaRulesSpikeTest`. |
| S0-7 | `TenantRunAsSpikeIT`: `TenantAwareDataSource` + transaction wrapper pass the five cases I-RLS-RUNAS-1..5 on Postgres 16; `enable_tenant_rls` returns zero rows (no exception) with an empty context. |
| S0-16 | `HibernateConverterSpikeIT`: the Hibernate 7 `AttributeConverter<Money,BigDecimal>` round-trips `12.50`; with `spring.jpa.hibernate.ddl-auto=validate` the context starts against the migrated database for one sample entity per column family the specs use (uuid, `numeric(20,2)` via the converter, `timestamptz` as `Instant`, `integer`, `bigint generated always as identity`, and `text[]` or `jsonb` where a table has them). |
| S0-17 | `JdbcClientSpikeIT` (D-081): `JdbcClient` and `NamedParameterJdbcTemplate` run (a) a 1,000-row `batchUpdate` into `ledger.journal_line` inside `TenantContext.runAs` with the update-count array asserted, (b) `select ... for update` ordered by id, (c) a `distinct on` query, all under RLS in the platform transaction manager. |
| S0-18 | `JpaPropertiesSpikeIT`: the effective values `spring.jpa.open-in-view=false`, `hibernate.jdbc.time_zone=UTC` and second-level cache disabled are read back from the `SessionFactory` and `Environment`; the doc records the property names Boot 4 binds. |

- Endpoints / events / tables: platform tables of `schema/platform/V1..V4`; `ledger.journal_line` (S0-17, test data only).
- Acceptance: (1) `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=D` exits 0; (2) `./gradlew integrationTest --tests '*SpikeIT'` exits 0 for the five classes above.
- Tests to write: `FlywaySpikeIT`, `TenantRunAsSpikeIT`, `HibernateConverterSpikeIT`, `JdbcClientSpikeIT`, `JpaPropertiesSpikeIT`.
- Out of scope: platform tables beyond `schema/platform/V1..V4`. Spec: 3.0, 3.3, 4.3, 4.7; 02 s5.1; `06-contracts.md` s8, s9.

### T0-SPIKE-E - Observability, datasource-proxy, build plugins (1.0 d)
- Prerequisites: T0-SPIKE-A. Gates PI-08 (and CUST-16, BILL-27A, TM-01).
- Rules common to T0-SPIKE-A..E (D-080, `06-contracts.md` s9): append only the rows of this spike's criteria to `docs/boot4-spike.md` (versions pinned with date, result `PASS` or `WAIVED D-nnn`, evidence command, required spec changes); pin the versions used in
  `gradle/libs.versions.toml` with the pin date; a failing criterion is NOT fixed inside the spike: its doc row names the replacement and the spec sections to change, and the row becomes `WAIVED` only through a new decision id present in `00-DECISIONS.md`.
  Mechanical gate: `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=<letter>` exits 0 (the test reads `docs/boot4-spike.md`: every row of the spike's criteria is `PASS` or `WAIVED D-nnn` with the id present in `00-DECISIONS.md`, and every named test class exists and is green).
- Create: `IT/spike/{ObservabilitySpikeIT,QueryCountSpikeIT}.java`, `FIX/testsupport/QueryCountAssert.java`, pitest and test-retry wiring in `app/testing-layers.gradle.kts` (07 TM-01 extends it).
- Behaviour: criteria (verbatim from 06 s9):

| # | Criterion |
|---|---|
| S0-19 | `ObservabilitySpikeIT`: with the property names recorded in the doc, (a) `/actuator/prometheus` exposes `jvm_memory_used_bytes` and a custom counter, (b) a console log line is one JSON object containing `traceId` and an MDC `orgId`, (c) an OTLP trace export to a WireMock endpoint is received (endpoint property name recorded). |
| S0-20 | `QueryCountSpikeIT`: datasource-proxy (or the named replacement) around Hikari counts the statements of a repository call and `QueryCountAssert.assertMax(n)` fails when exceeded (03 CUST-16, 04 I08). |
| S0-21 | `./gradlew pitest` runs on a sample class and writes a mutation report with mutation score > 0 using `info.solidsoft.pitest` and the JUnit 5 plugin at the pinned versions; `org.gradle.test-retry` re-runs a deliberately flaky sample test and passes on the second attempt; the pinned plugin versions (07 s1.3 lists 1.15.0, 1.2.1 and 1.5.10 as PROVISIONAL) are recorded. |

- Endpoints / events / tables: none.
- Acceptance: (1) `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=E` exits 0; (2) `./gradlew pitest` exits 0 on the sample class; (3) `./gradlew integrationTest --tests '*ObservabilitySpikeIT' --tests '*QueryCountSpikeIT'` exits 0.
- Tests to write: `ObservabilitySpikeIT`, `QueryCountSpikeIT`, the flaky sample test of S0-21.
- Out of scope: SLOs and dashboards (07). Spec: 4.11; 03 s9.5; 04 I08; 07 s1.3; `06-contracts.md` s9.

### PI-01 - Repository skeleton, build, CI, local infra (2.0 d)
- Prerequisites: T0-SPIKE-B, T0-SPIKE-A.
- Create / complete (the spike-A skeleton already holds `settings.gradle.kts`, `app/build.gradle.kts`, `gradle/libs.versions.toml` and the module stubs; existing files are edited, missing ones created): `gradle.properties`, `app/build.gradle.kts` (4.1: source sets, `copyMigrations`, JaCoCo gates), `MAIN/SoftwaterApplication.java`, `MAIN/{platform,identity,ledger,customers,inventory,billing,notifications}/package-info.java` (`@ApplicationModule(allowedDependencies=...)` generated from `00` s4;
  the `@NamedInterface` package-infos, `ModularityTests` and `AllowedEdgesTest` belong to T0-SPIKE-B), `RES/application.yml` (+ `application-local.yml`, `application-test.yml`), `docker-compose.yml`, `.env.example`, `.gitignore`, `.github/workflows/ci.yml` (jobs `contracts-javac`, `unit-and-architecture`, `integration`, `e2e`, `security` of 4.13; the other two arrive in PI-02 and PI-08), `README.md`,
  `FIX/testsupport/PostgresTestContainer.java` (singleton Postgres 16 container initialised with `docker/postgres/init/01-roles.sql`; exposes runtime user `softwater_app` and owner user; T0-SPIKE-C may rename its Testcontainers 2 classes in place, S0-15), `TEST/build/CiWorkflowTest.java`. The clock fake is TF-1's `MutableBusinessClock`.
- Behaviour: `./gradlew bootRun` starts against compose Postgres; `/actuator/health` is UP; modules exist as empty packages; there is no Redis container or dependency (D-028).
- Endpoints / events / tables: none.
- Acceptance: (1) `./gradlew build` exits 0; (2) `./gradlew integrationTest --tests '*ContextStartsIT'` exits 0 (context starts against the container, `/actuator/health` UP); (3) `./gradlew test --tests '*CiWorkflowTest'` exits 0 (parses `.github/workflows/ci.yml`: jobs `contracts-javac`, `unit-and-architecture`, `integration`, `e2e`, `security` exist and run the commands of 4.13);
  (4) `./gradlew :app:dependencies | grep -ci redis` prints 0; (5) `bash contracts/compile.sh` exits 0.
- Tests to write: `ContextStartsIT` (integration smoke), `CiWorkflowTest`.
- Out of scope: Flyway runner (PI-02), any platform behaviour.
- Spec: 4.1, 4.2, 4.13, 4.14, 2.1.

### TF-1 - Platform and identity contract fakes (3.5 d)
- Prerequisites: PI-01, T0-SPIKE-A. Owner of the 21 platform and identity fakes of `specs/fakes.csv` (D-079, `06-contracts.md` s10); every task of any spec that names one of them lists TF-1 in its prerequisites (rule P2).
- Contract symbols: `EventPublisher`, `TenantContext`, `BusinessClock`, `FileStorage`, `SecretCipher`, `AuditLog`, `PrincipalLoader`, `OrgResolver`, `PrincipalEnricher`, `TaskRetryHandler`, `ExternalEventSink`, `OrgQuery`, `UserApi`, `RoleQuery`, `GeographyQuery`, `BillPrintQuery`, `CashAccountQuery`,
  `ExpenseCategoryQuery`, `IncomeAccountQuery`, `ComplaintMetadataQuery`, `GeographyReferenceGuard` (all exist in `contracts/`; nothing is re-created).
- Create under `app/src/testFixtures/java/com/softwater/platform/testfixtures/`: `FakeEventPublisher` (lists `published()` and `local()` events, optional failure injection for SYNC rollback tests), `FakeTenantContext`, `MutableBusinessClock`, `FakeFileStorage`, `FakeSecretCipher`, `FakeAuditLog`, `FakePrincipalLoader`, `FakeOrgResolver`,
  `FakePrincipalEnricher`, `FakeTaskRetryHandler`, `FakeExternalEventSink`, `TestPrincipals`; under `app/src/testFixtures/java/com/softwater/identity/testfixtures/`: `FakeOrgQuery`, `FakeUserApi`, `FakeRoleQuery`, `FakeGeographyQuery`, `FakeBillPrintQuery`, `FakeCashAccountQuery`, `FakeExpenseCategoryQuery`, `FakeIncomeAccountQuery`,
  `FakeComplaintMetadataQuery`, `FakeGeographyReferenceGuard`; tests `TEST/platform/testfixtures/{FakeConformanceTest,MutableBusinessClockTest,FakeEventPublisherTest,FakeFileStorageTest,FakeSecretCipherTest}.java`, `TEST/identity/testfixtures/FakeUserApiTest.java`.
- Behaviour: each fake implements every method of its contract (in memory; scripted returns; records calls). `MutableBusinessClock` implements `BusinessClock` and adds `set(Instant)`, `advance(Duration)`, `asClock()`; zone `Asia/Colombo` (the only clock fake; `MutableClock` is retired).
  `FakeFileStorage` keeps objects under `{orgId}/{key}` and rejects keys with `..` or a leading `/` (400 `VALIDATION_ERROR`) like 4.15; `FakeSecretCipher` is reversible and never returns the plaintext as ciphertext. `TestPrincipals` builds `UserPrincipal`s for ADMIN, OBSERVER (29 permissions), USER with a permission set, AGENT.
  `FakeConformanceTest` scans the `testFixtures` source set: every `Fake*` class implements all abstract methods of its interface, lives in package `com.softwater.<m>.testfixtures` of the defining module and appears in `specs/fakes.csv`; it fails for a missing or unlisted fake (fakes of TF-2, CUST-2, TF-4 are checked once they exist).
- Endpoints / events / tables: none.
- Acceptance: (1) `./gradlew test --tests '*FakeConformanceTest'` exits 0; (2) `./gradlew test --tests '*MutableBusinessClockTest'` exits 0 (U-CLOCK-001: 2026-12-31T20:00Z is 2027-01-01 in Asia/Colombo); (3) `./gradlew test --tests '*FakeEventPublisherTest' --tests '*FakeUserApiTest'` exits 0;
  (4) `./gradlew test --tests '*FakeFileStorageTest' --tests '*FakeSecretCipherTest'` exits 0 (the cases of I-FILE-001..003 and U-CIPHER-001..003 run against the fakes, same ids as `@Tag`).
- Tests to write: `FakeConformanceTest`, `MutableBusinessClockTest` (U-CLOCK-001), `FakeEventPublisherTest`, `FakeUserApiTest`, `FakeFileStorageTest`, `FakeSecretCipherTest`.
- Out of scope: ledger, customers, inventory fakes (TF-2, CUST-2, TF-4); module-internal port fakes (`FakeIdentityProvider` is PI-12's; it also lives in `testFixtures` but is not in `specs/fakes.csv`, 06 s10).
- Spec: 2.2, 2.3, 4.7, 4.15; `06-contracts.md` s10.

### PI-02 - Platform migrations, per-module Flyway runner, roles, schema-check (2.0 d)
- Prerequisites: T0-SPIKE-C, PI-01, T0-SPIKE-D. Contract symbols: none (SQL helpers of `06-contracts.md` s6.3, which registers `restrict_app`, `app_restriction` and the extended `grant_app`, D-059). Ownership (D-060): this task owns `ModuleFlywayRunner`, `ModuleCatalog`, `tools/ci/check-schema.sh` (rules 1-7 of `06-contracts.md` s6.5 with rule 4 as reworded by D-077: a file with `create table <S>.` calls `platform.grant_app('<S>')` after its last `create table <S>.`; schemas `migration`, `ops` exempt; re-uses the rule code of `SchemaRulesSpikeTest`) and `docker/postgres/init/01-roles.sql`; `07-testing-and-migration.md` only references them. Adds the CI job `schema-validate` that runs `tools/validate-schema.sh` (the lead's script: applies all `schema/**` on Postgres 16 and prints `SCHEMA VALIDATION: PASS`).
- Create / modify: the SQL already exists and is the source of truth: `SQL/platform/V1__platform_baseline.sql`, `V2__platform_modulith_events.sql`, `V3__platform_batch.sql`, `V4__platform_tooling_schemas.sql`, `SQL/modules.txt`, `SQL/rls-exceptions.txt`, `docker/postgres/init/01-roles.sql`
  (if the spike changed `V2`/`V3`, edit them HERE before the first merge; versions are immutable afterwards). Create: `MAIN/platform/internal/flyway/ModuleCatalog.java` (`ORDER` = lines of `schema/modules.txt`), `ModuleFlywayRunner.java` (one Flyway instance per module: schema, `flyway_schema_history` in that schema, location `db/migration/<module>`, rules of 3.0, connection `softwater.migration.*`, runs at startup before the datasource is used),
  `tools/ci/check-schema.sh` (rules 1-7 of `06-contracts.md` s6.5; rule 8 runs in the integration job), `schema/README.md`, `IT/platform/DatabaseBaselineIT.java`, `TEST/platform/ModuleCatalogTest.java`, `tools/ci/test/` bash fixtures for the negative cases; add jobs `schema-check` and `contract-and-migrations` (migration part, `flywayRepeatabilityCheck` Gradle task) to `ci.yml`.
- Behaviour: see 3.0 and 3.1. `ModuleFlywayRunner` skips modules whose directory is empty; fails fast with the module name; never runs `clean`.
- Endpoints / events / tables: platform objects of 3.1.
- Acceptance: (1) `./gradlew integrationTest --tests '*DatabaseBaselineIT'` exits 0; (2) `bash tools/ci/check-schema.sh` exits 0 on the repository and exits 1 on each fixture of `tools/ci/test/` (I-SCH-001..005); (3) `bash tools/validate-schema.sh` prints `SCHEMA VALIDATION: PASS`;
  (4) `./gradlew test --tests '*ModuleCatalogTest' --tests '*CiWorkflowTest'` exits 0 (`ModuleCatalog.ORDER` equals `schema/modules.txt`; jobs `schema-check`, `schema-validate`, `contract-and-migrations` exist in `ci.yml`). Marking jobs required in branch protection is an ops setting (A-OPS-05), not an acceptance item.
- Tests to write: I-DB-001, I-DB-004, I-DB-005, I-DB-006, I-DB-007 (runner migrates modules in order, seven history tables), I-DB-008 (a new platform `V5` added after identity `V1` is applied validates), I-DB-009 (`grant_app` called twice keeps `audit_log` append-only and `permission` read-only), I-DB-010 (`softwater_app` has no privilege on schema `migration` and none on any `flyway_schema_history`), I-SCH-001..005 (check-schema negative cases: duplicate version, gap, missing `enable_tenant_rls`, cross-schema reference, `create table` without a later `grant_app`), `ModuleCatalogTest`.
- Out of scope: other modules' SQL; repeatable migrations; seed of tenants.
- Spec: 3.0, 3.1, 4.13; `06-contracts.md` s6.

### PI-03 - Shared kernel types, clock, paging, error model (2.0 d)
- Prerequisites: T0-SPIKE-D, PI-01. Contract symbols: `ErrorCode`, `BusinessException`, `NotFoundException`, `Money`, `Ids`, `TaskIds`, `PageRequest`, `PageResponse`, `KeysetPage`, `AllowUnbounded`, `BusinessClock`, `FinancialPeriods`, `OperationPeriod`, `Role`, `Permission`, `UserPrincipal`, `CurrentPrincipal` (all exist in `contracts/`; nothing is re-created).
- Create: `MAIN/platform/internal/web/{GlobalExceptionHandler,ProblemFactory,PageRequestArgumentResolver,WebConfig}.java`, `MAIN/platform/internal/config/{ClockConfig,BusinessClockImpl,MoneyModule,MoneyAttributeConverter}.java` (PROVISIONAL per S0-6), `FIX/testsupport/{PrincipalFactory,TestData}.java`.
- Behaviour: 4.5 (mapping of exceptions to problem+json with `code`, `known`, `params`, `timestamp`, `traceId`; `path`/`stack` only for `READ_ERROR_STACK` - wired in PI-05), 4.6, 4.7. `GlobalExceptionHandler` resolves the principal through `CurrentPrincipal.get()` (empty is fine).
- Endpoints / events / tables: none (handler is global).
- Acceptance: (1) `./gradlew test` exits 0 with the unit tests below (incl. `ErrorCodeTest` = 78 members and the table of `06-contracts.md` s7); (2) `./gradlew integrationTest --tests '*PermissionSyncTest'` exits 0 (I-DB-001).
- Tests to write: U-ERR-001, U-ERR-002, U-ERR-005, U-ERR-006, U-ERR-007; U-MONEY-001..003; U-PAGE-001..003; U-ID-001, U-TASKID-001; U-CLOCK-002; U-PERM-001..003; U-PRIN-001; U-PER-001..006 (below); I-DB-001 (PermissionSyncTest).
  U-PER-001..006 (`FinancialPeriods`, from the contract's semantics): (1) today 2027-01-15, op month 0 -> (2027,1); (2) today 2027-01-15, op month 11 -> (2026,12); (3) today 2026-06-10, op month 5 -> (2026,6); (4) today 2026-06-10, op month 2 -> (2026,3);
  (5) today 2026-12-31, op month 11 -> (2026,12); (6) `calendarPeriod(2026-02-28)` -> (2026,2) and `OperationPeriod(2026,13)` throws.
  U-TASKID-001: 10,000 draws of `TaskIds.next()` are within `[0, 1_000_000_000]`.
- Out of scope: security wiring, `TenantAccessFilter`, idempotency.
- Spec: 2.2, 4.5, 4.6, 4.7, 7.1.

### PI-04 - Tenancy and RLS (2.0 d)
- Prerequisites: PI-02, PI-03, T0-SPIKE-D. Contract symbols: `TenantContext`, `OrgResolver`.
- Create (harden the T0-SPIKE-D prototypes of `TenantAwareDataSource` and the transaction wrapper): `MAIN/platform/internal/tenant/{TenantContextImpl,TenantAwareDataSource,TenantTransactionSupport,DataSourceConfig,TenantStepListener}.java`, ArchUnit rule 9 in `TEST/architecture/ArchitectureTests.java`, test-only migration `IT/../resources/db/testmigration/T__tenant_probe.sql` creating `probe.item(org_id uuid not null, v text)` with `call platform.enable_tenant_rls('probe.item')`, `IT/platform/{RlsIT,RunAsIT}.java`.
- Behaviour: 4.3 items 1, 2, 4, 5, 6 (not the filter: `TenantAccessFilter` is created in PI-10 after `OrgResolverImpl`).
- Endpoints / events / tables: none (`probe.item` exists only in tests).
- Acceptance: (1) `./gradlew integrationTest --tests '*RlsIT' --tests '*RunAsIT'` exits 0 (I-RLS-001..006, I-RLS-RUNAS-1..5 on PostgreSQL 16); (2) `./gradlew test --tests '*ArchitectureTests'` exits 0 and the negative fixture for rule 9 fails as asserted;
  (3) P-004 test exits 0: exactly one `set_config` statement per checkout (statements counted by a recording `DataSource` wrapper in the test); the timing figure is informational here and enters acceptance only via `check-perf-baseline.sh identity` (PI-16).
- Tests to write: I-RLS-001..006, I-RLS-RUNAS-1..5, ARCH rule 9, P-004.
- Out of scope: `TenantAccessFilter` (PI-10); identity SQL.
- Spec: 4.3; `06-contracts.md` s8.

### PI-05 - Security: Firebase JWT resource server, authorization, CORS, test tokens (2.0 d)
- Prerequisites: PI-03, PI-04. Contract symbols: `RequiresPermission`, `RequiresRole`, `Authenticated`, `PublicEndpoint`, `UserPrincipal`, `CurrentPrincipal`, `PrincipalLoader`, `Role`, `Permission`.
- Create: `MAIN/platform/internal/security/{SecurityConfig,FirebaseJwtAuthenticationConverter,PermissionAuthorizationManager,CurrentPrincipalImpl,CorsConfig,RequestMdcFilter,ProblemAccessDeniedHandler,ProblemAuthenticationEntryPoint}.java` (PROVISIONAL per S0-11),
  `FIX/testsupport/{TestTokens,StubPrincipalLoader,JwksWireMock}.java` (RSA key pair, WireMock JWKS, `bearer(uid, orgCode, admin)`), controllers for test only under `IT/.../probe/`.
- Behaviour: 4.4. `READ_ERROR_STACK` enrichment of the error body (4.5) is wired here.
- Endpoints / events / tables: none (probe controllers in tests only).
- Acceptance: (1) `./gradlew integrationTest --tests '*SecurityIT'` exits 0 (I-SEC-001..012); (2) `./gradlew test` exits 0 (U-ERR-003/004, `PermissionMatrixPropertyTest`, ArchUnit rules 11 and 12 on production code, and the fixtures with a missing marker / `@PreAuthorize` fail as asserted).
- Tests to write: I-SEC-001..012, U-ERR-003, U-ERR-004, ARCH rules 11, 12, `PermissionMatrixPropertyTest`.
- Out of scope: real principal loading (PI-11), CORS prod origins list (ops).
- Spec: 4.4, 4.5, 7.2.

### PI-06 - Events and outbox (1.5 d)
- Prerequisites: PI-02, PI-04, T0-SPIKE-B. Contract symbols: `EventPublisher`, `DomainEvent`, `AggregateEvent`, `EventEnvelope`, `ExternalEventSink`.
- Create: `MAIN/platform/internal/event/EventPublisherImpl.java`, `MAIN/platform/internal/outbox/{OutboxRepository,OutboxPoller,OutboxRetentionJob,LoggingExternalEventSink,OutboxMetrics}.java`, Modulith registry configuration, `IT/platform/OutboxIT.java`, probe SYNC and ASYNC listeners in `IT` for the delivery-class tests.
- Behaviour: 4.8 (`publish` vs `publishLocal`, MANDATORY transaction, aggregate columns per contract Javadoc, SYNC/ASYNC delivery, poller with `skip locked`, retention, metrics).
- Endpoints / events / tables: `outbox.event`, `platform.event_publication`.
- Acceptance: (1) `./gradlew integrationTest --tests '*OutboxIT'` exits 0 (I-OUT-001..010: incl. SYNC listener exception rolls back the producer I-OUT-008, ASYNC after commit I-OUT-009, `publishLocal` writes no outbox row I-OUT-010); (2) `./gradlew test --tests '*ArchitectureTests'` exits 0 (rule 15 `syncEventsMustNotBeAsync`).
- Tests to write: I-OUT-001..010, ARCH rule 15, P-005.
- Out of scope: Debezium/Kafka adapter (Phase 8); domain events themselves.
- Spec: 4.8, 2.4.

### PI-07 - Idempotency and audit (1.0 d)
- Prerequisites: PI-04, PI-05. Contract symbols: `Idempotent`, `AuditLog`, `AuditEntry`.
- Create: `MAIN/platform/internal/idempotency/{IdempotencyInterceptor,IdempotencyStore,IdempotencyCleaner,RequestHasher}.java`, `MAIN/platform/internal/audit/AuditLogImpl.java`, `IT/platform/{IdempotencyIT,AuditIT,ReadOnlyPostNoWriteIT}.java`, `TEST/architecture/IdempotencyCoverageTest.java`,
  `app/src/test/resources/readonly-posts.txt` (00 s5, D-082; seeded with the read-only POSTs of specs 03, 04, 05: connection search count and data, `with-latest-readings`, `bills/by-billing-zones`, `bills/print`, `bills/print/{billId}`, `agent/report/receipt`, the three `connection-report` POSTs, `bill-report/utility-bill`; the owning module tasks keep their lines current).
- Behaviour: 4.9 (header validation, hash, replay, sentinel org for tenant-less requests, cleanup; applicability per 00 s5, D-082), 4.10.
- Endpoints / events / tables: `platform.idempotency_key`, `platform.audit_log`.
- Acceptance: (1) `./gradlew test integrationTest` exits 0 including `IdempotencyCoverageTest` and `ReadOnlyPostNoWriteIT` (00 s5); (2) `./gradlew integrationTest --tests '*IdempotencyIT' --tests '*AuditIT'` exits 0 (I-IDEM-001..005, I-IDEM-008, I-AUD-001..003); (3) `./gradlew test` exits 0 (U-IDEM-001, ArchUnit rule 14; re-run by PI-10..PI-20 as controllers appear).
- Tests to write: I-IDEM-001..005, I-IDEM-008, U-IDEM-001, I-AUD-001..003, ARCH rule 14, `IdempotencyCoverageTest`, `ReadOnlyPostNoWriteIT`.
- Out of scope: per-module use of the annotation (each module task adds it to its controllers).
- Spec: 4.9, 4.10.

### PI-08 - Observability and OpenAPI (1.0 d)
- Prerequisites: PI-06, PI-07, PI-05, T0-SPIKE-E. Create: `MAIN/platform/internal/observability/{ObservabilityConfig,MetricsBinder}.java`, `MAIN/platform/internal/config/OpenApiConfig.java`, Gradle task `generateOpenApiDocs`, committed `app/openapi/openapi.json`, `IT/platform/ObservabilityIT.java`.
- Behaviour: 4.11, 4.12 (property names as recorded by T0-SPIKE-E). Acceptance: (1) `./gradlew integrationTest --tests '*ObservabilityIT'` exits 0 (I-OBS-001 incl. the JSON-log-line assertion); (2) `./gradlew generateOpenApiDocs && git diff --exit-code app/openapi/openapi.json` exits 0; (3) `./gradlew test --tests '*OpenApiContractTest'` exits 0. Tests: I-OBS-001, `OpenApiContractTest`. Out of scope: dashboards. Spec: 4.11, 4.12.

### PI-09 - Identity persistence and seeds (1.5 d)
- Prerequisites: PI-03, PI-02, T0-SPIKE-D. Contract symbols: `Permission`, `Role`.
- Create: `MAIN/identity/internal/persistence/` JPA entities and Spring Data repositories `OrgEntity, PackageEntity, AppUserEntity, RoleEntity, RolePermissionEntity, BillPrintConfigEntity, BillPrintParamEntity, PostOfficeEntity, AreaEntity, StateEntity, StreetEntity, GnDivisionEntity, BillingZoneEntity, ValveEntity, ComplaintCategoryEntity, ComplaintSolutionEntity, ComplaintWorkOrderActionEntity, CashAccountEntity, ExpenseCategoryEntity, IncomeAccountEntity, AccountCodeStoreEntity`,
  `MAIN/identity/internal/domain/BillPrintField.java` (141 constants in `sort_order`), `MAIN/identity/internal/persistence/AuditedEntity.java`. The SQL is `SQL/identity/V1..V4` (already authored; this task never edits an applied version).
- Behaviour: 3.2, 3.3. Entities map the files exactly; `ddl-auto=validate` passes (PROVISIONAL until S0-16 of T0-SPIKE-D).
- Endpoints / events / tables: all `identity.*` tables.
- Acceptance: (1) `./gradlew integrationTest --tests '*EntityMappingIT'` exits 0 (context starts with `ddl-auto=validate`); (2) `./gradlew integrationTest` exits 0 with I-DB-002, I-DB-003, I-DB-004 (RLS on every `org_id` table of identity; exceptions read from `schema/rls-exceptions.txt`), I-DB-011, `BillPrintFieldSyncTest`; (3) `./gradlew test` exits 0 (U-BP-001).
- Tests to write: I-DB-002, I-DB-003, I-DB-004, I-DB-011, U-BP-001, `BillPrintFieldSyncTest`, `EntityMappingIT` (validate).
- Out of scope: services and controllers.
- Spec: 3.2, 3.3.

### PI-10 - Organisation management, packages, settings, org resolver, tenant filter (2.0 d)
- Prerequisites: TF-1, PI-05, PI-06, PI-07, PI-09. Contract symbols: `OrgResolver`, `OrgResolver.OrgRef`, `OrgQuery`, `OrgCreated`, `OrgUpdated`, `OrgNoticeChanged`, `EventPublisher`, `AuditLog`, `RequiresRole`, `RequiresPermission`, `Authenticated`, `Idempotent`, `PageRequest`, `PageResponse`.
- Create: `MAIN/identity/internal/application/{OrgService,OrgResolverImpl,OrgQueryImpl}.java`, `MAIN/identity/internal/web/{OrgController,PackageController}.java` + DTOs, `MAIN/platform/internal/tenant/TenantAccessFilter.java` (4.3 item 3; the filter is created here because it needs `OrgResolverImpl`), `OrgCodes` helper (`ORG` + sequence value), `IT/identity/OrgIT.java`, `IT/platform/TenantAccessIT.java`.
- Behaviour: section 5.3 (all rows), D-PI-02, D-PI-03, `OrgResolverImpl` cached 60 s (Caffeine, evicted on `OrgUpdated`), `OrgQueryImpl.getSettings` cached 60 s; `OrgQueryImpl.getByCode` delegates to `OrgResolverImpl` (the allow-listed platform-scope caller). Creating an org: `identity.org_code_seq` -> code, org row, default `bill_print_config` (297x210, font 14), `publish(OrgCreated)`, audit, all in ONE transaction under `runAsPlatform`.
- Endpoints / events / tables: `POST /v1/orgs`, `PATCH /v1/orgs/{orgId}`, `PATCH /v1/orgs/{orgId}/notices`, `GET /v1/orgs/one`, `GET /v1/orgs`, `GET /v1/orgs/{orgId}/settings`, `GET|POST .../settings/must-charge-for-new-connections`, `POST .../settings/enable-migration`, `GET /v1/packages`; events `OrgCreated`, `OrgUpdated`, `OrgNoticeChanged`; tables `identity.org`, `package`, `bill_print_config`, `org_code_seq`.
- Acceptance: (1) `./gradlew integrationTest --tests '*OrgIT' --tests '*TenantAccessIT' --tests '*IdempotencyIT' --tests '*IdentityApiIT'` exits 0 (I-ORG-001..010 incl. `OrgCreated` in `outbox.event`, I-TEN-001..005, I-IDEM-007, IT-API-IDEN-04..13); (2) `./gradlew test` exits 0 (U-CODE-001, ArchUnit rules 9, 11, 14). The OpenAPI snapshot check belongs to PI-08 and I-TEN-006/007 to PI-16 (D-098).
- Tests to write: U-CODE-001, I-ORG-001..010, I-TEN-001..005 (I-TEN-006, I-TEN-007 in PI-16, D-098), I-IDEM-007, IT-API-IDEN-04..13, ARCH 9/11/14.
- Out of scope: roles (PI-11), users (PI-12), billing's reaction to `OrgCreated`.
- Spec: 5.1, 5.3, 4.3, 2.3, 2.4.

### PI-11 - Roles, permissions, principal loading (1.5 d)
- Prerequisites: PI-10. Contract symbols: `RoleQuery`, `RoleChanged`, `PrincipalLoader`, `UserPrincipal`, `Permission`.
- Create: `MAIN/identity/internal/application/{RoleService,PrincipalLoaderImpl,RoleQueryImpl}.java`, `MAIN/identity/internal/web/RoleController.java` + DTOs, cache-eviction listeners (`@ApplicationModuleListener` on `UserUpdated`, `RoleChanged`), `IT/identity/{RoleIT,PrincipalIT}.java`.
- Behaviour: 5.5 and 4.4 (permission derivation: ADMIN 65, OBSERVER 29, others role permissions; Caffeine cache by `(sub, orgCode)`).
- Endpoints / events / tables: `POST|GET /v1/orgs/{orgId}/user-roles`, `GET|PATCH|DELETE .../user-roles/{id}`; event `RoleChanged`; tables `identity.role`, `role_permission`.
- Acceptance: (1) `./gradlew integrationTest --tests '*RoleIT' --tests '*PrincipalIT' --tests '*IdentityApiIT'` exits 0 (I-ROLE-001..006 incl. I-ROLE-006 for DEV-A05, I-PRIN-001..003 incl. observer 29 / admin 65, IT-API-IDEN-23..27); (2) `./gradlew e2eTest --tests '*IdentityE2E*'` exits 0 for E2E-IDEN-05.
- Tests to write: I-ROLE-001..006, I-PRIN-001..003, IT-API-IDEN-23..27, E2E-IDEN-05.
- Out of scope: users (PI-12).
- Spec: 5.5, 4.4.

### PI-12 - Users, observers, IdentityProviderPort, UserApi (2.5 d)
- Prerequisites: PI-11. Contract symbols: `UserApi` (+ `CreateUser`, `UpdateUser`, `UserView`), `UserCreated`, `UserUpdated`, `PasswordResetRequested`, `EventPublisher.publishLocal`.
- Create: `MAIN/identity/internal/idp/{IdentityProviderPort,FirebaseIdentityProvider}.java` (Firebase Admin SDK from `GOOGLE_APPLICATION_CREDENTIALS`), `app/src/testFixtures/java/com/softwater/identity/testfixtures/FakeIdentityProvider.java` (fake of the module-internal port `IdentityProviderPort`; not a contract fake, not in `specs/fakes.csv`; `FakeConformanceTest` accepts it through `MODULE_INTERNAL_FAKES`; visible to `test`, `integrationTest` and `e2eTest`, 06 s10, R3-003), `MAIN/identity/internal/application/{UserService,UserApiImpl,OriginValidator}.java`, `MAIN/identity/internal/web/{UserController,ObserverController}.java` + DTOs, `IT/identity/{UserIT,IdpIT}.java`.
- Behaviour: 5.4 including the order of IdP/DB/event steps, compensation (delete the IdP user created in this call when a later step fails; v1 had that line commented out - improvement D-PI-10), origin allow-list, shared-IdP-email rule (property `softwater.identity.allow-shared-idp-email`, A-IDN-11), `UserApi.displayNames`, `findAll` bound of 2,000.
- Endpoints / events / tables: `POST /v1/orgs/{orgId}/users`, `PATCH .../users/{id}`, `POST .../users/reset-password`, `GET .../users`, `GET .../users/{id}`, `POST|PATCH /v1/observers`, `POST /v1/observers/reset-password`, `GET /v1/observers[/{id}]`; events `UserCreated` (publish), `UserUpdated` (publish), `PasswordResetRequested` (publishLocal); table `identity.app_user`.
- Acceptance: (1) `./gradlew integrationTest --tests '*UserIT' --tests '*IdpIT' --tests '*IdentityApiIT'` exits 0 (I-USER-001..013 incl. I-USER-004 no `PasswordResetRequested` on failure and I-USER-013 no e-mail address in captured logs, I-IDP-001, P-008, IT-API-IDEN-14..22); (2) `./gradlew test` exits 0 (U-ORIGIN-001); (3) E2E-IDEN-06 passes under `./gradlew e2eTest`.
- Tests to write: U-ORIGIN-001, I-USER-001..013, I-IDP-001, IT-API-IDEN-14..22, E2E-IDEN-06, P-003, P-008.
- Out of scope: customer/agent/employee/supplier user creation flows (03 calls `UserApi.create`); sending the mail (05).
- Spec: 5.4, 2.3, 2.4.

### PI-13 - Auth endpoints (1.0 d)
- Prerequisites: PI-12. Contract symbols: `PrincipalEnricher`, `PublicEndpoint`, `Authenticated`, `UserPrincipal`.
- Create: `MAIN/identity/internal/application/AuthService.java`, `MAIN/identity/internal/web/AuthController.java` + DTOs (`LoginRequest`, `LoginResponse`, `UserPrincipalDto`), `PrincipalEnricher` aggregation, `IT/identity/AuthIT.java`.
- Behaviour: 5.2 (ID token verification via `IdentityProviderPort`, claims `{admin, orgId}`, custom token, enrichment map).
- Endpoints / events / tables: `POST /v1/auth/login`, `POST /v1/auth/login/agent` (`@PublicEndpoint`, listed in `softwater.security.public-paths`, NOT idempotent), `GET /v1/auth/user/me` (`@Authenticated`); audit `AUTH_LOGIN`, `AUTH_LOGIN_FAILED`.
- Acceptance: (1) `./gradlew integrationTest --tests '*AuthIT' --tests '*IdentityApiIT'` exits 0 (I-AUTH-001..004, where I-AUTH-002 also asserts the `AUTH_LOGIN_FAILED` row has a null `org_id`; IT-API-IDEN-01..03); (2) E2E-IDEN-03, E2E-IDEN-04 pass under `./gradlew e2eTest`.
- Tests to write: I-AUTH-001..004, IT-API-IDEN-01..03, E2E-IDEN-03, E2E-IDEN-04.
- Out of scope: customers' enricher (03).
- Spec: 5.2.

### PI-14 - Bill print configuration (1.0 d)
- Prerequisites: PI-10. Contract symbols: `BillPrintQuery` (+ `Param`, `BillPrintView`).
- Create: `MAIN/identity/internal/application/{BillPrintService,BillPrintQueryImpl}.java`, `MAIN/identity/internal/web/BillPrintController.java` + DTOs, `IT/identity/BillPrintIT.java`.
- Behaviour: 5.6 (141 params always returned in `sort_order`; defaults created lazily; `PUT` upserts provided params, rounds width/height).
- Endpoints / events / tables: `GET|PUT /v1/orgs/{orgId}/bill-print`; tables `bill_print_config`, `bill_print_param`, `bill_print_field`; audit `BILL_PRINT_UPDATED`.
- Acceptance: (1) `./gradlew integrationTest --tests '*BillPrintIT' --tests '*IdentityApiIT'` exits 0 (I-BP-001..006, IT-API-IDEN-28..29); (2) E2E-IDEN-07 passes under `./gradlew e2eTest`.
- Tests to write: I-BP-001..006, IT-API-IDEN-28..29, E2E-IDEN-07.
- Out of scope: rendering of bills (04).
- Spec: 5.6.

### PI-15 - Geography, complaint reference data, GeographyQuery, ComplaintMetadataQuery (2.0 d)
- Prerequisites: PI-10. Contract symbols: `GeographyQuery`, `GeographyReferenceGuard`, `ComplaintMetadataQuery`, `AllowUnbounded`.
- Create: `MAIN/identity/internal/application/{GeographyService,GeographyQueryImpl,ComplaintMetadataQueryImpl}.java`, `MAIN/identity/internal/web/{PostOfficeController,AreaController,StateController,StreetController,GnDivisionController,BillingZoneController,ValveController,ComplaintReferenceController}.java` + DTOs, `IT/identity/support/ReferencedGuard.java` (test-local `GeographyReferenceGuard` for I-GEO-005; the shared `FakeGeographyReferenceGuard` is TF-1's), `IT/identity/{GeographyIT,ComplaintIT}.java`.
- Behaviour: 5.7, 5.8 (generic hierarchy handling; delete rules `HAS_CHILDREN`, guard -> 409 `CONFLICT`; lists `@AllowUnbounded(max=5000, deviation="DEV-A03")`; list endpoints use at most 2 SQL statements).
- Endpoints / events / tables: `/v1/orgs/{orgId}/{post-offices,areas,states,streets,gn-divisions,billing-zones,valves}` (GET/POST/PATCH/DELETE), `GET /v1/complaint-all`; tables of the geography group and `complaint_*`.
- Acceptance: (1) `./gradlew integrationTest --tests '*GeographyIT' --tests '*ComplaintIT' --tests '*IdentityApiIT'` exits 0 (I-GEO-001..009, I-CMP-001, I-CMP-002, IT-API-IDEN-30..36, IT-API-IDEN-48); (2) E2E-IDEN-08 passes under `./gradlew e2eTest`.
- Tests to write: I-GEO-001..009, I-CMP-001, I-CMP-002, IT-API-IDEN-30..36, IT-API-IDEN-48, E2E-IDEN-08, P-001.
- Out of scope: `billing-zone/with-open-bill-count` (04); the guard implementation (03).
- Spec: 5.7, 5.8.

### PI-16 - Hardening, e2e suite, performance (2.0 d)
- Prerequisites: PI-12, PI-13, PI-14, PI-15, PI-20, TM-01 (owner of `tools/ci/check-perf-baseline.sh`). Create: remaining e2e classes (7.3: `E2E/platform/PlatformE2E.java` for E2E-PLAT-01..04, `E2E/identity/IdentityHardeningE2E.java` for E2E-IDEN-01, -02, -09, -12; D-098), k6 scripts `app/perf/identity.js`, README sections (security model, tenancy, error codes), `SpecCoverageTest` (bytecode scan, see acceptance), OpenAPI snapshot refresh, `specs/perf-baseline-identity.json` (first accepted run, committed alone as commit "perf-baseline-identity").
- Behaviour: no new behaviour; closes coverage, performance and documentation gaps.
- Acceptance (D-083, `06-resolutions.md` G.3.2): `./gradlew check jacocoTestCoverageVerification` exits 0 (gates of 4.1); (a) `bash tools/ci/check-perf-baseline.sh identity` exits 0 (P-001..P-008, p95 within the target and within 120 % of `specs/perf-baseline-identity.json`; exit 3 when the file is absent);
  (b) `SpecCoverageTest` exits 0: every ID of section 7 and of the task cards appears as `@Tag`/`@DisplayName` of a test method AND that method contains at least one call into `org.assertj`, `org.junit.jupiter.api.Assertions` or RestAssured `then()` (bytecode scan);
  (c) `./gradlew pitest -Pmutation.targetClasses='com.softwater.identity.internal.application.*'` exits 0 with mutationThreshold 60; (d) E2E-PLAT-02 route walk passes under `./gradlew e2eTest` (no unauthenticated route besides `/v1/auth/login*`); (e) `test -f docs/signoff/HG-2.md` exits 0 (human gate HG-2, tech lead: every finding of `99-verification-report*.md` that names spec 01 is closed by a commit or deferred by a decision id).
- Tests to write: E2E-PLAT-01..04, E2E-IDEN-01, -02, -09, -12 (E2E-IDEN-11 is PI-20's `AccountMasterE2E`), `SpecCoverageTest`, P-001..P-008.
- Out of scope: migration (PI-17). Spec: 7.3, 7.5, 8.

### PI-17 - Identity migration mapping requirements (1.0 d)
- Preconditions: EXT-1 (anonymised v1 snapshot, A-EXT-01 / A-IDN-04): until `docs/inputs/EXT-1.md` exists the task is tier 2 and only acceptance (1)-(2) can be run.
- Prerequisites: PI-09, PI-16, TM-06A (`tools/migrate` engine and `MappingCoversSchemaIT`, 07); the migration tool itself is owned by `07-testing-and-migration.md` (`tools/migrate`, D-029); this spec deletes the former `tools/migration/identity/`.
- Create: identity rows in `schema/mapping/v1-to-v2.csv`, `not-migrated.csv`, `generated-columns.csv` implementing 1.4 (org `ORG<n>` -> `identity.org.code` + uuid in `migration.id_map`; `firebaseUserId` -> `firebase_uid`; `bill_print` unpivot of 141 fields skipping all-default rows; role booleans -> `role_permission` rows; account masters and `org_service_id_store` -> `account_code_store`; complaint category integer ids kept (D-069); duplicates of `(orgId, accountCode)` reported to `migration.anomaly`, A-IDN-09), `golden-master/identity/` recorded responses (E2E-IDEN-10), identity counts through the existing reconcile queries (R14 users by role and roles; generated R9 row counts of orgs, each geography table, each account master, `account_code_store`, `bill_print_config`, `bill_print_param`) and `tools/migrate/src/integrationTest/java/com/softwater/migrate/IdentityMappingIT.java` (role permissions, enabled bill-print fields, store counters) on a synthetic JSONL fixture; no new query file (D-098).
- Behaviour: mapping rows validated against `schema/identity/` by `tools/validate-mapping.sh` and `MappingCoversSchemaIT` (CI job `mapping-validate`, D-073; `06-contracts.md` s6.5 rule 8). Tenant data only; reference tables keep the seeds unless v1 names differ.
- Acceptance: (1) `bash tools/validate-mapping.sh` prints `MAPPING VALIDATION: PASS` and exits 0; (2) `./gradlew integrationTest --tests '*MappingCoversSchemaIT'` exits 0 (identity rows); (3) with EXT-1: `reconcile run` (07 s4) over the identity query ids on the migrated snapshot exits 0 with report status `PASS`, and a second `migrate run` reports 0 changed rows;
  (4) with EXT-1: E2E-IDEN-10 passes under `./gradlew e2eTest` (diffs limited to D-PI-01..D-PI-03).
- Tests to write: E2E-IDEN-10, `MappingCoversSchemaIT` rows for identity (CSV names resolve to existing tables/columns).
- Out of scope: the migration engine, ledger/customers mappings. Spec: 1.4.

### PI-18 - File storage port and Firebase adapter (1.0 d)
- Prerequisites: PI-03, TF-1 (`FakeFileStorage` must pass the same cases). Contract symbols: `FileStorage`. Create: `MAIN/platform/internal/files/{FirebaseFileStorage,FileStorageConfig}.java`, `IT/platform/FileStorageIT.java` (against the Firebase storage emulator or a WireMock stub, A-OPS-01).
- Behaviour: 4.15 (org-prefixed keys, path traversal rejected, signed URL TTL property). Endpoints / events / tables: none.
- Acceptance: (1) `./gradlew integrationTest --tests '*FileStorageIT'` exits 0 (I-FILE-001..003); `FakeFileStorage` (owner TF-1) passes the same cases (TF-1 acceptance 4); (2) `./gradlew test --tests '*ArchitectureTests'` exits 0 (no module imports `platform.internal.files`).
- Tests to write: I-FILE-001 (put/get/delete round trip with org prefix), I-FILE-002 (key with `..` -> 400 `VALIDATION_ERROR`), I-FILE-003 (signed URL expires at the configured TTL; the test uses a fixed `Clock`; TF-1 repeats it with `MutableBusinessClock`).
- Out of scope: file upload endpoints (03/05). Spec: 4.15.

### PI-19 - SecretCipher (0.5 d)
- Prerequisites: PI-03, TF-1 (`FakeSecretCipher` must pass U-CIPHER-001..003). Contract symbols: `SecretCipher`. Create: `MAIN/platform/internal/crypto/AesGcmSecretCipher.java`, `TEST/platform/AesGcmSecretCipherTest.java`.
- Behaviour: 4.15 (AES-256-GCM, 12-byte random IV, Base64 of iv||ciphertext||tag, key from `SOFTWATER_SECRET_KEY`). Endpoints / events / tables: none.
- Acceptance: `./gradlew test --tests '*AesGcmSecretCipherTest'` exits 0 (U-CIPHER-001..004, U-CIPHER-004 asserting the startup failure message for an absent or non-32-byte `SOFTWATER_SECRET_KEY`); `FakeSecretCipher` (owner TF-1) passes U-CIPHER-001..003 (TF-1 acceptance 4).
- Tests to write: U-CIPHER-001 (round trip), U-CIPHER-002 (two encryptions of the same text differ), U-CIPHER-003 (tampered text fails), U-CIPHER-004 (bad key length fails at startup).
- Out of scope: key rotation (A-PLT-06), the SMS provider key storage (05). Spec: 4.15.

### PI-20 - Account masters: cash/bank accounts, expense categories, income accounts (2.0 d)
- Prerequisites: PI-06 (`publishLocal`), PI-07, PI-09 (entities and `SQL/identity/V4`), PI-10 (tenant filter, org). Contract symbols: `CashAccountQuery`, `ExpenseCategoryQuery`, `IncomeAccountQuery`, `CashAccountType`, `CurrentAssetAccountType`, `ExpenseCategoryType`, `IncomeCategoryType`, `AccountDefined`, `AccountRenamed`, `AccountDeactivated`, `AccountMasterKind`, `Money`.
- Create: `MAIN/identity/internal/application/{AccountMasterService,AccountCodeAllocator,CashAccountQueryImpl,ExpenseCategoryQueryImpl,IncomeAccountQueryImpl}.java`, `MAIN/identity/internal/web/{CashAccountController,ExpenseCategoryController,IncomeAccountController}.java` + DTOs, `IT/identity/AccountMasterIT.java`, `IT/identity/support/RecordingAccountListener.java` (test SYNC listener).
- Behaviour: 5.9 (code allocation through `identity.next_account_code`, opening balance reference, SYNC events in the creating transaction, soft delete, org checks).
- Endpoints / events / tables: section 5.9 endpoints; events `AccountDefined`, `AccountRenamed`, `AccountDeactivated` (publishLocal); tables `cash_account`, `expense_category`, `income_account`, `account_code_store`, `account_code_type`.
- Acceptance: (1) `./gradlew integrationTest --tests '*AccountMasterIT' --tests '*IdentityApiIT'` exits 0 (I-ACC-001..013 incl. I-ACC-005 rollback, IT-API-IDEN-37..47); (2) `./gradlew test` exits 0 (U-ACC-001..003, `ModularityTests`: identity imports nothing from ledger or billing); (3) E2E-IDEN-11 passes under `./gradlew e2eTest`.
- Tests to write: U-ACC-001..003, I-ACC-001..013, IT-API-IDEN-37..47, E2E-IDEN-11 (class `E2E/identity/AccountMasterE2E.java`, D-098).
- Out of scope: ledger registration, opening-balance posting, listings with balance (billing). Spec: 5.9, 3.2.

---------------------------------------------------------------------------------------------------

## 7. Test specification

Naming: IDs are stable (`U-` unit, `I-` integration, `E2E-`, `P-` performance). JUnit display names must contain the ID. Base classes (created by TF-1, D-098): `AbstractIntegrationTest` (`@SpringBootTest`, Testcontainers Postgres 16 (no Redis), `MutableBusinessClock` (TF-1), WireMock JWKS with `TestPrincipals` tokens; PI-12 adds the `FakeIdentityProvider` bean to it when it creates that fake; contract beans whose real implementation is not merged yet come from TF-1's `FakeContractsAutoConfiguration`, D-098) and `AbstractE2ETest` (random port, REST Assured, real HTTP filters, same containers). Each integration test runs in its own org(s) created by `TestData`; tests never depend on order.

### 7.1 Unit tests (`src/test`, no Spring context unless noted)
| ID | Given → When → Then |
|---|---|
| U-ERR-001 | the 31 v1 names (hard-coded from `Error-code.enum.ts:7-37`) plus `INVALID_ORG` → `ErrorCode.valueOf` → all exist; `NOT_FOUND` is 404, `UNEXPECTED_ERROR` 500, every other v1 code 400; the enum has 78 members with unique names |
| U-ERR-002 | `BusinessException(EMAIL_ALREADY_EXIST, {email})` → handler → problem JSON has `code`,`known=true`,`params.email`,`status=400`,`timestamp` |
| U-ERR-003 (PI-05) | principal without `READ_ERROR_STACK` → exception → `stack` and `path` absent |
| U-ERR-004 (PI-05) | principal with `READ_ERROR_STACK` → exception → `stack` and `path` present |
| U-ERR-005 | `DataIntegrityViolationException` → handler → 409 `CONFLICT`, body has no SQL text |
| U-ERR-006 | unknown `RuntimeException("secret")` → handler → 500 `UNEXPECTED_ERROR`, body lacks "secret" |
| U-ERR-007 | `ErrorCode.values()` → compare with the table of `06-contracts.md` s7 (`ErrorTableSyncTest`) → same codes, same statuses |
| U-MONEY-001 | `Money.of("10.005")` → `amount()` → `10.01` (HALF_UP) |
| U-MONEY-002 | jqwik: `a.plus(b).minus(b) == a` for 1000 random values |
| U-MONEY-003 | JSON `"12.5"` and `12.5` → deserialise → both `12.50`; serialise → the JSON string `"12.50"`; `"abc"` → 400 `VALIDATION_ERROR` |
| U-PAGE-001 | `page=0` or `pageSize=201` → `PageRequest` ctor → `VALIDATION_ERROR` |
| U-PAGE-002 | `page=3,pageSize=20` → `offset()` → 40 |
| U-PAGE-003 | `all=true` on handler without `@AllowUnbounded` → resolver → `VALIDATION_ERROR` |
| U-ID-001 | 10 000 ids → `Ids.newId()` → unique, version 7, non-decreasing timestamps |
| U-TASKID-001 | 10 000 draws of `TaskIds.next()` → all within `[0, 1_000_000_000]` |
| U-CLOCK-001 (TF-1) | `MutableBusinessClock` at 2026-12-31T20:00Z → `BusinessClock.today()` (Asia/Colombo) → 2027-01-01 |
| U-CLOCK-002 (PI-03) | `BusinessClockImpl` over `Clock.fixed(2026-12-31T20:00Z, UTC)` → `today()` → 2027-01-01, `zone()` = Asia/Colombo |
| U-PER-001 | `FinancialPeriods.fromOperationMonth(0, 2027-01-15)` → `(2027, 1)` (same month) |
| U-PER-002 | `fromOperationMonth(11, 2027-01-15)` → `(2026, 12)` (today in January: previous year) |
| U-PER-003 | `fromOperationMonth(5, 2026-06-10)` → `(2026, 6)` (same month) |
| U-PER-004 | `fromOperationMonth(2, 2026-06-10)` → `(2026, 3)` (other month, not January) |
| U-PER-005 | `fromOperationMonth(11, 2026-12-31)` → `(2026, 12)` (same month, capped at 12) |
| U-PER-006 | `calendarPeriod(2026-02-28)` → `(2026, 2)`; `new OperationPeriod(2026, 13)` → `IllegalArgumentException` |
| U-PERM-001 | `Permission.values().length` → 65; names equal the v1 list embedded in the test |
| U-PERM-002 | `Permission.isRead()` → 28 values end with `READ` |
| U-PERM-003 | `UserPrincipal(ADMIN, {})` → `has(any)` → true; USER with `{A}` → `hasAny(A,B)` true, `hasAny(B)` false |
| U-PRIN-001 | `PrincipalFactory.forRole(OBSERVER, {})` → permission set → 28 READ + `OPERATOR_LEDGER_ENTRY_FULL` = 29 |
| U-IDEM-001 | same body different key order JSON → request hash → equal (canonical JSON) |
| U-BP-001 | `BillPrintField.values()` → length 141, first `CUSTOMER_NAME`, last `RUNNING_BALANCE_1`, no duplicates |
| U-ORIGIN-001 | allowed-origins `[https://a.com]` → `https://a.com` ok, `https://a.com.evil.io` rejected, `null` rejected |
| U-CODE-001 | sequence value 13 → `OrgCode.from(13)` → `ORG13`; regex `^ORG[0-9]+$` |
| U-CIPHER-001 | `AesGcmSecretCipher` → `decrypt(encrypt(x))` → `x` for empty, ASCII and Sinhala text |
| U-CIPHER-002 | the same plaintext encrypted twice → two different ciphertexts (random IV) |
| U-CIPHER-003 | one flipped bit in the ciphertext → `decrypt` throws, message does not contain the plaintext |
| U-CIPHER-004 | key of 16 bytes or missing → application startup fails with a clear message |
| U-ACC-001 | counters 1, 2, 998, 999, 1000 for store `CASH_ACCOUNT` → `101001`, `101002`, `101998`, `101999`, `1011000`; initial-balance store → `IN_BAL-001` (v1 format) |
| U-ACC-002 | `CurrentAssetAccountType.of`: PRIMARY, CASHIER → CASH_ACCOUNT; SAVING, CURRENT, FIXED → BANK_ACCOUNT; store type selection follows the same split |
| U-ACC-003 | cash account `name="Main"`, `accountNumber="123"` → `AccountDefined.accountName` = `Main 123` (v1 `getName()`) |
| ARCH-* | `ModularityTests.*`, `AllowedEdgesTest` and `ArchitectureTests` rules 1–15 (4.14) |

### 7.2 Integration tests (`src/integrationTest`, Testcontainers)
**Database and RLS**
| ID | Given → When → Then |
|---|---|
| I-DB-001 | migrated DB → query `platform.permission` → 65 rows equal to `Permission.values()` (`PermissionSyncTest`) |
| I-DB-002 | migrated DB → query `identity.bill_print_field` → 141 rows, order equals `BillPrintField` ordinal |
| I-DB-003 | seeds → counts → complaint category 3, solution 2, work-order action 4 |
| I-DB-004 | all tables with `org_id` in schemas platform/outbox/identity → `pg_class`/`pg_policies` → `relrowsecurity` and `relforcerowsecurity` true and ≥1 policy (`DatabaseRlsTest`, exceptions: exactly the tables listed in `schema/rls-exceptions.txt`) |
| I-DB-005 | `softwater_app` connection → `create table x(...)` → permission denied; → `update platform.audit_log` → exception |
| I-DB-006 | migrate an empty DB twice with `ModuleFlywayRunner` → second run no-op; `flyway validate` ok for every module (`flywayRepeatabilityCheck`) |
| I-DB-007 | `ModuleFlywayRunner` on an empty DB → modules migrated in `schema/modules.txt` order; one `flyway_schema_history` per module schema exists (S0-3) |
| I-DB-008 | platform `V5` added after identity `V1` was applied → migrate and validate succeed (no cross-module version collision) |
| I-DB-009 | `call platform.grant_app('platform')` run a second time → `softwater_app` still has no update/delete on `platform.audit_log` and no write on `platform.permission` |
| I-DB-010 | `softwater_app` → any privilege on schema `migration` and on any `flyway_schema_history` → none |
| I-DB-011 | seeds → `identity.complaint_category` 3 rows with ids 1..3; `identity.account_code_type` 13 rows |
| I-SCH-001 | `check-schema.sh` on a fixture with two `V2__` files in one module → exit 1 |
| I-SCH-002 | fixture with a gap (`V1`, `V3`) → exit 1 |
| I-SCH-003 | fixture with `create table x.t (org_id uuid not null ...)` and no `enable_tenant_rls` call → exit 1 |
| I-SCH-004 | fixture referencing another module's schema (not `platform`) → exit 1; the repository itself → exit 0 |
| I-SCH-005 | fixture with `create table x.t (...)` and no later `call platform.grant_app('x')` in the same file (rule 4, D-077) → exit 1; a seed-only file without `create table` and without `grant_app` → exit 0 |
| I-RLS-001 | rows for org A and B in probe table → tenant=A → `select` → only A rows |
| I-RLS-002 | tenant=A → `insert` with org B → rejected by policy |
| I-RLS-003 | no tenant set → `select` → 0 rows |
| I-RLS-004 | `runAsPlatform` → `select` → all rows |
| I-RLS-005 | pool size 1; request for A then request without tenant → second sees 0 rows (no leakage) |
| I-RLS-006 | batch chunk `runAs(B)` while another thread `runAs(A)` → each sees own rows only |
| I-RLS-RUNAS-1 | open transaction as tenant A → `runAs(B, select)` → sees B rows inside the block, A rows again after it (transaction-local `set_config`) |
| I-RLS-RUNAS-2 | `runAs(A, () -> runAs(B, ...))` → inner sees B, outer restored to A in `finally`, also after an exception |
| I-RLS-RUNAS-3 | Spring Batch chunk wrapped by `TenantStepListener` for org B on a pool of 3 → every chunk statement is tenant B |
| I-RLS-RUNAS-4 | `runAsPlatform` inside `runAs(A)` → sees all rows; after return, A only; ArchUnit allow-list rejects a non-listed caller |
| I-RLS-RUNAS-5 | no tenant context at all → `select` returns zero rows and raises no error |
**Security**
| ID | Given → When → Then |
|---|---|
| I-SEC-001 | no token → any `/v1/**` except public → 401 `UNAUTHENTICATED` |
| I-SEC-002 | expired token → request → 401 |
| I-SEC-003 | token signed by another key → 401 |
| I-SEC-004 | wrong audience/issuer → 401 |
| I-SEC-005 | valid token, user not in DB → 401 |
| I-SEC-006 | user with `USER_READ` only → `POST /users` → 403 `FORBIDDEN` |
| I-SEC-007 | handler requires `{ROLE_READ, ROLE_FULL}`; user has `ROLE_READ` → 200 (any-of) |
| I-SEC-008 | ADMIN → any permission-protected endpoint → 200 |
| I-SEC-009 | ADMIN → `@RequiresRole(ADMIN)` endpoint → 200; USER with all permissions → `@RequiresRole(ADMIN)` endpoint → 403 |
| I-SEC-010 | CORS preflight from disallowed origin → no `Access-Control-Allow-Origin` |
| I-SEC-011 | every controller method has a security annotation (reflection test mirrors ARCH rule 11) |
| I-SEC-012 | `/actuator/prometheus` without network allowlist profile → 401 |
| I-TEN-001 | user of org A → `GET /v1/orgs/ORG-B/users` → 403 `FORBIDDEN_ORG` |
| I-TEN-002 | user of org A → org A path → 200 |
| I-TEN-003 | ADMIN → any org path → 200; OBSERVER → `GET` any org → 200 |
| I-TEN-004 | path `orgId=undefined` / `null` → 400 `INVALID_ORG` |
| I-TEN-005 | unknown org code → 404 `NOT_FOUND` |
| I-TEN-006 | user of A tries role id belonging to B (`PATCH /user-roles/{idB}`) → 404 (RLS hides) |
| I-TEN-007 | table-driven: for role, user, geography row, bill-print and each account master, a caller of org A requests a resource id of org B under the org A path → 404 `NOT_FOUND`, never 403 and never the data |
**Events, idempotency, audit**
| ID | Given → When → Then |
|---|---|
| I-OUT-001 | business tx publishes event and commits → outbox row exists, `published_at` null |
| I-OUT-002 | tx rolls back → no outbox row, no in-process listener call |
| I-OUT-003 | poller runs → rows marked published; sink received exactly once |
| I-OUT-004 | two pollers concurrently → each row delivered once (`skip locked`) |
| I-OUT-005 | sink fails 10× → `attempts=10`, `softwater.outbox.dead` incremented, row not retried |
| I-OUT-006 | `publish` and `publishLocal` outside a transaction → `IllegalTransactionStateException` |
| I-OUT-007 | retention job → rows older than 14 days and published deleted; unpublished kept |
| I-OUT-008 | a plain `@EventListener` + `MANDATORY` listener throws → the producer's transaction rolls back (no business row, no outbox row) |
| I-OUT-009 | an `@ApplicationModuleListener` runs only after commit and not at all after a rollback |
| I-OUT-010 | `publishLocal` → listener called, no `outbox.event` row |
| I-IDEM-001 | same key+body twice → second returns same status/body + `Idempotent-Replay: true`, handler ran once |
| I-IDEM-002 | same key different body → 409 `IDEMPOTENCY_KEY_REUSED` |
| I-IDEM-003 | concurrent same key → one 201, other 409 `REQUEST_IN_PROGRESS` |
| I-IDEM-004 | handler throws → key removed → retry executes handler |
| I-IDEM-005 | missing header on `@Idempotent` endpoint → 400 `VALIDATION_ERROR` |
| I-IDEM-006 | key used in org A and org B → independent |
| I-IDEM-007 | `POST /v1/orgs` twice with the same key and body → one org row, identical response, `Idempotent-Replay: true`, one `OrgCreated` outbox row |
| I-IDEM-008 | ADMIN request without tenant → key stored under the sentinel org `00000000-0000-0000-0000-000000000000`; the same key in an org-scoped request is independent |
| I-AUD-001 | create org → audit row `ORG_CREATED` with actor and traceId |
| I-AUD-002 | `update/delete` audit row → rejected |
| I-AUD-003 | audit details for user create contain masked email only |
| I-OBS-001 | scrape `/actuator/prometheus` → meters `softwater.outbox.pending`, `softwater.principal.cache`, `softwater.auth.failures` present; one captured console log line of a request is a single JSON object containing `traceId` and `orgId` |
**Identity**
| ID | Given → When → Then |
|---|---|
| I-ORG-001 | ADMIN `POST /orgs` valid → 201 `{id:"ORG<n>"}`; org row; default bill print config 297×210/14; `OrgCreated` in outbox |
| I-ORG-002 | two orgs created concurrently → codes distinct, increasing |
| I-ORG-003 | missing `name` → 400 `VALIDATION_ERROR` with field list |
| I-ORG-004 | unknown `packageId` → 400 |
| I-ORG-005 | `PATCH /notices` with null fields → columns cleared |
| I-ORG-006 | USER (non-admin) → `POST /orgs` → 403 |
| I-ORG-007 | `value=false` on settings endpoints → stored false (D-PI-03); `value=maybe` → 400 |
| I-ORG-008 | USER → `GET /orgs` → exactly own org; ADMIN → all, `keyword` filters name/address case-insensitive |
| I-ORG-009 | `OrgQuery.getSettings` cached; after `PATCH` the next call sees new value |
| I-ORG-010 | `PATCH /notices` sets `paymentStatus`, `specialNotice`, `noteExpiredDate` → `GET /orgs/one` returns them unchanged; `OrgNoticeChanged` is in the outbox with the same values |
| I-ROLE-001 | create role with 3 permissions → `GET` returns same set; `role_permission` has 3 rows |
| I-ROLE-002 | unknown permission string → 400 |
| I-ROLE-003 | `PATCH` without `permissions` → permissions emptied |
| I-ROLE-004 | delete role used by a user → 409 `ROLE_IN_USE`; unused → 204 |
| I-ROLE-005 | `RoleChanged` evicts principal cache: user permission change effective on next request |
| I-ROLE-006 | 501 roles in an org → `GET /user-roles` → 400 `VALIDATION_ERROR` (DEV-A05); 500 roles → 200 |
| I-PRIN-001 | ADMIN principal has 65 permissions; OBSERVER 29; USER = role permissions; USER without role = 0 |
| I-PRIN-002 | principal cache hit counted; ttl expiry reloads |
| I-PRIN-003 | soft-deleted user token → 401 |
| I-USER-001 | `POST /users` valid → 201; IdP user created with claims `{admin:false, orgId}`; outbox has `UserCreated`; `PasswordResetRequested` is delivered in-process only (no outbox row, `publishLocal`) |
| I-USER-002 | email already exists in IdP → IdP user reused, no duplicate created |
| I-USER-003 | duplicate email (case-insensitive) in same org → 400 `EMAIL_ALREADY_EXIST`; same email in another org → 400 `EMAIL_ALREADY_EXIST` while `allow-shared-idp-email=false`, allowed (IdP user reused, claim overwritten) when `true` (A-IDN-11) |
| I-USER-004 | DB insert fails after IdP user created now → IdP user deleted (compensation); 500 `UNEXPECTED_ERROR`; no `PasswordResetRequested` delivered |
| I-USER-005 | `origin` not in allowlist → 400 `ORIGIN_NOT_ALLOWED`, nothing created |
| I-USER-006 | `PATCH` email change → IdP email updated; IdP failure → DB unchanged |
| I-USER-007 | list returns only `role=USER` with `role_id`, paginated; `pageSize=500` → 400 |
| I-USER-008 | roleId from another org → 400 `VALIDATION_ERROR` |
| I-USER-009 | `reset-password` for user of other org → 404 |
| I-USER-010 | observer create → `org_id` null, claims `orgId=""`, role OBSERVER; only ADMIN may call |
| I-USER-011 | `UserApi.create` (as called by customers) with role AGENT → user row role AGENT, no invite when `sendInvite=false` |
| I-USER-012 | `allow-shared-idp-email=false` (default): IdP user exists with claim `orgId=ORG1`, create in ORG2 → 400 `EMAIL_ALREADY_EXIST`, nothing created; IdP user exists with empty claim → reused (test name `A_IDN_11_sharedIdpEmailRejected`) |
| I-USER-013 | captured log output (all appenders) of I-USER-001..012 → regex scan for e-mail addresses → no match (PII rule of 4.11) |
| I-IDP-001 | `FirebaseIdentityProvider` contract test against the Firebase Auth emulator Testcontainer (or WireMock stub if emulator unavailable): create, get-by-email, claims, reset-link, custom token |
| I-AUTH-001 | valid IdP ID token → `POST /auth/login` → 200 `customToken` and `userDetails` with permissions; claims passed to IdP `{admin,orgId}` |
| I-AUTH-002 | invalid ID token → 401; one `platform.audit_log` row `AUTH_LOGIN_FAILED` with `org_id` null (written without `RETURNING`) |
| I-AUTH-003 | `login/agent` with USER role → 401 `UNAUTHENTICATED` |
| I-AUTH-004 | `GET /auth/user/me` as AGENT with a stub `PrincipalEnricher` → response contains enrichment keys |
| I-BP-001 | org without config → `GET /bill-print` → creates default; returns 141 params in `sort_order`, all `enabled=false`, width 297/height 210/fontSize 14 |
| I-BP-002 | `PUT` with 3 params + width 300.6 → stored width 301; `GET` shows the 3 changed, 138 default |
| I-BP-003 | unknown param name → 400 |
| I-BP-004 | user without META_FULL → `PUT` 403; with BILL_READ → `GET` 200 |
| I-BP-005 | org A cannot read org B config (403) |
| I-BP-006 | round trip: `PUT` params including edge values (width 300.4, x/y with decimals, `enabled` null) → `GET` returns exactly the stored values, 141 params, order unchanged |
| I-GEO-001 | create chain post office → area → state → street → list with `superId` returns children without parent object; without `superId` embeds parent |
| I-GEO-002 | create area with postOfficeId from other org → 400 |
| I-GEO-003 | delete post office with areas → 409 `HAS_CHILDREN`; after deleting areas → 204 and `deleted_at` set |
| I-GEO-004 | soft-deleted rows absent from lists and `GeographyQuery` |
| I-GEO-005 | registered `GeographyReferenceGuard` returns referenced → delete → 409 `CONFLICT` |
| I-GEO-006 | `GeographyQuery.billingZones(ids)` returns map for ids of the current org only |
| I-GEO-007 | write needs META_FULL; read allowed to any authenticated user of the org |
| I-GEO-008 | list capped at 5000 rows → above → 400 |
| I-GEO-009 | list of 500 streets with parents → ≤2 SQL statements (Hibernate statistics) |
| I-CMP-001 | `GET /complaint-all` → 3 keys with 4/2/3 items |
| I-CMP-002 | `ComplaintMetadataQuery.supportiveData` with integer category ids and uuid solution/action ids, known and unknown → names for the known ones, unknown absent |
| I-ACC-001 | `POST /cash-accounts` PRIMARY with opening balance 1000.00 → 201 `{id, accountCode:"101001"}`; row stored; SYNC listener received `AccountDefined` (kind CASH_ACCOUNT, `ledgerAccountType=1`, `subtype=CASH_ACCOUNT`, `openingReferenceId="IN_BAL-001"`) |
| I-ACC-002 | second SAVING account → code `102001`; third PRIMARY → `101002`; counters are per org (another org starts at `101001`) |
| I-ACC-003 | account without opening balance (or 0) → `openingReferenceId` null, `openingBalance` zero, no `IN_BAL-` counter consumed |
| I-ACC-004 | negative opening balance → 400 `VALIDATION_ERROR`; missing `accountType` → 400 |
| I-ACC-005 | the SYNC listener throws → creation rolled back: no row, counter not advanced |
| I-ACC-006 | 20 concurrent creates of the same type → 20 distinct sequential codes (atomic counter) |
| I-ACC-007 | `PATCH` cash account: `accountType` ignored, `accountCode` unchanged, name change → `AccountRenamed(newName = name + " " + accountNumber)` |
| I-ACC-008 | expense category per type → prefixes 501 PRODUCTION … 506 OTHER, `ledgerAccountType=5`; income OPERATION `430001`, NON_OPERATION `450001`, `ledgerAccountType=4` |
| I-ACC-009 | `DELETE` expense category and income account → soft deleted, `AccountDeactivated` published, absent from lists, `ExpenseCategoryQuery.byId` shows `active=false` |
| I-ACC-010 | income `PATCH` with a different `type` → 400 `VALIDATION_ERROR` |
| I-ACC-011 | permissions: `CASH_ACCOUNT_READ` can `GET /cash-accounts/{id}`, cannot create (403) (the collection GET is billing's); `EXPENSE_READ` lists expense and income; other orgs' ids → 404 |
| I-ACC-013 | `CashAccountQuery.list(orgId)` returns the non-deleted accounts of that org only, ordered by account code (at most 1,000, DEV-A11) |
| I-ACC-012 | `CashAccountQuery/ExpenseCategoryQuery/IncomeAccountQuery.byIds` return only rows of the given org; foreign ids absent |
| I-FILE-001 | `FirebaseFileStorage` (emulator/WireMock) put → get → delete round trip; stored key is `{orgId}/{key}` |
| I-FILE-002 | key containing `..` or starting with `/` → 400 `VALIDATION_ERROR` |
| I-FILE-003 | `signedUrl` expires at the configured TTL (fixed `Clock` in PI-18; `MutableBusinessClock` in TF-1's `FakeFileStorageTest`) |

**API rows (R2B-016)** - class `IdentityApiIT` (`IT/identity/IdentityApiIT.java`), one test method per endpoint row of section 5, display name contains the id. Each method: (a) calls the row as a principal that holds exactly one of the row's
permissions (or the row's role) and asserts the success status and the response shape of the row; (b) calls it as a principal of the same org without that permission/role and asserts 403 `FORBIDDEN` (rows marked AUTHN or public: without a token, 401 `UNAUTHENTICATED` for AUTHN, 200 for public);
(c) asserts every error code that the row's "Behaviour / errors" cell names. The owning task writes the method when it creates the controller.
| ID | Section | Endpoint row | Task |
|---|---|---|---|
| IT-API-IDEN-01 | 5.2 | `POST /v1/auth/login` | PI-13 |
| IT-API-IDEN-02 | 5.2 | `POST /v1/auth/login/agent` | PI-13 |
| IT-API-IDEN-03 | 5.2 | `GET /v1/auth/user/me` | PI-13 |
| IT-API-IDEN-04 | 5.3 | `POST /v1/orgs` | PI-10 |
| IT-API-IDEN-05 | 5.3 | `PATCH /v1/orgs/{orgId}` | PI-10 |
| IT-API-IDEN-06 | 5.3 | `PATCH /v1/orgs/{orgId}/notices` | PI-10 |
| IT-API-IDEN-07 | 5.3 | `GET /v1/orgs/one?orgId=` | PI-10 |
| IT-API-IDEN-08 | 5.3 | `GET /v1/orgs?keyword=&page=&pageSize=` | PI-10 |
| IT-API-IDEN-09 | 5.3 | `GET /v1/orgs/{orgId}/settings` | PI-10 |
| IT-API-IDEN-10 | 5.3 | `GET /v1/orgs/{orgId}/settings/must-charge-for-new-connections` | PI-10 |
| IT-API-IDEN-11 | 5.3 | `POST /v1/orgs/{orgId}/settings/must-charge-for-new-connections?value=true|false` | PI-10 |
| IT-API-IDEN-12 | 5.3 | `POST /v1/orgs/{orgId}/settings/enable-migration?value=true|false` | PI-10 |
| IT-API-IDEN-13 | 5.3 | `GET /v1/packages` | PI-10 |
| IT-API-IDEN-14 | 5.4 | `POST /v1/orgs/{orgId}/users?origin=` | PI-12 |
| IT-API-IDEN-15 | 5.4 | `PATCH /v1/orgs/{orgId}/users/{id}` | PI-12 |
| IT-API-IDEN-16 | 5.4 | `POST /v1/orgs/{orgId}/users/reset-password?userId=&origin=` | PI-12 |
| IT-API-IDEN-17 | 5.4 | `GET /v1/orgs/{orgId}/users?page=&pageSize=` | PI-12 |
| IT-API-IDEN-18 | 5.4 | `GET /v1/orgs/{orgId}/users/{id}` | PI-12 |
| IT-API-IDEN-19 | 5.4 | `POST /v1/observers` | PI-12 |
| IT-API-IDEN-20 | 5.4 | `PATCH /v1/observers/{id}` | PI-12 |
| IT-API-IDEN-21 | 5.4 | `POST /v1/observers/reset-password?userId=&origin=` | PI-12 |
| IT-API-IDEN-22 | 5.4 | `GET /v1/observers` , `GET /v1/observers/{id}` | PI-12 |
| IT-API-IDEN-23 | 5.5 | `POST /v1/orgs/{orgId}/user-roles` | PI-11 |
| IT-API-IDEN-24 | 5.5 | `GET /v1/orgs/{orgId}/user-roles` | PI-11 |
| IT-API-IDEN-25 | 5.5 | `GET /v1/orgs/{orgId}/user-roles/{id}` | PI-11 |
| IT-API-IDEN-26 | 5.5 | `PATCH /v1/orgs/{orgId}/user-roles/{id}` | PI-11 |
| IT-API-IDEN-27 | 5.5 | `DELETE /v1/orgs/{orgId}/user-roles/{id}` | PI-11 |
| IT-API-IDEN-28 | 5.6 | `GET /v1/orgs/{orgId}/bill-print` | PI-14 |
| IT-API-IDEN-29 | 5.6 | `PUT /v1/orgs/{orgId}/bill-print` | PI-14 |
| IT-API-IDEN-30 | 5.7 | `GET|POST|PATCH|DELETE /v1/orgs/{orgId}/post-offices[/{id}]` | PI-15 |
| IT-API-IDEN-31 | 5.7 | `GET|POST|PATCH|DELETE /v1/orgs/{orgId}/areas[/{id}]` | PI-15 |
| IT-API-IDEN-32 | 5.7 | `GET|POST|PATCH|DELETE /v1/orgs/{orgId}/states` (villages)[/{id}]` | PI-15 |
| IT-API-IDEN-33 | 5.7 | `GET|POST|PATCH|DELETE /v1/orgs/{orgId}/streets[/{id}]` | PI-15 |
| IT-API-IDEN-34 | 5.7 | `GET|POST|PATCH|DELETE /v1/orgs/{orgId}/gn-divisions[/{id}]` | PI-15 |
| IT-API-IDEN-35 | 5.7 | `GET|POST|PATCH|DELETE /v1/orgs/{orgId}/billing-zones[/{id}]` | PI-15 |
| IT-API-IDEN-36 | 5.7 | `GET|POST|PATCH|DELETE /v1/orgs/{orgId}/valves[/{id}]` | PI-15 |
| IT-API-IDEN-37 | 5.9 | `POST /v1/orgs/{orgId}/cash-accounts` | PI-20 |
| IT-API-IDEN-38 | 5.9 | `GET /v1/orgs/{orgId}/cash-accounts/{id}` | PI-20 |
| IT-API-IDEN-39 | 5.9 | `PATCH /v1/orgs/{orgId}/cash-accounts/{id}` | PI-20 |
| IT-API-IDEN-40 | 5.9 | `POST /v1/orgs/{orgId}/expense-categories` | PI-20 |
| IT-API-IDEN-41 | 5.9 | `GET /v1/orgs/{orgId}/expense-categories`, `GET .../{id}` | PI-20 |
| IT-API-IDEN-42 | 5.9 | `PATCH /v1/orgs/{orgId}/expense-categories/{id}` | PI-20 |
| IT-API-IDEN-43 | 5.9 | `DELETE /v1/orgs/{orgId}/expense-categories/{id}` | PI-20 |
| IT-API-IDEN-44 | 5.9 | `POST /v1/orgs/{orgId}/income-accounts` | PI-20 |
| IT-API-IDEN-45 | 5.9 | `GET /v1/orgs/{orgId}/income-accounts`, `GET .../{id}` | PI-20 |
| IT-API-IDEN-46 | 5.9 | `PATCH /v1/orgs/{orgId}/income-accounts/{id}` | PI-20 |
| IT-API-IDEN-47 | 5.9 | `DELETE /v1/orgs/{orgId}/income-accounts/{id}` | PI-20 |
| IT-API-IDEN-48 | 5.8 | `GET /v1/complaint-all` | PI-15 |

### 7.3 End-to-end tests (`src/e2eTest`, real HTTP, no mocks except the external IdP)
Ids follow `E2E-<MODULE>-nn` (D-030; MODULE = PLAT or IDEN here). The v1-draft ids of this spec are kept as aliases so earlier references still resolve.
| ID | Alias (draft) | Scenario |
|---|---|---|
| E2E-IDEN-01 | E2E-ORG-001 | ADMIN token -> create org -> create role (3 permissions) -> create user -> invite event (`PasswordResetRequested`, no outbox row) -> user token (test IdP, claims) -> `GET /v1/orgs/one` returns the new org; the user can call `GET /user-roles`, cannot call `POST /v1/orgs` (403) |
| E2E-IDEN-02 | E2E-ORG-002 | Two orgs, two users: each only sees own data across users, roles, geography, bill print (6 endpoints x 2 users: 200 own / 403 `FORBIDDEN_ORG` other) |
| E2E-IDEN-03 | E2E-AUTH-001 | Full login flow with the in-memory IdP: ID token -> `/auth/login` -> custom token -> exchange for ID token with claims -> `/auth/user/me` shows permissions and org code |
| E2E-IDEN-04 | E2E-AUTH-002 | Agent login path: `/auth/login/agent` accepts AGENT, rejects USER |
| E2E-IDEN-05 | E2E-ROLE-001 | Change a role's permissions through the API -> the affected user's next request reflects it (cache eviction) within 1 second |
| E2E-IDEN-06 | E2E-USER-001 | Idempotent create: same `Idempotency-Key` twice -> one user, same response, `Idempotent-Replay: true` on the second |
| E2E-IDEN-07 | E2E-BP-001 | Configure bill print -> read back -> matches; other org unaffected |
| E2E-IDEN-08 | E2E-GEO-001 | Build the full geography tree, list by `superId`, soft delete a leaf, verify lists |
| E2E-IDEN-09 | E2E-OBS-001 (also named E2E-IDEN-OBS-001) | Observer: `GET` on any org works, `POST /users` is 403, `OPERATOR_LEDGER_ENTRY_FULL` present in `/auth/user/me` |
| E2E-IDEN-10 | E2E-MIG-001 | After PI-17: migrated sample tenant from the anonymised snapshot -> ADMIN/USER/OBSERVER tokens -> `/auth/user/me` and `GET /user-roles` match the recorded v1 responses (`golden-master/identity/*.json`) except documented diffs D-PI-01..D-PI-03 |
| E2E-IDEN-11 | - | Account masters: create a SAVING cash account with opening balance -> response has code `102001`, a recording SYNC listener received `AccountDefined` (ASSETS, `BANK_ACCOUNT`, `IN_BAL-001`); create an expense category (`501001`) and an income account (`430001`); rename -> `AccountRenamed`; delete expense category -> `AccountDeactivated`; a second org gets its own counters |
| E2E-IDEN-12 | - | `POST /v1/orgs` twice with the same `Idempotency-Key` and body -> one org, identical response, one `OrgCreated` outbox row; same key with a different body -> 409 `IDEMPOTENCY_KEY_REUSED` |
| E2E-PLAT-01 | E2E-ERR-001 | Error contract: bad payload -> problem+json with `code=VALIDATION_ERROR`, `params.fields`; 404 has `code=NOT_FOUND`; the 500 path leaks nothing |
| E2E-PLAT-02 | E2E-SEC-001 | Every route returned by `GET /v3/api-docs` (except `/v1/auth/login*`) called without a token -> 401 (route-walk test; guarantees default deny) |
| E2E-PLAT-03 | - | Outbox end to end: a committed business transaction produces an `outbox.event` row, the poller marks it published and the `ExternalEventSink` double received exactly one `EventEnvelope` with the right `eventType`; a rolled-back transaction produces nothing |
| E2E-PLAT-04 | - | Tenant isolation under load: 20 concurrent clients of two orgs on a pool of 3 connections never see a foreign row (`RlsPropertyTest` driven through HTTP) |

### 7.4 Property/contract tests
- `PermissionMatrixPropertyTest` (jqwik): random role/permission sets × handlers → allowed iff `ADMIN` or any-of intersects.
- `RlsPropertyTest`: random interleavings of tenants on a pool of 3 connections never return foreign rows.
- `OpenApiContractTest`: generated spec equals committed snapshot; all operations document 401/403 (except public) and problem+json.

### 7.5 Performance and resilience targets (k6 + JUnit load test, CI runner, Postgres in Testcontainers/compose)
Acceptance is `bash tools/ci/check-perf-baseline.sh identity` (owner TM-01; D-083): a measured p95 fails when above the target below or above 120 % of `specs/perf-baseline-identity.json`; the first accepted run writes the baseline in its own commit.
| ID | Target |
|---|---|
| P-001 | `GET /v1/orgs/{o}/billing-zones` (500 rows), 50 concurrent users, 3 min: p95 < 80 ms, p99 < 200 ms, errors < 0.1 % |
| P-002 | `GET /v1/auth/user/me` with warm principal cache: p95 < 15 ms; cold: p95 < 60 ms |
| P-003 | `POST /v1/orgs/{o}/users` (IdP stubbed) sustained 20 rps: p95 < 250 ms |
| P-004 | `TenantAwareDataSource`: exactly one `set_config` statement per checkout (asserted, PI-04); overhead p95 < 1 ms is measured and compared by `check-perf-baseline.sh identity` (PI-16) |
| P-005 | Outbox poller throughput ≥ 1 000 events/s with batch 100; lag gauge < 2 s under 200 events/s |
| P-006 | Hikari: no connection timeouts at 100 concurrent requests with pool 20 (queueing only) |
| P-007 | All Caffeine caches evicted during load → `GET /v1/auth/user/me` cold p95 < 60 ms and readiness stays UP (no external cache in the probe) |
| P-008 | IdP outage (stub 500) → `POST /users` returns 502-class problem (`UNEXPECTED_ERROR` 500 with `params.dependency=idp`), no partial DB rows |

---------------------------------------------------------------------------------------------------

## 8. Acceptance checklist (maps to Definition of Done in `00-ARCHITECTURE.md` s8)

| DoD item | Evidence for platform + identity |
|---|---|
| 1. Behaviour implemented, OpenAPI documented, permission and `@Idempotent` on every endpoint | All endpoints of section 5 exist; `app/openapi/openapi.json` committed and CI-checked; ArchUnit rules 11 and 14; every operation lists security + error responses |
| 2. `contracts/compile.sh` passes and the module uses contracts without copying them | CI job `contracts-javac`; no class of `platform.api`/`identity.api` exists in `app/src/main` except `package-info.java` |
| 3. `schema-check` passes; migrations run on an empty DB and on a migrated copy; no `ddl-auto`; RLS tests prove isolation | CI job `schema-check`; I-DB-004..010; `ddl-auto=validate` enforced by a test reading effective properties; I-RLS-*, I-TEN-*, `DatabaseRlsTest` |
| 4. Unit + integration + e2e tests (`E2E-<MODULE>-nn`) exist and pass; `ModularityTests`, `AllowedEdgesTest`, `ArchitectureTests` pass; no unregistered deviation | Sections 7.1-7.4 IDs all implemented (`SpecCoverageTest`, PI-16: every ID present as `@Tag`/`@DisplayName` and the method asserts, bytecode scan); CI job `unit-and-architecture` green; section 9 lists only registered deviations |
| 5. Golden-master cases pass or have a logged decision | E2E-IDEN-10 passes; diffs limited to D-PI-01..D-PI-03 (logged in `07-testing-and-migration.md` "Diff decisions") |
| 6. Metrics, traces, audit | I-OBS-001, I-AUD-001..003, MDC fields present in an e2e log assertion |
| 7. No stray TODO/commented code; Assumptions section current; no open STOP-AND-ASK for shipped behaviour | CI step `grep -rn "TODO\|FIXME" app/src` matches only lines containing a Jira key `SOFT-\d+` (`tools/check-todos.sh`); section 10 reviewed at PI-16 |
| Security | gitleaks + trivy green; E2E-PLAT-02; no `*` CORS in prod profile (test reads prod config) |
| Tenancy | I-RLS-*, I-RLS-RUNAS-*, I-TEN-*, `DatabaseRlsTest` |

---------------------------------------------------------------------------------------------------

## 9. Deviations

Registered in `00-ARCHITECTURE.md` s9 and relied on by this spec (nothing here is unregistered):
| Id | Used for |
|---|---|
| DEV-A03 | reference-data lists `@AllowUnbounded(max=5000)`: geography (5.7) |
| DEV-A11 | master-data lists (expense categories, income accounts here; cash accounts are billing's GET) up to 1,000 rows, and `CashAccountQuery.list` |
| DEV-A04 | internal API bulk arguments <= 2,000 ids (`UserApi.findAll`, `GeographyQuery`) |
| DEV-A05 | `GET .../user-roles` up to 500 rows |
| DEV-B01 | platform-scope escape hatch `app.scope='ALL'` with the ArchUnit allow-list of 4.3 item 5 (login, org admin, outbox, cleaners; list = `06-contracts.md` s8a) |
| DEV-B02 | `testFixtures` source set shared by all test sets |
| DEV-B03 | in-process Caffeine caches (principals, org settings, org resolution); Redis is dropped from v2.0 (D-028) |
| DEV-B04 | SYNC same-transaction events (`AccountDefined/Renamed/Deactivated`, `OrgCreated`) |
| DEV-B11 | single cross-schema FK `identity.role_permission.permission -> platform.permission(name)` |
| DEV-B12 | platform-owned schemas `outbox`, `migration`, `ops` (created by `schema/platform/V1` and `V4`) |
| DEV-B13 | per-module Flyway instances (replaces the withdrawn "single instance with module-number prefixes" of the first draft) |

Behavioural deviations from v1 (logged for `07-testing-and-migration.md` "Diff decisions"): D-PI-01 authn/authz/tenant enforcement on every endpoint (v1 never registered the guards), D-PI-02 `GET /v1/orgs` restricted, D-PI-03 strict boolean parsing - all verified in v1
(F1-F3). D-PI-13 additive checks: `ROLE_IN_USE`, `HAS_CHILDREN`, `ORIGIN_NOT_ALLOWED`; D-PI-10 compensation that deletes an IdP user created in a failed `POST /users` (v1 had the `deleteUser` line commented out, `user.service.ts:93`);
D-PI-11 atomic account-code allocation (v1 read and incremented in two unlocked statements); D-PI-12 org check on delete of expense categories and income accounts (v1 `remove(id)` ignored the org); A-IDN-06/07/11 listed in section 10. D-PI-09 is unused.

Registry (D-084 as amended in round 4: namespace `D-PI-nn` for spec 01; entries in `registry:` of `golden-master/decisions/diff-decisions.yml` with `specId: "01"`, `observable: false` until TM-09 sees the difference, D-097; checked by `node tools/check-diff-decisions.js --spec 01`):
```yaml
- {id: D-PI-01, kind: intentional,    rationale: "authn, authz and tenant isolation enforced on every endpoint; v1 never registered PrivilegeGuard/RoleGuard (F1)"}
- {id: D-PI-02, kind: intentional,    rationale: "GET /v1/orgs full list only for ADMIN/OBSERVER, others get their own org (F2)"}
- {id: D-PI-03, kind: intentional,    rationale: "boolean query parameters parsed strictly; v1 Boolean(false) was true (F3)"}
- {id: D-PI-04, kind: quirk-kept,     rationale: "Firebase Authentication stays the IdP; login flow unchanged for clients"}
- {id: D-PI-05, kind: quirk-kept,     rationale: "v1 HTTP statuses kept for v1 error codes (400, NOT_FOUND 404), D-016"}
- {id: D-PI-06, kind: intentional,    rationale: "tenant-scoped URLs /v1/orgs/{orgId}/... instead of /:orgId/...; path map in 5.1"}
- {id: D-PI-07, kind: intentional,    rationale: "reference-data reads need authentication, writes META_FULL; v1 applied no permission guard"}
- {id: D-PI-08, kind: quirk-kept,     rationale: "isReader meter-reader flag stays on the user as in v1"}
- {id: D-PI-09, kind: withdrawn,      rationale: "numbering gap; the id was never used"}
- {id: D-PI-10, kind: intentional,    rationale: "failed POST /users deletes the IdP user created in the call; v1 user.service.ts:93 had it commented out"}
- {id: D-PI-11, kind: not-observable, rationale: "atomic account-code allocation; v1 read-then-increment differs only under concurrency"}
- {id: D-PI-12, kind: intentional,    rationale: "delete of expense categories and income accounts checks the org; v1 remove(id) ignored it"}
- {id: D-PI-13, kind: intentional,    rationale: "additive checks ROLE_IN_USE, HAS_CHILDREN, ORIGIN_NOT_ALLOWED that v1 lacked"}
```

---------------------------------------------------------------------------------------------------

## 10. Assumptions and unknowns

Policy: `00-ARCHITECTURE.md` s10, D-037. `ASSUMED-DEFAULT` = implement the default behind the named property or an isolated class and name a test after the id (for example `A_IDN_11_sharedIdpEmailRejected`).
`STOP-AND-ASK = yes` = the implementer must not guess: stop the task, keep the row current and raise it to the architect. Rows A-GLB-nn, A-OPS-nn and A-PRM-nn are the seeds of `06-contracts.md` s11 that this spec depends on.
v1 evidence paths are relative to `$V1_REPO/src` (D-086). The first-draft open questions Q1-Q5 are closed here: Q1 -> D-005/PI-20, Q2 -> A-IDN-01, Q3 -> A-GLB-01/D-014, Q4 -> D-008/T0-SPIKE-A..E, Q5 -> A-IDN-02.

| Id | Assumption / unknown | Default (what the spec implements) | Source / evidence, why unverified | STOP-AND-ASK | Owner | Affected tasks |
|---|---|---|---|---|---|---|
| A-GLB-01 | The front end accepts money as strings with 2 decimals (D-014) | strings | D-014 evidence: v1 mysql2 returns DECIMAL as strings; front-end consumption not observed | no (ASSUMED-DEFAULT) | front-end | PI-03, PI-20 |
| A-GLB-02 | The front end can send `Idempotency-Key` on all state-changing calls (D-020); v1 clients do not | required, 400 `VALIDATION_ERROR` when missing | D-020; no v1 client observed | no (ASSUMED-DEFAULT) | front-end | PI-07, PI-10..PI-20 |
| A-GLB-03 | Boot 4 / Modulith 2 / Jackson 3 / Batch 6 / Security 7 API details | every snippet is PROVISIONAL; spike result decides | `06-contracts.md` s9; offline reasoning only | **yes** until all five spikes T0-SPIKE-A..E are green (closed only then) | tech lead | T0-SPIKE-A..E and every PROVISIONAL item of 3.3, 4.1-4.14 |
| A-IDN-01 | v1 org columns `registrationNumberOfDepartmentBR`, `divisionalSecretariat`, `accountId` are not set by `CreateOrgDto` and their use in reports is unknown | `''`, optional in the DTO | `organization.entity.ts`, `dto/create-org.dto.ts` (not set); usage in printouts not searched | no (ASSUMED-DEFAULT) | product | PI-10 |
| A-IDN-02 | OBSERVER semantics: all READ permissions + `OPERATOR_LEDGER_ENTRY_FULL`, passes the tenant filter for every org and relies on permissions | v1 behaviour | `auth-user-service/src/common/strategies/firebase_auth.strategy.ts:42-55` (verified by the report, item 24); whether cross-org operator-entry writes are intended is not verified | no (ASSUMED-DEFAULT) | product | PI-05, PI-10, PI-11 |
| A-IDN-03 | A Firebase Auth emulator Testcontainer is available for I-IDP-001 | WireMock stub of the Admin REST endpoints | not checked | no (ASSUMED-DEFAULT) | engineering | PI-12 |
| A-IDN-04 | An anonymised v1 snapshot exists for E2E-IDEN-10 | PI-17 delivers the mapping and reconcile queries against a synthetic fixture; E2E-IDEN-10 stays pending until the snapshot exists | 07 owns the snapshot; none present in the repository | no (ASSUMED-DEFAULT) | ops / engineering | PI-17 (tier 2 until EXT-1, A-EXT-01) |
| A-IDN-06 | Cash-account `PATCH` with `openingBalance`: v1 stores it and never posts it (`current-asset-account.service.ts` update) | stored, never posted; negative opening balance rejected on create (400) | v1 update code read; the intent is unknown | no (ASSUMED-DEFAULT) | finance | PI-20 |
| A-IDN-07 | Income-account `type` changes: v1 `PartialType(Create)` allowed it while the stored `accountCode` kept the old prefix | `type` is immutable on PATCH (400 `VALIDATION_ERROR` if different) | `income-account/dto/update-income-account.dto.ts`, service `update`; intent unknown | no (ASSUMED-DEFAULT) | finance | PI-20 |
| A-IDN-09 | v1 account codes are unique per org: v1 has no unique constraint and allocates with an unlocked read-then-increment | unique index `(org_id, account_code)`; PI-17 reports duplicates to `migration.anomaly` (ERROR) and stops that org | `org-service-id-store.repo.ts:21-48`; production data not inspected | **yes**, if duplicates are found | finance + engineering | PI-17, PI-20 |
| A-IDN-11 | One person with the same e-mail in two orgs: v1 `UserService.save` reuses the IdP user and overwrites its `orgId` claim, breaking login to the first org (`user.service.ts:60-90`) | rejected with 400 `EMAIL_ALREADY_EXIST` when the existing IdP user's claim names another non-empty org; property `softwater.identity.allow-shared-idp-email=false` | v1 code read; business intent unknown | no (ASSUMED-DEFAULT) | product | PI-12 |
| A-IDN-13 | Endpoint details of section 5 beyond F1-F12, the 141 fields, 65 permissions and 31 error codes were taken from the first draft; spot-checked in this pass: user list filter (`user.repo.ts:23-32`), area `findAll`/`update` (`area.service.ts:31-58`), complaint seeds, org-id store, account-master services | implement as written | the remaining controllers (state, street, gn-division, billing-zone, valve, org settings, observer) were not re-read | **yes**, if the implementer finds a mismatch with the v1 controller named in 1.3 | engineering | PI-10..PI-15 |
| A-PRM-01 | Permissions for v1 endpoints with empty permission lists (D-040): account masters use `CASH_ACCOUNT_*` and `EXPENSE_*`; the migration grants them to every role that uses the screen | as in 5.9 | D-040; v1 controllers have no permission metadata | no (ASSUMED-DEFAULT) | product + customer admins | PI-20, PI-17 |
| A-OPS-01 | Signed-URL TTL and storage provider | `PT15M`, Firebase Storage | D-035; the v1 constant at `auth-user-service/customer.service.ts:335` is not read here | no (ASSUMED-DEFAULT) | ops | PI-18 |
| A-OPS-03 | The gateway provides rate limiting (D-028); the application has none | yes | D-028 | no (ASSUMED-DEFAULT) | ops | platform (all) |
| A-PLT-01 | Column list of `platform.event_publication` for the pinned Modulith (archive table, `status`, `completion_attempts`) | `schema/platform/V2` as written (Modulith 1.4/2.0 from memory) | no artifact available offline | **yes** until S0-8 diffs it | tech lead | T0-SPIKE-B, PI-02, PI-06 |
| A-PLT-02 | Spring Batch 6 DDL for `platform.batch_*` | RESOLVED by D-100: `schema/platform/V3` follows the Batch 6.1.0 PostgreSQL schema with prefix (sequence `platform.batch_job_instance_seq`) | `spring-batch-core-6.1.0.jar` `schema-postgresql.sql`, S0-9 diff | no | tech lead | T0-SPIKE-C, PI-02 |
| A-PLT-03 | Production roles `softwater_owner`/`softwater_app` are created by ops with real secrets; `01-roles.sql` passwords are throw-away dev values | as stated | `00-ARCHITECTURE.md` s6 | no (ASSUMED-DEFAULT) | ops | PI-01, PI-02 |
| A-PLT-04 | Boot 4 property names for non-default schema/prefix of Modulith and Batch tables, Jackson 3 `MoneyModule`, springdoc 3 config | as in 4.2 / 4.7 / 4.12 (PROVISIONAL) | offline reasoning | **yes** until S0-6/S0-8/S0-9/S0-12 | tech lead | T0-SPIKE-A (S0-6, S0-12), T0-SPIKE-B (S0-8), T0-SPIKE-C (S0-9), PI-03, PI-06, PI-08 |
| A-PLT-05 | Other modules' SQL tolerates the extended `platform.grant_app` / `restrict_app` | registered in `06-contracts.md` s6.3 (D-059): closed | architect decision | no | architect | PI-02 |
| A-OPS-04 | Location of the read-only v1 repository for implementers (D-086) | `$V1_REPO`, default `../softwater-backend`; citations relative to `$V1_REPO/src` | D-086; 2b N2 | no (ASSUMED-DEFAULT) | tech lead | all cards citing v1 |
| A-OPS-05 | Branch protection marks the CI jobs of 4.13 as required | ops configures it; not an acceptance item (D-083) | repository settings are outside the code | no (ASSUMED-DEFAULT) | ops | PI-01, PI-02, PI-08 |
| A-PLT-07 | Overlapping files between spikes and platform tasks: `PostgresTestContainer` (PI-01 creates it with the names recorded by T0-SPIKE-C S0-15), `TenantAwareDataSource` (D prototype, PI-04 hardens), `ModularityTests`/`AllowedEdgesTest`/`@NamedInterface` package-infos (T0-SPIKE-B only) | as stated in the cards; the later merge rebases | csv has no edge B -> PI-01 or C -> PI-01 | no (ASSUMED-DEFAULT) | tech lead | PI-01, PI-04, T0-SPIKE-B..D |
| A-PLT-08 | Module-internal fakes (`FakeIdentityProvider`, PI-12) live in `testFixtures` package `com.softwater.identity.testfixtures`; `FakeConformanceTest` accepts the three module-internal fakes of 06 s10 through `MODULE_INTERNAL_FAKES` | `app/src/testFixtures/java/com/softwater/identity/testfixtures/` (R3-003) | `specs/fakes.csv` lists 42 contract fakes only | no (CONFIRMED by 06 s10) | architect | PI-12, TF-1 |
| A-PLT-06 | Secret key management for `SecretCipher`: one key from `SOFTWATER_SECRET_KEY`, no rotation in v2.0 | as stated | D-NOT-02 of 05 not read here | no (ASSUMED-DEFAULT) | ops | PI-19 |

---------------------------------------------------------------------------------------------------

## 11. Jira-ready task list (platform + identity)

Every task has a full card in section 6 (prerequisites, files, behaviour, acceptance, tests, out of scope). Estimates are ideal engineering days for one Claude Code agent session plus human review; "Prerequisites" = must be merged first
(rules P, P2, P3 of `06-contracts.md` s10; other modules wait for T0-SPIKE-A and TF-1 (fakes) as their csv prerequisites say). Ids, estimates and prerequisites equal `specs/task-dag.csv` (D-091).

| Key (local) | Title | Est. (days) | Prerequisites | Old id | Spec sections |
|---|---|---|---|---|---|
| T0-SPIKE-A | Build, Boot 4, Jackson 3, Security 7, OpenAPI, test stack (S0-1, 2, 6, 11, 12, 13) | 1.5 | - | - | 4.1, 4.4, 4.7, 4.12; 06 s9 |
| T0-SPIKE-B | Modulith and events (S0-4, 5, 8) | 1 | T0-SPIKE-A | - | 2.1, 4.8, 4.14; 06 s9 |
| T0-SPIKE-C | Batch 6, retry, Testcontainers 2 (S0-9, 10, 14, 15) | 1.5 | T0-SPIKE-A | - | 06 s9 |
| T0-SPIKE-D | Hibernate 7, JDBC, Flyway, ddl validate (S0-3, 7, 16, 17, 18) | 1.5 | T0-SPIKE-A | - | 3.0, 3.3, 4.3, 4.7; 06 s9 |
| T0-SPIKE-E | Observability, datasource-proxy, build plugins (S0-19, 20, 21) | 1 | T0-SPIKE-A | - | 4.11; 06 s9 |
| PI-01 | Repo skeleton, Gradle build, source sets, docker-compose, CI jobs (contracts-javac, unit, integration, e2e, security) | 2 | T0-SPIKE-A, T0-SPIKE-B | T1 | 4.1, 4.2, 4.13, 4.14 |
| TF-1 | Platform and identity contract fakes | 3.5 | PI-01, T0-SPIKE-A | - | 06 s10 |
| PI-02 | Platform DB baseline, per-module Flyway runner, roles, schema-check, repeatability job | 2 | PI-01, T0-SPIKE-D, T0-SPIKE-C | T2 | 3.0, 3.1, 4.13 |
| PI-03 | Shared kernel: error handler, money/paging/clock config, FinancialPeriods and TaskIds tests | 2 | PI-01, T0-SPIKE-D | T3 | 2.2, 4.5-4.7 |
| PI-04 | Tenancy: TenantContext, TenantAwareDataSource, runAs semantics, RLS tests | 2 | PI-02, PI-03, T0-SPIKE-D | T4 | 4.3 |
| PI-05 | Security: Firebase JWT resource server, permission/role authorization, CORS, test tokens | 2 | PI-03, PI-04 | T5 | 4.4, 4.5 |
| PI-06 | Events: EventPublisher (publish/publishLocal), outbox, poller, Modulith registry, metrics | 1.5 | PI-02, PI-04, T0-SPIKE-B | T6 | 4.8 |
| PI-07 | Idempotency + audit log | 1 | PI-04, PI-05 | T7 | 4.9, 4.10 |
| PI-08 | Observability + OpenAPI + contract-drift CI check | 1 | PI-05, T0-SPIKE-E, PI-07, PI-06 | T8 | 4.11, 4.12 |
| PI-09 | Identity persistence (JPA entities), seed verification, BillPrintField enum | 1.5 | PI-02, T0-SPIKE-D, PI-03 | T9 | 3.2, 3.3 |
| PI-10 | Org management, packages, settings, OrgResolver, TenantAccessFilter | 2 | PI-05, PI-06, PI-07, PI-09, TF-1 | T10 | 5.3, 4.3 |
| PI-11 | Roles/permissions + principal loader with cache eviction | 1.5 | PI-10 | T11 | 5.5, 4.4 |
| PI-12 | Users, observers, IdentityProviderPort (Firebase), UserApi | 2.5 | PI-11 | T12 | 5.4 |
| PI-13 | Auth endpoints (login, login/agent, me) + PrincipalEnricher | 1 | PI-12 | T13 | 5.2 |
| PI-14 | Bill print configuration (141 fields) + BillPrintQuery | 1 | PI-10 | T14 | 5.6 |
| PI-15 | Geography (7 resources) + complaint reference data + GeographyQuery + ComplaintMetadataQuery | 2 | PI-10 | T15 | 5.7, 5.8 |
| PI-16 | Hardening: e2e suite, performance tests, coverage gates, docs | 2 | PI-12, PI-13, PI-14, PI-15, PI-20, TM-01 | T16 | 7.3, 7.5, 8 |
| PI-17 | Identity migration mapping requirements (schema/mapping/v1-to-v2.csv (identity rows)) + reconcile queries | 1 | PI-09, PI-16, TM-06A | T17 | 1.4 |
| PI-18 | FileStorage port, Firebase adapter, FakeFileStorage | 1 | PI-03, TF-1 | - | 4.15 |
| PI-19 | SecretCipher (AES-GCM) + FakeSecretCipher | 0.5 | PI-03, TF-1 | - | 4.15 |
| PI-20 | Account masters: cash/bank accounts, expense categories, income accounts + queries + events | 2 | PI-06, PI-07, PI-09, PI-10 | - | 5.9, 3.2 |

Total of the estimates: **41.5 days** (spikes 6.5 + TF-1 3.5 + PI-01..PI-20 31.5; equal to `specs/task-dag.csv`, `06-resolutions.md` G.6).
Critical path and earliest finish: see `specs/task-dag.csv` (column `earliest_finish_day`; regenerated by `node specs/task-dag.js`).
Contract note: `OrgCreated` and the other identity events are records in `contracts/`, so the ledger and billing tasks do not wait for PI-10 (P01-22); their prerequisites are those of the csv (T0-SPIKE-A, TF-1, ...).
No calendar dates are promised here; release tiers and the calendar belong to `08-delivery-plan.md` (written by the lead from `specs/task-dag.csv`).

---------------------------------------------------------------------------------------------------

## Reconciliation log

Source: `06-reconciliation-patches.md` ("Patches for 01-platform-and-identity.md" and the coverage table) and `99-verification-report.md`. Status: APPLIED / PARTIAL / NOT-APPLICABLE.

| Finding / item | Status | Where in this spec | Note |
|---|---|---|---|
| P01-1 / V-008, V-030 (Boot 4 stance, T0-SPIKE-A..E) | PARTIAL | 4.1, 4.2, 6 `T0-SPIKE-A..E`, 10 (A-GLB-03, A-PLT-04) | pins and starters removed; every snippet marked PROVISIONAL; stays PARTIAL until the spike passes. Q4 deleted; S0-1..S0-12 verbatim |
| P01-2 / V-007, V-010, V-047 (Flyway) | APPLIED | 3.0-3.2, `schema/platform/V1..V4`, `schema/identity/V1..V4`, 6 PI-02 | per-module Flyway, integer versions, helpers from 06 s6.3; SQL executed on PostgreSQL 16 (all 8 files applied, RLS/privileges/code allocation checked) |
| P01-3 / V-011 (platform API) | APPLIED | 2.2, 4.15, 6 PI-18, PI-19, PI-03 | Java blocks deleted; package inventory; `OrgId` removed; `FileStorage`, `SecretCipher`, `FinancialPeriods` tests, `TaskIds` |
| P01-4 / V-011 (packages) | APPLIED | 2.1 | `platform.api.{files,crypto,installment,task}` added; merged `platform::api` named interface; `allowedDependencies={"platform::api"}` |
| P01-5 / V-027, V-010 (runAs, RLS helper) | APPLIED | 4.3 items 2 and 7, 7.2 (I-RLS-RUNAS-1..5), 3.1 | 06 s8 semantics; helper uses `nullif` |
| P01-6 / V-006 (account masters) | APPLIED | 1.2, 2.3, 2.4, 3.2, 5.9, 6 PI-20, 7.2 (I-ACC), 10 | Q1 removed; collection GET of cash accounts is billing's (D-051) |
| P01-7 / V-009 (events) | APPLIED | 2.4 | catalogue rows of 06 s5; `PasswordResetRequested` via `publishLocal`; "ledger (seed)" consumer deleted |
| P01-8 / V-012 (money JSON) | APPLIED | header, 2.2, 4.7, U-MONEY-003 | string with 2 decimals; Q3 deleted (A-GLB-01) |
| P01-9 / V-013, V-028 (pagination, bounded lists) | APPLIED | 4.7, 5.5 (DEV-A05), 5.7 (DEV-A03), 9, ARCH rule 13 | `@AllowUnbounded` names a Deviation |
| P01-10 / V-014, V-037 (error codes) | APPLIED | 1.3, 4.6, U-ERR-001/007 | 31 v1 codes (+ `INVALID_ORG`), 78 total, table is `06-contracts.md` s7; `PERIOD_CLOSED`/`UNBALANCED_ENTRY` removed |
| P01-11 / V-015 (cross-tenant) | APPLIED | 4.3 item 3, 5 conventions, I-TEN-007 | foreign resource id in own org -> 404 |
| P01-12 / V-016 (idempotency) | APPLIED | 4.9, 5 conventions, ARCH rule 14 | one mechanism for all modules; `VALIDATION_ERROR` for a missing key; D-020 applicability |
| P01-13 / V-017, V-038 (annotations) | APPLIED | 4.4, 4.14 rules 11, 12 | four markers; `@AuthenticatedOnly` renamed `@Authenticated`; no `@PreAuthorize` |
| P01-14 / V-023, V-049 (build, CI) | APPLIED | 4.1, 4.13, 6 PI-01, PI-02 | settings/app build, source sets, JaCoCo (D-039), `include(":contracts")`, jobs `contracts-javac` and `schema-check`; roles only from `01-roles.sql` |
| P01-15 / V-036 (task order) | APPLIED | 6 PI-03, PI-04, PI-05, PI-10 | principal types are contract types; U-ERR-003/004 in PI-05; `TenantAccessFilter` in PI-10 |
| P01-16 / V-040 (critical path) | APPLIED | 11 | computed by script from the dependency column; the "about 14 days" sentence is gone |
| P01-17 / V-041, V-028 (Redis) | APPLIED | 4.1, 4.2, 4.11, 7.5 (P-007), 9 | Redis removed; Caffeine only; rate limiting is a gateway concern (A-OPS-03) |
| P01-18 / V-047, V-048 (deviations) | APPLIED | 9 | schemas `outbox`/`migration`/`ops` and the single cross-schema FK registered (DEV-B11, DEV-B12); old Deviation 3 withdrawn |
| P01-19 / V-022 (T17) | APPLIED | 1.4, 6 PI-17 | `tools/migration/identity/` deleted; mapping requirements for `schema/mapping/v1-to-v2.csv (identity rows)` |
| P01-20 / V-024 (test ids) | APPLIED | 7.3 | `E2E-IDEN-nn` and `E2E-PLAT-nn` with a column of the old aliases |
| P01-21 / V-035 (named tests) | PARTIAL | 7.2, 7.3 | E2E-IDEN-09 (observer) kept; I-BP-005 and I-ORG-009 already existed with other content, so the round-trip tests are I-BP-006 and I-ORG-010, the `POST /v1/orgs` replay test is I-IDEM-007 (+ E2E-IDEN-12) |
| P01-22 / V-031 (T0 gate) | APPLIED | 6 `T0-SPIKE-A..E`, PI-01 prerequisite, 11 | `OrgCreated` is a contract record, so ledger does not wait for PI-10 |
| P01-23 (assumptions) | APPLIED | 10 | A-IDN-01, A-IDN-02, A-OPS-01, A-GLB-03 plus the rows this reconciliation added |

Findings of `99-verification-report.md` that name this spec:
| Finding | Status | Where | Note |
|---|---|---|---|
| V-006 | APPLIED | 5.9 | masters, events, queries done; cash collection GET owned by billing (D-051) |
| V-007 | APPLIED | 3.0-3.2, PI-02 | |
| V-008 | PARTIAL | 4.1, T0-SPIKE-A..E | PROVISIONAL until the spike passes |
| V-009 | APPLIED | 2.4, 4.3 item 5 | |
| V-010 | APPLIED | 3.1, 4.3 | |
| V-011 | APPLIED | 2.1-2.3 | |
| V-012 | APPLIED | 4.7 | |
| V-013 | APPLIED | 4.7, 9 | |
| V-014 | APPLIED | 4.6 | |
| V-015 | APPLIED | 4.3 | |
| V-016 | APPLIED | 4.9, 5 | |
| V-017 | APPLIED | 4.4, 4.14 | |
| V-022 | APPLIED | 1.4, PI-17 | |
| V-023 | APPLIED | 4.1, 4.13 | |
| V-024 | APPLIED | 7.3 | |
| V-027 | APPLIED | 4.3, 7.2 | |
| V-028 | APPLIED | 4.7, 5.5, 5.7, 9 | |
| V-030 | PARTIAL | 4.1-4.14 | PROVISIONAL markers |
| V-031 | APPLIED | 6, 11 | |
| V-035 | PARTIAL | 7.2, 7.3 | renumbered tests, see P01-21 |
| V-036 | APPLIED | 6 | |
| V-037 | APPLIED | 1.3, 4.6 | |
| V-038 | APPLIED | 4.4, 4.14 | |
| V-040 | APPLIED | 11 | |
| V-041 | APPLIED | 4.1, 4.2, 7.5 | |
| V-047 | APPLIED | 9 | |
| V-048 | APPLIED | 9 | |
| V-049 | APPLIED | 4.13 | |
| V-001..V-005, V-018..V-021, V-025, V-026, V-029, V-032..V-034, V-039, V-042..V-046, V-050 | NOT-APPLICABLE | - | owned by other specs or by 00/06 (V-042 is a wording fix in `00-ARCHITECTURE.md`) |

Round 3 (`06-resolutions.md` Part G, D-077..D-094; 2026-11-16):
| Finding / item | Status | Where in this spec | Note |
|---|---|---|---|
| G.7.1 item 1 (T0-SPIKE -> A..E) | APPLIED | header, 4.1, 6, 10, 11 | single-letter spike named where a row is specific (A-PLT-01 -> B, A-PLT-02 -> C, A-PLT-04 -> A/B/C) |
| G.7.1 item 2 / R2B-005 (D-081 JdbcClient) | APPLIED | 4.1 capability table + data access rule | no jOOQ / Spring Data JDBC mention existed in this spec; both now listed as "Not included" |
| G.7.1 item 3 (PROVISIONAL marks) | APPLIED | 3.0, 3.3, 4.2, 4.3, 4.7, 4.11, 4.12, PI-09 | each group names its spike and S0 id |
| G.7.1 item 4 / R2B-004 (D-080 spikes) | APPLIED | 6 T0-SPIKE-A..E | five self-contained cards, criteria verbatim from 06 s9, gate `Boot4SpikeReportTest -Dspike=<x>` |
| G.7.1 item 5 / R2B-001, R2B-015, R2A-013 (D-079 TF-1, one package) | APPLIED | 2.2, 6 TF-1, PI-12, PI-15, PI-18, PI-19, PI-20 | no other card creates a `Fake*` in testFixtures; local test helpers moved to `IT/.../support/` |
| G.7.1 item 6 (MutableBusinessClock) | APPLIED | 4.7, 7, U-CLOCK-001 (TF-1), I-FILE-003 | PI-03 gets U-CLOCK-002 for `BusinessClockImpl` (PI-03 cannot depend on TF-1) |
| G.7.1 item 7 / R2A-014 (D-082) | APPLIED | header, 4.9, 4.14 rule 14, 5 conventions, PI-07 | PI-07 creates `readonly-posts.txt`, `IdempotencyCoverageTest`, `ReadOnlyPostNoWriteIT` |
| G.7.1 item 8 / R2A-004 (D-077 rule 4) | APPLIED | 3.0, 4.13, PI-02, I-SCH-005 | prerequisites of PI-02/03/04/06/08/09 per csv |
| G.7.1 item 9 / R2B-009 (D-083) | APPLIED | PI-16 (G.3.2 text, HG-2), PI-01..PI-20 acceptance, 7.5 | every acceptance item is a command, named test or HG-2; P-004 now a statement-count assertion; branch protection moved to A-OPS-05 |
| G.7.1 item 9 (PI-17 TM-06A, F.2 item 1) | APPLIED | PI-17 | F.2 item 1 was already applied; EXT-1 precondition (D-092) added |
| G.7.1 item 10 (section 11) | APPLIED | 11 | ids, estimates, prerequisites equal `specs/task-dag.csv`; total 41.5 |
| G.7.1 item 11 / R2B-016 (test id per s5 row) | APPLIED | 5.2-5.9 column "Test id", 7.2 API rows, cards PI-10..PI-15, PI-20 | 48 ids `IT-API-IDEN-01..48`, class `IdentityApiIT` |
| G.7.1 item 12 (requests, A-GLB-03) | APPLIED | Requests section, A-GLB-03 | A-GLB-03 closes only when all five spikes are green |
| G.7 common (a)-(d) | APPLIED | 6, 11, header (`$V1_REPO`) | prose prerequisites replaced by ids |
| G.7 common (e) / R2A-006, R2A-007 (D-084 registry seeds) | APPLIED (round 4, R3-008) | 9 | ids D-PI-01..D-PI-13 (namespace added to D-084), seeded in `diff-decisions.yml`, spec 01 added to `tools/check-diff-decisions.js` |
| R2A-009 (X2) | APPLIED | 4.1 | `07 X2` -> TM-01 |
| R2A-010 (old ids T1..T17) | APPLIED | 6 headings | old ids kept only in the "Old id" column of 11 |
| R2A-011 (stale counts) | NOT-APPLICABLE | - | the stale numbers are in `06-contracts.md`; no DEV range text in this spec |
| R2B-003 (DAG) | APPLIED | 6, 11 | csv prerequisites copied |
| R2B-008 (external inputs) | APPLIED | PI-17, A-IDN-04 | EXT-1, tier 2 |
| R2B-018 (v1 path, D-086) | APPLIED | header, 10 (A-OPS-04) | |
| R2B-002, R2B-006, R2B-010, R2A-001..003, R2A-005, R2A-008, R2A-012, R2A-015 | NOT-APPLICABLE | - | owned by the lead or by specs 02-05, 07, contracts |
| Round 4: R3-002 (cards PI-16, PI-18, PI-19 and their table rows equal `specs/task-dag.csv`: TM-01 for PI-16, TF-1 for PI-18 and PI-19), R3-003 (`FakeIdentityProvider` in `testFixtures`), R3-006 (login handlers are the second idempotency exception class of 00 s5), R3-008 (deviation ids renamed `D-PI-01..D-PI-13`, D-084 amended, registry seeded) | APPLIED | 4.9, 4.14, PI-12, PI-16, PI-18, PI-19, 10, 11, decision log | the earlier "Difference to csv" rows are removed |

## Requests to architect

none open; see `06-resolutions.md`. The round-3 differences to `specs/task-dag.csv` and the spec-01 deviation namespace are resolved (round 4: R3-002, R3-008, D-084 amendment).
