package com.softwater.platform.api.time;

/** Calendar financial period (year, month 1..12). */
public record OperationPeriod(int year, int month) {
    public OperationPeriod {
        if (month < 1 || month > 12) {
            throw new IllegalArgumentException("month must be 1..12 but was " + month);
        }
    }
}
