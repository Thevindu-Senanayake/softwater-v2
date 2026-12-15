package com.softwater.identity.api.event;

import com.softwater.platform.api.event.DomainEvent;
import com.softwater.platform.api.money.Money;
import java.time.Instant;
import java.util.UUID;

/**
 * A cash/bank account, expense category or income account was created. Delivery SYNC in the creating transaction,
 * outbox no (publishLocal). Billing (AccountMasterListener) registers the ledger account and, for CASH_ACCOUNT with
 * openingBalance > 0, posts Dr account / Cr EQUITY_INITIAL_BALANCE with referenceId openingReferenceId and remark
 * "Opening Balance for " + accountName (v1 current-asset-account.service.ts:66-105). ledgerAccountType is the
 * AccountType code 1..5. subtype is the CurrentAssetAccountType / ExpenseCategoryType / IncomeCategoryType name.
 */
public record AccountDefined(UUID eventId, UUID orgId, Instant occurredAt, AccountMasterKind kind, UUID masterId,
                             String accountCode, String accountName, int ledgerAccountType, String subtype,
                             Money openingBalance, String openingReferenceId, UUID createdBy) implements DomainEvent {
}
