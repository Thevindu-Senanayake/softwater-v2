package com.softwater.platform.api.paging;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Controller opt-in for v1 all=true. Every use MUST name a bound and the Deviation id that approved it (00 section 9);
 * ArchUnit fails the build if deviation() is not listed in 00-ARCHITECTURE.md.
 */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
public @interface AllowUnbounded {
    int max();

    String deviation();
}
