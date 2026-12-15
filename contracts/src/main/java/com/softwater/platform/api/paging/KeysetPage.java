package com.softwater.platform.api.paging;

import java.util.List;

/** Keyset (cursor) page: { "data": [...], "nextCursor": opaque string or null on the last page }. */
public record KeysetPage<T>(List<T> data, String nextCursor) {
    public KeysetPage {
        data = data == null ? List.of() : List.copyOf(data);
    }
}
