package com.softwater.identity.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. Evicts the principal cache. */
public record UserUpdated(UUID eventId, UUID orgId, Instant occurredAt, UUID userId) implements DomainEvent {
}
