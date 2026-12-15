package com.softwater.ledger.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Delivery SYNC in the approving transaction, outbox no (publishLocal). Billing handles it with EventListener +
 * Transactional(MANDATORY) and creates one invoice adjustment per connection-account line (v1
 * operator-ledger-entry.service.ts:62-95) atomically with the posting. A failing handler rolls back the approval.
 */
public record OperatorEntryApproved(UUID eventId, UUID orgId, Instant occurredAt, UUID requestId, String code,
                                    UUID approvedBy, List<ApprovedLine> lines) implements DomainEvent {
    public OperatorEntryApproved {
        lines = lines == null ? List.of() : List.copyOf(lines);
    }
}
