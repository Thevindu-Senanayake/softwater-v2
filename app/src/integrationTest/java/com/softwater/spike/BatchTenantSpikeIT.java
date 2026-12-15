package com.softwater.spike;

import com.softwater.platform.api.error.BusinessException;
import com.softwater.platform.api.error.ErrorCode;
import com.softwater.platform.api.tenant.TenantContext;
import org.junit.jupiter.api.Test;
import org.springframework.batch.core.BatchStatus;
import org.springframework.batch.core.job.builder.JobBuilder;
import org.springframework.batch.core.listener.ChunkListener;
import org.springframework.batch.core.partition.support.TaskExecutorPartitionHandler;
import org.springframework.batch.core.scope.context.StepSynchronizationManager;
import org.springframework.batch.core.step.StepExecution;
import org.springframework.batch.core.step.builder.StepBuilder;
import org.springframework.batch.infrastructure.item.Chunk;
import org.springframework.batch.infrastructure.item.ExecutionContext;
import org.springframework.batch.test.JobOperatorTestUtils;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.CallbackPreferringPlatformTransactionManager;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.ZoneId;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.function.Supplier;

import static com.softwater.spike.TestcontainersSpikeIT.APP_ROLE;
import static com.softwater.spike.TestcontainersSpikeIT.ROOT;
import static com.softwater.spike.TestcontainersSpikeIT.batchRepository;
import static com.softwater.spike.TestcontainersSpikeIT.batchTransactions;
import static com.softwater.spike.TestcontainersSpikeIT.insertRow;
import static com.softwater.spike.TestcontainersSpikeIT.setLocalTenant;
import static com.softwater.spike.TestcontainersSpikeIT.visibleKeys;
import static org.assertj.core.api.Assertions.assertThat;

class BatchTenantSpikeIT {
    @Test
    void v3MatchesThePinnedBatchPostgresSchema() throws IOException {
        String v3 = Files.readString(ROOT.resolve("schema/platform/V3__platform_batch.sql"));
        assertThat(v3).contains("create sequence platform.batch_job_instance_seq");
        try (var resource = JobBuilder.class.getResourceAsStream("/org/springframework/batch/core/schema-postgresql.sql")) {
            assertThat(resource).isNotNull();
            String batchDdl = new String(resource.readAllBytes(), StandardCharsets.UTF_8);
            assertThat(normalizedDdl(v3)).containsExactlyElementsOf(normalizedDdl(batchDdl));
        }
    }

    @Test
    void partitionedChunksWriteUnderTheirOwnTenantAndRlsHidesTheOtherRow() throws Exception {
        var transactions = batchTransactions();
        var jdbc = new JdbcTemplate(transactions.getDataSource());
        var repository = batchRepository(transactions);
        var tenantContext = new SpikeTenantContext();
        var tenantStepListener = new TenantStepListener(tenantContext, jdbc);
        var firstOrg = UUID.randomUUID();
        var secondOrg = UUID.randomUUID();
        assertThat(jdbc.queryForObject("select current_user", String.class)).isEqualTo(APP_ROLE);

        var worker = new StepBuilder("tenantWorker", repository).<UUID, UUID>chunk(1)
                .transactionManager(tenantStepListener.chunkTransactions(transactions))
                .reader(() -> execution().getReadCount() == 0
                        ? jdbc.queryForObject("select platform.current_org()", UUID.class) : null)
                .writer(chunk -> chunk.forEach(orgId -> insertRow(jdbc, orgId, orgId.toString())))
                .listener(tenantStepListener)
                .build();

        try (var workers = Executors.newFixedThreadPool(2)) {
            var handler = new TaskExecutorPartitionHandler(worker, workers::execute);
            handler.setGridSize(2);
            var manager = new StepBuilder("tenantManager", repository)
                    .partitioner(worker.getName(), gridSize -> Map.of(
                            "first", new ExecutionContext(Map.of("orgId", firstOrg.toString())),
                            "second", new ExecutionContext(Map.of("orgId", secondOrg.toString()))))
                    .partitionHandler(handler)
                    .build();
            var job = new JobBuilder("batchTenantSpike", repository).start(manager).build();
            JobOperatorTestUtils launcher = BatchControlSpikeIT.launcher(job, repository);

            var execution = launcher.startJob();

            assertThat(execution.getStatus()).isEqualTo(BatchStatus.COMPLETED);
            assertThat(jdbc.queryForObject("""
                    select status from platform.batch_job_execution where job_execution_id = ?
                    """, String.class, execution.getId())).isEqualTo("COMPLETED");
            assertThat(jdbc.queryForList("""
                    select step_name from platform.batch_step_execution
                    where job_execution_id = ? and step_name like 'tenantWorker:%' and write_count = 1
                    """, String.class, execution.getId()))
                    .containsExactlyInAnyOrder("tenantWorker:first", "tenantWorker:second");
        }

        assertThat(tenantStepListener.workerThreads).containsOnlyKeys(firstOrg, secondOrg);
        assertThat(tenantStepListener.workerThreads.values())
                .doesNotHaveDuplicates()
                .doesNotContain(Thread.currentThread());
        var readTransaction = new TransactionTemplate(transactions);
        for (UUID orgId : List.of(firstOrg, secondOrg)) {
            List<String> keys = readTransaction.execute(status -> {
                setLocalTenant(jdbc, orgId);
                return visibleKeys(jdbc);
            });
            assertThat(keys).containsExactly(orgId.toString());
        }
        assertThat(visibleKeys(jdbc)).isEmpty();
    }

