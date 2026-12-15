package com.softwater.identity.api;

import java.util.UUID;

public interface OrgQuery {
    record OrgView(UUID id, String code, String name, String nameSinhala, String smsName, String address,
                   String addressSinhala, String postalCode, String telephoneNumber, String mobileNumber, Integer packageId) {
    }

    record OrgSettings(boolean mustChargeForNewConnections, boolean enableMigration,
                       boolean requireMobileNumberInConnectionForm, boolean requireNicCustomerForm, boolean requireAddress) {
    }

    /** Throws NotFoundException. */
    OrgView getByCode(String code);

    OrgView getById(UUID orgId);

    /** v1 OrgService.getName. */
    String getName(UUID orgId);

    /** Cached (Caffeine, 60 s, evicted on OrgUpdated). */
    OrgSettings getSettings(UUID orgId);
}
