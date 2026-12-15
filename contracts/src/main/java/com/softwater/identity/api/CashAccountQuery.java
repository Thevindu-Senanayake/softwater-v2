package com.softwater.identity.api;

import java.util.Collection;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/** v1 current_asset_account (org-service). Masters are owned by identity (D-005); the ledger registry is fed by events. */
public interface CashAccountQuery {
    record CashAccountView(UUID id, String accountCode, String name, CashAccountType type,
                           CurrentAssetAccountType currentAssetType, boolean active) {
    }

    Optional<CashAccountView> byId(UUID orgId, UUID id);

    /** All cash/bank accounts of the organisation (reference data, at most 1_000 rows, DEV-A11), ordered by account code. */
    java.util.List<CashAccountView> list(UUID orgId);

    Map<UUID, CashAccountView> byIds(UUID orgId, Collection<UUID> ids);
}