    private static StepExecution execution() {
        return StepSynchronizationManager.getContext().getStepExecution();
    }

    private static List<String> normalizedDdl(String sql) {
        String normalized = sql.toLowerCase(Locale.ROOT)
                .replaceAll("(?m)--.*$", "")
                .replace("platform.batch_", "batch_")
                .replaceAll("\\s+default null\\b", "")
                .replaceAll("\\bconstraint\\s+\\w+\\s+", "constraint ")
                .replace("call platform.grant_app('platform');", "");
        return Arrays.stream(normalized.split(";"))
                .map(statement -> statement.replaceAll("\\s+", " ").replaceAll("\\s+\\(", "(").strip())
                .filter(statement -> !statement.isEmpty())
                .toList();
    }

    private static final class TenantStepListener implements ChunkListener<UUID, UUID> {
        private final TenantContext tenantContext;
        private final JdbcTemplate jdbc;
        private final Map<UUID, Thread> workerThreads = new ConcurrentHashMap<>();

        private TenantStepListener(TenantContext tenantContext, JdbcTemplate jdbc) {
            this.tenantContext = tenantContext;
            this.jdbc = jdbc;
        }

        @Override
        public void beforeChunk(Chunk<UUID> input) {
            UUID orgId = tenantContext.requireOrg();
            assertThat(input.getItems()).containsExactly(orgId);
            assertThat(visibleKeys(jdbc)).isEmpty();
            workerThreads.put(orgId, Thread.currentThread());
        }

        @Override
        public void afterChunk(Chunk<UUID> output) {
            assertThat(visibleKeys(jdbc)).containsExactly(tenantContext.requireOrg().toString());
        }

        private JdbcTransactionManager chunkTransactions(JdbcTransactionManager delegate) {
            return new TenantChunkTransactions(delegate);
        }

        // Batch 6 calls beforeChunk after reading, so bind the tenant around the transaction callback.
        private final class TenantChunkTransactions extends JdbcTransactionManager
                implements CallbackPreferringPlatformTransactionManager {
            private final JdbcTransactionManager delegate;

            private TenantChunkTransactions(JdbcTransactionManager delegate) {
                super(delegate.getDataSource());
                this.delegate = delegate;
            }

            @Override
            public <T> T execute(TransactionDefinition definition, TransactionCallback<T> callback) {
                UUID orgId = UUID.fromString(execution().getExecutionContext().getString("orgId"));
                return tenantContext.runAs(orgId, () -> new TransactionTemplate(delegate, definition).execute(status -> {
                    setLocalTenant(jdbc, tenantContext.requireOrg());
                    return callback.doInTransaction(status);
                }));
            }
        }
    }

    private static final class SpikeTenantContext implements TenantContext {
        private final ThreadLocal<UUID> current = new ThreadLocal<>();

        @Override
        public Optional<UUID> currentOrg() {
            return Optional.ofNullable(current.get());
        }

        @Override
        public UUID requireOrg() {
            return currentOrg().orElseThrow(() -> new BusinessException(ErrorCode.INVALID_ORG));
        }

        @Override
        public boolean isPlatformScope() {
            return false;
        }

        @Override
        public ZoneId zoneId() {
            return ZoneId.of("Asia/Colombo");
        }

        @Override
        public <T> T runAs(UUID orgId, Supplier<T> work) {
            UUID previous = current.get();
            current.set(orgId);
            try {
                return work.get();
            } finally {
                if (previous == null) {
                    current.remove();
                } else {
                    current.set(previous);
                }
            }
        }

        @Override
        public void runAs(UUID orgId, Runnable work) {
            runAs(orgId, () -> {
                work.run();
                return null;
            });
        }

        @Override
        public <T> T runAsPlatform(Supplier<T> work) {
            throw new UnsupportedOperationException();
        }

        @Override
        public void runAsPlatform(Runnable work) {
            throw new UnsupportedOperationException();
        }
    }
}
