package com.softwater.platform.api.output;

import java.util.Map;
import java.util.Set;
import java.util.UUID;

public interface ReportProvider {
    String code();

    /** Read only. Totals are grouped by unit. */
    ReportTable run(Set<UUID> scope, Map<String, Object> params);
}
