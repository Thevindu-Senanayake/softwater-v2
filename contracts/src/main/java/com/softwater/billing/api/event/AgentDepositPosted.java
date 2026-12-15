package com.softwater.billing.api.event;

import com.softwater.platform.api.event.DomainEvent;
import com.softwater.platform.api.money.Money;
import java.time.Instant;
import java.util.UUID;

/** Delivery ASYNC, outbox NO (phone number). Replaces 05 AgentDepositReceived. balanceAfter = -(priorBalance - amount). */
public record AgentDepositPosted(UUID eventId, UUID orgId, Instant occurredAt, UUID depositId, String depositCode,
                                 String agentCode, String agentName, String contactNumber, String orgSmsName,
                                 Money paidAmount, Money balanceAfter) implements DomainEvent {
}
