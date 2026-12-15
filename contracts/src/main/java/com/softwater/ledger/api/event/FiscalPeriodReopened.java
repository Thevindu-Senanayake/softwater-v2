package com.softwater.ledger.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. */
public record FiscalPeriodReopened(UUID eventId, UUID orgId, Instant occurredAt, int year, int month, String reason)
        implements DomainEvent {
}
