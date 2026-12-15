package com.softwater.customers.api.event;

import com.softwater.platform.api.event.DomainEvent;
import com.softwater.platform.api.money.Money;
import java.time.Instant;
import java.util.UUID;

/**
 * Delivery SYNC (listener: billing, EventListener + Transactional MANDATORY), outbox no (publishLocal).
 * Billing posts: Dr connection(lending) / Cr INCOME_NEW_CONNECTION amount; same pairs with INCOME_SERVICE_CHARGE and
 * INCOME_DOCUMENT_CHARGE when > 0 (v1 createConnectionPayment).
 */
public record NewConnectionPaymentCreated(UUID eventId, UUID orgId, Instant occurredAt, String connectionId,
                                          String connectionName, String paymentCode, Money amount, Money serviceCharge,
                                          Money documentCharge, String remark, UUID actor) implements DomainEvent {
}
