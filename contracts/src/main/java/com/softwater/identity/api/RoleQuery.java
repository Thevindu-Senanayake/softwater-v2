package com.softwater.identity.api;

import com.softwater.platform.api.security.Permission;
import java.util.Set;
import java.util.UUID;

public interface RoleQuery {
    Set<Permission> permissionsOf(UUID roleId);
}
