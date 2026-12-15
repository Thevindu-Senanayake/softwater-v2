package com.softwater.ledger.api;

/**
 * Identifies an account. Registered automatically on first posting (ON CONFLICT DO NOTHING; never updated on the hot path).
 * name is a snapshot stored on each line (v1 accountName). For FIXED accounts name may be null: the ledger then uses the
 * catalogue name. subtype is the CurrentAssetAccountType or ExpenseCategoryType NAME, nullable.
 */
public record AccountRef(String code, AccountType type, String name, String subtype, boolean connection) {
    public AccountRef {
        if (code == null || code.isBlank()) {
            throw new IllegalArgumentException("account code is required");
        }
        if (type == null) {
            throw new IllegalArgumentException("account type is required");
        }
    }

    public static AccountRef fixed(FixedAccount fixed) {
        return new AccountRef(fixed.code(), fixed.type(), null, null, false);
    }

    /** A connection (water account); code is the v1 connection id. */
    public static AccountRef connection(String connectionId, String displayName) {
        return new AccountRef(connectionId, AccountType.ASSETS, displayName, null, true);
    }

    /** Lending leg of a connection: v1 posts it with isConnection=false (04 R9); stored per line as journal_line.is_connection (D-056). */
    public static AccountRef connectionLending(String connectionId, String displayName) {
        return new AccountRef(connectionId, AccountType.ASSETS, displayName, null, false);
    }

    public static AccountRef named(String code, AccountType type, String name) {
        return new AccountRef(code, type, name, null, false);
    }

    public static AccountRef typed(String code, AccountType type, String name, String subtype) {
        return new AccountRef(code, type, name, subtype, false);
    }
}
