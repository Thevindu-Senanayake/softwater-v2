package com.softwater.billing.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. A bill moved OPEN to CLOSED by a meter reading. */
public record BillClosed(UUID eventId, UUID orgId, Instant occurredAt, UUID billId, String billCode, String connectionId)
        implements DomainEvent {
}
