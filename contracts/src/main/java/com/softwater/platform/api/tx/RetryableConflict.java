package com.softwater.platform.api.tx;

import com.softwater.platform.api.error.ErrorCode;

/** Retry the entire command in a new transaction. Exhaustion maps to HTTP 409. */
public final class RetryableConflict extends RuntimeException {
    private final ErrorCode code;

    public RetryableConflict(ErrorCode code) {
        super(code.name());
        this.code = code;
    }

    public ErrorCode code() {
        return code;
    }
}
