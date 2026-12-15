package com.softwater.platform.api.event;

/** Optional: lets the outbox store aggregate_type/aggregate_id; otherwise aggregate_type = eventType(), aggregate_id = eventId. */
public interface AggregateEvent extends DomainEvent {
    String aggregateType();

    String aggregateId();
}
