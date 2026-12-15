package com.softwater.ledger.api;

import java.util.List;
import java.util.UUID;

/**
 * Per-organisation reference-code sequences (single owner: ledger; billing uses it for bill codes, receipts, vouchers,
 * income, transfers, interest: D-L12, V-026). Joins the caller's transaction; one INSERT ... ON CONFLICT DO UPDATE ... RETURNING.
 */
public interface ReferenceSequenceApi {
    String next(UUID orgId, ReferenceType type);

    /** Reserves count consecutive codes atomically (v1 getNextIdWithGap + increaseNextIdByCount); count 1..100_000. */
    List<String> nextBlock(UUID orgId, ReferenceType type, int count);
}
