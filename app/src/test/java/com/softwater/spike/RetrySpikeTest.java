package com.softwater.spike;

import com.softwater.platform.api.error.BusinessException;
import com.softwater.platform.api.error.ErrorCode;
import org.junit.jupiter.api.Test;
import org.springframework.core.retry.RetryPolicy;
import org.springframework.core.retry.RetryTemplate;
import org.springframework.dao.CannotAcquireLockException;
import org.springframework.dao.TransientDataAccessException;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class RetrySpikeTest {
    private static final Duration DELAY = Duration.ofMillis(500);
    private final RetryTemplate retry = new RetryTemplate(RetryPolicy.builder()
            .includes(TransientDataAccessException.class)
            .excludes(BusinessException.class)
            .maxRetries(2)
            .delay(DELAY)
            .multiplier(2)
            .build());

    @Test
    void succeedsOnThirdAttemptAfterExponentialBackoff() {
        List<Long> attemptStarts = new ArrayList<>();

        String result = retry.invoke(() -> {
            attemptStarts.add(System.nanoTime());
            if (attemptStarts.size() < 3) {
                throw new CannotAcquireLockException("Transient failure");
            }
            return "success";
        });

        assertThat(result).isEqualTo("success");
        assertThat(attemptStarts).hasSize(3);
        assertThat(attemptStarts.get(1) - attemptStarts.get(0)).isGreaterThanOrEqualTo(DELAY.toNanos());
        assertThat(attemptStarts.get(2) - attemptStarts.get(1)).isGreaterThanOrEqualTo(DELAY.multipliedBy(2).toNanos());
    }

    @Test
    void propagatesNonRetryableExceptionAfterOneAttempt() {
        var attempts = new AtomicInteger();
        var failure = new BusinessException(ErrorCode.VALIDATION_ERROR);

        assertThatThrownBy(() -> retry.invoke(() -> {
            attempts.incrementAndGet();
            throw failure;
        })).isSameAs(failure);

        assertThat(attempts.get()).isOne();
    }
}
