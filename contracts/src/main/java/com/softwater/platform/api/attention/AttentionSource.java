package com.softwater.platform.api.attention;

import com.softwater.platform.api.security.UserPrincipal;
import java.util.List;

public interface AttentionSource {
    /** Only items visible within the principal's scope. */
    List<AttentionItem> items(UserPrincipal principal);
}
