package com.softwater.platform.api.installment;

import com.softwater.platform.api.money.Money;
import java.util.UUID;

public record InstallmentLine(UUID id, int number, InstallmentType type, Money amount, PostedStatus status,
                              boolean addToBill) {
}
