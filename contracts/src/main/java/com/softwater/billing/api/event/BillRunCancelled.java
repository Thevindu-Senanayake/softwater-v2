package com.softwater.billing.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. */
public record BillRunCancelled(UUID eventId, UUID orgId, Instant occurredAt, UUID runId, long taskId, int operationYear,
                               int operationMonth, UUID createdBy) implements DomainEvent {
}
