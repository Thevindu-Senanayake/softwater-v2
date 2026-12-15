package com.softwater.spike;

import com.softwater.platform.api.error.ErrorCode;
import com.softwater.platform.api.money.Money;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import tools.jackson.core.JsonGenerator;
import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.SerializationContext;
import tools.jackson.databind.ValueDeserializer;
import tools.jackson.databind.ValueSerializer;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.module.SimpleModule;

import java.time.Instant;
import java.time.OffsetDateTime;

import static com.softwater.spike.OpenApiSpikeIT.PROBE_PATH;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.http.MediaType.APPLICATION_PROBLEM_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(classes = OpenApiSpikeIT.ProbeConfiguration.class)
@AutoConfigureMockMvc
class JacksonMoneySpikeTest {
    @Autowired
    private JsonMapper mapper;

    @Autowired
    private MockMvc mvc;

    @Test
    void writesTwoDecimalsAndReadsStringAndNumber() {
        var amount = Money.of("12.50");

        assertThat(mapper.writeValueAsString(amount)).isEqualTo("\"12.50\"");
        assertThat(mapper.readValue("12.5", Money.class)).isEqualTo(amount);
        assertThat(mapper.readValue("\"12.5\"", Money.class)).isEqualTo(amount);
    }

    @Test
    void invalidAmountReturnsValidationProblem() throws Exception {
        mvc.perform(post(PROBE_PATH).contentType(APPLICATION_JSON).content("{\"amount\":\"abc\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.code").value(ErrorCode.VALIDATION_ERROR.name()));
    }

    @Test
    void writesInstantAndOffsetDateTimeAsIsoStrings() {
        var instant = Instant.parse("2026-12-08T01:02:03Z");
        var offset = OffsetDateTime.parse("2026-12-08T06:32:03+05:30");

        assertThat(mapper.writeValueAsString(instant)).isEqualTo("\"2026-12-08T01:02:03Z\"");
        assertThat(mapper.writeValueAsString(offset)).isEqualTo("\"2026-12-08T06:32:03+05:30\"");
    }

    @Configuration(proxyBeanMethods = false)
    static class MoneyConfiguration {
        @Bean
        SimpleModule moneyModule() {
            var module = new SimpleModule("MoneyModule");
            module.addSerializer(Money.class, new ValueSerializer<Money>() {
                @Override
                public void serialize(Money amount, JsonGenerator generator, SerializationContext context) {
                    generator.writeString(amount.toPlainString());
                }
            });
            module.addDeserializer(Money.class, new ValueDeserializer<Money>() {
                @Override
                public Money deserialize(JsonParser parser, DeserializationContext context) {
                    if (parser.currentToken().isNumeric()) {
                        return Money.of(parser.getDecimalValue());
                    }
                    if (parser.currentToken() == JsonToken.VALUE_STRING) {
                        var value = parser.getString();
                        try {
                            return Money.of(value);
                        } catch (NumberFormatException invalidAmount) {
                            return (Money) context.handleWeirdStringValue(Money.class, value,
                                    "Expected a decimal amount");
                        }
                    }
                    return (Money) context.handleUnexpectedToken(Money.class, parser);
                }
            });
            return module;
        }
    }

    @RestControllerAdvice
    static class MoneyProblemAdvice {
        @ExceptionHandler(HttpMessageNotReadableException.class)
        ProblemDetail invalidAmount() {
            var problem = ProblemDetail.forStatus(HttpStatus.BAD_REQUEST);
            problem.setProperty("code", ErrorCode.VALIDATION_ERROR.name());
            return problem;
        }
    }
}
