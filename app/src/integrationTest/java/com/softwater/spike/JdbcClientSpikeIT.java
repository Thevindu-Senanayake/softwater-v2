package com.softwater.spike;

import com.softwater.platform.api.id.Ids;
import com.softwater.platform.api.money.Money;
import com.softwater.platform.api.tenant.TenantContext;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.file.Path;
import java.time.OffsetDateTime;
import java.util.UUID;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

class JdbcClientSpikeIT {
    private static final OffsetDateTime POSTED_AT = OffsetDateTime.parse("2026-12-08T00:00:00Z");
    private static final String INSERT_LINE = """
            insert into ledger.journal_line
                (entry_id, org_id, book, pair_no, line_no, account_id, account_code, side, amount,
                 reference_id, period_year, period_month, posted_at, balance_after)
            values (:entry, :org, 'AGENT', :pair, :line, :account, :code, :side, :zero,
                    'jdbc-spike', 2026, 12, :postedAt, :zero)
            """;

    @TempDir
    Path migrations;

    @Test
    void batchesJournalLinesAndRunsOrderedLocksAndDistinctOnUnderRls() throws Exception {
        try (var database = new SpikePostgres(migrations)) {
            database.migrateThrough("ledger");
            try (var pool = database.runtimePool(3)) {
                var support = SpikePostgres.tenantSupport(pool);
                TenantContext tenant = support;
                var transactions = new TransactionTemplate(support.transactionManager());
                var jdbc = JdbcClient.create(support.dataSource());
                var batches = new NamedParameterJdbcTemplate(support.dataSource());
                var orgA = Ids.newId();
                var orgB = Ids.newId();

                tenant.runAs(orgB, () -> transactions.executeWithoutResult(status -> {
                    long account = insertAccount(jdbc, orgB, "B");
                    long entry = insertEntry(jdbc, orgB);
                    assertThat(batches.batchUpdate(INSERT_LINE, new MapSqlParameterSource[]{
                            line(orgB, entry, account, "B", 1),
                            line(orgB, entry, account, "B", 2)
                    })).containsExactly(1, 1);
                }));

                tenant.runAs(orgA, () -> transactions.executeWithoutResult(status -> {
                    assertThat(jdbc.sql("select current_user").query(String.class).single())
                            .isEqualTo("softwater_app");
                    long debit = insertAccount(jdbc, orgA, "D");
                    long credit = insertAccount(jdbc, orgA, "C");
                    long entry = insertEntry(jdbc, orgA);
                    // Zero pairs are valid for AGENT entries. Each JDBC batch command inserts one line.
                    var lines = IntStream.rangeClosed(1, 1_000)
                            .mapToObj(n -> n % 2 == 1 ? line(orgA, entry, debit, "D", n)
                                    : line(orgA, entry, credit, "C", n))
                            .toArray(MapSqlParameterSource[]::new);
                    assertThat(batches.batchUpdate(INSERT_LINE, lines)).hasSize(1_000).containsOnly(1);
                    assertThat(jdbc.sql("select count(*) from ledger.journal_line").query(Long.class).single())
                            .isEqualTo(1_000L);

                    assertThat(jdbc.sql("select id from ledger.account order by id for update")
                            .query(Long.class).list()).containsExactly(debit, credit);
                    var latestLines = jdbc.sql("""
                            select distinct on (account_id) line_no
                            from ledger.journal_line
                            order by account_id, id desc
                            """).query(Integer.class).list();
                    assertThat(latestLines).containsExactly(999, 1_000);
                }));

                assertThat(tenant.runAs(orgB, () -> jdbc.sql("select count(*) from ledger.journal_line")
                        .query(Long.class).single())).isEqualTo(2L);
                assertThat(jdbc.sql("select count(*) from ledger.journal_line").query(Long.class).single()).isZero();
            }
        }
    }

    private static long insertAccount(JdbcClient jdbc, UUID org, String code) {
        return jdbc.sql("""
                insert into ledger.account (org_id, book, code, type)
                values (:org, 'AGENT', :code, 1) returning id
                """).param("org", org).param("code", code).query(Long.class).single();
    }

    private static long insertEntry(JdbcClient jdbc, UUID org) {
        jdbc.sql("insert into ledger.fiscal_period (org_id, year, month) values (:org, 2026, 12)")
                .param("org", org).update();
        return jdbc.sql("""
                insert into ledger.journal_entry (org_id, book, idempotency_key, payload_hash, posted_at, created_by)
                values (:org, 'AGENT', 'jdbc-spike', 'spike', :postedAt, :actor) returning id
                """).param("org", org).param("postedAt", POSTED_AT).param("actor", Ids.newId())
                .query(Long.class).single();
    }

    private static MapSqlParameterSource line(UUID org, long entry, long account, String code, int number) {
        return new MapSqlParameterSource()
                .addValue("entry", entry)
                .addValue("org", org)
                .addValue("pair", (number + 1) / 2)
                .addValue("line", number)
                .addValue("account", account)
                .addValue("code", code)
                .addValue("side", number % 2 == 1 ? "D" : "C")
                .addValue("zero", Money.ZERO.amount())
                .addValue("postedAt", POSTED_AT);
    }
}
