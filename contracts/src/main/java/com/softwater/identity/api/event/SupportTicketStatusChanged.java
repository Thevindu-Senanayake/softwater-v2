package com.softwater.identity.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. */
public record SupportTicketStatusChanged(UUID eventId, UUID orgId, Instant occurredAt,
        UUID ticketId, String from, String to) implements DomainEvent {
    public SupportTicketStatusChanged {
        if (orgId == null) orgId = new UUID(0, 0);
    }
}
