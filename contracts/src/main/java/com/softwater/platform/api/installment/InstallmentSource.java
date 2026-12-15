package com.softwater.platform.api.installment;

import com.softwater.platform.api.money.Money;
import java.util.List;
import java.util.UUID;

/**
 * One unsettled parent (loan, fund, concession, recovery, new-connection payment, invoice) with ALL its installments,
 * loaded set-based by the owning module (v2 contract; in 3.0 instalment billing is slice 5's {@code InstalmentBilling},
 * spec 15 §4.6).
 * parentStatus is the parent's own PostedStatus and is only meaningful for CONCESSION (null otherwise);
 * parentAdjustmentAmount is the concession amount (04 R9 concession rule) and ZERO for other kinds.
 */
public record InstallmentSource(InstallmentKind kind, UUID parentId, String parentCode, String connectionId,
                                Money netAmount, Money postedAmount, PostedStatus parentStatus,
                                Money parentAdjustmentAmount, List<InstallmentLine> installments) {
    public InstallmentSource {
        installments = installments == null ? List.of() : List.copyOf(installments);
    }
}
