package com.softwater.customers.api;

import com.softwater.platform.api.paging.KeysetPage;
import java.util.Collection;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/** Read-only. Collection arguments are limited to 2_000 ids per call (IllegalArgumentException above). */
public interface ConnectionQuery {
    Optional<ConnectionView> find(UUID orgId, String connectionId);

    boolean exists(UUID orgId, String connectionId);

    /** Set-based, at most 4 statements. Missing ids are omitted. */
    Map<String, ConnectionDetail> getDetails(UUID orgId, Collection<String> connectionIds);

    /** v1 formatMemberName(customer) per connection; missing ids omitted. */
    Map<String, String> displayNames(UUID orgId, Collection<String> connectionIds);

    /** Keyset by (premises_number asc, id asc); limit 1..2000 (bound DEV-A04). */
    KeysetPage<BillableConnection> pageBillable(UUID orgId, BillableFilter filter, String cursor, int limit);

    ConnectionCounts counts(UUID orgId);

    /** Contact data, one lookup for connection, customer and customer user (D-065); missing ids omitted. */
    Map<String, ConnectionContact> contactDetails(UUID orgId, Collection<String> connectionIds);

    /**
     * Keyset by (premises_number asc, id asc); limit 1..2000 (DEV-A04). Backs billing's connection-report, bill-report and
     * agent-app facades (D-078). cursor null = first page.
     */
    KeysetPage<ConnectionReportRow> pageReport(UUID orgId, ConnectionReportFilter filter, String cursor, int limit);

    /** v1 connection.service.ts:141-167 counts without invoices and receipts; an unknown id yields zeros; facades call exists() first and answer 404 NOT_FOUND (v1 raised a TypeError, D-078). */
    ConnectionDocCounts documentCounts(UUID orgId, String connectionId);
}
