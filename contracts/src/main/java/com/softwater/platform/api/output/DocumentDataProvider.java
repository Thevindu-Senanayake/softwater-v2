package com.softwater.platform.api.output;

import java.util.UUID;

public interface DocumentDataProvider {
    String type();

    /** Read in caller scope. Inaccessible documents are treated as absent. */
    DocumentData load(UUID orgId, UUID id);
}
