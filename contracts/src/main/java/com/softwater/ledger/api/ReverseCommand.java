package com.softwater.ledger.api;

import java.util.UUID;

/**
 * Reverses every non-reversal line whose referenceId equals {@code referenceId} (v1 reverseByRefId), optionally
 * restricted to entries whose sourceType equals {@code sourceType} (null = no restriction). Reversal lines get
 * referenceId "REV/" + original, swapped amounts, period = now (v1 saveAll with hasFinancialPeriod=false).
 */
public record ReverseCommand(UUID orgId, Book book, String referenceId, String sourceType, String remark,
                             UUID createdBy, String idempotencyKey) {
}
