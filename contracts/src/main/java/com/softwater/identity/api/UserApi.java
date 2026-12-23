package com.softwater.identity.api;

import com.softwater.platform.api.security.Role;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

public interface UserApi {
    record UserView(UUID id, UUID orgId, Role role, String name, String surname, String mobile,
                    String status, UUID adminUnitId, UUID agencyId, String language) {
    }

    Optional<UserView> find(UUID userId);

    List<UserView> findAll(Collection<UUID> userIds);

    Map<UUID, String> displayNames(Collection<UUID> userIds);

    /** Agency registration. MOBILE_IN_USE or NIC_DUPLICATE_WARNING on unconfirmed duplicates. */
    UserView createAgentUser(UUID orgId, UUID agencyId, String mobile, String name, String surname,
                             String nic, String language, boolean confirmDuplicateNic);

    /** Agency only. Revokes the user's sessions in the same transaction. */
    void setAgentUserStatus(UUID userId, String status, String reason);
}
