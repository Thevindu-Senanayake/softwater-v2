package com.softwater.customers.api;

import java.util.UUID;

/** For inventory complaints (meter replaced / reading recorded by a technician). Readings are ints. Same transaction as the caller. */
public interface ComplaintMeterApi {
    record MeterChangeResult(UUID connectedMeterId, UUID waterMeterId, UUID readingId) {
    }

    /** v1 ConnectedMeterService.createMeterWithReading with referenceId = complaintId: status REPLACED. */
    MeterChangeResult addMeterForComplaint(UUID orgId, String connectionId, int initReading, String serialNumber,
                                           long complaintId, UUID actor);

    /** v1 addMeterReadingByTheComplaint: status REPAIRED, isInitial=true, reference_id = complaintId. */
    void recordReadingForComplaint(UUID orgId, String connectionId, int reading, UUID actor, long complaintId);
}
