package com.softwater.ledger.api;

import java.util.List;
import java.util.Set;
import java.util.UUID;

public interface ChartOfAccountQuery {
    List<ChartNode> tree(UUID orgId, Set<AccountType> types);
}
