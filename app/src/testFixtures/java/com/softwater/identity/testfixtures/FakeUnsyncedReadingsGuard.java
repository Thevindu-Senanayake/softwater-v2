package com.softwater.identity.testfixtures;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.softwater.identity.api.*;

public final class FakeUnsyncedReadingsGuard implements UnsyncedReadingsGuard {
    public final Map<UUID, List<DeviceReport>> reports = new HashMap<>();

    @Override
    public List<DeviceReport> check(UUID userId) { return reports.getOrDefault(userId, List.of()); }
}
