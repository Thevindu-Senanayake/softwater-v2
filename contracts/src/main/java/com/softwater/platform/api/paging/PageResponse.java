package com.softwater.platform.api.paging;

import java.util.List;

/** v1 GetRequestReturn shape: { "count": total, "data": [...] }. */
public record PageResponse<T>(long count, List<T> data) {
    public PageResponse {
        data = data == null ? List.of() : List.copyOf(data);
    }
}
