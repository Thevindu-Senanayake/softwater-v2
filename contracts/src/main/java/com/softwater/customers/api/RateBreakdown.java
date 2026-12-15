package com.softwater.customers.api;

import com.softwater.platform.api.money.Money;
import java.util.List;

/** consumption = readingDifference in units. */
public record RateBreakdown(Money consumptionCharge, Money fixedRental, List<ReadingRateView> rates, int consumption) {
    public RateBreakdown {
        rates = rates == null ? List.of() : List.copyOf(rates);
    }
}
