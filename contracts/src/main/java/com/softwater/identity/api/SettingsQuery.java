package com.softwater.identity.api;

public interface SettingsQuery {
    Object get(String key);

    /** Mandatory transaction. Bypass caches and lock the value row for the decision. */
    Object getFresh(String key);
}
