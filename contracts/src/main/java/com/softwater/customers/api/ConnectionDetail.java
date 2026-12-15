package com.softwater.customers.api;

import java.util.UUID;

public record ConnectionDetail(ConnectionView connection, CustomerView customer, TariffView tariff,
                               String activeMeterSerial, UUID activeConnectedMeterId) {
}
