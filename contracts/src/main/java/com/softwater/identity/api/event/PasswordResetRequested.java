package com.softwater.identity.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox NO (contains a reset link: published with publishLocal). Consumer: notifications (email PASSWORD_RESET). */
public record PasswordResetRequested(UUID eventId, UUID orgId, Instant occurredAt, UUID userId, String email, String name,
                                     String resetUrl, String orgName) implements DomainEvent {
}
