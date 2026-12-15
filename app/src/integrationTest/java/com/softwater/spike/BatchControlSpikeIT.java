package com.softwater.spike;

import org.junit.jupiter.api.Test;
import org.springframework.batch.core.BatchStatus;
import org.springframework.batch.core.configuration.support.MapJobRegistry;
import org.springframework.batch.core.job.Job;
import org.springframework.batch.core.job.builder.JobBuilder;
import org.springframework.batch.core.launch.support.TaskExecutorJobOperator;
import org.springframework.batch.core.repository.JobRepository;
import org.springframework.batch.core.step.builder.StepBuilder;
import org.springframework.batch.infrastructure.item.ItemWriter;
import org.springframework.batch.infrastructure.item.file.builder.FlatFileItemReaderBuilder;
import org.springframework.batch.test.JobOperatorTestUtils;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

import static com.softwater.spike.TestcontainersSpikeIT.batchRepository;
import static com.softwater.spike.TestcontainersSpikeIT.batchTransactions;
import static com.softwater.spike.TestcontainersSpikeIT.insertRow;
import static com.softwater.spike.TestcontainersSpikeIT.setLocalTenant;
import static com.softwater.spike.TestcontainersSpikeIT.visibleKeys;
import static java.util.concurrent.TimeUnit.SECONDS;
import static org.assertj.core.api.Assertions.assertThat;

class BatchControlSpikeIT {
    private final UUID orgId = UUID.randomUUID();
    private final JdbcTemplate jdbc = new JdbcTemplate(batchTransactions().getDataSource());
    private final JobRepository repository = batchRepository(batchTransactions());

    @Test
    void stopCommitsTheInFlightChunkAndStopsBeforeTheNextChunk() throws Exception {
        var firstChunkWritten = new CountDownLatch(1);
        var finishFirstChunk = new CountDownLatch(1);
        var job = job("batchStopSpike", chunk -> {
            write(chunk.getItems());
            firstChunkWritten.countDown();
            assertThat(finishFirstChunk.await(20, SECONDS)).isTrue();
        });
        var launcher = launcher(job, repository);
        var parameters = launcher.getUniqueJobParameters();

        try (var executor = Executors.newSingleThreadExecutor()) {
            var runningJob = executor.submit(() -> launcher.startJob(parameters));
            try {
                assertThat(firstChunkWritten.await(20, SECONDS)).isTrue();
                assertThat(committedKeys()).isEmpty();
                var runningExecution = repository.getLastJobExecution(job.getName(), parameters);
                assertThat(runningExecution).isNotNull();
                assertThat(runningExecution.getStatus()).isEqualTo(BatchStatus.STARTED);
                assertThat(launcher.getJobOperator().stop(runningExecution)).isTrue();
            } finally {
                finishFirstChunk.countDown();
            }

            var execution = runningJob.get(20, SECONDS);
            assertThat(execution.getStatus()).isEqualTo(BatchStatus.STOPPED);
            assertThat(repository.getJobExecution(execution.getId()).getStatus()).isEqualTo(BatchStatus.STOPPED);
            assertThat(committedKeys()).containsExactly("1", "2");
        }
    }

    @Test
    void restartsFailedExecutionFromTheLastCommittedChunk() throws Exception {
        var failSecondChunk = new AtomicBoolean(true);
        List<List<Integer>> attemptedChunks = new ArrayList<>();
        var job = job("batchRestartSpike", chunk -> {
            List<Integer> items = List.copyOf(chunk.getItems());
            attemptedChunks.add(items);
            write(items);
            if (items.getFirst() == 3 && failSecondChunk.getAndSet(false)) {
                throw new IllegalStateException("Fail the second chunk after writing");
            }
        });
        var launcher = launcher(job, repository);

        var failed = launcher.startJob();

        assertThat(failed.getStatus()).isEqualTo(BatchStatus.FAILED);
        assertThat(failed.getAllFailureExceptions()).anySatisfy(failure ->
                assertThat(failure).hasRootCauseMessage("Fail the second chunk after writing"));
        assertThat(committedKeys()).containsExactly("1", "2");

        var restarted = launcher.getJobOperator().restart(repository.getJobExecution(failed.getId()));

        assertThat(restarted.getStatus()).isEqualTo(BatchStatus.COMPLETED);
        assertThat(restarted.getId()).isNotEqualTo(failed.getId());
        assertThat(restarted.getJobInstance().getId()).isEqualTo(failed.getJobInstance().getId());
        assertThat(attemptedChunks).containsExactly(List.of(1, 2), List.of(3, 4), List.of(3, 4), List.of(5));
        assertThat(committedKeys()).containsExactly("1", "2", "3", "4", "5");
    }

    static JobOperatorTestUtils launcher(Job job, JobRepository repository) throws Exception {
        var registry = new MapJobRegistry();
        registry.register(job);
        var operator = new TaskExecutorJobOperator();
        operator.setJobRegistry(registry);
        operator.setJobRepository(repository);
        operator.afterPropertiesSet();
        var launcher = new JobOperatorTestUtils(operator, repository);
        launcher.setJob(job);
        return launcher;
    }

    private Job job(String name, ItemWriter<Integer> writer) {
        var reader = new FlatFileItemReaderBuilder<Integer>()
                .name("controlSpikeReader")
                .resource(new ByteArrayResource("1\n2\n3\n4\n5\n".getBytes(StandardCharsets.UTF_8)))
                .lineMapper((line, number) -> Integer.valueOf(line))
                .build();
        var step = new StepBuilder("controlSpikeWorker", repository).<Integer, Integer>chunk(2)
                .transactionManager(batchTransactions())
                .reader(reader)
                .writer(writer)
                .build();
        return new JobBuilder(name, repository).start(step).build();
    }

    private void write(List<? extends Integer> items) {
        setLocalTenant(jdbc, orgId);
        items.forEach(item -> insertRow(jdbc, orgId, item.toString()));
    }

    private List<String> committedKeys() {
        return new TransactionTemplate(batchTransactions()).execute(status -> {
            setLocalTenant(jdbc, orgId);
            return visibleKeys(jdbc);
        });
    }
}
