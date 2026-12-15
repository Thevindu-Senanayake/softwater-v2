package com.softwater.ledger.api;

/**
 * Literal account codes used only in the AGENT book (v1 connection-receipt.service.ts:211,510;
 * subscription-receipt.service.ts:85; subscription-refund.service.ts:78). They are not in the fixed-account map and are
 * auto-registered on first use.
 */
public final class AgentBookAccounts {
    /** "Cash or Bank" account of the agent book. */
    public static final String CASH_OR_BANK = "102001";
    /** "Admin Account" of the agent book. */
    public static final String ADMIN_ACCOUNT = "199000";

    private AgentBookAccounts() {
    }
}
