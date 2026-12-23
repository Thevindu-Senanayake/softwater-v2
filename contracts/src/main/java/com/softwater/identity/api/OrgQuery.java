package com.softwater.identity.api;

import java.util.Set;
import java.util.UUID;

public interface OrgQuery {
    record OrgView(UUID id, String code, String name, UUID divisionId, String status,
                   String defaultSmsLanguage) {
    }

    OrgView getByCode(String code);

    OrgView getById(UUID orgId);

    /** Active organizations in the subtree. */
    Set<UUID> orgsUnder(UUID unitId);

    String status(UUID orgId);
}
