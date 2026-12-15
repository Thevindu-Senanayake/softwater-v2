package com.softwater.inventory.api.event;

import com.softwater.platform.api.event.DomainEvent;
import com.softwater.platform.api.money.Money;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. */
public record GinPosted(UUID eventId, UUID orgId, Instant occurredAt, UUID ginId, String ginCode, Money netAmount,
                        UUID expenseCategoryId) implements DomainEvent {
}
