---
id: T0-SPIKE-A
summary: Spike A: Gradle skeleton, Boot 4, Jackson 3, Security 7, springdoc 3 and test stack proof
epic: SW-2
module: platform
tier: 1
sprint: S1
due: 2026-11-20
estimate_days: 1.5
depends_on: []
blocks: [BILL-02, CUST-2, PI-01, T0-SPIKE-B, T0-SPIKE-C, T0-SPIKE-D, T0-SPIKE-E, TF-1]
labels: [v2-rewrite, platform, spike]
spec: specs/01-platform-and-identity.md
spec_sections: ["4.1", "4.4", "4.7", "4.12", "6 T0-SPIKE-A"]
contracts: [com.softwater.platform.api.money.Money, com.softwater.platform.api.security.RequiresPermission, com.softwater.platform.api.error.ErrorCode]
schema_files: []
---

## Goal

A compiling Gradle skeleton (`:contracts` + `:app`, seven empty module stubs) proves that Spring Boot 4, Jackson 3, Spring Security 7, springdoc 3.x and the test stack (REST Assured, WireMock, jqwik, ArchUnit) work together, and `docs/boot4-spike.md` records criteria S0-1, S0-2, S0-6, S0-11, S0-12 and S0-13 with pinned versions. Every later task copies version-specific code only from this record. It also creates `Boot4SpikeReportTest`, the mechanical gate of all five spikes.

## Read first

- `specs/00-ARCHITECTURE.md` s2 (technology), s8a (acceptance rule)
- `specs/00-DECISIONS.md` D-008 (stack), D-080 (five spike tasks), D-083 (mechanical acceptance)
- `specs/06-contracts.md` s9 (spike criteria table and provisional samples)
- `specs/01-platform-and-identity.md` s4.1 (build, capabilities table), s4.4 (security), s4.7 (types, `MoneyModule`), s4.12 (OpenAPI), s6 card T0-SPIKE-A, s10 rows A-GLB-03, A-PLT-04
- `specs/06-contracts.md` s6.5 (schema rules 1-6 used by `SchemaRulesSpikeTest`)
- `contracts/src/main/java/com/softwater/platform/api/money/Money.java`
- `contracts/src/main/java/com/softwater/platform/api/security/RequiresPermission.java`
- `contracts/src/main/java/com/softwater/platform/api/error/ErrorCode.java`
- `contracts/compile.sh`
- `contracts/build.gradle.kts`
- `schema/modules.txt`

## Preconditions

- No prerequisite task (first task of the plan).
- `bash contracts/compile.sh` exits 0.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `gradlew`, `gradlew.bat`, `gradle/wrapper/gradle-wrapper.jar`, `gradle/wrapper/gradle-wrapper.properties` | create | Gradle Wrapper made by `gradle wrapper` from the official Gradle distribution, with `distributionSha256Sum` set; `gradlew` is LF and executable in git; the Gradle version is a row of the version table in `docs/boot4-spike.md` (G-89) |
| `settings.gradle.kts` | create | `rootProject.name = "softwater-backend-v2"`, `include(":contracts")`, `include(":app")` |
| `app/build.gradle.kts` | create | plugins `java`, `java-test-fixtures`, `jacoco`, Spring Boot plugin, dependency management; `implementation(project(":contracts"))`; source set `integrationTest` with the `testFixtures` classpath, which spikes B..E write into (D-098; PI-01 adds `e2eTest` and the `check` wiring) |
| `gradle/libs.versions.toml` | create | every version pinned with the pin date |
| `app/src/main/java/com/softwater/{platform,identity,ledger,customers,inventory,billing,notifications}/package-info.java` | create | seven empty module stubs |
| `app/src/test/java/com/softwater/spike/Boot4SpikeReportTest.java` | create | reads `docs/boot4-spike.md`; system property `spike` selects A..E |
| `app/src/test/java/com/softwater/spike/{SchemaRulesSpikeTest,JacksonMoneySpikeTest,MockBeanReplacementSpikeTest,JqwikSpikeTest,ArchUnitSpikeTest}.java` | create | criteria S0-2, S0-6, S0-12, S0-13 |
| `app/src/test/java/com/softwater/spike/{SecuritySpikeIT,OpenApiSpikeIT,RestAssuredSpikeIT,WireMockSpikeIT}.java` | create | criteria S0-11, S0-12, S0-13 (location: see OQ-1) |
| `app/src/test/resources/spike/jwks.json` | create | WireMock JWKS fixture (RSA public key of the test signing key) |
| `docs/boot4-spike.md` | create | version table and rows S0-1, S0-2, S0-6, S0-11, S0-12, S0-13 |

## Behaviour

