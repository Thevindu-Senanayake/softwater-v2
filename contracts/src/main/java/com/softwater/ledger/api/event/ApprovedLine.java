package com.softwater.ledger.api.event;

import com.softwater.platform.api.money.Money;

/** One posted line of an approved operator entry. connection=true means accountCode is a connection id. */
public record ApprovedLine(String accountCode, boolean connection, Money debit, Money credit, String referenceId) {
}
