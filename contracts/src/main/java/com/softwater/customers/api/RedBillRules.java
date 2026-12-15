package com.softwater.customers.api;

import com.softwater.platform.api.money.Money;
import java.math.BigDecimal;

public record RedBillRules(boolean hasRedBillPenalty, RedBillCondition condition, PenaltyType type, Money creditLimit,
                           BigDecimal percentage, Money amount, Money otherCharge) {
}
