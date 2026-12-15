package com.softwater.customers.api;

import com.softwater.platform.api.money.Money;
import com.softwater.platform.api.paging.PageRequest;
import com.softwater.platform.api.paging.PageResponse;
import java.util.Collection;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/** Agents, suppliers and customers for billing and inventory. Supplier id == supplier user id (customers.supplier.user_id). */
public interface PartyQuery {
    record AgentView(UUID userId, String agentCode, String agentSubscriptionCode, Money serviceCharge, Money commission,
                     Money creditLimit, String status, String name, String mobileNumber1, String mobileNumber2) {
    }

    record SupplierView(UUID userId, String accountCode, String name) {
    }

    record FundCategoryView(UUID id, String fundCode, String name) {
    }

    Optional<FundCategoryView> fundCategory(UUID orgId, UUID id);

    Map<UUID, FundCategoryView> fundCategories(UUID orgId, Collection<UUID> ids);

    Optional<CustomerView> customer(UUID orgId, String cusId);

    Map<String, CustomerView> customers(UUID orgId, Collection<String> cusIds);

    Optional<AgentView> agentByCode(UUID orgId, String agentCode);

    Optional<AgentView> agentByUserId(UUID orgId, UUID userId);

    Optional<SupplierView> supplier(UUID orgId, UUID supplierUserId);

    Map<UUID, SupplierView> suppliers(UUID orgId, Collection<UUID> supplierUserIds);

    /** For billing's withBalance facades. */
    PageResponse<AgentView> agents(UUID orgId, PageRequest page);

    PageResponse<SupplierView> suppliers(UUID orgId, PageRequest page);
}
