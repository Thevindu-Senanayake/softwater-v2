package com.softwater.platform.api.output;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

public record ReportTable(List<String> columns, List<Map<String, Object>> rows,
                          Map<String, BigDecimal> totals, String dateBasis, String scopeLabel) {
}
