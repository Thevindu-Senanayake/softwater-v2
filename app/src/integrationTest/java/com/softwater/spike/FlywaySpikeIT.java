package com.softwater.spike;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;

class FlywaySpikeIT {
    @TempDir
    Path migrations;

    @Test
    void migratesEmptyDatabaseInModuleOrderWithIndependentHistoryTables() throws Exception {
        try (var database = new SpikePostgres(migrations)) {
            var ordered = database.migrateThrough("notifications");
            assertThat(ordered).containsExactly(
                    "platform", "identity", "ledger", "customers", "inventory", "billing", "notifications");

            var jdbc = JdbcClient.create(database.ownerDataSource());
            assertThat(jdbc.sql("""
                    select table_schema
                    from information_schema.tables
                    where table_name = 'flyway_schema_history'
                    """).query(String.class).list()).containsExactlyInAnyOrderElementsOf(ordered);
            for (var module : ordered) {
                database.withFlyway(module, flyway -> {
                    flyway.validate();
                    assertThat(flyway.info().current().getVersion()).isNotNull();
                });
            }
        }
    }

    @Test
    void addingPlatformV2DoesNotInvalidateAppliedIdentityV1() throws Exception {
        try (var database = new SpikePostgres(migrations)) {
            database.stageMigration("platform", "V1__platform_baseline.sql");
            database.stageMigration("identity", "V1__identity_baseline.sql");
            database.withFlyway("platform", Flyway::migrate);
            database.withFlyway("identity", Flyway::migrate);

            database.stageMigration("platform", "V2__platform_modulith_events.sql");
            database.withFlyway("platform", flyway -> {
                assertThat(flyway.migrate().migrationsExecuted).isEqualTo(1);
                flyway.validate();
                assertThat(flyway.info().current().getVersion().getVersion()).isEqualTo("2");
            });
            database.withFlyway("identity", flyway -> {
                flyway.validate();
                assertThat(flyway.info().current().getVersion().getVersion()).isEqualTo("1");
            });
            assertThat(JdbcClient.create(database.ownerDataSource()).sql("""
                    select version
                    from identity.flyway_schema_history
                    where version is not null
                    order by installed_rank
                    """).query(String.class).list()).containsExactly("1");
        }
    }
}
