package com.softwater.spike;

import org.junit.jupiter.api.Test;
import org.junit.platform.engine.discovery.DiscoverySelectors;
import org.junit.platform.launcher.core.LauncherDiscoveryRequestBuilder;
import org.junit.platform.launcher.core.LauncherFactory;
import org.junit.platform.launcher.listeners.SummaryGeneratingListener;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

class Boot4SpikeReportTest {
    private static final Map<String, List<String>> CRITERIA = Map.of(
            "A", List.of("S0-1", "S0-2", "S0-6", "S0-11", "S0-12", "S0-13"),
            "B", List.of("S0-4", "S0-5", "S0-8"),
            "C", List.of("S0-9", "S0-10", "S0-14", "S0-15"),
            "D", List.of("S0-3", "S0-7", "S0-16", "S0-17", "S0-18"),
            "E", List.of("S0-19", "S0-20", "S0-21"));
    private static final Map<String, Set<String>> REQUIRED_TESTS = Map.ofEntries(
            Map.entry("S0-2", Set.of("SchemaRulesSpikeTest")),
            Map.entry("S0-3", Set.of("FlywaySpikeIT")),
            Map.entry("S0-4", Set.of("ModularityTests", "ModularityNegativeTest")),
            Map.entry("S0-5", Set.of("AllowedEdgesTest")),
            Map.entry("S0-6", Set.of("JacksonMoneySpikeTest")),
            Map.entry("S0-7", Set.of("TenantRunAsSpikeIT")),
            Map.entry("S0-8", Set.of("ModulithEventsSpikeIT")),
            Map.entry("S0-9", Set.of("BatchTenantSpikeIT")),
            Map.entry("S0-10", Set.of("RetrySpikeTest")),
            Map.entry("S0-11", Set.of("SecuritySpikeIT")),
            Map.entry("S0-12", Set.of("OpenApiSpikeIT", "MockBeanReplacementSpikeTest")),
            Map.entry("S0-13", Set.of("RestAssuredSpikeIT", "WireMockSpikeIT", "JqwikSpikeTest", "ArchUnitSpikeTest")),
            Map.entry("S0-14", Set.of("BatchControlSpikeIT")),
            Map.entry("S0-15", Set.of("TestcontainersSpikeIT")),
            Map.entry("S0-16", Set.of("HibernateConverterSpikeIT")),
            Map.entry("S0-17", Set.of("JdbcClientSpikeIT")),
            Map.entry("S0-18", Set.of("JpaPropertiesSpikeIT")),
            Map.entry("S0-19", Set.of("ObservabilitySpikeIT")),
            Map.entry("S0-20", Set.of("QueryCountSpikeIT")));

    private static final Pattern CRITERION_ID = Pattern.compile("S0-[1-9][0-9]*");
    private static final Pattern WAIVER = Pattern.compile("WAIVED (D-[0-9]{3})");
    private static final Pattern DECISION = Pattern.compile("(?m)^###\\s+(D-[0-9]{3})(?:\\s|$)");
    private static final Pattern TEST_CLASS = Pattern.compile("(?:[a-zA-Z_$][\\w$]*\\.)+[a-zA-Z_$][\\w$]*");

    @Test
    void selectedSpikeHasApprovedResultsAndPassingEvidence() throws IOException {
        var root = Path.of(System.getProperty("softwater.rootDir"));
        var spike = System.getProperty("spike", "A");
        assertThat(CRITERIA).as("spike selector").containsKey(spike);
        var criteria = CRITERIA.get(spike);
        var decisions = DECISION.matcher(Files.readString(root.resolve("specs/00-DECISIONS.md"))).results()
                .map(match -> match.group(1)).collect(Collectors.toSet());
        var rows = readRows(root.resolve("docs/boot4-spike.md"), criteria);
        assertThat(rows.keySet()).containsExactlyInAnyOrderElementsOf(criteria);

        var checkedClasses = new HashSet<String>();
        for (var criterion : criteria) {
            var row = rows.get(criterion);
            assertThat(row.evidence()).as("%s evidence", criterion).isNotBlank();
            if (row.result().equals("PASS")) {
                var testNames = row.classes().stream().map(name -> name.substring(name.lastIndexOf('.') + 1))
                        .collect(Collectors.toSet());
                assertThat(testNames).as("%s required tests", criterion)
                        .containsAll(REQUIRED_TESTS.getOrDefault(criterion, Set.of()));
            } else {
                var waiver = WAIVER.matcher(row.result());
                assertThat(waiver.matches()).as("%s result: %s", criterion, row.result()).isTrue();
                assertThat(decisions).as("%s waiver decision", criterion).contains(waiver.group(1));
            }

            for (var testClass : row.classes()) {
                if (checkedClasses.add(testClass)) {
                    assertTestsPass(criterion, testClass);
                }
            }
        }
    }

    private static Map<String, Row> readRows(Path report, List<String> criteria) throws IOException {
        var rows = new LinkedHashMap<String, Row>();
        for (var line : Files.readAllLines(report)) {
            var columns = line.split("(?<!\\\\)\\|", -1);
            if (columns.length < 3 || !CRITERION_ID.matcher(columns[1].strip()).matches()) {
                continue;
            }
            var id = columns[1].strip();
            if (!criteria.contains(id)) {
                continue;
            }
            assertThat(columns).as("%s report columns", id).hasSize(7);
            assertThat(rows).as("duplicate row for %s", id).doesNotContainKey(id);
            var testCell = columns[3].strip();
            List<String> classes = testCell.equals("—") ? List.of()
                    : List.of(testCell.replace("\u0060", "").split("\\s*,\\s*"));
            assertThat(classes).allMatch(name -> TEST_CLASS.matcher(name).matches());
            rows.put(id, new Row(columns[2].strip(), classes, columns[4].strip()));
        }
        return rows;
    }

    private static void assertTestsPass(String criterion, String name) {
        assertThat(name).as("%s must name independent evidence", criterion)
                .isNotEqualTo(Boot4SpikeReportTest.class.getName());
        var request = LauncherDiscoveryRequestBuilder.request()
                .selectors(DiscoverySelectors.selectClass(name)).build();
        var listener = new SummaryGeneratingListener();
        LauncherFactory.create().execute(request, listener);

        var summary = listener.getSummary();
        assertThat(summary.getFailures())
                .as("%s: %s", criterion, name)
                .isEmpty();
        assertThat(summary.getTestsFoundCount()).as("%s discovered tests", name).isPositive();
        assertThat(summary.getTestsSucceededCount()).as("%s passing tests", name)
                .isEqualTo(summary.getTestsFoundCount());
    }

    private record Row(String result, List<String> classes, String evidence) {}
}
