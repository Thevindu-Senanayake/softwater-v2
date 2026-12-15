package com.softwater.identity.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. Evicts caches. */
public record OrgUpdated(UUID eventId, UUID orgId, Instant occurredAt, String orgCode) implements DomainEvent {
}
