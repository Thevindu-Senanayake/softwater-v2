package com.softwater.ledger.api;

import java.util.List;

public record ChartNode(String name, boolean fixedAccount, AccountType type, String accountCode, boolean clickable,
                        List<ChartNode> children) {
    public ChartNode {
        children = children == null ? List.of() : List.copyOf(children);
    }
}
