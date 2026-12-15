package com.softwater.testsupport;

import net.ttddyy.dsproxy.QueryCountHolder;

public final class QueryCountAssert {
    private QueryCountAssert() {}

    /** Checks statements counted on the current thread since its counts were last cleared. */
    public static void assertMax(long maximum) {
        long actual = QueryCountHolder.getGrandTotal().getTotal();
        if (actual > maximum) {
            throw new AssertionError("Expected at most %d SQL statements but counted %d".formatted(maximum, actual));
        }
    }
}
