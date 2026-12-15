package com.softwater.platform.api.money;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Objects;

/**
 * Immutable money value. Scale is always 2, rounding HALF_UP (00-ARCHITECTURE s5). Never use double/float.
 * JSON: written as a string with exactly 2 decimals ("1234.50"); read from a JSON string or a JSON number
 * (decision D-014). The accessor is {@link #amount()}; there is no value() alias.
 */
public record Money(BigDecimal amount) implements Comparable<Money> {
    public static final Money ZERO = new Money(BigDecimal.ZERO);

    public Money {
        Objects.requireNonNull(amount, "amount");
        amount = amount.setScale(2, RoundingMode.HALF_UP);
    }

    public static Money of(String decimal) {
        return new Money(new BigDecimal(decimal.trim()));
    }

    public static Money of(BigDecimal decimal) {
        return new Money(decimal);
    }

    public static Money of(long units, int cents) {
        return new Money(BigDecimal.valueOf(units).add(BigDecimal.valueOf(cents, 2)));
    }

    public static Money ofCents(long cents) {
        return new Money(BigDecimal.valueOf(cents, 2));
    }

    /** Null-safe: returns ZERO for null. */
    public static Money orZero(Money m) {
        return m == null ? ZERO : m;
    }

    public static Money sum(Iterable<Money> values) {
        BigDecimal total = BigDecimal.ZERO;
        for (Money m : values) {
            total = total.add(m.amount);
        }
        return new Money(total);
    }

    public Money plus(Money o) {
        return new Money(amount.add(o.amount));
    }

    public Money minus(Money o) {
        return new Money(amount.subtract(o.amount));
    }

    public Money negate() {
        return new Money(amount.negate());
    }

    public Money abs() {
        return new Money(amount.abs());
    }

    /** Multiplies and rounds HALF_UP to scale 2 once. */
    public Money times(BigDecimal factor) {
        return new Money(amount.multiply(factor));
    }

    /** Divides and rounds HALF_UP to scale 2 once. */
    public Money dividedBy(BigDecimal divisor) {
        return new Money(amount.divide(divisor, 2, RoundingMode.HALF_UP));
    }

    public Money max(Money o) {
        return compareTo(o) >= 0 ? this : o;
    }

    public Money min(Money o) {
        return compareTo(o) <= 0 ? this : o;
    }

    public int signum() {
        return amount.signum();
    }

    public boolean isZero() {
        return amount.signum() == 0;
    }

    public boolean isPositive() {
        return amount.signum() > 0;
    }

    public boolean isNegative() {
        return amount.signum() < 0;
    }

    @Override
    public int compareTo(Money o) {
        return amount.compareTo(o.amount);
    }

    /** Wire format: plain string, 2 decimals. */
    public String toPlainString() {
        return amount.toPlainString();
    }

    @Override
    public String toString() {
        return amount.toPlainString();
    }
}
