package com.softwater.platform.api.idempotency;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Marks a state-changing endpoint. The platform interceptor (01 s4.9) requires header Idempotency-Key (missing or
 * malformed: 400 VALIDATION_ERROR, never a module-specific code), replays the stored response for a repeat with the same
 * body hash, 409 IDEMPOTENCY_KEY_REUSED for a different body, 409 REQUEST_IN_PROGRESS while running.
 * Rule (D-082): EVERY handler mapped with POST, PUT, PATCH or DELETE carries required=true, except the read-only POSTs
 * listed in app/src/test/resources/readonly-posts.txt (searches, reports, print), which carry no annotation. GET never does.
 */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
public @interface Idempotent {
    boolean required() default true;
}
