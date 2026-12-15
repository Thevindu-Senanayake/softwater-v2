package com.softwater.ledger.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. */
public record LedgerEntryReversed(UUID eventId, UUID orgId, Instant occurredAt, String referenceId,
                                  String reversingReferenceId, long transactionNo) implements DomainEvent {
}
