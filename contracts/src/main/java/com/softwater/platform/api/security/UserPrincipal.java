package com.softwater.platform.api.security;

import java.util.Arrays;
import java.util.Set;
import java.util.UUID;

public record UserPrincipal(UUID id, String email, String name, Set<Permission> permissions, Role role,
                            UUID orgId, String orgCode) {
    public UserPrincipal {
        permissions = permissions == null ? Set.of() : Set.copyOf(permissions);
    }

    public boolean has(Permission p) {
        return role == Role.ADMIN || permissions.contains(p);
    }

    public boolean hasAny(Permission... ps) {
        return role == Role.ADMIN || Arrays.stream(ps).anyMatch(permissions::contains);
    }
}
