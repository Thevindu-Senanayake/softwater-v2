package com.softwater.identity.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. */
public record SettingChanged(UUID eventId, UUID orgId, Instant occurredAt,
        String level, String key) implements DomainEvent {
    public SettingChanged {
        if (orgId == null) orgId = new UUID(0, 0);
    }
}
