package com.softwater.customers.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. */
public record MeterInstalled(UUID eventId, UUID orgId, Instant occurredAt, String connectionId, String serialNumber,
                             int initialReading) implements DomainEvent {
}
