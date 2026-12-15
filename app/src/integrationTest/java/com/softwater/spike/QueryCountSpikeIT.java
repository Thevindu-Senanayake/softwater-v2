package com.softwater.spike;

import com.softwater.testsupport.QueryCountAssert;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import net.ttddyy.dsproxy.QueryCountHolder;
import net.ttddyy.dsproxy.support.ProxyDataSourceBuilder;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.testcontainers.postgresql.PostgreSQLContainer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class QueryCountSpikeIT {
    @Test
    void countsTheRepositoryStatementsAndRejectsALowerBudget() {
        var version = System.getProperty("softwater.spike.postgresVersion");
        try (var postgres = new PostgreSQLContainer("postgres:" + version)) {
            postgres.start();
            var config = new HikariConfig();
            config.setJdbcUrl(postgres.getJdbcUrl());
            config.setUsername(postgres.getUsername());
            config.setPassword(postgres.getPassword());
            try (var pool = new HikariDataSource(config)) {
                var proxy = ProxyDataSourceBuilder.create(pool).countQuery().build();
                var repository = new SpikeRepository(JdbcClient.create(proxy));

                QueryCountHolder.clear();
                assertThat(repository.readSum(10, 20)).isEqualTo(30);
                QueryCountAssert.assertMax(2);
                assertThatThrownBy(() -> QueryCountAssert.assertMax(1))
                        .isInstanceOf(AssertionError.class)
                        .hasMessage("Expected at most 1 SQL statements but counted 2");
            }
        } finally {
            QueryCountHolder.clear();
        }
    }

    private record SpikeRepository(JdbcClient jdbc) {
        int readSum(int left, int right) {
            return read(left) + read(right);
        }

        private int read(int value) {
            return jdbc.sql("select cast(? as integer)").param(value).query(Integer.class).single();
        }
    }
}
