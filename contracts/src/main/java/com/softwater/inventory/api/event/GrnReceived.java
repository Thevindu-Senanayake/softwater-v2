package com.softwater.inventory.api.event;

import com.softwater.platform.api.event.DomainEvent;
import com.softwater.platform.api.money.Money;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. */
public record GrnReceived(UUID eventId, UUID orgId, Instant occurredAt, UUID grnId, String grnCode, UUID supplierId,
                          Money netAmount) implements DomainEvent {
}
