package com.softwater.customers.api;

/**
 * Contact data of a connection for SMS and complaint screens (D-065). contactNumber is the customer's user
 * mobileNumber1 (v1 complaint contact details); mobileNumber1/2 and fixedLineNumber are the connection's own numbers.
 */
public record ConnectionContact(String connectionId, String customerName, String contactNumber, String mobileNumber1,
                                String mobileNumber2, String fixedLineNumber) {
}
