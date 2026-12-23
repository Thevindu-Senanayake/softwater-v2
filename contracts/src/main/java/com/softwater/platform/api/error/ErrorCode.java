package com.softwater.platform.api.error;

/**
 * THE error-code catalogue (owner: spec 01; D-016). Status policy:
 * V1 codes keep the status v1 produced: 400 by default (libs/common/src/exceptions/error-with-code.exception.ts:18-19),
 * NOT_FOUND 404 (connection.service.ts:805), UNEXPECTED_ERROR 500. V2 codes use semantic statuses:
 * 400 malformed/validation, 401, 403, 404 missing, 409 state conflict, 422 business-rule violation, 429 rate limited, 501 not implemented.
 */
public enum ErrorCode {
    // ---- v1 (Error-code.enum.ts, 31 values) -------------------------------------------------------------------
    CANNOT_RECONNECT_SINCE_BALANCE_IS_POSITIVE(400, Origin.V1, "billing"),
    NOT_ENOUGH_CASH_TO_TRANSFER(400, Origin.V1, "billing"),
    CONNECTION_ALREADY_NOT_DISCONNECTED(400, Origin.V1, "customers"),
    CONNECTION_ALREADY_DISCONNECTED(400, Origin.V1, "customers"),
    CANNOT_FIND_ACCOUNT(400, Origin.V1, "ledger"),
    COMMITTEE_MEMBER_ALREADY_EXISTS(400, Origin.V1, "customers"),
    DUPLICATE_STOCK(400, Origin.V1, "inventory"),
    NOT_ENOUGH_STOCK(400, Origin.V1, "inventory"),
    NO_CONNECTION_WITH_CLOSED_BILLS(400, Origin.V1, "billing"),
    CANNOT_REVERSE_POSTED_RECEIPT(400, Origin.V1, "billing"),
    REVERSED_ALREADY(400, Origin.V1, "billing,inventory"),
    NO_PREVIOUS_METER_READING_FOUND(400, Origin.V1, "customers"),
    NO_OPEN_BILL(400, Origin.V1, "billing"),
    METER_NOT_FOUND(400, Origin.V1, "customers"),
    METER_NOT_ACTIVE(400, Origin.V1, "customers"),
    NOT_FOUND(404, Origin.V1, "platform"),
    DUPLICATE_TARIFF_NAME(400, Origin.V1, "customers"),
    BILL_IS_ALREADY_PROCESSING(400, Origin.V1, "billing"),
    EMAIL_ALREADY_EXIST(400, Origin.V1, "identity,customers"),
    UNEXPECTED_ERROR(500, Origin.V1, "platform"),
    CUSTOMER_ID_MUST_BE_SETUP_BY_ADMIN(400, Origin.V1, "customers"),
    CONNECTION_ID_MUST_BE_SETUP_BY_ADMIN(400, Origin.V1, "customers"),
    INSUFFICIENT_QTY_TO_RETURN(400, Origin.V1, "inventory"),
    ID_ALREADY_EXISTED(400, Origin.V1, "customers"),
    NO_AGENT_FOUND_FOR_GIVEN_AGENT_ID(400, Origin.V1, "billing"),
    NO_SUFFICIENT_SUBSCRIPTION_AMOUNT(400, Origin.V1, "billing"),
    NO_SUFFICIENT_CREDIT_AMOUNT(400, Origin.V1, "billing"),
    NO_TARIFF_FOUNT_FOR_GIVEN_ID(400, Origin.V1, "customers"),
    TASK_IS_ALREADY_FINISHED(400, Origin.V1, "notifications"),
    ALREADY_APPROVED(400, Origin.V1, "ledger"),
    ALREADY_EXISTS_NIC(400, Origin.V1, "customers"),
    // v1 InvalidOrgException (libs/common/src/exceptions/invalid-org.exception.ts), not part of the 31-value enum
    INVALID_ORG(400, Origin.V1, "platform"),

    // ---- v2 platform ----------------------------------------------------------------------------------------------
    VALIDATION_ERROR(400, Origin.V2, "platform"),
    ORIGIN_NOT_ALLOWED(400, Origin.V2, "identity"),
    UNAUTHENTICATED(401, Origin.V2, "platform"),
    FORBIDDEN(403, Origin.V2, "platform"),
    FORBIDDEN_ORG(403, Origin.V2, "platform"),
    CONCURRENT_MODIFICATION(409, Origin.V2, "platform"),
    CONFLICT(409, Origin.V2, "platform"),
    IDEMPOTENCY_KEY_REUSED(409, Origin.V2, "platform"),
    REQUEST_IN_PROGRESS(409, Origin.V2, "platform"),
    ROLE_IN_USE(409, Origin.V2, "identity"),
    HAS_CHILDREN(409, Origin.V2, "identity"),
    NOT_IMPLEMENTED(501, Origin.V2, "platform"),

