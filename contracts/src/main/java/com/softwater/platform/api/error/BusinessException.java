package com.softwater.platform.api.error;

import java.util.Map;
import java.util.Objects;

/** The single domain exception type (D-016). Rendered as problem+json with the v1 fields code/known/params. */
public class BusinessException extends RuntimeException {
    private final ErrorCode code;
    private final Map<String, Object> params;

    public BusinessException(ErrorCode code) {
        this(code, Map.of(), null);
    }

    public BusinessException(ErrorCode code, Map<String, Object> params) {
        this(code, params, null);
    }

    public BusinessException(ErrorCode code, Map<String, Object> params, Throwable cause) {
        super(code.name(), cause);
        this.code = Objects.requireNonNull(code, "code");
        this.params = params == null ? Map.of() : Map.copyOf(params);
    }

    public ErrorCode code() {
        return code;
    }

    public Map<String, Object> params() {
        return params;
    }

    public int httpStatus() {
        return code.httpStatus();
    }
}
