package com.softwater.customers.api.event;

import com.softwater.customers.api.PaymentMethod;
import com.softwater.platform.api.event.DomainEvent;
import com.softwater.platform.api.money.Money;
import java.time.Instant;
import java.util.UUID;

/**
 * Delivery SYNC, outbox no. Billing posts (v1 loan.service.ts:194-375): service charge, document charge and interest
 * (Dr connection lending / Cr INCOME_SERVICE_CHARGE / INCOME_DOCUMENT_CHARGE / INCOME_LOAN_INTEREST) when > 0; discount
 * (Dr EXPENSE_DISCOUNT_GIVEN / Cr connection lending) when > 0; principal Dr connection lending / Cr cash account
 * resolved from currentAssetAccountId via identity CashAccountQuery. remark = description combined with CHEQUE(chequeReference).
 */
public record LoanCreated(UUID eventId, UUID orgId, Instant occurredAt, UUID loanId, String loanCode, String connectionId,
                          String connectionName, Money loanAmount, Money discountAmount, Money interestAmount,
                          Money serviceCharge, Money documentCharge, UUID currentAssetAccountId,
                          PaymentMethod paymentMethod, String chequeReference, String remark, UUID actor)
        implements DomainEvent {
}
