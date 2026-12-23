package com.softwater.platform.testfixtures;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import com.softwater.platform.api.org.*;

public final class FakeOrgInitializer implements OrgInitializer {
    private final String name;
    private final int order;
    public final List<UUID> calls = new ArrayList<>();

    public FakeOrgInitializer(String name, int order) {
        this.name = name;
        this.order = order;
    }

    @Override
    public String name() { return name; }

    @Override
    public int order() { return order; }

    @Override
    public void initialize(UUID orgId) { calls.add(orgId); }
}
