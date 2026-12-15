package com.softwater.inventory.api.event;

import com.softwater.platform.api.event.DomainEvent;
import com.softwater.platform.api.money.Money;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. */
public record GrnReturnPosted(UUID eventId, UUID orgId, Instant occurredAt, UUID grnReturnId, String debitNoteCode,
                              Money amount) implements DomainEvent {
}
