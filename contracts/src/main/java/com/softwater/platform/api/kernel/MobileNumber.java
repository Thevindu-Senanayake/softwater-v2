package com.softwater.platform.api.kernel;

public record MobileNumber(String e164) {
    public MobileNumber {
        if (e164 == null || !e164.matches("[+]94[0-9]{9}")) {
            throw new IllegalArgumentException("Invalid mobile number");
        }
    }

    public static MobileNumber parse(String input) {
        return new MobileNumber(input != null && input.matches("0[0-9]{9}") ? "+94" + input.substring(1) : input);
    }
}
