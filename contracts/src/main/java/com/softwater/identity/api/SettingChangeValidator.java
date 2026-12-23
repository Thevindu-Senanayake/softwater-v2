package com.softwater.identity.api;

public interface SettingChangeValidator {
    /** Refuse invalid changes with SETTING_CHANGE_REFUSED in the caller's transaction. */
    void validate(String key, Object value);
}
