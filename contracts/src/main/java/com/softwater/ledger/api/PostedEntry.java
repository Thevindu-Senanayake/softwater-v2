package com.softwater.ledger.api;

import java.util.List;

/**
 * Result of a posting. When every pair was skipped (GENERAL book, all-zero pairs) no entry is created and the result is
 * {@link #empty()}: entryId 0, transactionNo 0, empty lineIds.
 */
public record PostedEntry(long entryId, long transactionNo, String transactionLabel, List<Long> lineIds, boolean replayed) {
    public PostedEntry {
        lineIds = lineIds == null ? List.of() : List.copyOf(lineIds);
    }

    public static PostedEntry empty() {
        return new PostedEntry(0L, 0L, "", List.of(), false);
    }

    public boolean isEmpty() {
        return entryId == 0L;
    }
}
