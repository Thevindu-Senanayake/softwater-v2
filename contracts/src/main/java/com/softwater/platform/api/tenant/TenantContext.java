package com.softwater.platform.api.tenant;

import java.time.ZoneId;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;

/**
 * Per-thread tenant scope. The organisation id is always a plain java.util.UUID (decision D-012); there is no OrgId type.
 *
 * <p>runAs semantics (normative, decision D-019). runAs(org, work): (1) pushes (org, platformScope=false) on the
 * thread-local stack; (2) if a transaction is active on the current thread it immediately executes
 * {@code select set_config('app.org_id', :org, true), set_config('app.scope', '', true)} on that transaction's
 * connection (transaction-local settings, so nothing leaks after commit/rollback); (3) every transaction begun while the
 * scope is active issues the same set_config as its first statement (TransactionSynchronization registered by the
 * platform transaction manager wrapper); (4) in finally the previous scope is popped and, if a transaction is still
 * active, the previous values are re-issued. TenantAwareDataSource additionally sets the session values at connection
 * checkout for statements run outside transactions. runAsPlatform behaves identically with app.org_id empty and
 * app.scope = 'ALL'.
 */
public interface TenantContext {
    Optional<UUID> currentOrg();

    /** Throws BusinessException(INVALID_ORG) when no organisation is in scope. */
    UUID requireOrg();

    boolean isPlatformScope();

    /** Empty outside an organization-set scope. */
    default Set<UUID> currentOrgSet() {
        return Set.of();
    }

    /**
     * As for runAs, restoring the previous scope even on failure. Single-org prototypes
     * cannot enforce set isolation and must reject the operation before invoking work.
     */
    default <T> T runAsOrgSet(Set<UUID> orgIds, Supplier<T> work) {
        throw new UnsupportedOperationException("Organization-set scope unavailable");
    }

    default void runAsOrgSet(Set<UUID> orgIds, Runnable work) {
        runAsOrgSet(orgIds, () -> {
            work.run();
            return null;
        });
    }

    /** Business time zone of the current organisation. v2.0: always BusinessClock.zone() (Asia/Colombo, D-033). */
    ZoneId zoneId();

    <T> T runAs(UUID orgId, Supplier<T> work);

    void runAs(UUID orgId, Runnable work);

    /** Cross-tenant scope. Call sites are an ArchUnit allow-list (01 s4.3 item 5). */
    <T> T runAsPlatform(Supplier<T> work);

    void runAsPlatform(Runnable work);
}
