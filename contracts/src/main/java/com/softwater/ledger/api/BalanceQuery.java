package com.softwater.ledger.api;

import com.softwater.platform.api.money.Money;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Collection;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

public interface BalanceQuery {
    /** Balance stream selector: v1 isLending / isOld. */
    record Stream(boolean lending, boolean legacy) {
        public static final Stream NORMAL = new Stream(false, false);
        public static final Stream LENDING = new Stream(true, false);
    }

    record LastEntry(long lineId, String transactionLabel, String referenceId, Instant postedAt, Money debit, Money credit,
                     Money balance, boolean lending, boolean legacy, boolean reverse) {
    }

    record ConnectionBalance(Money normalBalance, Money lendingBalance) {
    }

    record PeriodOfReference(String referenceId, Long transactionNo, int year, int month) {
    }

    /** Key for batch reads: account code plus lending flag (legacy=false). */
    record AccountKey(String code, boolean lending) {
    }

    /** Balance after the newest line of a stream, and when it was posted. */
    record BalancePoint(Money balance, Instant postedAt, long lineId) {
    }

    /** v1 getPreviousMigratedBalance result. */
    record MigratedBalance(Money balance, Instant postedAt, String referenceId, long lineId) {
    }

    /** v1 getTheOutStandingAmountOfAccount result. */
    record OutstandingPoint(Money balance, Instant createdAt, long lineId) {
    }

    /** Current balance of one stream; Money.ZERO when the stream has no lines. */
    Money balance(UUID orgId, Book book, String accountCode, Stream stream);

    /** v1 getBalances: one entry per requested code that has lines in the stream; asOf = end of that day in the business zone. */
    Map<String, Money> balances(UUID orgId, Book book, Set<String> accountCodes, Stream stream, LocalDate asOf);

    /** v1 getConnectionBalance: normal = (lending=false), lending = (lending=true); both legacy=false. */
    ConnectionBalance connectionBalance(UUID orgId, String connectionCode);

    /** Newest line of the stream, optionally restricted by the reverse flag (null = no filter). */
    Optional<LastEntry> lastEntry(UUID orgId, Book book, String accountCode, Stream stream, Boolean reverse);

    /**
     * Batch read for bill runs: newest line per key in the stream (lending=key.lending, legacy=false). Keys without lines
     * are absent from the map. At most 2_000 keys per call (C-6; a bill-run chunk of 200 connections sends 400 keys). One statement.
     */
    Map<AccountKey, BalancePoint> latestBalances(UUID orgId, Book book, Collection<AccountKey> keys);

    /**
     * v1 ledger.repo.ts:45-72 getPreviousMigratedBalance: newest line (order id DESC) of accountCode=connectionCode whose
     * referenceId starts with "MI_BAL-" or "CMIG-", any sub-ledger, any legacy flag, restricted to createdAt strictly
     * before postedBefore when non-null.
     */
    Optional<MigratedBalance> migratedBalance(UUID orgId, String connectionCode, Instant postedBefore);

    /**
     * v1 ledger.repo.ts:192-201 getTheOutStandingAmountOfAccount, reproduced exactly (D-004, V-029): filter
     * (org, accountCode, lending=false), legacy rows INCLUDED, order createdAt DESC then id DESC. Used by billing penalty
     * (bill.service.ts:763-767), cash-transfer checks and last-entry compatibility.
     */
    Optional<OutstandingPoint> outstandingLegacyCompat(UUID orgId, String accountCode);

    /** Batch form of outstandingLegacyCompat: one statement, at most 2_000 codes (D-054); codes without lines are absent. */
    Map<String, OutstandingPoint> outstandingLegacyCompatBatch(UUID orgId, Collection<String> accountCodes);

    /** Balance of the newest line of a code plus the legacy flag of that line. */
    record BalanceWithLegacy(Money balance, boolean legacy) {
    }

    /**
     * v1 ledger.service.ts:128-188 getBalances with isLending=false and isOld=null (connection-balance report, D-078): all
     * rows of the code, legacy rows included, the balance is that of the newest line (id DESC) of the code that is not
     * after the end of asOf (business zone; null = no date limit); legacy is the isOld flag of the newest line of the code.
     * Codes without lines are absent. At most 2_000 codes per call (C-6). One statement.
     */
    Map<String, BalanceWithLegacy> balancesIncludingLegacy(UUID orgId, Set<String> accountCodes, LocalDate asOf);

    /** v1 getBalanceFromToOperationDate: SUM(debit)-SUM(credit) for periods in [from,to]; all streams; ZERO when none. */
    Money periodNet(UUID orgId, Book book, String accountCode, YearMonth from, YearMonth to);

    /** v1 getFinancialYearAndPeriod: first line matching referenceId OR transactionNo. */
    Optional<PeriodOfReference> periodOf(UUID orgId, String referenceId, Long transactionNo);
}
