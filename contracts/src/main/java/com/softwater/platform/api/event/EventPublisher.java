package com.softwater.platform.api.event;

/**
 * Event publication port (single port for in-process and external delivery; replaces the OutboxWriter of spec 02).
 * Both methods require an active transaction (MANDATORY) except where noted.
 */
public interface EventPublisher {
    /**
     * Writes an outbox.event row in the CURRENT transaction and publishes the event to Spring listeners.
     * Plain listeners (EventListener) run inline in the publisher's transaction (SYNC contract);
     * ApplicationModuleListener listeners run after commit (ASYNC contract).
     */
    void publish(DomainEvent event);

    /**
     * Spring-only publication: no outbox row. Used for events that never leave the process
     * (the SYNC events of the catalogue marked outbox=no).
     */
    void publishLocal(DomainEvent event);
}
