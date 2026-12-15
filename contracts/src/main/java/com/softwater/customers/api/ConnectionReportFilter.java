package com.softwater.customers.api;

import java.time.Instant;
import java.util.Set;
import java.util.UUID;

/**
 * Filter of ConnectionQuery.pageReport (D-078). Empty set = no restriction on that dimension. onlyConnectionIds is the
 * result of the red-bill filter computed by billing (at most 20_000 ids, DEV-A12); null = no id restriction, an empty
 * non-null set matches nothing. createdFrom and createdTo apply only when both are non-null (v1 Between).
 */
public record ConnectionReportFilter(Set<UUID> valveIds, Set<UUID> tariffIds, Set<UUID> billingZoneIds,
                                     Set<UUID> gnDivisionIds, Set<ActiveStatus> statuses, Instant createdFrom,
                                     Instant createdTo, Set<String> onlyConnectionIds) {
    public ConnectionReportFilter {
        valveIds = valveIds == null ? Set.of() : Set.copyOf(valveIds);
        tariffIds = tariffIds == null ? Set.of() : Set.copyOf(tariffIds);
        billingZoneIds = billingZoneIds == null ? Set.of() : Set.copyOf(billingZoneIds);
        gnDivisionIds = gnDivisionIds == null ? Set.of() : Set.copyOf(gnDivisionIds);
        statuses = statuses == null ? Set.of() : Set.copyOf(statuses);
        onlyConnectionIds = onlyConnectionIds == null ? null : Set.copyOf(onlyConnectionIds);
    }
}
