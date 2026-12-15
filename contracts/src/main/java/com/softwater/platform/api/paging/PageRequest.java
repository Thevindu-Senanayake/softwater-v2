package com.softwater.platform.api.paging;

import com.softwater.platform.api.error.BusinessException;
import com.softwater.platform.api.error.ErrorCode;
import java.util.Map;

/** v1 contract: query params page (1-based) and pageSize. Max pageSize 200 (D-017). */
public record PageRequest(int page, int pageSize) {
    public static final int MAX_PAGE_SIZE = 200;
    public static final int DEFAULT_PAGE_SIZE = 20;

    public PageRequest {
        if (page < 1 || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, Map.of("field", "page/pageSize"));
        }
    }

    public long offset() {
        return (long) (page - 1) * pageSize;
    }

    public int limit() {
        return pageSize;
    }
}
