package com.softwater.architecture;

import com.softwater.SoftwaterApplication;
import org.junit.jupiter.api.Test;
import org.springframework.modulith.ApplicationModule;
import org.springframework.modulith.core.ApplicationModules;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

class AllowedEdgesTest {
    @Test
    void declaredModulithEdgesMatchTheArchitectureTable() throws IOException, ClassNotFoundException {
        var modules = ApplicationModules.of(SoftwaterApplication.class);
        Map<String, Set<String>> actual = modules.stream().collect(Collectors.toMap(
                module -> module.getIdentifier().toString(),
                module -> module.getAllowedDependencies(modules).stream()
                        .map(edge -> edge.getTargetModule().getIdentifier() + "::"
                                + edge.getTargetNamedInterface().getName())
                        .collect(Collectors.toUnmodifiableSet())));

        try (var reader = new BufferedReader(new InputStreamReader(
                Objects.requireNonNull(getClass().getResourceAsStream("/allowed-edges.csv")),
                StandardCharsets.UTF_8))) {
            assertThat(reader.readLine()).isEqualTo("module,allowed_dependencies");
            Map<String, Set<String>> expected = reader.lines()
                    .map(line -> line.split(",", 2))
                    .collect(Collectors.toMap(row -> row[0], row -> Arrays.stream(
                                    row[1].substring(1, row[1].length() - 1).split(","))
                            .filter(edge -> !edge.isEmpty())
                            .collect(Collectors.toUnmodifiableSet())));
            assertThat(actual).isEqualTo(expected);
            for (var module : modules) {
                var metadata = Class.forName(module.getBasePackage().getName() + ".package-info");
                var annotation = metadata.getAnnotation(ApplicationModule.class);
                assertThat(annotation).as("%s module metadata", module.getIdentifier()).isNotNull();
                assertThat(annotation.allowedDependencies())
                        .containsExactlyInAnyOrderElementsOf(expected.get(module.getIdentifier().toString()));
            }
        }
    }
}
