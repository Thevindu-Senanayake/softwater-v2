package com.softwater.platform.api.security;

import java.util.Optional;

public interface CurrentPrincipal {
    /** Throws BusinessException(UNAUTHENTICATED) when no principal. */
    UserPrincipal require();

    Optional<UserPrincipal> get();
}
