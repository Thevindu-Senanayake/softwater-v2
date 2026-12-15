package com.softwater.inventory.api;

import com.softwater.platform.api.money.Money;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** v1 InventoryServiceProxy.getGrnSummery, used by billing's supplier-voucher screens. */
public interface GrnSummaryApi {
    record GrnLine(UUID stockBatchId, UUID productId, String productCode, String productName, BigDecimal quantityOnHand,
                   BigDecimal initialQty, Money unitCost, Money totalCost, LocalDate expiryDate) {
    }

    record GrnSummary(UUID id, String grnCode, Money netAmount, Money returnedAmount, UUID supplierId,
                      String supplierName, Instant createdAt, List<GrnLine> lines) {
        public GrnSummary {
            lines = lines == null ? List.of() : List.copyOf(lines);
        }
    }

    /** At most 500 ids per call. lines is empty unless includeDetails. */
    List<GrnSummary> summaries(UUID orgId, Set<String> grnOrPoIds, boolean includeDetails);
}
