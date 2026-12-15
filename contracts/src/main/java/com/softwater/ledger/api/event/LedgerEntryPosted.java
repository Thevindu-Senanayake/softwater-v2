package com.softwater.ledger.api.event;

import com.softwater.ledger.api.Book;
import com.softwater.platform.api.event.DomainEvent;
import com.softwater.platform.api.money.Money;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Delivery ASYNC, outbox yes. Emitted by PostingApi.post (not by postBatch). */
public record LedgerEntryPosted(UUID eventId, UUID orgId, Instant occurredAt, long entryId, Book book, long transactionNo,
                                List<String> referenceIds, Money totalDebit) implements DomainEvent {
}
