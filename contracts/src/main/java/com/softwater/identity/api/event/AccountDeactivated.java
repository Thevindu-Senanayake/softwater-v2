package com.softwater.identity.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery SYNC, outbox no. */
public record AccountDeactivated(UUID eventId, UUID orgId, Instant occurredAt, AccountMasterKind kind, UUID masterId,
                                 String accountCode) implements DomainEvent {
}
