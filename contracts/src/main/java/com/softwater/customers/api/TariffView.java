package com.softwater.customers.api;

import com.softwater.platform.api.money.Money;
import java.util.List;
import java.util.UUID;

/** No version/effectiveFrom: tariff versioning is out of v2.0 (D-032). rates sorted by from ascending. */
public record TariffView(UUID id, String name, List<TariffRateView> rates, PenaltyRules penalty, RedBillRules redBill,
                         Money reconnectPrice, Money connectionPayment) {
    public TariffView {
        rates = rates == null ? List.of() : List.copyOf(rates);
    }
}
