package com.softwater.platform.api.event;

/**
 * Port used by the outbox poller. v2.0 implementation: logging + counter. Phase 8: Debezium/Kafka adapter. Publishers
 * never change when the sink changes.
 */
public interface ExternalEventSink {
    void send(EventEnvelope envelope);
}