    // ---- v2 ledger ------------------------------------------------------------------------------------------------
    LEDGER_UNBALANCED(422, Origin.V2, "ledger"),
    LEDGER_PERIOD_CLOSED(409, Origin.V2, "ledger"),
    LEDGER_IDEMPOTENCY_CONFLICT(409, Origin.V2, "ledger"),
    LEDGER_ALREADY_REVERSED(409, Origin.V2, "ledger"),
    LEDGER_INVALID_POSTING(422, Origin.V2, "ledger"),

    // ---- v2 customers ---------------------------------------------------------------------------------------------
    INVALID_READING_DIFFERENCE(422, Origin.V2, "customers"),
    TARIFF_NOT_FOUND(404, Origin.V2, "customers"),
    SAME_CUSTOMER(409, Origin.V2, "customers"),
    CUSTOMER_NOT_FOUND(404, Origin.V2, "customers"),
    CONNECTION_NOT_ACTIVE(409, Origin.V2, "customers"),
    INVALID_INSTALLMENT_COUNT(422, Origin.V2, "customers"),
    NO_TARIFF_RATES(422, Origin.V2, "customers"),

    // ---- v2 billing -----------------------------------------------------------------------------------------------
    RUN_HAS_CLOSED_BILLS(409, Origin.V2, "billing"),
    BILL_NOT_LATEST(409, Origin.V2, "billing"),

    // ---- v2 inventory ---------------------------------------------------------------------------------------------
    INVALID_PO_TRANSITION(409, Origin.V2, "inventory"),
    PO_NOT_CONVERTIBLE(409, Origin.V2, "inventory"),
    GRN_ALREADY_EXISTS(409, Origin.V2, "inventory"),
    STOCK_NOT_IN_GRN(422, Origin.V2, "inventory"),
    INVALID_QUANTITY(422, Origin.V2, "inventory"),
    COMPLAINT_STATE_UNDETERMINED(422, Origin.V2, "inventory"),
    INSTALLMENT_NOT_SCHEDULED(409, Origin.V2, "inventory"),
    INSTALLMENT_ALREADY_ADDED(409, Origin.V2, "inventory"),
    PRODUCT_IN_USE(409, Origin.V2, "inventory"),
    CATEGORY_IN_USE(409, Origin.V2, "inventory"),
    UNIT_IN_USE(409, Origin.V2, "inventory"),
    PRODUCT_NOT_FOUND(404, Origin.V2, "inventory"),
    CATEGORY_NOT_FOUND(404, Origin.V2, "inventory"),
    UNIT_NOT_FOUND(404, Origin.V2, "inventory"),
    SUPPLIER_NOT_FOUND(404, Origin.V2, "inventory"),
    PO_NOT_FOUND(404, Origin.V2, "inventory"),
    STOCK_NOT_FOUND(404, Origin.V2, "inventory"),
    EXPENSE_CATEGORY_NOT_FOUND(404, Origin.V2, "inventory"),
    OPERATION_MONTH_REQUIRED(422, Origin.V2, "inventory"),

    // ---- v2 notifications -----------------------------------------------------------------------------------------
    DELIVERY_NOT_DEAD(409, Origin.V2, "notifications"),

    // Platform and identity (spec 11)
    INTEGRATION_MISSING(409, Origin.V2, "platform"),
    ORG_CODE_EXHAUSTED(409, Origin.V2, "identity"),
    ORG_INITIALIZERS_MISSING(409, Origin.V2, "identity"),
    MOBILE_IN_USE(409, Origin.V2, "identity"),
    NIC_DUPLICATE_WARNING(409, Origin.V2, "identity"),
    UNSYNCED_READINGS(409, Origin.V2, "identity"),
    AGENCY_LINKED(409, Origin.V2, "identity"),
    REFRESH_RACE(409, Origin.V2, "identity"),
    SETTING_CHANGE_REFUSED(409, Origin.V2, "identity"),
    TICKET_LINKS_UNRESOLVED(409, Origin.V2, "identity"),
    DOCUMENT_NUMBER_EXHAUSTED(409, Origin.V2, "platform"),
    APP_NOT_ALLOWED(403, Origin.V2, "identity"),
    ACCOUNT_NOT_ACTIVATED(403, Origin.V2, "identity"),
    ACCOUNT_LOCKED(403, Origin.V2, "identity"),
    PASSWORD_CONFIRMATION_REQUIRED(403, Origin.V2, "platform"),
    SCOPE_VIOLATION(403, Origin.V2, "platform"),
    ORG_INACTIVE(403, Origin.V2, "identity"),
    OTP_INVALID(400, Origin.V2, "identity"),
    OTP_EXPIRED(400, Origin.V2, "identity"),
    SETTING_INVALID(400, Origin.V2, "identity"),
    OTP_RATE_LIMITED(429, Origin.V2, "identity");

    public enum Origin { V1, V2 }

    private final int httpStatus;
    private final Origin origin;
    private final String modules;

    ErrorCode(int httpStatus, Origin origin, String modules) {
        this.httpStatus = httpStatus;
        this.origin = origin;
        this.modules = modules;
    }

    public int httpStatus() {
        return httpStatus;
    }

    public Origin origin() {
        return origin;
    }

    /** Comma-separated names of the modules that raise the code. */
    public String modules() {
        return modules;
    }
}
