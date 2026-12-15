package com.softwater.customers.api;

import java.time.Instant;
import java.util.UUID;

/**
 * Billing calls record() inside its own transaction (D-002); customers publishes no event that billing must react to.
 * All methods join the caller's transaction.
 */
public interface MeterReadingApi {
    /**
     * readingId nullable (generated). status: READ for billing, REPAIRED/REPLACED for complaints. referenceId: bill
     * code or complaint id. initial: v1 isInitial.
     */
    record RecordReadingCommand(UUID orgId, String connectionId, UUID readingId, int value, boolean estimated,
                                ReadingStatus status, String referenceId, boolean initial, UUID actor) {
    }

    record RecordedReading(UUID readingId, String connectionId, int previousValue, Instant previousAt, int value,
                           int consumption, RateBreakdown rates, boolean alreadyExisted) {
    }

    record ReversedReading(UUID readingId, String connectionId, String newReferenceId) {
    }

    /**
     * Validation order (spec 03 s5.2): NOT_FOUND, METER_NOT_ACTIVE, NO_PREVIOUS_METER_READING_FOUND,
     * INVALID_READING_DIFFERENCE, tariff as of now. Idempotent on readingId (alreadyExisted=true, no writes).
     */
    RecordedReading record(RecordReadingCommand command);

    /**
     * Preview without persisting. v1 parity (D-031, meter-reading.service.ts:931-1000): charges are computed but rate
     * rows are returned only for the zero-difference special case.
     */
    RateBreakdown preview(UUID orgId, String connectionId, int reading);

    /** Voids the reading whose reference_id equals billCode (v1 reverseReading); REVERSED_ALREADY / NOT_FOUND. */
    ReversedReading reverse(UUID orgId, String billCode, String remark, UUID actor);

    /** Balance migrator support: creates a MIGRATED reading as baseline. */
    UUID recordMigrated(UUID orgId, String connectionId, int initialReading, String referenceId, UUID actor);
}
