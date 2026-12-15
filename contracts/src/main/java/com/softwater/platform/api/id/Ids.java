package com.softwater.platform.api.id;

import java.security.SecureRandom;
import java.time.Clock;
import java.util.UUID;

/** UUID version 7 generator (time-ordered). Monotonic within one JVM. */
public final class Ids {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static long lastMillis = -1L;
    private static int counter = 0;

    private Ids() {
    }

    public static UUID newId() {
        return newId(Clock.systemUTC());
    }

    public static synchronized UUID newId(Clock clock) {
        long millis = clock.millis();
        if (millis <= lastMillis) {
            millis = lastMillis;
            counter++;
            if (counter > 0xFFF) {
                millis++;
                counter = RANDOM.nextInt(0x400);
            }
        } else {
            counter = RANDOM.nextInt(0x400);
        }
        lastMillis = millis;
        long msb = ((millis & 0xFFFFFFFFFFFFL) << 16) | 0x7000L | (counter & 0xFFFL);
        long lsb = (RANDOM.nextLong() & 0x3FFFFFFFFFFFFFFFL) | 0x8000000000000000L;
        return new UUID(msb, lsb);
    }
}
