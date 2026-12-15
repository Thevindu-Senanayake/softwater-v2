package com.softwater.ledger.api;

import java.util.Optional;
import java.util.UUID;

/**
 * Chart registry. Callers: ONLY billing (account-master and party-account listeners, OrgCreated listener; D-005).
 * Postings do not require prior registration (they upsert the AccountRef); registration gives the chart tree its
 * parent/leaf structure and display names.
 */
public interface AccountRegistryApi {
    /** Idempotent upsert on (orgId, book, code). parentCode links the chart tree (null = top level). */
    void register(UUID orgId, Book book, AccountRef ref, String parentCode, boolean leaf);

    void rename(UUID orgId, Book book, String code, String newName);

    /** Keeps history, hides from the chart. */
    void deactivate(UUID orgId, Book book, String code);

    /** Seeds the fixed accounts and the static chart skeleton for an organisation; idempotent; also done lazily by ChartOfAccountQuery. */
    void seedFixedAccounts(UUID orgId);

    Optional<AccountRef> find(UUID orgId, Book book, String code);
}