1. For every criterion of this spike, one row is appended to `docs/boot4-spike.md`: versions pinned with date, result `PASS` or `WAIVED D-nnn`, evidence command, required spec changes. Rows of other spikes are not edited.
2. Every version used is pinned in `gradle/libs.versions.toml` with the pin date.
3. A criterion that fails is NOT fixed inside the spike: its row names the replacement and the spec sections to change; it becomes `WAIVED` only through a new decision id present in `specs/00-DECISIONS.md`.
4. S0-1: `./gradlew build` is green on the skeleton with 7 empty modules, JDK 21, Boot 4.x, Modulith 2.x, Batch 6, Security 7, Hibernate 7, Flyway, Testcontainers 2.x, ArchUnit, jqwik, springdoc 3.x; the doc lists the versions.
5. S0-2: `bash contracts/compile.sh` exits 0 and `./gradlew :app:dependencies` lists project `:contracts`; `SchemaRulesSpikeTest` implements rules 1-6 of `06-contracts.md` s6.5 and reports 0 violations on `schema/` (PI-02 re-uses the rule code in `tools/ci/check-schema.sh`).
6. S0-6: `JacksonMoneySpikeTest` - the Jackson 3 module serialises `Money` as `"12.50"`, reads `12.5` and `"12.5"`, rejects `"abc"` with HTTP 400 and problem+json `code=VALIDATION_ERROR`; `Instant` and `OffsetDateTime` serialise as ISO-8601 strings.
7. S0-11: `SecuritySpikeIT` - the resource server accepts a Firebase-style JWT (issuer `https://securetoken.google.com/{projectId}` + audience `{projectId}`) against the WireMock JWKS; a method annotated `@RequiresPermission` is enforced through an `AuthorizationManager`; missing token gives 401 and missing permission 403, both `application/problem+json`.
8. S0-12: `OpenApiSpikeIT` - springdoc 3.x serves `/v3/api-docs` containing the path of a test-only probe controller; `MockBeanReplacementSpikeTest` uses the replacement for `@MockBean`/`@SpyBean` named in the doc.
9. S0-13: one green class each - `RestAssuredSpikeIT` (POST JSON, assert body), `WireMockSpikeIT` (stub a JWKS and a JSON body), `JqwikSpikeTest` (one property, 1,000 tries), `ArchUnitSpikeTest` (one rule). A failing library is replaced in the doc by the working alternative and the affected spec sections are listed.
10. `Boot4SpikeReportTest` with `-Dspike=<letter>` fails when a row of that spike is missing, is neither `PASS` nor `WAIVED D-nnn`, names a decision id absent from `specs/00-DECISIONS.md`, or names a test class that does not exist.

## Interfaces

- No endpoint, event or table. A probe controller exists only in test sources.
- Contract types used read-only: `Money`, `RequiresPermission`, `ErrorCode` (files listed under Read first).

## Acceptance criteria

- [ ] `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=A` exits 0 (every row of spike A is `PASS` or `WAIVED D-nnn` with the id present in `specs/00-DECISIONS.md`; every named test class exists and is green).
- [ ] `./gradlew build` exits 0.
- [ ] `bash contracts/compile.sh` exits 0.

## Tests to write

- Unit: `Boot4SpikeReportTest`, `SchemaRulesSpikeTest`, `JacksonMoneySpikeTest`, `MockBeanReplacementSpikeTest`, `JqwikSpikeTest`, `ArchUnitSpikeTest` (assertions as in Behaviour 4-9).
- Spring context: `SecuritySpikeIT`, `OpenApiSpikeIT`, `RestAssuredSpikeIT`, `WireMockSpikeIT`.

## Out of scope

- Any business endpoint or module code.
- Source set `e2eTest`, the `check` wiring of `integrationTest`, `copyMigrations`, JaCoCo gates, CI (PI-01). This task only declares the `integrationTest` source set so spikes B..E can add classes to it.
- Modulith verification (T0-SPIKE-B), Batch/retry/Testcontainers (T0-SPIKE-C), Hibernate/Flyway/JDBC (T0-SPIKE-D), observability and build plugins (T0-SPIKE-E).

## Assumptions and open questions

- A-GLB-03 (spec 01 s10): Boot 4 / Modulith 2 / Jackson 3 / Batch 6 / Security 7 API details are PROVISIONAL; this spike decides them. Default: record the observed result. STOP-AND-ASK: yes - a criterion that cannot be met is recorded with a proposed replacement and raised to the tech lead; never silently swap a library.
- A-PLT-04 (spec 01 s10): Jackson 3 `MoneyModule` and springdoc 3 configuration names are unverified. Default: as in s4.7 / s4.12. STOP-AND-ASK: yes until S0-6 and S0-12 are recorded.
- Resolved (D-098): this task declares the `integrationTest` source set (for spikes B..E), but its own four `*SpikeIT` classes stay under `app/src/test/java/com/softwater/spike/`, because `integrationTest` is not wired into `check` until PI-01 and the acceptance commands of this task are `./gradlew test` and `./gradlew build`.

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

Spike tasks: "T0-SPIKE" in the last rule above means the five tasks T0-SPIKE-A..E (D-080); a criterion that fails is recorded, not fixed, in this task.

## Subtasks

None: the estimate (1.5 d) is below 2 days (09 s2 item 12); the task is one pull request.
