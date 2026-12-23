package com.softwater.platform.api.security;

import java.util.Set;
import java.util.UUID;

import java.util.Arrays;

public record UserPrincipal(UUID id, String name, Role role, Set<Permission> permissions,
                            UUID orgId, String orgCode, UUID adminUnitId, AppKind app,
                            UUID sessionId, Set<UUID> zoneIds, UUID agencyId) {
    public UserPrincipal {
        permissions = permissions == null ? Set.of() : Set.copyOf(permissions);
        zoneIds = zoneIds == null ? Set.of() : Set.copyOf(zoneIds);
    }

    public boolean has(Permission p) {
        return permissions.contains(p);
    }

    public boolean hasAny(Permission... ps) {
        return Arrays.stream(ps).anyMatch(this::has);
    }
}
