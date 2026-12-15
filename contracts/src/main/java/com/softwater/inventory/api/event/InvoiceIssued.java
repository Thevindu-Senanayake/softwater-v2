package com.softwater.inventory.api.event;

import com.softwater.platform.api.event.DomainEvent;
import com.softwater.platform.api.money.Money;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. One per invoice created. */
public record InvoiceIssued(UUID eventId, UUID orgId, Instant occurredAt, UUID invoiceId, String invoiceCode,
                            String connectionId, Money netAmount) implements DomainEvent {
}
