package com.softwater.customers.api.event;

import com.softwater.platform.api.event.DomainEvent;
import com.softwater.platform.api.money.Money;
import java.time.Instant;
import java.util.UUID;

/**
 * Delivery SYNC, outbox no. Billing posts (v1 recovery.service.ts:225-330): Dr connection lending / Cr income account
 * (creditAccountCode/creditAccountName, ledger type INCOME) amount charge; plus service/document charge pairs.
 */
public record RecoveryCreated(UUID eventId, UUID orgId, Instant occurredAt, UUID recoveryId, String recoveryCode,
                              String connectionId, String connectionName, Money charge, Money serviceCharge,
                              Money documentCharge, String creditAccountCode, String creditAccountName,
                              String description, UUID actor) implements DomainEvent {
}
