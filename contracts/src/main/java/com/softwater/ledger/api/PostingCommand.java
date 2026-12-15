package com.softwater.ledger.api;

import java.util.List;
import java.util.UUID;

/**
 * Atomic posting request (one journal entry). pairs: 1..500. idempotencyKey required, <= 128 chars, unique per
 * (orgId, book): same key + same payload hash returns the stored PostedEntry with replayed=true; same key + different
 * payload -> LEDGER_IDEMPOTENCY_CONFLICT. txnGroupKey (nullable): commands sharing a key share one transaction number.
 * sourceType/sourceRef describe the business document (e.g. BILL / INV-0001) and are stored on the entry; reversal may
 * be restricted by sourceType. There is NO entry date: v1 stamped every row with the server time of the save, and so
 * does v2 (ledger Clock).
 */
public record PostingCommand(java.util.UUID orgId, Book book, String idempotencyKey, String txnGroupKey, UUID createdBy,
                             String sourceType, String sourceRef, List<PostingPair> pairs) {
    public PostingCommand {
        pairs = pairs == null ? List.of() : List.copyOf(pairs);
    }
}
