package com.softwater.identity.api.event;

import com.softwater.platform.api.event.DomainEvent;
import com.softwater.platform.api.security.Permission;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. Evicts the principal cache. */
public record RoleChanged(UUID eventId, UUID orgId, Instant occurredAt, UUID roleId, Set<Permission> permissions)
        implements DomainEvent {
    public RoleChanged {
        permissions = permissions == null ? Set.of() : Set.copyOf(permissions);
    }
}
