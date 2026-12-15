package com.softwater.identity.api;

/** v1 current-assets-account-type.enum.ts; derive with {@link #of(CashAccountType)} (getCurrentAssetAccountType). */
public enum CurrentAssetAccountType {
    CASH_ACCOUNT, BANK_ACCOUNT, INVENTORY;

    public static CurrentAssetAccountType of(CashAccountType t) {
        return switch (t) {
            case CASHIER, PRIMARY -> CASH_ACCOUNT;
            case SAVING, CURRENT, FIXED -> BANK_ACCOUNT;
        };
    }
}
