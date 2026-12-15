package com.softwater.platform.api.audit;

import java.util.Map;

/** Writes platform.audit_log in the caller's transaction; actor and traceId come from the context. */
public interface AuditLog {
    void record(String action, String entityType, String entityId, Map<String, Object> details);
}
