package com.softwater.customers.api.event;

import com.softwater.platform.api.event.DomainEvent;
import com.softwater.platform.api.money.Money;
import java.time.Instant;
import java.util.UUID;

/**
 * Delivery SYNC, outbox no. Billing posts (v1 concession.service.ts approveConcession): Dr connection lending / Cr
 * connection normal amount concessionAmount (remark combine(description, customerName)); service/document charge pairs
 * Dr connection lending / Cr income when > 0.
 */
public record ConcessionApproved(UUID eventId, UUID orgId, Instant occurredAt, UUID concessionId, String code,
                                 String connectionId, String connectionName, String customerName, Money concessionAmount,
                                 Money serviceCharge, Money documentCharge, String description, UUID actor)
        implements DomainEvent {
}
