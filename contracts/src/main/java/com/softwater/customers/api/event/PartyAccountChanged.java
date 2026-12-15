package com.softwater.customers.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/**
 * A connection, agent, supplier or fund category account was defined/renamed/deactivated. Delivery SYNC, outbox no.
 * Billing (PartyAccountListener) calls AccountRegistryApi.register/rename/deactivate. accountName is the display name.
 */
public record PartyAccountChanged(UUID eventId, UUID orgId, Instant occurredAt, PartyAccountKind kind, Action action,
                                  String accountCode, String accountName) implements DomainEvent {
    public enum Action { DEFINED, RENAMED, DEACTIVATED }
}
