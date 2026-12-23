package com.softwater.platform.api.output;

import java.util.List;
import java.util.Set;
import java.util.UUID;

public interface IndicatorProvider {
    List<Indicator> indicators(Set<UUID> scope);
}
