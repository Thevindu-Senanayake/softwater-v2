package com.softwater.platform.api.time;

import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;

/** Wraps the injected java.time.Clock; zone = property softwater.business-zone (Asia/Colombo). */
public interface BusinessClock {
    Instant now();

    LocalDate today();

    YearMonth currentPeriod();

    ZoneId zone();
}
