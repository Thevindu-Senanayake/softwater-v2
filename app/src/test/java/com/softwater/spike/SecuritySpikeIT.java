package com.softwater.spike;

import com.github.tomakehurst.wiremock.junit5.WireMockExtension;
import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JOSEObjectType;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.softwater.platform.api.error.ErrorCode;
import com.softwater.platform.api.security.Permission;
import com.softwater.platform.api.security.RequiresPermission;
import jakarta.servlet.http.HttpServletResponse;
import org.aopalliance.intercept.MethodInvocation;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;
import org.springframework.aop.support.annotation.AnnotationMatchingPointcut;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.authorization.AuthorizationManager;
import org.springframework.security.authorization.method.AuthorizationManagerBeforeMethodInterceptor;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.jwt.JwtAudienceValidator;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.authentication.JwtGrantedAuthoritiesConverter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.time.Clock;
import java.util.Arrays;
import java.util.Date;
import java.util.Map;

import static com.github.tomakehurst.wiremock.client.WireMock.okJson;
import static com.github.tomakehurst.wiremock.core.WireMockConfiguration.wireMockConfig;
import static com.softwater.platform.api.security.Permission.OPERATOR_LEDGER_ENTRY_FULL;
import static com.softwater.spike.OpenApiSpikeIT.PROBE_PATH;
import static com.softwater.spike.WireMockSpikeIT.JWKS_PATH;
import static org.springframework.http.HttpHeaders.AUTHORIZATION;
import static org.springframework.http.MediaType.APPLICATION_PROBLEM_JSON;
import static org.springframework.http.MediaType.APPLICATION_PROBLEM_JSON_VALUE;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(classes = SecuritySpikeIT.SecurityConfiguration.class)
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class SecuritySpikeIT {
    private static final String PROJECT_ID = "softwater-spike";
    private static final String ISSUER = "https://securetoken.google.com/" + PROJECT_ID;

    @RegisterExtension
    static final WireMockExtension wireMock = WireMockExtension.newInstance()
            .options(wireMockConfig().dynamicPort())
            .build();

    private static final RSAKey SIGNING_KEY = newSigningKey();

    @Autowired
    private MockMvc mvc;

    @Autowired
    private Clock clock;

    @BeforeEach
    void stubFirebaseJwks() {
        wireMock.stubFor(com.github.tomakehurst.wiremock.client.WireMock.get(JWKS_PATH)
                .willReturn(okJson(new JWKSet(SIGNING_KEY.toPublicJWK()).toString())));
    }

    @Test
    void acceptsFirebaseJwtWithRequiredPermission() throws Exception {
        mvc.perform(get(PROBE_PATH).header(AUTHORIZATION, bearerToken(ISSUER, PROJECT_ID, OPERATOR_LEDGER_ENTRY_FULL)))
                .andExpect(status().isOk())
                .andExpect(content().string("allowed"));
    }

    @Test
    void missingTokenReturnsAuthenticationProblem() throws Exception {
        mvc.perform(get(PROBE_PATH))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.code").value(ErrorCode.UNAUTHENTICATED.name()));
    }

    @Test
    void wrongAudienceReturnsAuthenticationProblem() throws Exception {
        mvc.perform(get(PROBE_PATH).header(AUTHORIZATION, bearerToken(ISSUER, "other-project", OPERATOR_LEDGER_ENTRY_FULL)))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.code").value(ErrorCode.UNAUTHENTICATED.name()));
    }

    @Test
    void wrongIssuerReturnsAuthenticationProblem() throws Exception {
        var token = bearerToken("https://securetoken.google.com/other-project",
                PROJECT_ID, OPERATOR_LEDGER_ENTRY_FULL);
        mvc.perform(get(PROBE_PATH).header(AUTHORIZATION, token))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.code").value(ErrorCode.UNAUTHENTICATED.name()));
    }

    @Test
    void missingPermissionReturnsAuthorizationProblem() throws Exception {
        mvc.perform(get(PROBE_PATH).header(AUTHORIZATION, bearerToken(ISSUER, PROJECT_ID)))
                .andExpect(status().isForbidden())
                .andExpect(content().contentTypeCompatibleWith(APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.code").value(ErrorCode.FORBIDDEN.name()));
    }

    private String bearerToken(String issuer, String audience, Permission... permissions) throws JOSEException {
        var now = clock.instant();
        var claims = new JWTClaimsSet.Builder()
                .issuer(issuer)
                .audience(audience)
                .subject("spike-user")
                .issueTime(Date.from(now))
                .expirationTime(Date.from(now.plusSeconds(300)))
                .claim("permissions", Arrays.stream(permissions).map(Permission::name).toList())
                .build();
        var header = new JWSHeader.Builder(JWSAlgorithm.RS256)
                .type(JOSEObjectType.JWT).keyID(SIGNING_KEY.getKeyID()).build();
        var jwt = new SignedJWT(header, claims);
        jwt.sign(new RSASSASigner(SIGNING_KEY));
        return "Bearer " + jwt.serialize();
    }

    private static RSAKey newSigningKey() {
        try {
            return new RSAKeyGenerator(2048).keyID("spike-rsa").generate();
        } catch (JOSEException error) {
            throw new ExceptionInInitializerError(error);
        }
    }

    @SpringBootConfiguration
    @EnableAutoConfiguration(exclude = DataSourceAutoConfiguration.class,
            excludeName = {
                    "org.springframework.modulith.events.config.EventPublicationAutoConfiguration",
                    "org.springframework.modulith.events.config.EventExternalizationAutoConfiguration",
                    "org.springframework.modulith.events.jdbc.JdbcEventPublicationAutoConfiguration"
            })
    @EnableMethodSecurity(prePostEnabled = false)
    @Import(ProtectedProbe.class)
    static class SecurityConfiguration {
        @Bean
        Clock clock() {
            return Clock.systemUTC();
        }

        @Bean
        JwtDecoder jwtDecoder() {
            var decoder = NimbusJwtDecoder.withJwkSetUri(wireMock.baseUrl() + JWKS_PATH).build();
            decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                    JwtValidators.createDefaultWithIssuer(ISSUER), new JwtAudienceValidator(PROJECT_ID)));
            return decoder;
        }

        @Bean
        SecurityFilterChain securityFilterChain(HttpSecurity http, JsonMapper mapper) {
            var authorities = new JwtGrantedAuthoritiesConverter();
            authorities.setAuthoritiesClaimName("permissions");
            authorities.setAuthorityPrefix("PERM_");
            var converter = new JwtAuthenticationConverter();
            converter.setJwtGrantedAuthoritiesConverter(authorities);

            return http.csrf(csrf -> csrf.disable())
                    .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                    .authorizeHttpRequests(requests -> requests.anyRequest().authenticated())
                    .exceptionHandling(errors -> errors
                            .authenticationEntryPoint((request, response, exception) ->
                                    writeProblem(mapper, response, HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED))
                            .accessDeniedHandler((request, response, exception) ->
                                    writeProblem(mapper, response, HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN)))
                    .oauth2ResourceServer(server -> server
                            .authenticationEntryPoint((request, response, exception) ->
                                    writeProblem(mapper, response, HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED))
                            .jwt(jwt -> jwt.jwtAuthenticationConverter(converter)))
                    .build();
        }

        @Bean
        static AuthorizationManagerBeforeMethodInterceptor requiresPermission() {
            var pointcut = new AnnotationMatchingPointcut(null, RequiresPermission.class, true);
            AuthorizationManager<MethodInvocation> manager = (authentication, invocation) -> {
                var annotation = invocation.getMethod().getAnnotation(RequiresPermission.class);
                var permissions = Arrays.stream(annotation.any())
                        .map(permission -> "PERM_" + permission.name()).toList();
                var granted = authentication.get().getAuthorities().stream().anyMatch(authority ->
                        permissions.contains(authority.getAuthority()));
                return new AuthorizationDecision(granted);
            };
            return new AuthorizationManagerBeforeMethodInterceptor(pointcut, manager);
        }

        private static void writeProblem(JsonMapper mapper, HttpServletResponse response,
                HttpStatus status, ErrorCode code) throws IOException {
            response.setStatus(status.value());
            response.setContentType(APPLICATION_PROBLEM_JSON_VALUE);
            mapper.writeValue(response.getOutputStream(),
                    Map.of("status", status.value(), "title", status.getReasonPhrase(), "code", code.name()));
        }
    }

    @RestController
    static class ProtectedProbe {
        @GetMapping(PROBE_PATH)
        @RequiresPermission(any = OPERATOR_LEDGER_ENTRY_FULL)
        String get() {
            return "allowed";
        }
    }
}
