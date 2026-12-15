package com.softwater.customers.api;

import java.util.UUID;

/** connectionId is the v1 business string id (text), also the ledger account code (DEV-5 of spec 03). */
public record ConnectionView(String connectionId, UUID orgId, String cusId, UUID tariffId, ActiveStatus status,
                             String mobileNumber1, String mobileNumber2, String fixedLineNumber, UUID postOfficeId,
                             UUID areaId, UUID stateId, UUID streetId, UUID valveId, UUID gnDivisionId,
                             UUID billingZoneId, String houseNumber, String houseName, int premisesNumber,
                             boolean isDefault) {
}
