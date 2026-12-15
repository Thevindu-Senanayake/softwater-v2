package com.softwater.billing.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. */
public record BillRunFailed(UUID eventId, UUID orgId, Instant occurredAt, UUID runId, long taskId, int operationYear,
                            int operationMonth, int totalItems, int failedItems, String error, UUID createdBy)
        implements DomainEvent {
}
