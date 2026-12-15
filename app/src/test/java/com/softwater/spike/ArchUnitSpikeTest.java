package com.softwater.spike;

import com.softwater.platform.api.money.Money;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import org.junit.jupiter.api.Test;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

class ArchUnitSpikeTest {
    @Test
    void contractMoneyDoesNotDependOnSpring() {
        var moneyClasses = new ClassFileImporter().importClasses(Money.class);

        noClasses().should().dependOnClassesThat().resideInAPackage("org.springframework..")
                .check(moneyClasses);
    }
}
