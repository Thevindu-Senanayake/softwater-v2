package com.softwater.customers.api;

import com.softwater.platform.api.money.Money;
import java.util.UUID;

public record ReadingRateView(UUID id, RateType type, int difference, int from, int to, Money charge, Money amount) {
}
