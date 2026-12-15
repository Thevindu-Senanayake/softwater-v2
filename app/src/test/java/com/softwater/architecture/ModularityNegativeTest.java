package com.softwater.architecture;

import com.tngtech.archunit.core.importer.ImportOption;
import org.junit.jupiter.api.Test;
import org.springframework.modulith.core.ApplicationModules;
import org.springframework.modulith.core.Violations;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ModularityNegativeTest {
    @Test
    void rejectsCustomersAccessToBillingInternal() {
        var modules = ApplicationModules.of("spike.modularity", (ImportOption) location -> true);

        assertThatThrownBy(modules::verify).isInstanceOf(Violations.class)
                .hasMessageContaining("non-exposed")
                .hasMessageContaining("spike.modularity.customers")
                .hasMessageContaining("spike.modularity.billing.internal");
    }
}
