package com.softwater.ledger.api;

import java.util.Optional;

/**
 * v1 FixedAccountType with the codes of libs/common/src/constants/fixed-account-type.ts (map at lines 51-87).
 * Declaration order matters: ofCode returns the FIRST constant with a code, reproducing the v1 first-entry-wins rule
 * (412000 resolves to INCOME_NEW_CONNECTION, 450000 to INCOME_CASH_INTEREST). Nobody hard-codes these numbers.
 */
public enum FixedAccount {
    INCOME_FIXED_RENTAL("401000"),
    INCOME_CONSUMPTION("402000"),
    INCOME_NEW_CONNECTION("412000"),
    INCOME_RECONNECTION("403000"),
    INCOME_PENALTY("404000"),
    INCOME_RED_BILL_PENALTY("405000"),
    INCOME_PENALTY_OTHER("414000"),
    INCOME_RED_BILL_PENALTY_OTHER("415000"),
    INCOME_SERVICE_CHARGE("406000"),
    INCOME_MAINTENANCE_CHARGE("407000"),
    INCOME_DOCUMENT_CHARGE("408000"),
    INCOME_SALES_MARGIN("409000"),
    INCOME_SALES_INTEREST("410000"),
    INCOME_LOAN_INTEREST("411000"),
    INCOME_FUNDING_INTEREST("412000"),
    INCOME_DISCOUNT_RECEIVED("413000"),
    ASSET_INVENTORY("103000"),
    EXPENSE_DISCOUNT_GIVEN("599001"),
    EQUITY_INITIAL_BALANCE("301000"),
    LIABILITY_RECEIPT_UNRECOGNIZED("200000"),
    INCOME_CASH_INTEREST("450000"),
    ASSET_CASH_ACCOUNT("101000"),
    ASSET_BANK_ACCOUNT("102000"),
    LIABILITY_ACCOUNT_PAYABLE("201000"),
    LIABILITY_FUNDING("202000"),
    LIABILITY_AGENT("203000"),
    EXPENSE_PRODUCTION("501000"),
    EXPENSE_ADMIN("502000"),
    EXPENSE_MARKETING("503000"),
    EXPENSE_FINANCE("504000"),
    EXPENSE_MAINTAINS("505000"),
    EXPENSE_OTHER("506000"),
    INCOME_OPERATION("430000"),
    INCOME_NON_OPERATION("450000");

    private final String code;

    FixedAccount(String code) {
        this.code = code;
    }

    public String code() {
        return code;
    }

    /** Type derived from the first digit of the code (v2 derives type from the registry, D-L5). */
    public AccountType type() {
        return AccountType.fromAccountCode(code);
    }

    public static Optional<FixedAccount> ofCode(String code) {
        for (FixedAccount f : values()) {
            if (f.code.equals(code)) {
                return Optional.of(f);
            }
        }
        return Optional.empty();
    }

    public static boolean isFixedCode(String code) {
        return ofCode(code).isPresent();
    }
}
