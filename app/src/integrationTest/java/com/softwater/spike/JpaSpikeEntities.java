package com.softwater.spike;

import com.softwater.platform.api.money.Money;
import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Converter;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

final class JpaSpikeEntities {
    private JpaSpikeEntities() {}

    @Entity
    @Table(schema = "migration", name = "run")
    static class UuidSample {
        @Id
        UUID id;
    }

    @Entity
    @Table(schema = "identity", name = "package")
    static class MoneySample {
        @Id
        Integer id;

        @Convert(converter = MoneyConverter.class)
        @Column(precision = 20, scale = 2)
        Money rental;
    }

    @Converter
    static class MoneyConverter implements AttributeConverter<Money, BigDecimal> {
        @Override
        public BigDecimal convertToDatabaseColumn(Money money) {
            return money == null ? null : money.amount();
        }

        @Override
        public Money convertToEntityAttribute(BigDecimal amount) {
            return amount == null ? null : Money.of(amount);
        }
    }

    @Entity
    @Table(schema = "platform", name = "event_publication")
    static class InstantSample {
        @Id
        UUID id;

        @Column(name = "publication_date")
        Instant publicationDate;
    }

    @Entity
    @Table(schema = "platform", name = "event_publication_archive")
    static class IntegerSample {
        @Id
        UUID id;

        @Column(name = "completion_attempts")
        Integer completionAttempts;
    }

    @Entity
    @Table(schema = "platform", name = "audit_log")
    static class BigintIdentitySample {
        @Id
        @GeneratedValue(strategy = GenerationType.IDENTITY)
        Long id;
    }

    @Entity
    @Table(schema = "outbox", name = "event")
    static class JsonbSample {
        @Id
        UUID id;

        @JdbcTypeCode(SqlTypes.JSON)
        String payload;
    }
}
