package com.softwater.build;

import org.junit.jupiter.api.Test;
import org.yaml.snakeyaml.Yaml;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.jar.JarFile;

import static org.assertj.core.api.Assertions.assertThat;

class CiWorkflowTest {
    private static final Path ROOT = Path.of(System.getProperty("softwater.rootDir"));

    @Test
    void stageOneJobsRunRequiredCommands() throws IOException {
        Map<String, Object> workflow = new Yaml().load(Files.readString(ROOT.resolve(".github/workflows/ci.yml")));
        var jobs = (Map<?, ?>) workflow.get("jobs");
        Map.of("contracts-javac", "bash contracts/compile.sh",
                "unit-and-architecture", "./gradlew test --no-daemon",
                "integration", "./gradlew integrationTest --no-daemon",
                "e2e", "./gradlew e2eTest jacocoTestReport jacocoTestCoverageVerification --no-daemon",
                "brief-lint", "node tools/lint-briefs.js").forEach((job, command) ->
                assertThat(steps(jobs, job)).as(job).anyMatch(step -> command.equals(step.get("run"))));
        assertThat(((Map<?, ?>) jobs.get("e2e")).get("needs"))
                .isEqualTo(List.of("unit-and-architecture", "integration"));
        var scans = steps(jobs, "security");
        assertThat(scans).anyMatch(s -> String.valueOf(s.get("uses")).matches("gitleaks/gitleaks-action@v[0-9.]+"));
        var trivy = scans.stream().filter(s -> String.valueOf(s.get("uses"))
                .matches("aquasecurity/trivy-action@v[0-9]+[.][0-9]+[.][0-9]+")).findFirst().orElseThrow();
        var options = (Map<?, ?>) trivy.get("with");
        assertThat(options.get("scan-type")).isEqualTo("fs");
        assertThat(options.get("severity")).isEqualTo("HIGH,CRITICAL");
        assertThat(options.get("ignore-unfixed")).isEqualTo(true);
        assertThat(options.get("exit-code")).isEqualTo("1");
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> steps(Map<?, ?> jobs, String name) {
        return (List<Map<String, Object>>) ((Map<?, ?>) jobs.get(name)).get("steps");
    }

    @Test
    void executableContainsEveryModuleMigration() throws IOException {
        var modules = Files.readAllLines(ROOT.resolve("schema/modules.txt"));
        assertThat(modules).isNotEmpty();
        try (var jar = new JarFile(System.getProperty("softwater.bootJar"))) {
            for (var module : modules) {
                assertThat(module).isNotBlank();
                try (var files = Files.list(ROOT.resolve("schema").resolve(module))) {
                    var migrations = files.filter(path -> path.toString().endsWith(".sql")).toList();
                    assertThat(migrations).as(module).isNotEmpty();
                    for (var sql : migrations) {
                        var name = "BOOT-INF/classes/db/migration/" + module + "/" + sql.getFileName();
                        var entry = jar.getJarEntry(name);
                        assertThat(entry).as(name).isNotNull();
                        try (var input = jar.getInputStream(entry)) {
                            assertThat(input.readAllBytes()).as(name).isEqualTo(Files.readAllBytes(sql));
                        }
                    }
                }
            }
        }
    }
}
