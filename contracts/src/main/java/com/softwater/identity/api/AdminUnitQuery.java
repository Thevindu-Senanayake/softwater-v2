package com.softwater.identity.api;

import java.util.List;
import java.util.UUID;

public interface AdminUnitQuery {
    record AdminUnit(UUID id, String level, String name, UUID parentId, boolean active) {
    }

    AdminUnit getById(UUID unitId);

    List<AdminUnit> ancestors(UUID unitId);

    List<AdminUnit> descendants(UUID unitId);
}
