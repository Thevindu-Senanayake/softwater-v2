package com.softwater.architecture;

import com.softwater.SoftwaterApplication;
import com.softwater.platform.api.money.Money;
import org.junit.jupiter.api.Test;
import org.springframework.modulith.core.ApplicationModules;
import org.springframework.modulith.core.NamedInterface;
import org.springframework.modulith.docs.Documenter;

import static org.assertj.core.api.Assertions.assertThat;

class ModularityTests {
    @Test
    void verifiesTheSevenModulesAndWritesDocumentation() {
        var modules = ApplicationModules.of(SoftwaterApplication.class).verify();

        assertThat(modules.stream().map(module -> module.getIdentifier().toString()))
                .containsExactlyInAnyOrder("platform", "identity", "ledger", "customers", "inventory", "billing",
                        "notifications");
        new Documenter(modules).writeDocumentation();
    }

    @Test
    void mergesPlatformApiPackagesAcrossTheAppAndContractsJar() throws ClassNotFoundException {
        var modules = ApplicationModules.of(SoftwaterApplication.class);
        var interfaces = modules.getModuleByName("platform").orElseThrow().getNamedInterfaces();

        assertThat(interfaces.stream().filter(NamedInterface::isNamed).map(NamedInterface::getName))
                .containsExactly("api");
        var api = interfaces.getByName("api").orElseThrow();
        assertThat(api.contains(Money.class)).isTrue();
        assertThat(api.asJavaClasses().filter(type -> !type.getSimpleName().equals("package-info"))
                .map(type -> type.getPackageName().substring("com.softwater.platform.api.".length()))
                .distinct()).containsExactlyInAnyOrder("tenant", "security", "error", "event", "task", "money", "id",
                        "paging", "idempotency", "time", "audit", "files", "crypto", "installment");

        var contractLocation = Money.class.getProtectionDomain().getCodeSource().getLocation();
        var metadata = Class.forName("com.softwater.platform.api.money.package-info");
        assertThat(contractLocation.getPath()).endsWith(".jar");
        assertThat(metadata.getProtectionDomain().getCodeSource().getLocation()).isNotEqualTo(contractLocation);
    }
}
