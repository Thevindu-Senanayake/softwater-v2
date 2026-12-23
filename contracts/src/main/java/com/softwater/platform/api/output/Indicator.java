package com.softwater.platform.api.output;

import java.math.BigDecimal;

public record Indicator(String area, String code, String label, BigDecimal value, String unit,
                        BigDecimal previous, BigDecimal sameMonthLastYear, String link) {
}
