---
id: TF-1
summary: Platform and identity contract fakes (21) with FakeConformanceTest
epic: SW-2
module: testing
tier: 1
sprint: S3
due: 2026-12-04
estimate_days: 3.5
depends_on: [PI-01, T0-SPIKE-A]
blocks: [BILL-07, BILL-08, BILL-09, BILL-10, BILL-11, BILL-12, BILL-13, BILL-14, BILL-15, BILL-16, BILL-17, BILL-18, BILL-19, BILL-20, BILL-21, BILL-22, BILL-23, BILL-24, BILL-25, BILL-26, BILL-31, CUST-10A, CUST-10B, CUST-11, CUST-12, CUST-13, CUST-14, CUST-15, CUST-16, CUST-17, CUST-18, CUST-19, CUST-2, CUST-3, CUST-4, CUST-5, CUST-6, CUST-7, CUST-8, CUST-9, INV-2, INV-3, INV-4, INV-5, INV-6, INV-7, INV-8, INV-9, LG-10, LG-11, LG-14, LG-2, LG-3, LG-4, LG-5, LG-6, LG-7, LG-8, LG-9, NOT-1, NOT-2, NOT-3, NOT-4, NOT-5, NOT-6, PI-10, PI-18, PI-19, TF-2, TF-4, TM-01]
labels: [v2-rewrite, testing, fakes]
spec: specs/01-platform-and-identity.md
spec_sections: ["2.2", "2.3", "4.7", "4.15", "6 TF-1"]
contracts: [com.softwater.platform.api.event.EventPublisher, com.softwater.platform.api.tenant.TenantContext, com.softwater.platform.api.time.BusinessClock, com.softwater.platform.api.files.FileStorage, com.softwater.platform.api.crypto.SecretCipher, com.softwater.platform.api.audit.AuditLog, com.softwater.platform.api.security.PrincipalLoader, com.softwater.platform.api.tenant.OrgResolver, com.softwater.platform.api.security.PrincipalEnricher, com.softwater.platform.api.task.TaskRetryHandler, com.softwater.platform.api.event.ExternalEventSink, com.softwater.identity.api.OrgQuery, com.softwater.identity.api.UserApi, com.softwater.identity.api.RoleQuery, com.softwater.identity.api.GeographyQuery, com.softwater.identity.api.BillPrintQuery, com.softwater.identity.api.CashAccountQuery, com.softwater.identity.api.ExpenseCategoryQuery, com.softwater.identity.api.IncomeAccountQuery, com.softwater.identity.api.ComplaintMetadataQuery, com.softwater.identity.api.GeographyReferenceGuard]
schema_files: []
subtasks:
  - { id: TF-1.1, summary: "Event publisher, tenant context, clock and audit fakes with their tests", estimate_days: 1 }
  - { id: TF-1.2, summary: "File storage, cipher, principal, org resolver, enricher, retry, sink fakes and TestPrincipals", estimate_days: 1 }
  - { id: TF-1.3, summary: "Ten identity query and guard fakes with FakeUserApiTest", estimate_days: 1 }
  - { id: TF-1.4, summary: "FakeConformanceTest, base test classes and the fake fallback auto-configuration", estimate_days: 0.5 }
---

## Goal

Every platform and identity contract interface has one in-memory fake in `testFixtures` (21 fakes listed in `specs/fakes.csv` with owner TF-1), plus `TestPrincipals`, so ledger, customers, billing, inventory and notifications tasks can test against them before the real implementations exist. `FakeConformanceTest` keeps the fakes complete and registered.

## Read first

- `specs/00-ARCHITECTURE.md` s4 (module rules), s9 DEV-B02 (shared `testFixtures`)
- `specs/00-DECISIONS.md` D-079 (fake ownership), D-033 (Asia/Colombo)
- `specs/01-platform-and-identity.md` s2.2 (platform API table), s2.3 (identity API behaviour notes), s4.7 (clock), s4.15 (file storage and cipher rules), s6 card TF-1, s7.1 U-CLOCK-001, U-CIPHER-001..003, s7.2 I-FILE-001..003
- `specs/06-contracts.md` s10 (fakes table, package rule, module-internal port fakes)
- `specs/fakes.csv` (rows with `owner_task` TF-1)
- `contracts/src/main/java/com/softwater/platform/api/event/EventPublisher.java`
- `contracts/src/main/java/com/softwater/platform/api/tenant/TenantContext.java`
- `contracts/src/main/java/com/softwater/platform/api/time/BusinessClock.java`
- `contracts/src/main/java/com/softwater/platform/api/files/FileStorage.java`
- `contracts/src/main/java/com/softwater/platform/api/crypto/SecretCipher.java`
- `contracts/src/main/java/com/softwater/platform/api/security/UserPrincipal.java`
- every other interface of the front matter (one file per interface under contracts/src/main/java/com/softwater/platform/api and .../identity/api)

## Preconditions

