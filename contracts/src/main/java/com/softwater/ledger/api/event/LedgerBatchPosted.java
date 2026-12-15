package com.softwater.ledger.api.event;

import com.softwater.ledger.api.Book;
import com.softwater.platform.api.event.DomainEvent;
import com.softwater.platform.api.money.Money;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. One per postBatch call, never one per entry. */
public record LedgerBatchPosted(UUID eventId, UUID orgId, Instant occurredAt, Book book, long firstEntryId,
                                long lastEntryId, int entryCount, Money totalDebit) implements DomainEvent {
}
