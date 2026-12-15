package com.softwater.platform.api.id;

import java.util.concurrent.ThreadLocalRandom;

/**
 * Background-task identifier source (v1 libs/common/src/util/NotificationUtil.ts getTaskId: random integer in
 * [0, 1_000_000_000]). Lives in platform because billing, inventory and customers all create task ids and may not
 * depend on notifications.
 */
public final class TaskIds {
    public static final long MAX = 1_000_000_000L;

    private TaskIds() {
    }

    public static long next() {
        return ThreadLocalRandom.current().nextLong(0, MAX + 1);
    }
}