- PI-01 DONE: `./gradlew build` exits 0 (the `java-test-fixtures` plugin and source sets exist).
- T0-SPIKE-A DONE.
- `bash contracts/compile.sh` exits 0.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `app/src/testFixtures/java/com/softwater/platform/testfixtures/{FakeEventPublisher,FakeTenantContext,MutableBusinessClock,FakeFileStorage,FakeSecretCipher,FakeAuditLog}.java` | create | platform fakes |
| `app/src/testFixtures/java/com/softwater/platform/testfixtures/{FakePrincipalLoader,FakeOrgResolver,FakePrincipalEnricher,FakeTaskRetryHandler,FakeExternalEventSink,TestPrincipals}.java` | create | platform fakes and principal builder |
| `app/src/testFixtures/java/com/softwater/identity/testfixtures/{FakeOrgQuery,FakeUserApi,FakeRoleQuery,FakeGeographyQuery,FakeBillPrintQuery}.java` | create | identity fakes |
| `app/src/testFixtures/java/com/softwater/identity/testfixtures/{FakeCashAccountQuery,FakeExpenseCategoryQuery,FakeIncomeAccountQuery,FakeComplaintMetadataQuery,FakeGeographyReferenceGuard}.java` | create | identity fakes |
| `app/src/test/java/com/softwater/platform/testfixtures/{MutableBusinessClockTest,FakeConformanceTest,FakeEventPublisherTest,FakeFileStorageTest,FakeSecretCipherTest}.java` | create | `MutableBusinessClockTest` and the four classes `FakeConformanceTest`, `FakeEventPublisherTest`, `FakeFileStorageTest`, `FakeSecretCipherTest` (see Files note) |
| `app/src/test/java/com/softwater/identity/testfixtures/FakeUserApiTest.java` | create | class `FakeUserApiTest` |
| `app/src/testFixtures/java/com/softwater/testsupport/{AbstractIntegrationTest,AbstractE2ETest}.java` | create | base classes named in spec 01 s7: `AbstractIntegrationTest` (Spring Boot test on `PostgresTestContainer` of PI-01, `MutableBusinessClock`, `TestPrincipals` tokens); `AbstractE2ETest` (packaged app on a random port, same container and tokens). Within the TF-1 estimate (D-098) |
| `app/src/testFixtures/java/com/softwater/testsupport/FakeContractsAutoConfiguration.java` | create | fallback beans: registers a contract fake only when the context has no other bean of that contract (Behaviour 8, D-098) |
| `app/src/testFixtures/resources/META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports` | create | one line `com.softwater.testsupport.FakeContractsAutoConfiguration` |
| `app/src/test/java/com/softwater/testsupport/FakeContractsAutoConfigurationTest.java` | create | `ApplicationContextRunner` test of Behaviour 8 |
| `app/src/integrationTest/java/com/softwater/testsupport/AbstractIntegrationTestSmokeIT.java` | create | subclass of `AbstractIntegrationTest`: context starts, `MutableBusinessClock` readable, Behaviour 9 probe |

## Behaviour

1. Each fake implements every method of its contract in memory, supports scripted returns and records calls; no contract type is re-created or copied.
2. `FakeEventPublisher` lists `published()` and `local()` events separately and offers failure injection for SYNC rollback tests.
3. `MutableBusinessClock` implements `BusinessClock`, adds `set(Instant)`, `advance(Duration)`, `asClock()`, zone `Asia/Colombo`; it is the only clock fake (`MutableClock` is retired).
4. `FakeFileStorage` stores objects under `{orgId}/{key}` and rejects a key containing `..` or starting with `/` with `BusinessException(VALIDATION_ERROR)` (400), as spec 01 s4.15.
5. `FakeSecretCipher` is reversible and never returns the plaintext as ciphertext.
6. `TestPrincipals` builds `UserPrincipal`s for ADMIN, OBSERVER (29 permissions: 28 READ + `OPERATOR_LEDGER_ENTRY_FULL`), USER with a given permission set, and AGENT.
7. `FakeConformanceTest` scans the `testFixtures` source set: every `Fake*` class implements all abstract methods of its interface, lives in `com.softwater.<m>.testfixtures` of the defining module and appears in `specs/fakes.csv`; a missing or unlisted fake fails the test. Fakes of TF-2, CUST-2 and TF-4 are checked once they exist. The three module-internal port fakes of `06-contracts.md` s10 (IdP port fake of PI-12, SMS and e-mail sender port fakes of NOT-3) are accepted through the constant `MODULE_INTERNAL_FAKES`.

