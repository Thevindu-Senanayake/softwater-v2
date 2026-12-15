package com.softwater.ledger.api;

import com.softwater.platform.api.money.Money;

/**
 * One side of a pair. Exactly one of debit/credit is positive; both zero is a "zero line". GENERAL book: a pair whose
 * both lines are zero is skipped (v1 ledger.repo.ts saveAll); a pair with only one zero line is rejected
 * (LEDGER_INVALID_POSTING, D-L8 with compat switch). AGENT book: zero amounts are accepted and stored (v1
 * agent-ledger.repo.ts saveAll does not skip; D-024). periodYear/periodMonth: used only when BOTH lines of the pair carry both
* values, otherwise the ledger uses "now" in the business zone for both lines (v1 hasFinancialPeriod rule).
 */
public record PostingLine(AccountRef account, boolean lending, Money debit, Money credit, String referenceId,
                          String remark, String customerName, String sourceTransactionNo, String sourceReferenceId,
                          Integer periodYear, Integer periodMonth, boolean operatorEntry, boolean reverse) {

    public static PostingLine debit(AccountRef account, boolean lending, Money amount, String referenceId, String remark) {
        return new PostingLine(account, lending, amount, Money.ZERO, referenceId, remark, null, null, null, null, null, false, false);
    }

    public static PostingLine credit(AccountRef account, boolean lending, Money amount, String referenceId, String remark) {
        return new PostingLine(account, lending, Money.ZERO, amount, referenceId, remark, null, null, null, null, null, false, false);
    }

    public PostingLine withPeriod(int year, int month) {
        return new PostingLine(account, lending, debit, credit, referenceId, remark, customerName, sourceTransactionNo,
                sourceReferenceId, year, month, operatorEntry, reverse);
    }

    public PostingLine withCustomerName(String name) {
        return new PostingLine(account, lending, debit, credit, referenceId, remark, name, sourceTransactionNo,
                sourceReferenceId, periodYear, periodMonth, operatorEntry, reverse);
    }

    public PostingLine withSource(String transactionNo, String referenceId) {
        return new PostingLine(account, lending, debit, credit, this.referenceId, remark, customerName, transactionNo,
                referenceId, periodYear, periodMonth, operatorEntry, reverse);
    }

    /** v1 isReverse=true line built explicitly by the caller (meter-reading reversal, meter-reading.service.ts:145-237). Stored as journal_line.is_reverse; same balance stream; no reversal marker. */
    public PostingLine asReversal() {
        return new PostingLine(account, lending, debit, credit, referenceId, remark, customerName, sourceTransactionNo,
                sourceReferenceId, periodYear, periodMonth, operatorEntry, true);
    }

    public PostingLine asOperatorEntry() {
        return new PostingLine(account, lending, debit, credit, referenceId, remark, customerName, sourceTransactionNo,
                sourceReferenceId, periodYear, periodMonth, true, reverse);
    }
}
