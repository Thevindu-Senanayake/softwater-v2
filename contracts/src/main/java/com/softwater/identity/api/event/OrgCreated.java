package com.softwater.identity.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery SYNC + ASYNC (billing seeds the ledger chart synchronously; audit is async), outbox yes (publish). */
public record OrgCreated(UUID eventId, UUID orgId, Instant occurredAt, String orgCode, String name, Integer packageId)
        implements DomainEvent {
}
