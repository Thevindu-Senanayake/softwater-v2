package com.softwater.platform.api.time;

import java.time.LocalDate;
import java.time.YearMonth;

/**
 * Pure period helpers; the ONLY implementation of v1 util/financial-year-util.ts (used by billing R2 and inventory
 * R-INV-33; D-021).
 */
public final class FinancialPeriods {
    private FinancialPeriods() {
    }

    /**
     * v1 FinancialYearUtil.getOperationYearAndMonth(operationMonth). operationMonth0 is a JavaScript month index 0..11
     * chosen by the user; today is the business-zone date.
     * <ul>
     * <li>operationMonth0 == today's month index: (today.year, min(today.month + 1, 12)) where today.month is the 0-based index.</li>
     * <li>else if today is in January: (today.year - 1, min(operationMonth0 + 1, 12)).</li>
     * <li>else (today.year, min(operationMonth0 + 1, 12)).</li>
     * </ul>
     */
    public static OperationPeriod fromOperationMonth(int operationMonth0, LocalDate today) {
        int todayMonth0 = today.getMonthValue() - 1;
        if (operationMonth0 == todayMonth0) {
            return new OperationPeriod(today.getYear(), Math.min(todayMonth0 + 1, 12));
        } else if (todayMonth0 + 1 == 1) {
            return new OperationPeriod(today.getYear() - 1, Math.min(operationMonth0 + 1, 12));
        } else {
            return new OperationPeriod(today.getYear(), Math.min(operationMonth0 + 1, 12));
        }
    }

    /** v1 getFinancialYearAndPeriod: year = getFullYear(), period = getMonth() + 1 (calendar). */
    public static OperationPeriod calendarPeriod(LocalDate date) {
        return new OperationPeriod(date.getYear(), date.getMonthValue());
    }

    public static YearMonth toYearMonth(OperationPeriod p) {
        return YearMonth.of(p.year(), p.month());
    }
}
