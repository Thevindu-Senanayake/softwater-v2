package com.softwater.spike;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.ImportAutoConfiguration;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.modulith.events.ApplicationModuleListener;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
public class ModulithEventsSpikeIT {
    private final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16");
    private ConfigurableApplicationContext context;
    private JdbcTemplate jdbc;
    private TransactionTemplate transaction;

    @BeforeAll
    void startRegistry() throws IOException, SQLException {
        postgres.start();
        var migration = Path.of(System.getProperty("softwater.rootDir"), "schema", "platform",
                "V2__platform_modulith_events.sql");
        try (var connection = DriverManager.getConnection(postgres.getJdbcUrl(), postgres.getUsername(),
                postgres.getPassword()); var statement = connection.createStatement()) {
            statement.execute("create schema platform");
            statement.execute("create schema expected");
            // The baseline migration owns the grant procedure. Compare V2's table DDL in isolation.
            statement.execute(Files.readString(migration).replace("call platform.grant_app('platform');", "")
                    .replace("platform.", "expected."));
            statement.execute("create table publisher_probe (id integer primary key)");
        }

        context = new SpringApplicationBuilder(ProbeConfiguration.class)
                .web(WebApplicationType.NONE)
                .initializers(ctx -> ctx.getEnvironment().getPropertySources().addFirst(
                    new org.springframework.core.env.MapPropertySource("registryProbe", Map.of(
                        "spring.datasource.url", postgres.getJdbcUrl(),
                        "spring.datasource.username", postgres.getUsername(),
                        "spring.datasource.password", postgres.getPassword(),
                        "spring.modulith.events.jdbc.schema", "platform",
                        "spring.modulith.events.jdbc.schema-initialization.enabled", "true",
                        "spring.modulith.events.completion-mode", "update"))))
                .run();
        jdbc = context.getBean(JdbcTemplate.class);
        transaction = new TransactionTemplate(context.getBean(PlatformTransactionManager.class));
    }

    @AfterAll
    void stopRegistry() {
        try {
            if (context != null) {
                context.close();
            }
        } finally {
            postgres.stop();
        }
    }

    @Test
    void asyncListenerReadsCommittedPublisherDataAndCompletesThePublication() throws Exception {
        var observation = context.getBean(ProbeListeners.class).asyncObservation();

        transaction.executeWithoutResult(status -> {
            jdbc.update("insert into publisher_probe values (1)");
            context.publishEvent(new AsyncProbe(1));
            assertThat(publications("completion_date is null")).isEqualTo(1);
            assertThat(observation).isNotDone();
        });

        assertThat(observation.get(10, TimeUnit.SECONDS)).isEqualTo(1);
        await().atMost(Duration.ofSeconds(10)).untilAsserted(
                () -> assertThat(publications("completion_date is not null")).isEqualTo(1));
    }

    @Test
    void registryColumnsMatchV2() {
        var expected = columns("expected");
        assertThat(expected).hasSize(9);
        assertThat(columns("platform")).containsExactlyInAnyOrderElementsOf(expected);
        assertThat(columns("public")).isEmpty();
    }

    @Test
    void syncListenerSharesThePublisherTransactionAndRollsItBackOnFailure() {
        assertThatThrownBy(() -> transaction.executeWithoutResult(status -> {
            jdbc.update("insert into publisher_probe values (2)");
            context.publishEvent(new SyncProbe(2, Thread.currentThread()));
        })).isInstanceOf(IllegalStateException.class).hasMessage("sync listener failed");

        assertThat(jdbc.queryForObject("select count(*) from publisher_probe where id in (2, 3)", Integer.class))
                .isZero();
    }

    private int publications(String completionCondition) {
        return jdbc.queryForObject("select count(*) from platform.event_publication where " + completionCondition,
                Integer.class);
    }

    private List<Column> columns(String schema) {
        return jdbc.query("""
                select column_name, data_type, is_nullable
                from information_schema.columns
                where table_schema = ? and table_name = 'event_publication'
                """, (row, index) -> new Column(row.getString(1), row.getString(2), row.getString(3)), schema);
    }

    private record Column(String name, String type, String nullable) {}

    public record AsyncProbe(int id) {}

    public record SyncProbe(int id, Thread publisherThread) {}

    @TestConfiguration(proxyBeanMethods = false)
    @EnableAsync
    @EnableTransactionManagement
    @ImportAutoConfiguration
    static class ProbeConfiguration {
        @Bean
        ProbeListeners probeListeners(JdbcTemplate jdbc) {
            return new ProbeListeners(jdbc);
        }
    }

    static class ProbeListeners {
        private final JdbcTemplate jdbc;
        private final CompletableFuture<Integer> asyncObservation = new CompletableFuture<>();

        ProbeListeners(JdbcTemplate jdbc) {
            this.jdbc = jdbc;
        }

        public CompletableFuture<Integer> asyncObservation() {
            return asyncObservation;
        }

        @ApplicationModuleListener
        public void afterCommit(AsyncProbe event) {
            asyncObservation.complete(publisherRows(event.id()));
        }

        @EventListener
        @Transactional(propagation = Propagation.MANDATORY)
        public void inPublisherTransaction(SyncProbe event) {
            assertThat(Thread.currentThread()).isSameAs(event.publisherThread());
            assertThat(publisherRows(event.id())).isEqualTo(1);
            jdbc.update("insert into publisher_probe values (3)");
            throw new IllegalStateException("sync listener failed");
        }

        private int publisherRows(int id) {
            return jdbc.queryForObject("select count(*) from publisher_probe where id = ?", Integer.class, id);
        }
    }
}
