package com.softwater.ledger.api.spi;

import com.softwater.ledger.api.Book;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/** SPI consumed by ledger, implemented by billing (LedgerDirectoryAdapter; D-005). */
public interface LedgerDirectory {
    /** v1 authUserServiceProxy.getUsers. */
    Map<UUID, UserSummary> users(Set<UUID> ids);

    /** v1 formatMemberName(customer) for connection codes. */
    Map<String, String> connectionNames(UUID orgId, Set<String> connectionCodes);

    /** GENERAL: agentCode; AGENT: agentSubscriptionCode. */
    Optional<String> agentAccountCode(UUID orgId, UUID agentUserId, Book book);
}
