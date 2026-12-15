package com.softwater.customers.api;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** value is an int: v1 meter-reading.entity.ts:30-31 `value: number` maps to MySQL int (D-015). */
public record ReadingView(UUID id, String connectionId, UUID connectedMeterId, String meterSerial, int value,
                          boolean estimated, ReadingStatus status, String referenceId, Instant createdAt,
                          List<ReadingRateView> rates) {
    public ReadingView {
        rates = rates == null ? List.of() : List.copyOf(rates);
    }
}
