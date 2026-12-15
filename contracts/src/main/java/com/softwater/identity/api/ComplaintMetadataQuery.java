package com.softwater.identity.api;

import java.util.Collection;
import java.util.Map;
import java.util.UUID;

/** v1 MetaOrgServiceProxy.getComplaintSupportiveData. Missing ids are absent. */
public interface ComplaintMetadataQuery {
    /** Category ids are INTEGERS (v1 complaint-category.entity.ts:6 PrimaryGeneratedColumn increment); solution and work-order ids are uuid (complaint-solution.entity.ts:6, complaint-work-order-action.entity.ts:5). */
    record SupportiveData(Map<Integer, String> categoryNames, Map<UUID, String> solutionNames,
                          Map<UUID, String> workOrderActionNames) {
    }

    SupportiveData supportiveData(UUID orgId, Collection<Integer> categoryIds, Collection<UUID> solutionIds,
                                  Collection<UUID> workOrderActionIds);
}
