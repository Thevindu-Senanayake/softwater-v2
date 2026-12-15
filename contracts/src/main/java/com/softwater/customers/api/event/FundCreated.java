package com.softwater.customers.api.event;

import com.softwater.platform.api.event.DomainEvent;
import com.softwater.platform.api.money.Money;
import java.time.Instant;
import java.util.UUID;

/**
 * Delivery SYNC, outbox no. Billing posts (v1 fund.service.ts:211-300): Dr connection lending / Cr fund category
 * liability account (creditAccountCode, creditAccountName, type LIABILITY) amount fundAmount; plus service/document
 * charge pairs to INCOME_SERVICE_CHARGE / INCOME_DOCUMENT_CHARGE when > 0.
 */
public record FundCreated(UUID eventId, UUID orgId, Instant occurredAt, UUID fundId, String fundCode, String connectionId,
                          String connectionName, Money fundAmount, Money serviceCharge, Money documentCharge,
                          String creditAccountCode, String creditAccountName, String description, UUID actor)
        implements DomainEvent {
}
