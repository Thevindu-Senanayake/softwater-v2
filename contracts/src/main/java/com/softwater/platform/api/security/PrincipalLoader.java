package com.softwater.platform.api.security;

import java.util.Optional;

/** SPI implemented by identity. */
public interface PrincipalLoader {
    Optional<UserPrincipal> load(String idpSubject, String orgCodeClaim);
}
