package com.softwater.billing.api.event;

import com.softwater.platform.api.event.DomainEvent;
import com.softwater.platform.api.money.Money;
import java.time.Instant;
import java.util.UUID;

/**
 * Delivery ASYNC, outbox NO (phone numbers). Produced by BILLING after the reading, the bill close and the ledger posting
 * are done in the same transaction (05 listed customers as producer; corrected, D-010). Fields feed SMS template
 * METER_READING_BILL. billMonth 1..12. previousReading/currentReading/consumption are null when the reading was skipped.
 */
public record MeterReadingBilled(UUID eventId, UUID orgId, Instant occurredAt, String connectionId, String customerName,
                                 String mobileNumber1, String mobileNumber2, String fixedLineNumber, String orgSmsName,
                                 int billMonth, Money bfBalance, Money payments, Money debit, Money cfBalance,
                                 Integer previousReading, Integer currentReading, Integer consumption,
                                 Money consumptionCharge, Money fixedRental, Money totalDueBalance)
        implements DomainEvent {
}
