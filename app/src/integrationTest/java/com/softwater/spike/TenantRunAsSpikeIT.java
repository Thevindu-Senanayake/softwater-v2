package com.softwater.spike;

import com.softwater.platform.api.id.Ids;
import com.softwater.platform.api.tenant.TenantContext;
import com.zaxxer.hikari.HikariDataSource;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.batch.core.BatchStatus;
import org.springframework.batch.core.job.parameters.JobParameters;
import org.springframework.batch.core.repository.support.ResourcelessJobRepository;
import org.springframework.batch.core.step.builder.ChunkOrientedStepBuilder;
import org.springframework.batch.infrastructure.item.ExecutionContext;
import org.springframework.batch.infrastructure.item.support.ListItemReader;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class TenantRunAsSpikeIT {
    private static final UUID ORG_A = Ids.newId();
    private static final UUID ORG_B = Ids.newId();

    @TempDir
    static Path migrations;

    private static SpikePostgres database;
    private static HikariDataSource pool;
    private static TenantContext tenant;
    private static JdbcClient jdbc;
    private static TransactionTemplate transactions;

    @BeforeAll
    static void migrateAndSeed() throws Exception {
        database = new SpikePostgres(migrations);
        database.migrateThrough("platform");
        pool = database.runtimePool(3);
        var support = SpikePostgres.tenantSupport(pool);
        tenant = support;
        jdbc = JdbcClient.create(support.dataSource());
        transactions = new TransactionTemplate(support.transactionManager());

        assertThat(jdbc.sql("select current_user").query(String.class).single()).isEqualTo("softwater_app");
        for (var org : List.of(ORG_A, ORG_B)) {
            tenant.runAs(org, () -> {
                jdbc.sql("""
                        insert into platform.idempotency_key (org_id, key, request_hash, status, expires_at)
                        values (:org, 'scope-spike', 'spike', 'IN_PROGRESS', current_timestamp + interval '1 hour')
                        """).param("org", org).update();
            });
        }
    }

    @AfterAll
    static void close() {
        try {
            if (pool != null) {
                pool.close();
            }
        } finally {
            if (database != null) {
                database.close();
            }
        }
    }

    @Test
    @DisplayName("I-RLS-RUNAS-1")
    void switchesTheConnectionOfAnOpenTransaction() {
        tenant.runAs(ORG_A, () -> transactions.executeWithoutResult(status -> {
            var backend = jdbc.sql("select pg_backend_pid()").query(Integer.class).single();
            assertThat(visibleOrgs()).containsExactly(ORG_A);
            tenant.runAs(ORG_B, () -> {
                assertThat(jdbc.sql("select pg_backend_pid()").query(Integer.class).single()).isEqualTo(backend);
                assertThat(visibleOrgs()).containsExactly(ORG_B);
            });
            assertThat(visibleOrgs()).containsExactly(ORG_A);
        }));
    }

    @Test
    @DisplayName("I-RLS-RUNAS-2")
    void restoresOuterScopeAfterSuccessAndException() {
        tenant.runAs(ORG_A, () -> transactions.executeWithoutResult(status -> {
            var innerOrgs = tenant.runAs(ORG_B, () -> {
                return visibleOrgs();
            });
            assertThat(innerOrgs).containsExactly(ORG_B);
            assertThat(visibleOrgs()).containsExactly(ORG_A);

            var failure = new IllegalStateException("inner work failed");
            assertThatThrownBy(() -> tenant.runAs(ORG_B, () -> {
                assertThat(visibleOrgs()).containsExactly(ORG_B);
                throw failure;
            })).isSameAs(failure);
            assertThat(tenant.currentOrg()).contains(ORG_A);
            assertThat(visibleOrgs()).containsExactly(ORG_A);
            status.setRollbackOnly();
        }));
        assertThat(tenant.currentOrg()).isEmpty();
        assertThat(visibleOrgs()).isEmpty();
    }

    @Test
    @DisplayName("I-RLS-RUNAS-3")
    void scopesSpringBatchChunkTransactionsToTheirTenant() throws Exception {
        var repository = new ResourcelessJobRepository();
        var job = repository.createJobInstance("tenant-spike", new JobParameters());
        var jobExecution = repository.createJobExecution(job, new JobParameters(), new ExecutionContext());
        var stepExecution = repository.createStepExecution("tenant-chunks", jobExecution);
        var written = new ArrayList<List<Integer>>();
        var step = new ChunkOrientedStepBuilder<Integer, Integer>("tenant-chunks", repository, 2)
                .transactionManager(transactions.getTransactionManager())
                .reader(new ListItemReader<>(List.of(1, 2, 3, 4)))
                .processor(item -> {
                    assertThat(visibleOrgs()).containsExactly(ORG_B);
                    return item;
                })
                .writer(chunk -> {
                    assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isTrue();
                    assertThat(visibleOrgs()).containsExactly(ORG_B);
                    written.add(List.copyOf(chunk.getItems()));
                })
                .build();

        // Supply the per-tenant scope around Batch's chunk transactions while PI-04 owns the step listener.
        tenant.runAs(ORG_B, () -> {
            assertThatCode(() -> step.execute(stepExecution)).doesNotThrowAnyException();
        });
        assertThat(stepExecution.getStatus()).isEqualTo(BatchStatus.COMPLETED);
        assertThat(written).containsExactly(List.of(1, 2), List.of(3, 4));
        assertThat(visibleOrgs()).isEmpty();
    }

    @Test
    @DisplayName("I-RLS-RUNAS-4")
    void platformScopeSeesAllRowsAndRestoresTenantAfterReturn() {
        tenant.runAs(ORG_A, () -> transactions.executeWithoutResult(status -> {
            assertThat(visibleOrgs()).containsExactly(ORG_A);
            var platformOrgs = tenant.runAsPlatform(() -> {
                return visibleOrgs();
            });
            assertThat(platformOrgs).containsExactlyInAnyOrder(ORG_A, ORG_B);
            assertThat(visibleOrgs()).containsExactly(ORG_A);
        }));
    }

    @Test
    @DisplayName("I-RLS-RUNAS-5")
    void emptyScopeSeesNoRowsEvenAfterAPlatformCheckout() {
        try (var singleConnectionPool = database.runtimePool(1)) {
            var support = SpikePostgres.tenantSupport(singleConnectionPool);
            var client = JdbcClient.create(support.dataSource());
            var platformBackend = support.runAsPlatform(() -> {
                assertThat(visibleOrgs(client)).containsExactlyInAnyOrder(ORG_A, ORG_B);
                return client.sql("select pg_backend_pid()").query(Integer.class).single();
            });
            assertThat(client.sql("select pg_backend_pid()").query(Integer.class).single()).isEqualTo(platformBackend);
            assertThat(visibleOrgs(client)).isEmpty();
            new TransactionTemplate(support.transactionManager())
                    .executeWithoutResult(status -> assertThat(visibleOrgs(client)).isEmpty());
        }
    }

    private List<UUID> visibleOrgs() {
        return visibleOrgs(jdbc);
    }

    private static List<UUID> visibleOrgs(JdbcClient client) {
        return client.sql("select org_id from platform.idempotency_key").query(UUID.class).list();
    }
}
