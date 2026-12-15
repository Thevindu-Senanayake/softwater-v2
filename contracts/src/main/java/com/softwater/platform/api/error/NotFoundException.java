package com.softwater.platform.api.error;

import java.util.Map;

/** Generic 404. Foreign-tenant resource ids are reported through this exception, never as 403 (D-018). */
public class NotFoundException extends BusinessException {
    public NotFoundException(String entity, Object id) {
        super(ErrorCode.NOT_FOUND, Map.of("entity", entity, "id", String.valueOf(id)));
    }
}
