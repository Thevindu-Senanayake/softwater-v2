package com.softwater.customers.api;

import java.util.UUID;

public record BillableConnection(String connectionId, String cusId, UUID tariffId, UUID billingZoneId,
                                 ActiveStatus status, int premisesNumber) {
}
