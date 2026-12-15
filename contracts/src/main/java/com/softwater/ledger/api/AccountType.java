package com.softwater.ledger.api;

/** v1 LedgerAccountTypeNumber (ledger-service/src/common/constants/ledger-account-types.ts). */
public enum AccountType {
    ASSETS(1), LIABILITY(2), EQUITY(3), INCOME(4), EXPENSE(5);

    private final int code;

    AccountType(int code) {
        this.code = code;
    }

    public int code() {
        return code;
    }

    public static AccountType ofCode(int c) {
        for (AccountType t : values()) {
            if (t.code == c) {
                return t;
            }
        }
        throw new IllegalArgumentException("unknown account type code " + c);
    }

    /** v1 operator-ledger-entry derived the type from the first digit of the account code. */
    public static AccountType fromAccountCode(String code) {
        return ofCode(code.charAt(0) - '0');
    }
}
