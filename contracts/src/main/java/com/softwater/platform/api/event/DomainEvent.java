package com.softwater.platform.api.event;

import java.time.Instant;
import java.util.UUID;

/**
 * Base of every event. Concrete events are records whose FIRST THREE components are
 * (UUID eventId, UUID orgId, Instant occurredAt). schemaVersion defaults to 1 and is overridden when a payload changes
 * incompatibly. eventType() defaults to the simple class name and is the outbox event_type.
 */
public interface DomainEvent {
    UUID eventId();

    UUID orgId();

    Instant occurredAt();

    default int schemaVersion() {
        return 1;
    }

    default String eventType() {
        return getClass().getSimpleName();
    }
}
