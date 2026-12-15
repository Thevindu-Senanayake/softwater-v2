package com.softwater.billing.api.event;

import com.softwater.platform.api.event.DomainEvent;
import com.softwater.platform.api.money.Money;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. Not consumed by notifications (v1 sent no SMS at bill issue). */
public record BillIssued(UUID eventId, UUID orgId, Instant occurredAt, UUID billId, String billCode, String connectionId,
                         UUID runId, Money dueAmount) implements DomainEvent {
}
