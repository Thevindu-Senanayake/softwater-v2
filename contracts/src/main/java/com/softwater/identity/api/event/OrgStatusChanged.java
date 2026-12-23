package com.softwater.identity.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. */
public record OrgStatusChanged(UUID eventId, UUID orgId, Instant occurredAt,
        String orgCode, String status, String reason) implements DomainEvent {
    public OrgStatusChanged {
        if (orgId == null) orgId = new UUID(0, 0);
    }
}
