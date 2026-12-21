package com.softwater.testsupport;

import org.testcontainers.lifecycle.Startables;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.MountableFile;

import java.nio.file.Path;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.UUID;

public final class PostgresTestContainer {
    public static final String APP = "softwater_app";
    public static final String OWNER = "softwater_owner";
    public static final String APP_PASSWORD = UUID.randomUUID().toString();
    public static final String OWNER_PASSWORD = UUID.randomUUID().toString();
    public static final PostgreSQLContainer INSTANCE;

    static {
        var roles = Path.of(System.getProperty("softwater.rootDir"), "docker/postgres/init/01-roles.sql");
        INSTANCE = new PostgreSQLContainer("postgres:16")
                .withDatabaseName("softwater")
                .withUsername("postgres")
                .withCopyFileToContainer(MountableFile.forHostPath(roles), "/docker-entrypoint-initdb.d/01-roles.sql");
        Startables.deepStart(INSTANCE).join();
        try (var connection = DriverManager.getConnection(INSTANCE.getJdbcUrl(),
                INSTANCE.getUsername(), INSTANCE.getPassword());
             var statement = connection.createStatement()) {
            statement.execute("ALTER ROLE softwater_app PASSWORD '" + APP_PASSWORD + "'");
            statement.execute("ALTER ROLE softwater_owner PASSWORD '" + OWNER_PASSWORD + "'");
        } catch (SQLException e) {
            throw new ExceptionInInitializerError(e);
        }
    }

    private PostgresTestContainer() {}
}
