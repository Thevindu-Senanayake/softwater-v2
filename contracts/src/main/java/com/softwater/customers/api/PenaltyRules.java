package com.softwater.customers.api;

import com.softwater.platform.api.money.Money;
import java.math.BigDecimal;

/** percentage is a BigDecimal percent (e.g. 2.50), null when type is not PERCENTAGE. */
public record PenaltyRules(boolean hasPenalty, PenaltyType type, Money creditLimit, BigDecimal percentage, Money amount,
                           Money otherCharge) {
}
