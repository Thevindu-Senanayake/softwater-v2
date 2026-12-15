package com.softwater.customers.api.event;

import com.softwater.platform.api.event.DomainEvent;
import com.softwater.platform.api.money.Money;
import java.time.Instant;
import java.util.UUID;

/** Delivery SYNC, outbox no. Billing posts Dr connection / Cr INCOME_RECONNECTION when fee > 0 (spec 04 R5 corrected). */
public record ConnectionReconnected(UUID eventId, UUID orgId, Instant occurredAt, String connectionId,
                                    String connectionName, String reconnectCode, Money fee, UUID actor)
        implements DomainEvent {
}
