# Spring Boot 4 compatibility spikes

## Pinned versions

Pins recorded on 2026-12-08. The Gradle version catalog pins the Spring Boot and Modulith BOMs and the dependencies outside them. Managed versions below were resolved through the Spring Boot BOM.

| Component | Version | Pin source |
| --- | --- | --- |
| Gradle Wrapper | 9.3.1 | `gradle-wrapper.properties`. The distribution and generated wrapper JAR match [the published checksums](https://gradle.org/release-checksums/#v9.3.1). |
| Java | 21 | Gradle toolchain. Verified with Temurin 21.0.13.1. The wrapper also starts on Java 25.0.2. |
| Spring Boot | 4.2.0 | Spring Boot plugin and BOM |
| Spring dependency management plugin | 1.1.7 | Version catalog |
| Spring Framework | 7.1.0 | Boot BOM |
| Spring Security | 7.2.0 | Boot BOM |
| Spring Batch | 6.1.0 | Boot BOM |
| Spring Modulith | 2.2.0 | Modulith BOM |
| Jackson | 3.1.8 | Boot BOM |
| Hibernate ORM | 7.4.15.Final | Boot BOM |
| Flyway | 12.11.0 | Boot BOM |
| Testcontainers | 2.0.5 | Boot BOM |
| JUnit Jupiter and Platform | 6.1.3 | Boot BOM (D-099) |
| AssertJ | 3.27.7 | Boot BOM |
| springdoc-openapi | 3.2.1 | Version catalog |
| Firebase Admin | 9.12.0 | Version catalog |
| REST Assured | 7.0.0 | Version catalog |
| WireMock standalone | 3.13.2 | Version catalog |
| jqwik | 1.10.2 | Version catalog |
| ArchUnit | 1.5.1 | Version catalog |
| JaCoCo | 0.8.14 | Version catalog |
| Foojay toolchain resolver | 1.0.0 | `settings.gradle.kts`. Downloads the JDK 21 toolchain when none is installed. |

## T0-SPIKE-A

Use fully qualified class names in the Tests column. `Boot4SpikeReportTest` runs the named classes with the JUnit Platform. Use `—` for a criterion with command-only evidence.

| Criterion | Result | Tests | Evidence | Required spec changes |
| --- | --- | --- | --- | --- |
| S0-1 | PASS | — | `./gradlew build` | None. See the version table. The spike archive is a plain JAR. PI-01 supplies the application entry point. |
| S0-2 | PASS | `com.softwater.spike.SchemaRulesSpikeTest` | `bash contracts/compile.sh` (169 files), `./gradlew :app:dependencies` (contains `project :contracts`), `./gradlew test --tests '*SchemaRulesSpikeTest'` (zero violations) | None |
| S0-6 | PASS | `com.softwater.spike.JacksonMoneySpikeTest` | `./gradlew test --tests '*JacksonMoneySpikeTest'` | Use `tools.jackson.databind.module.SimpleModule` with `ValueSerializer` and `ValueDeserializer` in spec 01 §4.7. A module bean is registered on Boot's `JsonMapper`. |
| S0-11 | PASS | `com.softwater.spike.SecuritySpikeIT` | `./gradlew test --tests '*SecuritySpikeIT'` | In spec 01 §4.4, use `AuthorizationManagerBeforeMethodInterceptor` with an annotation pointcut. Configure `NimbusJwtDecoder` using `JwtValidators.createDefaultWithIssuer` and `JwtAudienceValidator`. |
| S0-12 | PASS | `com.softwater.spike.OpenApiSpikeIT`, `com.softwater.spike.MockBeanReplacementSpikeTest` | `./gradlew test --tests '*OpenApiSpikeIT' --tests '*MockBeanReplacementSpikeTest'` | Use `org.springdoc:springdoc-openapi-starter-webmvc-ui` for spec 01 §4.12. Replace `@MockBean` and `@SpyBean` with Framework's `@MockitoBean` and `@MockitoSpyBean` from `org.springframework.test.context.bean.override.mockito`. The Spring test extension runs on Boot-managed Jupiter 6 (D-099). |
| S0-13 | PASS | `com.softwater.spike.RestAssuredSpikeIT`, `com.softwater.spike.WireMockSpikeIT`, `com.softwater.spike.JqwikSpikeTest`, `com.softwater.spike.ArchUnitSpikeTest` | `./gradlew test --tests '*RestAssuredSpikeIT' --tests '*WireMockSpikeIT' --tests '*JqwikSpikeTest' --tests '*ArchUnitSpikeTest'` | In spec 01 §4.1, use REST Assured's `ObjectMapperType.JACKSON_3` for explicit Jackson 3 mapping and `org.wiremock:wiremock-standalone` to keep WireMock's server dependencies isolated. |

### Verified build and test APIs

- Boot 4 uses `spring-boot-starter-webmvc`, `spring-boot-starter-security-oauth2-resource-server`, and `spring-boot-starter-webmvc-test`. The last provides `org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc`.
- `org.springframework.boot.test.web.server.LocalServerPort` supplies the random HTTP port used by the OpenAPI and REST Assured probes.
- The resource-server probe generates an RSA signing key in memory and publishes its public JWKS through WireMock. The separate checked-in fixture contains public key material for the WireMock proof.
- The schema test scans each module's migrations together for RLS coverage. It treats a UUID `org_id` primary key as non-null and verifies that duplicate migration versions fail.
- `integrationTest` can use `testFixtures` and ordinary test dependencies. PI-01 owns wiring it into `check`.

## T0-SPIKE-B

Spring Boot 4.2.0, Spring Modulith 2.2.0, and Testcontainers 2.0.5 use the pins recorded on 2026-12-08 above.

| Criterion | Result | Tests | Evidence | Required spec changes |
| --- | --- | --- | --- | --- |
| S0-4 | PASS | `com.softwater.architecture.ModularityTests`, `com.softwater.architecture.ModularityNegativeTest` | `./gradlew test --tests '*ModularityTests' --tests '*ModularityNegativeTest'`. All 14 platform API packages merge into `platform::api`, including contract types from the contracts JAR. The isolated `customers` fixture's reference to `billing.internal` makes `verify()` throw. | None. |
| S0-5 | PASS | `com.softwater.architecture.AllowedEdgesTest` | `./gradlew test --tests '*AllowedEdgesTest'`. The seven declared dependency sets resolved by Modulith match `allowed-edges.csv`. | None. |
| S0-8 | PASS | `com.softwater.spike.ModulithEventsSpikeIT` | `./gradlew integrationTest --tests '*ModulithEventsSpikeIT'`. PostgreSQL 16 confirmed the nine column names, types, and nullability of `platform.event_publication` against V2. The pinned JDBC JAR's `schemas/v2/schema-postgresql.sql` and `schemas/v2/schema-postgresql-archive.sql` both have zero column differences from V2 after accounting for PostgreSQL's `TIMESTAMP WITH TIME ZONE` and `INT` aliases. The async listener read committed publisher data and completed the registry entry. The synchronous listener shared the publisher transaction and its exception rolled back both writes. | In spec 01 §4.2, use `spring.modulith.events.jdbc.schema=platform` and set `spring.modulith.events.jdbc.schema-initialization.enabled=false` for Flyway-managed DDL. V2 needs zero column changes. |

## T0-SPIKE-D

Verified 2026-12-10 with the 2026-12-08 version catalog and BOM pins. The data-layer probes ran on Temurin 21.0.13.1, Boot 4.2.0, Spring Framework 7.1.0, Batch 6.1.0, Hibernate ORM 7.4.15.Final, Flyway 12.11.0, HikariCP 7.1.0, PostgreSQL JDBC 42.7.14 and Testcontainers 2.0.5. The `postgres:16` container reported PostgreSQL 16.16.

| Criterion | Result | Tests | Evidence | Required spec changes |
| --- | --- | --- | --- | --- |
| S0-3 | PASS | `com.softwater.spike.FlywaySpikeIT`, `com.softwater.spike.SchemaRulesSpikeTest` | `./gradlew integrationTest --tests '*SpikeIT'` and `./gradlew test --tests '*Boot4SpikeReportTest' -Dspike=D` | None. Seven schema-local histories validate. Applying platform V2 leaves identity's applied version at V1. |
| S0-7 | PASS | `com.softwater.spike.TenantRunAsSpikeIT` | `./gradlew integrationTest --tests '*SpikeIT'` | None. I-RLS-RUNAS-4 runtime half verified here; the ArchUnit allow-list half is ARCH rule 9, verified by PI-04. |
| S0-16 | PASS | `com.softwater.spike.HibernateConverterSpikeIT` | `./gradlew integrationTest --tests '*SpikeIT'` | None. Brief gap G-92 authorizes the test-only `JpaSpikeEntities.MoneySample` mapping of `identity.package.rental` (`numeric(20,2)`) for the `12.50` round-trip. The UUID sample uses `migration.run.id` from platform V4. Hibernate validates all six column families with `spring.jpa.hibernate.ddl-auto=validate`. |
| S0-17 | PASS | `com.softwater.spike.JdbcClientSpikeIT` | `./gradlew integrationTest --tests '*SpikeIT'` | None. `NamedParameterJdbcTemplate.batchUpdate` reported 1 for each of 1,000 journal inserts. `JdbcClient` locked account rows in ID order and read the latest visible journal line per account with `distinct on`. |
| S0-18 | PASS | `com.softwater.spike.JpaPropertiesSpikeIT` | `./gradlew integrationTest --tests '*SpikeIT'` | In spec 01 §3.3, use `spring.jpa.open-in-view=false`, `spring.jpa.properties.hibernate.jdbc.time_zone=UTC` and `spring.jpa.properties.hibernate.cache.use_second_level_cache=false` as the Boot configuration keys. |

## T0-SPIKE-C

Verified on 2026-12-10 with the 2026-12-08 catalog and Boot BOM pins above: Spring Batch 6.1.0, Spring Framework 7.1.0, and Testcontainers 2.0.5. The PostgreSQL image is `postgres:16` per spec 07 §1.5.

| Criterion | Result | Tests | Evidence | Required spec changes |
| --- | --- | --- | --- | --- |
| S0-9 | PASS | `com.softwater.spike.BatchTenantSpikeIT` | `./gradlew integrationTest --tests '*BatchTenantSpikeIT'` | None (fixed by D-100) |
| S0-10 | PASS | `com.softwater.spike.RetrySpikeTest` | `./gradlew test --tests '*RetrySpikeTest'` | In `02-ledger.md` §5.1 line 235 and `04-billing.md` §5.3 line 255, name Framework 7 core retry and show `org.springframework.core.retry.RetryTemplate.invoke` with `RetryPolicy`. Set `maxRetries(2)` for three total attempts. For billing, use a 500 ms delay and a multiplier of 2, include transient database failures, and exclude `BusinessException`. |
| S0-14 | PASS | `com.softwater.spike.BatchControlSpikeIT` | `./gradlew integrationTest --tests '*BatchControlSpikeIT'` | In spec 07 §1.1 rule 4, use `org.springframework.batch.test.JobOperatorTestUtils.startJob` for the integration tests in §1.4. In spec 04 §§5.3–5.4, use `JobOperator.restart(JobExecution)` and `JobOperator.stop(JobExecution)`. |
| S0-15 | PASS | `com.softwater.spike.TestcontainersSpikeIT` | `./gradlew integrationTest --tests '*TestcontainersSpikeIT'` | In spec 07 §1.5 and PI-01, use `new org.testcontainers.postgresql.PostgreSQLContainer("postgres:16")` and `org.testcontainers.lifecycle.Startables.deepStart(...).join()`. Copy `docker/postgres/init/01-roles.sql` into `/docker-entrypoint-initdb.d/` before startup. The Apache Kafka class is `org.testcontainers.kafka.KafkaContainer` from `org.testcontainers:testcontainers-kafka`. |

- **DDL comparison.** V3 matches all six tables and three sequences in `org/springframework/batch/core/schema-postgresql.sql` from `spring-batch-core-6.1.0.jar`. The normalized diff is empty after accounting for the table prefix, constraint names, explicit `DEFAULT NULL` clauses, and the Softwater grant call. D-100 changed the job-instance sequence from `platform.batch_job_seq` to `platform.batch_job_instance_seq`.
- **Tenant chunks.** `JdbcDefaultBatchConfiguration.getTablePrefix()` configures `platform.batch_`. `TaskExecutorPartitionHandler` runs two workers whose execution contexts carry separate `orgId` values. The test-local listener binds the tenant around the chunk transaction because Batch 6 calls `beforeChunk(Chunk)` after reading. Both workers write as `softwater_app`. Each tenant sees only its own committed row, and a connection without a tenant sees zero rows. For Boot-managed JDBC Batch configuration, `spring-boot-starter-batch-jdbc` supplies `spring.batch.jdbc.table-prefix` and `spring.batch.jdbc.initialize-schema`. [Spring Boot 4.2 Batch reference](https://docs.spring.io/spring-boot/reference/io/spring-batch.html)
- **Job control.** A latch keeps the first chunk in flight until the operator requests a stop. The first chunk commits and the job reaches `STOPPED` before the second chunk. In the restart test the second chunk rolls back after a write, and the new execution of the same job instance resumes from the first item of that chunk.
- **Container APIs.** The PostgreSQL startup probe verifies both roles and their privileges. The Kafka class name was verified against the module documentation. [Testcontainers Kafka module](https://java.testcontainers.org/modules/kafka/)

## T0-SPIKE-E

| Criterion | Result | Tests | Evidence | Required spec changes |
| --- | --- | --- | --- | --- |
| S0-19 | PASS | `com.softwater.spike.ObservabilitySpikeIT` | `./gradlew integrationTest --tests '*ObservabilitySpikeIT'`. Pins checked on 2026-12-10: Spring Boot 4.2.0, Micrometer and Prometheus registry 1.18.0, Micrometer Tracing 1.8.0, OpenTelemetry 1.68.0, Logback 1.6.6 and WireMock 3.13.2. The scrape returned `jvm_memory_used_bytes` and `softwater_auth_failures_total{reason="spike"}`. The ECS console line contained the MDC `orgId` and the same trace ID as the OTLP protobuf POST received by WireMock. | In spec 01 §4.1 and §4.11, use `spring-boot-starter-opentelemetry` and set `management.opentelemetry.tracing.export.otlp.endpoint` to the HTTP collector URL including `/v1/traces`. For the probe, use `management.endpoints.web.exposure.include=prometheus`, `logging.structured.format.console=ecs` and `management.tracing.sampling.probability=1.0`. Micrometer supplies `traceId` in scope and the application supplies `orgId` through MDC. |
| S0-20 | PASS | `com.softwater.spike.QueryCountSpikeIT` | `./gradlew integrationTest --tests '*QueryCountSpikeIT'`. Pins checked on 2026-12-10: datasource-proxy 1.11.0, HikariCP 7.1.0, PostgreSQL JDBC 42.7.14, Testcontainers 2.0.5 and PostgreSQL 16.16. A repository call executed two statements through Hikari. Clearing the thread-local counter before the call gave `assertMax(2)` success and `assertMax(1)` failure. | None. Specs 03 §9.5 and 04 I08 can use `ProxyDataSourceBuilder.countQuery()` and `QueryCountAssert.assertMax(n)` on the calling thread. The unit test classpath uses the unpackaged fixture classes in `build/classes/java/fixtureTest` so Spring Modulith treats them as test code. |
| S0-21 | PASS | — | `./gradlew pitest` killed 3 of 3 mutations (100%) and wrote HTML and XML in `app/build/reports/pitest/`. `./gradlew test --tests '*TestRetrySpikeTest'` records the deliberate failure and second-attempt success in `app/build/test-results/test/TEST-com.softwater.spike.TestRetrySpikeTest.xml`. Pins checked on 2026-12-10: Gradle 9.3.1, Gradle PIT plugin 1.19.0, PIT 1.22.1, PIT JUnit 5 plugin 1.2.3, test-retry 1.6.6 and Boot-managed JUnit Platform 6.1.3. | In spec 07 §1.3, replace the provisional Gradle PIT plugin 1.15.0, JUnit 5 plugin 1.2.1 and test-retry 1.5.10 with 1.19.0, 1.2.3 and 1.6.6 respectively. In `app/build.gradle.kts`, declare the plugin aliases and apply `testing-layers.gradle.kts`. In the applied script, look up the `pitest` and `retry` extensions by name and configure them with Gradle's `withGroovyBuilder`, since that script cannot import the plugin extension types. Keep `addJUnitPlatformLauncher=false` to use the Boot-managed launcher instead of the 1.14.4 launcher the PIT plugin added to the test classpath. The applied script sets up test dependencies and isolates the mutation sample from the seven application modules. |


## PI-01 configuration verification (2026-12-22)

For spec 01 §4.2, checked the exact names below in `properties[].name` in
`META-INF/spring-configuration-metadata.json` of each `org.springframework.boot:<artifact>:4.2.0` JAR.
The Flyway metadata came from Maven Central and the other JARs from the Gradle cache.
Metadata establishes names only. The application uses Flyway core directly and does not require Boot Flyway auto-configuration.

| Artifact | Verified property names |
| --- | --- |
| `spring-boot` | `logging.structured.format.console` |
| `spring-boot-actuator-autoconfigure` | `management.endpoints.web.exposure.include` |
| `spring-boot-batch` | `spring.batch.job.enabled` |
| `spring-boot-batch-jdbc` | `spring.batch.jdbc.initialize-schema`, `spring.batch.jdbc.table-prefix` |
| `spring-boot-flyway` | `spring.flyway.enabled` |
| `spring-boot-health` | `management.endpoint.health.probes.enabled` |
| `spring-boot-hibernate` | `spring.jpa.hibernate.ddl-auto` |
| `spring-boot-jackson` | `spring.jackson.default-property-inclusion` |
| `spring-boot-jdbc` | `spring.datasource.hikari.connection-timeout`, `spring.datasource.hikari.leak-detection-threshold`, `spring.datasource.hikari.maximum-pool-size`, `spring.datasource.hikari.minimum-idle`, `spring.datasource.password`, `spring.datasource.url`, `spring.datasource.username` |
| `spring-boot-jpa` | `spring.jpa.open-in-view`, `spring.jpa.properties` |
| `spring-boot-micrometer-tracing` | `management.tracing.sampling.probability` |
| `spring-boot-servlet` | `spring.servlet.multipart.max-file-size`, `spring.servlet.multipart.max-request-size` |
| `spring-boot-tomcat` | `server.tomcat.connection-timeout`, `server.tomcat.max-http-form-post-size` |
| `spring-boot-web-server` | `server.max-http-request-header-size`, `server.shutdown` |
| `spring-boot-webmvc` | `spring.mvc.async.request-timeout` |

S0-18 verifies the Hibernate map entry `spring.jpa.properties.hibernate.jdbc.time_zone`.
S0-8 verifies `spring.modulith.events.jdbc.schema` and `spring.modulith.events.jdbc.schema-initialization.enabled`.
The `softwater.*` settings are application properties from spec 01 §4.2.
