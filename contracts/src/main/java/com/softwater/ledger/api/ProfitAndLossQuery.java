package com.softwater.ledger.api;

import com.softwater.platform.api.money.Money;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;

/** v1 p-and-l.service.ts. Billing composes the production-cost P&L from this. Balance is signed (income negative). */
public interface ProfitAndLossQuery {
    record Row(String name, boolean fixedAccount, AccountType type, String accountCode, Money balance) {
    }

    List<Row> profitAndLoss(UUID orgId, YearMonth from, YearMonth to, boolean onlyExpenses);
}
