package com.softwater.ledger.api;

/**
 * v1 LedgerServiceIdType with (prefix, digits) from getIdPrefixes/getNumericDigits (ledger-service-id-type.ts).
* UNRECOGNIZED_SETTLE_RECEIPT_ID keeps the LEADING SPACE of v1. digits = zero-pad width; codes longer than digits are
 * never truncated (D-L12).
 */
public enum ReferenceType {
    OPERATOR_LEDGER_ENTRY("OLE-", 4),
    VOUCHER_ID("VOU-", 4),
    INCOME_ID("INC-", 4),
    TRANSACTION_ID("", 4),
    AGENT_TRANSACTION_ID("", 4),
    RECEIPT_ID("REC-", 4),
    UNRECOGNIZED_SETTLE_RECEIPT_ID(" UN/REC-", 4),
    SUPPLIER_REFUND_ID("SUP_REF-", 3),
    AGENT_ID("203", 4),
    DEPOSIT_RECEIPT_ID("DEP-", 4),
    DEPOSIT_REFUND_RECEIPT_ID("REF_AGT-", 4),
    SUBSCRIPTION_RECEIPT_ID("SUB_REC-", 4),
    SUBSCRIPTION_RETURN_ID("REF_AGT_SUB", 0),
    BILL_CODE("INV-", 4),
    INTER_CASH_ACCOUNT_TRANSFER("IAT-", 4),
    CASH_ACCOUNT_INTEREST("INT_IN-", 4),
    /** v1 ConnectionServiceIdType (connection-service-id-type.ts:16-23,38-41,48-58): billing-owned documents; digits default 3. */
    FUND_VOUCHER("FNVOU-", 3),
    CREDIT_INVOICE_ID("CRINV-", 3),
    METER_READING_AND_BALANCE_MIGRATOR("MI_BAL-", 3);

    private final String prefix;
    private final int digits;

    ReferenceType(String prefix, int digits) {
        this.prefix = prefix;
        this.digits = digits;
    }

    public String prefix() {
        return prefix;
    }

    public int digits() {
        return digits;
    }

    public String format(long n) {
        String s = Long.toString(n);
        StringBuilder b = new StringBuilder(prefix);
        for (int i = s.length(); i < digits; i++) {
            b.append('0');
        }
        return b.append(s).toString();
    }
}
