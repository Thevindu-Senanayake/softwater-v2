package com.softwater.identity.api;

import java.util.Set;
import java.util.UUID;

public interface TicketLinkTarget {
    String module();

    Set<String> targetTypes();

    boolean verify(UUID orgId, String targetType, UUID targetId);
}
