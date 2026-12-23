package com.softwater.identity.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, publishLocal only. */
public record OtpSmsSent(UUID eventId, UUID orgId, Instant occurredAt,
        UUID userId, String purpose, String outcome) implements DomainEvent {
    public OtpSmsSent {
        if (orgId == null) orgId = new UUID(0, 0);
    }
}
