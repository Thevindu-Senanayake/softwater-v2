package com.softwater.identity.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. No consumer yet. */
public record OrgNoticeChanged(UUID eventId, UUID orgId, Instant occurredAt, String paymentStatus, String specialNotice,
                               LocalDate noteExpiredDate) implements DomainEvent {
}
