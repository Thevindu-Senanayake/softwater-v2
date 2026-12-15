package com.softwater.ledger.api;

import java.util.List;

/** transactionNo is null when nothingToReverse. */
public record ReverseResult(List<Long> lineIds, Long transactionNo, boolean nothingToReverse) {
    public ReverseResult {
        lineIds = lineIds == null ? List.of() : List.copyOf(lineIds);
    }
}
