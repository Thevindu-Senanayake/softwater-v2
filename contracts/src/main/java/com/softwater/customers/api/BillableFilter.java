package com.softwater.customers.api;

import java.util.Set;
import java.util.UUID;

/** billingZoneId null = all zones; status null = ACTIVE; excludeConnectionIds at most 5_000 (internal API bound). */
public record BillableFilter(UUID billingZoneId, ActiveStatus status, Set<String> excludeConnectionIds) {
    public BillableFilter {
        excludeConnectionIds = excludeConnectionIds == null ? Set.of() : Set.copyOf(excludeConnectionIds);
    }
}
