package com.softwater.platform.api.event;

import java.time.Instant;
import java.util.UUID;

/** Wire form of an event as stored in outbox.event and handed to ExternalEventSink. */
public record EventEnvelope(UUID eventId, UUID orgId, String eventType, int schemaVersion, Instant occurredAt,
                            String aggregateType, String aggregateId, String payloadJson, String traceId) {
}
