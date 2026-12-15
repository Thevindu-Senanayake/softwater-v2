package com.softwater.identity.api;

import java.util.Collection;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

public interface ExpenseCategoryQuery {
    record ExpenseCategoryView(UUID id, String accountCode, String name, ExpenseCategoryType type, boolean active) {
    }

    Optional<ExpenseCategoryView> byId(UUID orgId, UUID id);

    Map<UUID, ExpenseCategoryView> byIds(UUID orgId, Collection<UUID> ids);
}
