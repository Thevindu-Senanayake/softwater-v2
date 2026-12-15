package com.softwater.identity.api;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Bulk lookups (replaces v1 getAll(ids)). Missing ids are absent from the maps. */
public interface GeographyQuery {
    record PostOfficeView(UUID id, String name, String code) {
    }

    record AreaView(UUID id, String name, UUID postOfficeId) {
    }

    record StateView(UUID id, String name, UUID areaId) {
    }

    record StreetView(UUID id, String name, UUID stateId) {
    }

    record BillingZoneView(UUID id, String name, String description) {
    }

    record GnDivisionView(UUID id, String name, String divisionNumber, String description) {
    }

    record ValveView(UUID id, String name, String description) {
    }

    Map<UUID, PostOfficeView> postOffices(Set<UUID> ids);

    Map<UUID, AreaView> areas(Set<UUID> ids);

    Map<UUID, StateView> states(Set<UUID> ids);

    Map<UUID, StreetView> streets(Set<UUID> ids);

    Map<UUID, BillingZoneView> billingZones(Set<UUID> ids);

    Map<UUID, GnDivisionView> gnDivisions(Set<UUID> ids);

    Map<UUID, ValveView> valves(Set<UUID> ids);

    List<BillingZoneView> allBillingZones(UUID orgId);
}
