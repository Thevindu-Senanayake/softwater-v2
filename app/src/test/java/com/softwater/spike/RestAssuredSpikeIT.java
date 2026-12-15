package com.softwater.spike;

import io.restassured.mapper.ObjectMapperType;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;

import java.math.BigDecimal;

import static com.softwater.spike.OpenApiSpikeIT.PROBE_PATH;
import static io.restassured.RestAssured.given;
import static io.restassured.http.ContentType.JSON;
import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(classes = OpenApiSpikeIT.ProbeConfiguration.class,
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class RestAssuredSpikeIT {
    @LocalServerPort
    private int port;

    @Test
    void postsJsonAndReadsResponseWithJackson3() {
        var response = given()
                .port(port)
                .contentType(JSON)
                .body(new Request(new BigDecimal("12.5")), ObjectMapperType.JACKSON_3)
                .when().post(PROBE_PATH)
                .then().statusCode(200).contentType(JSON)
                .extract().as(Response.class, ObjectMapperType.JACKSON_3);

        assertThat(response.amount()).isEqualTo("12.50");
    }

    record Request(BigDecimal amount) {}

    record Response(String amount) {}
}
