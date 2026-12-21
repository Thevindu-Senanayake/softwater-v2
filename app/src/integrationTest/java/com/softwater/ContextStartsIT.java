package com.softwater;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import static com.softwater.testsupport.PostgresTestContainer.*;
import static io.restassured.RestAssured.given;
import static io.restassured.mapper.ObjectMapperType.JACKSON_3;
import static org.assertj.core.api.Assertions.assertThat;

@ActiveProfiles("test")
@SpringBootTest(classes = {SoftwaterApplication.class, ContextStartsIT.Modules.class},
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ContextStartsIT {
    // The spike package has sample entities for tables that only exist in the JPA probe.
    @TestConfiguration(proxyBeanMethods = false)
    @EntityScan({"com.softwater.platform", "com.softwater.identity", "com.softwater.ledger",
            "com.softwater.customers", "com.softwater.inventory", "com.softwater.billing",
            "com.softwater.notifications"})
    static class Modules {}

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        registry.add("DB_URL", INSTANCE::getJdbcUrl);
        registry.add("DB_APP_USER", () -> APP);
        registry.add("DB_APP_PASSWORD", () -> APP_PASSWORD);
        registry.add("DB_OWNER_USER", () -> OWNER);
        registry.add("DB_OWNER_PASSWORD", () -> OWNER_PASSWORD);
    }

    @Test
    void healthIsUp(@LocalServerPort int port) {
        var health = given().port(port).redirects().follow(false).get("/actuator/health")
                .then().statusCode(200).extract().as(java.util.Map.class, JACKSON_3);
        assertThat(health.get("status")).isEqualTo("UP");
    }
}
