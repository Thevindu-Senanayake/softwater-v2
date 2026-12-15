package com.softwater.billing.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. Also emitted for COMPLETED_WITH_ERRORS (failedItems > 0). */
public record BillRunCompleted(UUID eventId, UUID orgId, Instant occurredAt, UUID runId, long taskId, int operationYear,
                               int operationMonth, int totalItems, int failedItems, UUID createdBy)
        implements DomainEvent {
}
