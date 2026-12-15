package com.softwater.spike;

import org.junit.jupiter.api.Test;
import org.springframework.batch.core.configuration.support.JdbcDefaultBatchConfiguration;
import org.springframework.batch.core.repository.JobRepository;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.testcontainers.lifecycle.Startables;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.MountableFile;

import javax.sql.DataSource;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Properties;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class TestcontainersSpikeIT {
    private static final String OWNER = "softwater_owner";
    static final String APP_ROLE = "softwater_app";
    static final Path ROOT = Path.of(System.getProperty("softwater.rootDir"));

    @Test
    void startsPostgres16AndRunsTheRolesScript() {
        var jdbc = new JdbcTemplate(dataSource("postgres"));

        assertThat(jdbc.queryForObject("show server_version_num", Integer.class))
                .isBetween(160000, 169999);
        assertThat(jdbc.queryForList("""
                select rolname from pg_roles
                where rolname in (?, ?) and rolcanlogin and not rolsuper and not rolbypassrls
                """, String.class, APP_ROLE, OWNER))
                .containsExactlyInAnyOrder(APP_ROLE, OWNER);
    }

    private static DataSource dataSource(String role) {
        var postgres = Postgres.CONTAINER;
        var properties = new Properties();
        properties.setProperty("options", "-c role=" + role);
        var dataSource = new DriverManagerDataSource(
                postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
        dataSource.setConnectionProperties(properties);
        return dataSource;
    }

    static JobRepository batchRepository(JdbcTransactionManager transactions) {
        return new JdbcDefaultBatchConfiguration() {
            @Override
            protected DataSource getDataSource() {
                return transactions.getDataSource();
            }

            @Override
            protected JdbcTransactionManager getTransactionManager() {
                return transactions;
            }

            @Override
            protected String getTablePrefix() {
                return "platform.batch_";
            }
        }.jobRepository();
    }

    static void setLocalTenant(JdbcTemplate jdbc, UUID orgId) {
        jdbc.queryForObject("select set_config('app.org_id', ?, true)", String.class, orgId.toString());
        jdbc.queryForObject("select set_config('app.scope', '', true)", String.class);
    }

    static void insertRow(JdbcTemplate jdbc, UUID orgId, String key) {
        jdbc.update("""
                insert into platform.idempotency_key (org_id, key, request_hash, status, expires_at)
                values (?, ?, 'spike', 'IN_PROGRESS', now() + interval '1 day')
                """, orgId, key);
    }

    static List<String> visibleKeys(JdbcTemplate jdbc) {
        return jdbc.queryForList("select key from platform.idempotency_key order by key", String.class);
    }

    // Testcontainers' resource reaper closes the shared container when the test JVM exits.
    private static class Postgres {
        static final PostgreSQLContainer CONTAINER = start();

        private static PostgreSQLContainer start() {
            var postgres = new PostgreSQLContainer("postgres:16")
                    .withDatabaseName("softwater")
                    .withUsername("postgres")
                    .withCopyFileToContainer(MountableFile.forHostPath(ROOT.resolve("docker/postgres/init/01-roles.sql")),
                            "/docker-entrypoint-initdb.d/01-roles.sql");
            Startables.deepStart(postgres).join();
            return postgres;
        }
    }

    static JdbcTransactionManager batchTransactions() {
        return BatchSchema.TRANSACTIONS;
    }

    private static class BatchSchema {
        static final JdbcTransactionManager TRANSACTIONS = migrate();

        private static JdbcTransactionManager migrate() {
            var owner = new JdbcTemplate(dataSource(OWNER));
            try {
                owner.execute(Files.readString(ROOT.resolve("schema/platform/V1__platform_baseline.sql")));
                owner.execute(Files.readString(ROOT.resolve("schema/platform/V3__platform_batch.sql")));
                return new JdbcTransactionManager(dataSource(APP_ROLE));
            } catch (IOException error) {
                throw new UncheckedIOException(error);
            }
        }
    }
}
