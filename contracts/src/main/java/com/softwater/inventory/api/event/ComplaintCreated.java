package com.softwater.inventory.api.event;

import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;

/**
 * Delivery ASYNC, outbox NO (contains phone numbers; publishLocal). Contact data is in the payload so notifications needs
 * no customers dependency. Consumer is disabled by default (softwater.notifications.sms.complaint.enabled=false).
 */
public record ComplaintCreated(UUID eventId, UUID orgId, Instant occurredAt, long complaintId, String connectionId,
                               ComplaintType type, int categoryId, String customerName, String mobileNumber1,
                               String mobileNumber2, String orgSmsName) implements DomainEvent {
}
