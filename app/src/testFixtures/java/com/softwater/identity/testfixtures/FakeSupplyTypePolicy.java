package com.softwater.identity.testfixtures;

import java.util.HashSet;
import java.util.Set;

import com.softwater.identity.api.*;

public final class FakeSupplyTypePolicy implements SupplyTypePolicy {
    public final Set<SupplyType> available = new HashSet<>();

    @Override
    public boolean isAvailable(SupplyType type) { return available.contains(type); }
}
