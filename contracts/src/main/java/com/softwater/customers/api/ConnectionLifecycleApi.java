package com.softwater.customers.api;

import com.softwater.platform.api.money.Money;
import java.util.UUID;

/**
 * Billing's ReconnectConnectionUseCase (D-004) checks the ledger balance first, then calls reconnect. reconnect
 * publishes the SYNC event ConnectionReconnected inside the same transaction.
 */
public interface ConnectionLifecycleApi {
    record ReconnectResult(UUID reconnectId, String code, Money fee) {
    }

    void disconnect(UUID orgId, String connectionId, UUID actor);

    ReconnectResult reconnect(UUID orgId, String connectionId, UUID actor);
}
