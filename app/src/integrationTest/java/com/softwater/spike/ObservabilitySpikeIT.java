package com.softwater.spike;

import com.github.tomakehurst.wiremock.WireMockServer;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.tracing.Tracer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Bean;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Map;
import java.util.UUID;

import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.containing;
import static com.github.tomakehurst.wiremock.client.WireMock.equalTo;
import static com.github.tomakehurst.wiremock.client.WireMock.post;
import static com.github.tomakehurst.wiremock.client.WireMock.postRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.urlEqualTo;
import static com.github.tomakehurst.wiremock.core.WireMockConfiguration.options;
import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

@ExtendWith(OutputCaptureExtension.class)
class ObservabilitySpikeIT {
    private static final String TRACE_PATH = "/v1/traces";
    private static final String PROTOBUF = "application/x-protobuf";
    private static final String LOG_MESSAGE = "Spike E observability probe";
    private static final String SPAN_NAME = "softwater-observability-spike";

    @Test
    void exposesPrometheusAndCorrelatesTheJsonLogWithTheExportedSpan(CapturedOutput console) throws Exception {
        var collector = new WireMockServer(options().dynamicPort());
        collector.start();
        try {
            collector.stubFor(post(urlEqualTo(TRACE_PATH))
                    .willReturn(aResponse().withStatus(200).withHeader("Content-Type", PROTOBUF)));
            try (var context = new SpringApplicationBuilder(ProbeConfiguration.class).properties(Map.of(
                    "server.port", "0",
                    "management.endpoints.web.exposure.include", "prometheus",
                    "management.opentelemetry.tracing.export.otlp.endpoint", collector.baseUrl() + TRACE_PATH,
                    "logging.structured.format.console", "ecs"))
                    .run("--management.tracing.sampling.probability=1.0")) {
                var registry = context.getBean(MeterRegistry.class);
                registry.counter("softwater.auth.failures", "reason", "spike").increment();
                var port = context.getEnvironment().getRequiredProperty("local.server.port");
                assertPrometheusScrape(port);

                var orgId = UUID.randomUUID().toString();
                var tracer = context.getBean(Tracer.class);
                var span = tracer.nextSpan().name(SPAN_NAME).start();
                try (var scope = tracer.withSpan(span); var org = MDC.putCloseable("orgId", orgId)) {
                    LoggerFactory.getLogger(ObservabilitySpikeIT.class).info(LOG_MESSAGE);
                } finally {
                    span.end();
                }
                var lines = console.getOut().lines().filter(line -> line.contains(LOG_MESSAGE)).toList();
                assertThat(lines).hasSize(1);
                var json = JsonMapper.builder().enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                        .build().readTree(lines.getFirst());
                assertThat(json.isObject()).isTrue();
                assertThat(json.path("message").asString()).isEqualTo(LOG_MESSAGE);
                assertThat(json.path("orgId").asString()).isEqualTo(orgId);
                assertThat(json.path("traceId").asString()).matches("[0-9a-f]{32}")
                        .isEqualTo(span.context().traceId());

                var export = postRequestedFor(urlEqualTo(TRACE_PATH))
                        .withHeader("Content-Type", equalTo(PROTOBUF))
                        .withRequestBody(containing(SPAN_NAME));
                var traceId = HexFormat.of().parseHex(span.context().traceId());
                await().atMost(Duration.ofSeconds(15)).untilAsserted(() ->
                        assertThat(collector.findAll(export)).anySatisfy(request ->
                                assertThat(request.getBody()).containsSequence(traceId)));
            }
        } finally {
            collector.stop();
        }
    }

    private static void assertPrometheusScrape(String port) throws Exception {
        try (var client = HttpClient.newHttpClient()) {
            var uri = URI.create("http://localhost:" + port + "/actuator/prometheus");
            var request = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(10)).GET().build();
            var scrape = client.send(request, HttpResponse.BodyHandlers.ofString());
            assertThat(scrape.statusCode()).isEqualTo(200);
            assertThat(scrape.body()).containsPattern("(?m)^jvm_memory_used_bytes\\{[^\\r\\n]+");
            assertThat(scrape.body()).containsPattern("(?m)^softwater_auth_failures_total\\{reason=\"spike\"} 1\\.0$");
        }
    }

    @TestConfiguration(proxyBeanMethods = false)
    @EnableAutoConfiguration(exclude = DataSourceAutoConfiguration.class,
            excludeName = {
                    "org.springframework.modulith.events.config.EventPublicationAutoConfiguration",
                    "org.springframework.modulith.events.config.EventExternalizationAutoConfiguration",
                    "org.springframework.modulith.events.jdbc.JdbcEventPublicationAutoConfiguration"
            })
    static class ProbeConfiguration {
        @Bean
        SecurityFilterChain prometheusProbe(HttpSecurity http) {
            return http.authorizeHttpRequests(requests ->
                    requests.requestMatchers("/actuator/prometheus").permitAll().anyRequest().denyAll()).build();
        }
    }
}
