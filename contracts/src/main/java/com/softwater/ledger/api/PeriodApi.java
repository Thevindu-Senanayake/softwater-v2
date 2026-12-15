package com.softwater.ledger.api;

import java.time.Instant;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;

public interface PeriodApi {
    enum Status { OPEN, CLOSED }

    record PeriodState(UUID orgId, int year, int month, Status status, Instant closedAt, UUID closedBy) {
    }

    /** Creates the row as OPEN if absent. */
    PeriodState state(UUID orgId, YearMonth period);

    /** Idempotent. */
    PeriodState close(UUID orgId, YearMonth period, UUID by);

    /** Audited; REST needs LEDGER_FULL. */
    PeriodState reopen(UUID orgId, YearMonth period, UUID by, String reason);

    List<PeriodState> list(UUID orgId, int year);
}
