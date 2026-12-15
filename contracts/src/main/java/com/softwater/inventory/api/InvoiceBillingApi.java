package com.softwater.inventory.api;

import com.softwater.platform.api.installment.InstallmentSource;
import com.softwater.platform.api.installment.InstallmentType;
import com.softwater.platform.api.installment.PostedInstallment;
import com.softwater.platform.api.money.Money;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

/**
 * v2 contract, superseded in 3.0 by slice 5's {@code InstalmentBilling} (spec 15 §4.6, IN5-01/IN5-07), which the
 * billing slice calls in each account's bill transaction; do not build 3.0 work against it.
 * Billing-facing side of invoice installments (D-003). markPosted/unpostByBills run in the caller's transaction
 * (MANDATORY).
 */
public interface InvoiceBillingApi {
    record PendingInstallment(UUID id, Money amount, InstallmentType type) {
    }

    /** Unsettled invoices (posted_amount below net_amount) of the connections with all installments; kind MATERIAL_ISSUE. */
    List<InstallmentSource> loadScheduled(UUID orgId, Collection<String> connectionIds);

    /** Sets installments POSTED with postedAt/billId/runId and adds amounts to invoice.posted_amount. */
    void markPosted(UUID orgId, UUID runId, Instant postedAt, List<PostedInstallment> installments);

    /** Back to SCHEDULE; invoice.posted_amount reduced. */
    void unpostByBills(UUID orgId, Collection<UUID> billIds);

    /** v1 getTotalLendingAmount (R-INV-24). maintenance: true = complaint invoices only, false = non-complaint, null = both. */
    Money totalPendingAmount(UUID orgId, String connectionId, Boolean maintenance);

    /** v1 SuperInstallmentService.addToBill (R-INV-23): INSTALLMENT_NOT_SCHEDULED / INSTALLMENT_ALREADY_ADDED. */
    void addInstallmentToBill(UUID orgId, UUID installmentId, UUID actor);

    /** v1 invoice.service.ts:67 count(orgId, connectionId): all invoices of the connection, no status filter (D-078). */
    long invoiceCount(UUID orgId, String connectionId);
}
