package com.softwater.platform.api.installment;

import com.softwater.platform.api.money.Money;
import java.util.UUID;

/** Billing's instruction to the owning module: this installment was billed on billId (bill run runId). */
public record PostedInstallment(InstallmentKind kind, UUID parentId, String parentCode, String connectionId,
                                UUID installmentId, InstallmentType type, int number, Money amount, UUID billId) {
}
