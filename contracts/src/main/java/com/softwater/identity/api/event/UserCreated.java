package com.softwater.identity.api.event;

import com.softwater.platform.api.event.DomainEvent;
import com.softwater.platform.api.security.Role;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. */
public record UserCreated(UUID eventId, UUID orgId, Instant occurredAt, UUID userId, Role role, String email)
        implements DomainEvent {
}
