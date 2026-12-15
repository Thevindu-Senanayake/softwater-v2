package com.softwater.billing.api.event;

import com.softwater.platform.api.event.DomainEvent;
import com.softwater.platform.api.money.Money;
import java.time.Instant;
import java.util.UUID;

/**
 * Delivery ASYNC, outbox NO (phone numbers; publishLocal). Replaces 04 ReceiptPosted and 05 PaymentReceived (one event).
 * Published after the receipt posting inside the receipt transaction; notifications handles it after commit.
 * balanceAfter = customer outstanding balance after the receipt (v1 sendReceiptPaymentSms: lastBalance - paidAmount).
 */
public record ReceiptPosted(UUID eventId, UUID orgId, Instant occurredAt, UUID receiptId, String receiptCode,
                            String connectionId, String customerName, String mobileNumber1, String mobileNumber2,
                            String fixedLineNumber, String orgSmsName, Money paidAmount, Money balanceAfter,
                            ReceiptChannel channel, UUID cashAccountId) implements DomainEvent {
}
