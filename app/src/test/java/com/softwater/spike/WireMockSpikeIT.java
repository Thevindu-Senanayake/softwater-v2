package com.softwater.spike;

import com.github.tomakehurst.wiremock.junit5.WireMockExtension;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;
import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.Objects;

import static com.github.tomakehurst.wiremock.client.WireMock.get;
import static com.github.tomakehurst.wiremock.client.WireMock.okJson;
import static com.github.tomakehurst.wiremock.core.WireMockConfiguration.wireMockConfig;
import static org.assertj.core.api.Assertions.assertThat;

class WireMockSpikeIT {
    static final String JWKS_PATH = "/spike/jwks.json";

    @RegisterExtension
    static final WireMockExtension wireMock = WireMockExtension.newInstance()
            .options(wireMockConfig().dynamicPort())
            .build();

    @Test
    void servesPublicJwksAndJsonBody() throws Exception {
        try (var fixture = Objects.requireNonNull(getClass().getResourceAsStream(JWKS_PATH));
                var client = HttpClient.newHttpClient()) {
            wireMock.stubFor(get(JWKS_PATH).willReturn(okJson(new String(fixture.readAllBytes(),
                    StandardCharsets.UTF_8))));
            wireMock.stubFor(get("/spike/json").willReturn(okJson("{\"result\":\"ready\"}")));

            var jwksResponse = client.send(HttpRequest.newBuilder(URI.create(wireMock.baseUrl() + JWKS_PATH))
                    .GET().build(), HttpResponse.BodyHandlers.ofString());
            var jsonResponse = client.send(HttpRequest.newBuilder(URI.create(wireMock.baseUrl() + "/spike/json"))
                    .GET().build(), HttpResponse.BodyHandlers.ofString());

            assertThat(jwksResponse.statusCode()).isEqualTo(200);
            assertThat(JWKSet.parse(jwksResponse.body()).getKeys()).singleElement()
                    .isInstanceOfSatisfying(RSAKey.class, key -> assertThat(key.isPrivate()).isFalse());
            assertThat(jsonResponse.statusCode()).isEqualTo(200);
            assertThat(JsonMapper.builder().build().readTree(jsonResponse.body()).path("result").asString())
                    .isEqualTo("ready");
        }
    }
}
