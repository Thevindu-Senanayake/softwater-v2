package com.softwater.billing.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. taskId is the notification task id (TaskIds.next()). */
public record BillRunStarted(UUID eventId, UUID orgId, Instant occurredAt, UUID runId, long taskId, int operationYear,
                             int operationMonth, int totalItems, UUID createdBy) implements DomainEvent {
}
