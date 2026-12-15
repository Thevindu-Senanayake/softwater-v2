package com.softwater.customers.api;

import java.util.Collection;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

public interface TariffQuery {
    Optional<TariffView> find(UUID orgId, UUID tariffId);

    /** At most 2 statements regardless of size. */
    Map<UUID, TariffView> findAll(UUID orgId, Collection<UUID> tariffIds);
}
