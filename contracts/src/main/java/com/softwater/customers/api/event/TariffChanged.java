package com.softwater.customers.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. */
public record TariffChanged(UUID eventId, UUID orgId, Instant occurredAt, UUID tariffId) implements DomainEvent {
}
