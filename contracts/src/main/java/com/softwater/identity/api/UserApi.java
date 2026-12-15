package com.softwater.identity.api;

import com.softwater.platform.api.security.Role;
import java.util.Collection;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/** Used by customers (customer/agent/employee/supplier users), billing and inventory (display names). */
public interface UserApi {
    record CreateUser(UUID orgId, Role role, String name, String email, String mobileNumber1, String mobileNumber2,
                      String mobileNumber3, String fixedLineNumber, String address, UUID roleId, boolean isReader,
                      boolean sendInvite, String origin) {
    }

    record UpdateUser(String name, String email, String mobileNumber1, String mobileNumber2, String mobileNumber3,
                      String fixedLineNumber, String address, UUID roleId, Boolean isReader) {
    }

    record UserView(UUID id, UUID orgId, Role role, String name, String email, String mobileNumber1,
                    String mobileNumber2, String mobileNumber3, String fixedLineNumber, String address, UUID roleId,
                    boolean isReader) {
    }

    /** Creates IdP user (find-or-create by email), claims, DB row. Sends mail only when cmd.sendInvite. */
    UserView create(CreateUser cmd);

    UserView update(UUID userId, UpdateUser cmd);

    Optional<UserView> find(UUID userId);

    java.util.List<UserView> findAll(Collection<UUID> userIds);

    /** id to display name (v1 formatMemberName for users); missing ids are absent. */
    Map<UUID, String> displayNames(Collection<UUID> userIds);

    void sendPasswordReset(UUID userId, String origin);
}
