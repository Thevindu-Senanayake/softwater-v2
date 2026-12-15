package com.softwater.platform.api.audit;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

public record AuditEntry(long id, UUID orgId, UUID actorId, String actorRole, String action, String entityType,
                         String entityId, Map<String, Object> details, String traceId, Instant occurredAt) {
}
