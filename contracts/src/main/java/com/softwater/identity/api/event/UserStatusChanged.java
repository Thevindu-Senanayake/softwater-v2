package com.softwater.identity.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. */
public record UserStatusChanged(UUID eventId, UUID orgId, Instant occurredAt,
        UUID userId, String from, String to, String reason) implements DomainEvent {
    public UserStatusChanged {
        if (orgId == null) orgId = new UUID(0, 0);
    }
}
