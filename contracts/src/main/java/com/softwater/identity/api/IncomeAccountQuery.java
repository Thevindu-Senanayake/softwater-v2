package com.softwater.identity.api;

import java.util.Collection;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

public interface IncomeAccountQuery {
    record IncomeAccountView(UUID id, String accountCode, String name, IncomeCategoryType type, boolean active) {
    }

    Optional<IncomeAccountView> byId(UUID orgId, UUID id);

    Map<UUID, IncomeAccountView> byIds(UUID orgId, Collection<UUID> ids);
}
