package com.softwater.ledger.api;

import com.softwater.platform.api.money.Money;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface StatementQuery {
    enum Mode { DEBIT, CREDIT }

    /** page is 1-based, pageSize 1..200 (D-017). */
    record Filter(UUID orgId, Book book, String accountCode, Instant from, Instant to, Mode mode, Boolean lending,
                  boolean ignoreLending, boolean withOther, boolean withDetailedRemark, boolean withAccountName,
                  int page, int pageSize) {
    }

    record OtherSide(String accountName, String accountCode, boolean lending, boolean fixedAccount, boolean connection,
                     String detailedRemark) {
    }

    record CreatedBy(UUID id, String displayName) {
    }

    record Row(long id, String transactionLabel, String referenceId, Instant postedAt, Instant createdAt, int accountType,
               String accountCode, String accountName, boolean fixedAccount, boolean connection, boolean lending,
               boolean reverse, boolean legacy, Money debit, Money credit, Money balance, String sourceTransactionNo,
               String customerName, int periodYear, int periodMonth, CreatedBy createdBy, String remark,
               String detailedRemark, OtherSide other) {
    }

    /** balance is null when no accountCode filter was given. */
    record Page(List<Row> data, long count, Money balance) {
    }

    Page statement(Filter filter);
}
