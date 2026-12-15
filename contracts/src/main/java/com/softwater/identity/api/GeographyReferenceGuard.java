package com.softwater.identity.api;

import java.util.UUID;

/** SPI defined by identity, implemented by customers: blocks deleting a geography row that is still referenced. */
public interface GeographyReferenceGuard {
    enum Kind { POST_OFFICE, AREA, STATE, STREET, GN_DIVISION, BILLING_ZONE, VALVE }

    boolean isReferenced(UUID orgId, Kind kind, UUID id);
}
