package com.softwater.customers.api.event;

import com.softwater.customers.api.ActiveStatus;
import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. */
public record ConnectionStatusChanged(UUID eventId, UUID orgId, Instant occurredAt, String connectionId,
                                      ActiveStatus from, ActiveStatus to) implements DomainEvent {
}
