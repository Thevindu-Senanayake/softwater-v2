package com.softwater.identity.testfixtures;

import java.util.HashMap;
import java.util.Map;

import com.softwater.identity.api.*;

public final class FakeSettingsQuery implements SettingsQuery {
    public final Map<String, Object> values = new HashMap<>();

    @Override
    public Object get(String key) { return values.get(key); }

    @Override
    public Object getFresh(String key) { return values.get(key); }
}
