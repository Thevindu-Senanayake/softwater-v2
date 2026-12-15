package com.softwater.platform.api.files;

import java.io.InputStream;
import java.net.URI;
import java.time.Duration;
import java.util.Optional;
import java.util.UUID;

/** Object-storage port (v1: Firebase Storage). Keys are namespaced by org: the adapter prefixes orgId/. */
public interface FileStorage {
    void put(UUID orgId, String key, String contentType, InputStream content, long contentLength);

    Optional<InputStream> get(UUID orgId, String key);

    void delete(UUID orgId, String key);

    /** Time-limited read URL; default TTL property softwater.storage.signed-url-ttl = PT15M (D-035). */
    URI signedUrl(UUID orgId, String key, Duration ttl);
}
