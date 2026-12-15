package com.softwater.customers.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Informational. Delivery ASYNC, outbox yes. */
public record MeterReadingReversed(UUID eventId, UUID orgId, Instant occurredAt, String connectionId, UUID readingId,
                                   String billCode) implements DomainEvent {
}
