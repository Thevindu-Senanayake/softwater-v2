package com.softwater.spike;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class MutationSpikeSampleTest {
    @Test
    void acceptsTheBudgetAndRejectsExcessStatements() {
        assertThat(MutationSpikeSample.fitsWithinBudget(2, 2)).isTrue();
        assertThat(MutationSpikeSample.fitsWithinBudget(3, 2)).isFalse();
    }
}
