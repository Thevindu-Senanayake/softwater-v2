package com.softwater.platform.api.kernel;

import java.util.Locale;

public record Nic(String normalized, String canonical) {
    public Nic {
        if (!canonicalOf(normalized).equals(canonical)) {
            throw new IllegalArgumentException("Inconsistent NIC");
        }
    }

    public static Nic parse(String input) {
        if (input == null) throw new IllegalArgumentException("Missing NIC");
        String normalized = input.replace(" ", "").replace("-", "").toUpperCase(Locale.ROOT);
        return new Nic(normalized, canonicalOf(normalized));
    }

    private static String canonicalOf(String value) {
        if (value != null && value.matches("[0-9]{12}")) return value;
        if (value != null && value.matches("[0-9]{9}[VX]")) {
            return "19" + value.substring(0, 5) + "0" + value.substring(5, 9);
        }
        throw new IllegalArgumentException("Invalid NIC");
    }
}
