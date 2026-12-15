package com.softwater.platform.api.tenant;

import java.util.Optional;
import java.util.UUID;

/** SPI implemented by identity. Maps the v1 organisation code ("ORG12") to the v2 uuid. */
public interface OrgResolver {
    Optional<OrgRef> resolveCode(String orgCode);

    Optional<OrgRef> resolveId(UUID orgId);

    record OrgRef(UUID id, String code) {
    }
}
