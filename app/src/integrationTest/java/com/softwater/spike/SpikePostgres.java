package com.softwater.spike;

import com.softwater.platform.api.time.BusinessClock;
import com.softwater.platform.internal.tenant.TenantTransactionSupport;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import org.flywaydb.core.Flyway;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.postgresql.PostgreSQLContainer;

import javax.sql.DataSource;
import java.io.IOException;
import java.net.URL;
import java.net.URLClassLoader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.SQLException;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

final class SpikePostgres implements AutoCloseable {
    private static final Path ROOT = Path.of(System.getProperty("softwater.rootDir"));
    private static final String OWNER = "softwater_owner";
    private static final String APP = "softwater_app";

    private final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16");
    private final String testPassword = UUID.randomUUID().toString();
    private final Path migrations;

    SpikePostgres(Path migrations) throws IOException, SQLException {
        this.migrations = migrations;
        try {
            postgres.start();
            var bootstrap = new DriverManagerDataSource(
                    postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
            try (var connection = bootstrap.getConnection(); var statement = connection.createStatement()) {
                statement.execute(Files.readString(ROOT.resolve("docker/postgres/init/01-roles.sql")));
                statement.execute("alter role " + OWNER + " password '" + testPassword + "'");
                statement.execute("alter role " + APP + " password '" + testPassword + "'");
            }
        } catch (IOException | SQLException | RuntimeException failure) {
            postgres.close();
            throw failure;
        }
    }

    DataSource ownerDataSource() {
        return new DriverManagerDataSource(postgres.getJdbcUrl(), OWNER, testPassword);
    }

    HikariDataSource runtimePool(int poolSize) {
        var config = new HikariConfig();
        config.setJdbcUrl(postgres.getJdbcUrl());
        config.setUsername(APP);
        config.setPassword(testPassword);
        config.setMaximumPoolSize(poolSize);
        return new HikariDataSource(config);
    }

    static TenantTransactionSupport tenantSupport(HikariDataSource pool) {
        var clock = mock(BusinessClock.class);
        when(clock.zone()).thenReturn(ZoneId.of("Asia/Colombo"));
        return new TenantTransactionSupport(pool, clock);
    }

    List<String> migrateThrough(String lastModule) throws IOException {
        var migrated = new ArrayList<String>();
        for (var module : Files.readAllLines(ROOT.resolve("schema/modules.txt"))) {
            if (module.isBlank() || module.startsWith("#")) {
                continue;
            }
            try (var files = Files.list(ROOT.resolve("schema").resolve(module))) {
                for (var file : files.filter(path -> path.getFileName().toString().endsWith(".sql")).toList()) {
                    stageMigration(module, file.getFileName().toString());
                }
            }
            withFlyway(module, Flyway::migrate);
            migrated.add(module);
            if (module.equals(lastModule)) {
                return migrated;
            }
        }
        throw new IllegalArgumentException("Module not found in schema/modules.txt: " + lastModule);
    }

    void stageMigration(String module, String filename) throws IOException {
        // Keep the staged subset separate from the full migrations on the application classpath.
        var destination = Files.createDirectories(migrations.resolve("spike/db/migration").resolve(module));
        Files.copy(ROOT.resolve("schema").resolve(module).resolve(filename), destination.resolve(filename));
    }

    void withFlyway(String module, Consumer<Flyway> action) throws IOException {
        URL[] locations = {migrations.toUri().toURL()};
        try (var loader = new URLClassLoader(locations, Flyway.class.getClassLoader())) {
            action.accept(Flyway.configure(loader)
                    .dataSource(ownerDataSource())
                    .defaultSchema(module)
                    .schemas(module)
                    .locations("classpath:spike/db/migration/" + module)
                    .outOfOrder(false)
                    .validateOnMigrate(true)
                    .baselineOnMigrate(false)
                    .cleanDisabled(true)
                    .load());
        }
    }

    @Override
    public void close() {
        postgres.close();
    }
}
