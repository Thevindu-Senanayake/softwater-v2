package com.softwater.customers.api;

import java.util.List;
import java.util.Set;
import java.util.UUID;

/** For inventory invoice runs (v1 OptionSearchConnectionDto, connection.repo.ts:162-193). */
public interface ConnectionSelectionApi {
    /**
     * categories are TARIFF ids (connection.tariffId IN (:categories), connection.repo.ts:188-193).
     * Result is ordered by connectionId ascending and capped at 20_000 (internal bound; more -> VALIDATION_ERROR).
     */
    record ConnectionSearchOptions(Set<String> specificConnections, Set<String> exceptConnections, Set<String> categories,
                                   boolean allConnection, boolean includeDisconnectedConnection,
                                   boolean primaryConnectionsOnly) {
        public ConnectionSearchOptions {
            specificConnections = specificConnections == null ? Set.of() : Set.copyOf(specificConnections);
            exceptConnections = exceptConnections == null ? Set.of() : Set.copyOf(exceptConnections);
            categories = categories == null ? Set.of() : Set.copyOf(categories);
        }
    }

    record ConnectionRef(String connectionId) {
    }

    List<ConnectionRef> resolve(UUID orgId, ConnectionSearchOptions options);
}
