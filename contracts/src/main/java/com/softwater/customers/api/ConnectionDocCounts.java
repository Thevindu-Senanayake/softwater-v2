package com.softwater.customers.api;

/**
 * Counts of the customers-owned transaction documents of one connection (v1 connection.service.ts:141-167 minus
 * invoiceCount and receiptCount, which billing adds). Plain counts, no status filter; newConnectionsCount is 1 when the
 * connection has a connection payment, else 0 (D-078).
 */
public record ConnectionDocCounts(long loanCount, long fundCount, long recoveryCount, long concessionCount,
                                  long newConnectionsCount) {
}
