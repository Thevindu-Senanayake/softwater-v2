package com.softwater.platform.api.event;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * Shared-kernel event (several producers: billing WATER_BILL, inventory INVOICE, customers FUND/LOAN/RECOVERY), so it
 * lives in platform (D-010). Consumed by notifications (task_notification upsert by taskId). Delivery ASYNC, outbox no.
 */
public record BackgroundTaskStatusChanged(UUID eventId, UUID orgId, Instant occurredAt, long taskId, TaskType taskType,
                                          Status status, UUID createdBy, Map<String, Object> payload, String error)
        implements DomainEvent {
    public enum TaskType { WATER_BILL, INVOICE, FUND, LOAN, RECOVERY }

    public enum Status { PROCESSING, SUCCESS, ERROR }
}
