package com.softwater.platform.api.security;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Explicit marker for endpoints that any authenticated principal may call (reference-data GETs, decision D7 in 01).
 * ArchUnit rule 11: every controller method carries exactly one of RequiresPermission, RequiresRole, Authenticated,
 * PublicEndpoint.
 */
@Target({ElementType.METHOD, ElementType.TYPE})
@Retention(RetentionPolicy.RUNTIME)
public @interface Authenticated {
}
