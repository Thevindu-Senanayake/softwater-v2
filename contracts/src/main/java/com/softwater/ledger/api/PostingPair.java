package com.softwater.ledger.api;

import com.softwater.platform.api.money.Money;

/** A balanced pair: debit(first)+debit(second) == credit(first)+credit(second). Either order allowed. */
public record PostingPair(PostingLine first, PostingLine second) {

    /** One side of a transfer: account plus sub-ledger flag (v1 isLending). */
    public record Leg(AccountRef account, boolean lending) {
        public static Leg normal(AccountRef account) {
            return new Leg(account, false);
        }

        public static Leg lending(AccountRef account) {
            return new Leg(account, true);
        }
    }

    /** Debit leg first, credit leg second, same amount, reference and remark. */
    public static PostingPair transfer(Leg debit, Leg credit, Money amount, String referenceId, String remark) {
        return new PostingPair(
                PostingLine.debit(debit.account(), debit.lending(), amount, referenceId, remark),
                PostingLine.credit(credit.account(), credit.lending(), amount, referenceId, remark));
    }
}
