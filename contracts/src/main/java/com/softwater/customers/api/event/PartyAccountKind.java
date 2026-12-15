package com.softwater.customers.api.event;

/** Which ledger account a PartyAccountChanged describes; billing maps each kind to Book and chart parent. */
public enum PartyAccountKind {
    CONNECTION, AGENT_LIABILITY, AGENT_SUBSCRIPTION, SUPPLIER, FUND_CATEGORY
}
