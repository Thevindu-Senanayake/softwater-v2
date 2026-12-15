package com.softwater.customers.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes (no PII beyond the business id). */
public record CustomerCreated(UUID eventId, UUID orgId, Instant occurredAt, String cusId, UUID userId)
        implements DomainEvent {
}
