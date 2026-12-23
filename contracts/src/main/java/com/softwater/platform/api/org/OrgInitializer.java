package com.softwater.platform.api.org;

import java.util.UUID;

public interface OrgInitializer {
    String name();

    int order();

    /** Runs in the creation transaction within the new organization's scope. */
    void initialize(UUID orgId);
}
