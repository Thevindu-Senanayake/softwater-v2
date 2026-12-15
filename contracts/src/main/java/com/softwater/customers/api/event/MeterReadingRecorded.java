package com.softwater.customers.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Informational. Delivery ASYNC, outbox yes. Billing does NOT consume it (it calls MeterReadingApi directly). */
public record MeterReadingRecorded(UUID eventId, UUID orgId, Instant occurredAt, String connectionId, UUID readingId,
                                   int value, int consumption, String referenceId) implements DomainEvent {
}
