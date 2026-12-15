package com.softwater.platform.api.task;

import com.softwater.platform.api.event.BackgroundTaskStatusChanged.TaskType;
import java.util.Map;
import java.util.UUID;

/**
 * SPI implemented by billing (WATER_BILL), inventory (INVOICE) and customers (FUND, LOAN, RECOVERY); discovered by
 * notifications (bean list injection) so notifications never imports a producer. The handler re-submits the stored
 * payload using the SAME taskId and publishes BackgroundTaskStatusChanged(PROCESSING).
 */
public interface TaskRetryHandler {
    TaskType taskType();

    void retry(UUID orgId, long taskId, Map<String, Object> storedPayload, UUID actor);
}
