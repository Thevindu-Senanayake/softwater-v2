package com.softwater.platform.api.security;

import java.util.Map;

/** SPI; customers adds agent fields to GET /v1/auth/user/me. */
public interface PrincipalEnricher {
    boolean supports(Role role);

    Map<String, Object> enrich(UserPrincipal principal);
}
