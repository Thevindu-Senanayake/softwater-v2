package com.softwater.spike;

import com.softwater.platform.api.money.Money;
import net.jqwik.api.ForAll;
import net.jqwik.api.Property;

import static org.assertj.core.api.Assertions.assertThat;

class JqwikSpikeTest {
    @Property(tries = 1000)
    void canonicalDecimalRoundTripsMoneyFromCents(@ForAll long cents) {
        var amount = Money.ofCents(cents);

        assertThat(Money.of(amount.toPlainString())).isEqualTo(amount);
        assertThat(amount.amount().scale()).isEqualTo(2);
    }
}
