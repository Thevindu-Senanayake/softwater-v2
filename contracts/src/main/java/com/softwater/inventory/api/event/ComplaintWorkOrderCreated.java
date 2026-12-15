package com.softwater.inventory.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox no. */
public record ComplaintWorkOrderCreated(UUID eventId, UUID orgId, Instant occurredAt, long complaintId,
                                        String connectionId, ComplaintType type, int categoryId, String customerName,
                                        String mobileNumber1, String mobileNumber2, String orgSmsName)
        implements DomainEvent {
}