8. `FakeContractsAutoConfiguration` (test classpath only; `testFixtures` is never on the production runtime classpath) contributes a `BeanDefinitionRegistryPostProcessor`. After all other bean definitions are registered, it scans the packages `com.softwater.*.testfixtures` for classes named `Fake*`. For each interface a fake implements whose package contains `.api`, it registers the fake (constructor autowiring) only when the registry holds no bean of that interface. So a module integration test starts even when the real implementation of a contract it injects (for example `UserApi`, PI-12; `FileStorage`, PI-18) is not merged yet, and the real bean wins once it exists. Module-internal port fakes are not registered (their interfaces are not in an `api` package). This covers the fakes of TF-2, CUST-2 and TF-4 without changes to those tasks. A test that asserts calls on a fake or scripts its returns declares that fake as a `@Primary` bean in its own `@TestConfiguration` (D-098).
9. Principals in integration and e2e tests: with property `softwater.test.principal-loader=fake` (the default set by `AbstractIntegrationTest` and `AbstractE2ETest`), `FakePrincipalLoader` is a `@Primary` bean and `bearer(UserPrincipal)` of the base classes registers the principal in it under its `sub` and org code before returning a token signed by the WireMock JWKS; so module tests authenticate the same way before and after the real `PrincipalLoaderImpl` (PI-11) is merged. A test that exercises the real loader sets `softwater.test.principal-loader=real` with `@TestPropertySource` and seeds `identity.app_user` itself (D-098).

## Interfaces

- The 21 contract interfaces in the front matter (source paths under `contracts/src/main/java/com/softwater/...`).
- No endpoint, event or table.

## Acceptance criteria

- [ ] `./gradlew test --tests '*FakeConformanceTest'` exits 0.
- [ ] `./gradlew test --tests '*MutableBusinessClockTest'` exits 0 (U-CLOCK-001: 2026-12-31T20:00Z is 2027-01-01 in Asia/Colombo).
- [ ] `./gradlew test --tests '*FakeEventPublisherTest' --tests '*FakeUserApiTest'` exits 0.
- [ ] `./gradlew test --tests '*FakeFileStorageTest' --tests '*FakeSecretCipherTest'` exits 0 (cases I-FILE-001..003 and U-CIPHER-001..003 run against the fakes, same ids as `@Tag`).
- [ ] `./gradlew integrationTest --tests '*AbstractIntegrationTestSmokeIT'` exits 0 (a subclass starts the context against `PostgresTestContainer` and reads `MutableBusinessClock`).
- [ ] `./gradlew integrationTest --tests '*AbstractIntegrationTestSmokeIT'` also asserts Behaviour 9: a token from `bearer(TestPrincipals.admin(org))` reaches a probe endpoint as that principal while a real `PrincipalLoader` bean is present in the context.
- [ ] `./gradlew test --tests '*FakeContractsAutoConfigurationTest'` exits 0 (without a `UserApi` bean the context gets `FakeUserApi`; with a user-defined `UserApi` bean that bean is kept and no fake is added; a module-internal port fake is never registered).

## Tests to write

- `FakeConformanceTest` (unit, reflection over `testFixtures`).
- `MutableBusinessClockTest` - U-CLOCK-001.
- `FakeEventPublisherTest` - published vs local lists, failure injection.
- `FakeUserApiTest` - create/find/displayNames/findAll behaviour of spec 01 s2.3 (missing ids absent; more than 2,000 ids gives `IllegalArgumentException("chunk too large")`).
- `FakeFileStorageTest` - I-FILE-001 (round trip under `{orgId}/{key}`), I-FILE-002 (`..` or leading `/` gives 400 `VALIDATION_ERROR`), I-FILE-003 (signed URL expires at TTL, driven by `MutableBusinessClock`).
- `FakeSecretCipherTest` - U-CIPHER-001 (round trip), U-CIPHER-002 (two encryptions differ), U-CIPHER-003 (tampered text fails).
- `FakeContractsAutoConfigurationTest` (unit, `ApplicationContextRunner`): methods `registersFakeWhenContractMissing`, `keepsRealBeanWhenPresent`, `ignoresModuleInternalPortFakes`.

## Out of scope

- Ledger, customers, inventory fakes (TF-2, CUST-2, TF-4).
- Module-internal port fakes: the IdP port fake is PI-12, SMS and e-mail sender fakes are NOT-3.
- Real implementations (PI-03..PI-20).

## Assumptions and open questions

- OQ-1 (this brief): the cards do not fix the TTL source of `FakeFileStorage.signedUrl` when no ttl is passed. Default: `PT15M` (spec 01 s4.15, D-035). STOP-AND-ASK: no.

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
| TF-1.1 | Event publisher, tenant context, clock and audit fakes with their tests | 1 d | `./gradlew test --tests '*MutableBusinessClockTest' --tests '*FakeEventPublisherTest'` exits 0 |
| TF-1.2 | File storage, cipher, principal, org resolver, enricher, retry, sink fakes and TestPrincipals | 1 d | `./gradlew test --tests '*FakeFileStorageTest' --tests '*FakeSecretCipherTest'` exits 0 |
| TF-1.3 | Ten identity query and guard fakes with FakeUserApiTest | 1 d | `./gradlew test --tests '*FakeUserApiTest'` exits 0 |
| TF-1.4 | FakeConformanceTest, base test classes and the fake fallback auto-configuration | 0.5 d | `./gradlew test --tests '*FakeConformanceTest' --tests '*FakeContractsAutoConfigurationTest'` exits 0 and `FakeConformanceTest` fails when a fake is removed from `specs/fakes.csv` |
