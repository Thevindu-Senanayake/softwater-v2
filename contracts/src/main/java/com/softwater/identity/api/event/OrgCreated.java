package com.softwater.identity.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery SYNC + ASYNC, outbox yes. */
public record OrgCreated(UUID eventId, UUID orgId, Instant occurredAt,
        String orgCode, UUID divisionId) implements DomainEvent {
    public OrgCreated {
        if (orgId == null) orgId = new UUID(0, 0);
    }
}
