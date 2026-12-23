package com.softwater.identity.api;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface UnsyncedReadingsGuard {
    record DeviceReport(String deviceId, Instant lastSyncAt, int pendingCount, Instant oldestPendingAt,
                        Instant reportedAt) {
    }

    /** An empty list means no device has reported. */
    List<DeviceReport> check(UUID userId);
}
