package com.softwater.customers.api;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

public interface ReadingQuery {
    /** Latest perConnection non-REVERSED readings per connection, newest first (created_at desc, id desc); one statement. */
    Map<String, List<ReadingView>> latestByConnection(UUID orgId, Collection<String> connectionIds, int perConnection);

    Optional<ReadingView> latestForConnection(UUID orgId, String connectionId);

    /** Non-REVERSED readings whose reference_id is in the set (bill codes). */
    List<ReadingView> byReferenceIds(UUID orgId, Collection<String> referenceIds);

    /**
     * v1 meter-reading.repo.ts:367-381 getLatestMeterReadingsByConnectionIds: newest reading value per connection with
     * created_at <= asOf (asOf null = no limit); reversed readings are NOT excluded (v1 quirk, D-078). Connections without
     * readings are absent. At most 2_000 ids (C-6). One statement.
     */
    Map<String, Integer> latestValuesAsOf(UUID orgId, Collection<String> connectionIds, java.time.Instant asOf);
}
