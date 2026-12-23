package com.softwater.identity.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. */
public record SessionRevoked(UUID eventId, UUID orgId, Instant occurredAt,
        UUID sessionId, UUID userId, String reason) implements DomainEvent {
    public SessionRevoked {
        if (orgId == null) orgId = new UUID(0, 0);
    }
}
