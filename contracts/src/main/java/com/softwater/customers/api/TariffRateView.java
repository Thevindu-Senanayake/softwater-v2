package com.softwater.customers.api;

import com.softwater.platform.api.money.Money;
import java.util.UUID;

/** from/to are meter units (int, v1 meter values are integers). */
public record TariffRateView(UUID id, int from, int to, Money rental, Money charge) {
}
