package com.softwater.customers.api;

import java.time.Instant;
import java.util.UUID;

/**
 * One row of ConnectionQuery.pageReport: everything v1 connection-report.service.ts getConnectionDirectory and
 * getConnectionBalances read from the connection and customer tables (D-078). customerName = v1 formatMemberName;
 * contactNumber = customer mobileNumber1, else mobileNumber2, else mobileNumber3; nicNumber = newNic, else nic.
 */
public record ConnectionReportRow(String connectionId, String cusId, UUID tariffId, ActiveStatus status, Instant createdAt,
                                  int premisesNumber, String customerName, String contactNumber, String nicNumber,
                                  String mobileNumber1, String mobileNumber2, String fixedLineNumber, UUID postOfficeId,
                                  UUID areaId, UUID stateId, UUID streetId, String houseName, String houseNumber) {
}
