package com.softwater.platform.api;

import com.softwater.platform.api.kernel.MobileNumber;
import com.softwater.platform.api.kernel.Nic;
import com.softwater.platform.api.numbering.DocType;
import com.softwater.platform.api.security.*;
import com.softwater.platform.api.error.ErrorCode;
import com.softwater.platform.api.event.DomainEvent;
import java.time.Instant;
import java.util.UUID;
import java.util.Arrays;
import java.util.Set;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class ContractShapeTest {
    @Test
    void rolesAreTheSevenOfDS303() {
        assertArrayEquals("SYSTEM_ADMINISTRATOR SUPERVISOR OBSERVER OPERATOR METER_READER MONITOR AGENT".split(" "),
                Arrays.stream(Role.values()).map(Enum::name).toArray());
        for (Role role : Role.values()) {
            var user = new UserPrincipal(null, "User", role, Set.of(Permission.ORG_READ),
                    null, null, null, AppKind.ADMIN_WEB, null, Set.of(), null);
            assertTrue(user.has(Permission.ORG_READ));
            assertFalse(user.hasAny(Permission.ORG_ADMIN));
            assertFalse(user.has(Permission.ORG_ADMIN));
        }
    }

    @Test
    void permissionCatalogueHasEveryAreaTriple() {
        String areas = """
                ORG USER SETTINGS SUPPORT_TICKET AUDIT MEMBERSHIP CUSTOMER CUSTOMER_LOOKUP
                CUSTOMER_MOBILE_AGENT CONNECTION PREMISES ZONE TARIFF EMPLOYEE COA JOURNAL PERIOD
                OPENING_BALANCE LEDGER_REPORT MONETARY_ACCOUNT FUND_TRANSFER CHEQUE BANK_RECONCILIATION
                INVOICE INSTALMENT_PLAN RECURRING_CHARGE RECEIPT CUSTOMER_ADVANCE SUPPLIER PURCHASE_ORDER
                GRN SRN PAYMENT_VOUCHER ITEM STOCK WAREHOUSE METER METER_READING BILL ACCOUNT_STATEMENT
                AGENCY AGENCY_PAYMENT AGENCY_TOPUP_REQUEST AGENCY_WALLET AGENCY_SUBSCRIPTION
                AGENCY_SUBSCRIPTION_REQUEST SERVICE_REQUEST WORK_ORDER ISSUE_CATEGORY NOTIFICATION REPORT
                DASHBOARD DOCUMENT_OUTPUT MIGRATION
                """;
        assertEquals(163, Permission.values().length);
        assertNotNull(Permission.READ_ERROR_STACK);
        for (String area : areas.strip().split("\\s+")) {
            for (String suffix : Set.of("_READ", "_WRITE", "_ADMIN")) {
                assertNotNull(Permission.valueOf(area + suffix));
            }
        }
    }

    @Test
    void confirmableActionsAreTheSixteen() {
        String actions = """
                BILL_GENERATION AGENCY_PAYMENT_CONFIRMATION AGENCY_ADVANCE_REFUND MONETARY_ACCOUNT_CREATE
                MONETARY_ACCOUNT_DEACTIVATE OPENING_BALANCE_POST FUND_TRANSFER MANUAL_JOURNAL_POST
                MANUAL_JOURNAL_REVERSE RECEIPT_REVERSAL PAYMENT_VOUCHER_REVERSAL EARLY_CHEQUE_CONFIRMATION
                MONTH_END_CLOSE YEAR_END_CLOSE ORG_DEACTIVATE ORG_REACTIVATE
                """;
        assertArrayEquals(actions.strip().split("\\s+"),
                Arrays.stream(ConfirmableAction.values()).map(Enum::name).toArray());
    }

    @Test
    void docTypesCarryMonthlyAndNationalFlags() {
        String[] names = "INV REC VOU PO SO GRN SRN FTV MCN SR WO JV BILL APC VD TKT JE CIF EMP SUP ITM".split(" ");
        assertEquals(names.length, DocType.values().length);
        for (int i = 0; i < names.length; i++) {
            DocType type = DocType.valueOf(names[i]);
            assertEquals(names[i], type.prefix());
            assertEquals(i < 15, type.monthly());
            assertEquals(type == DocType.ITM, type.national());
        }
    }

    @Test
    void nicOldMapsToCanonicalAndNewIsItself() {
        Nic old = Nic.parse("85340-0937 v");
        assertEquals("853400937V", old.normalized());
        assertEquals("198534000937", old.canonical());
        assertEquals(old.canonical(), Nic.parse("853400937X").canonical());
        Nic modern = Nic.parse(old.canonical());
        assertEquals(old.canonical(), modern.normalized());
        assertEquals(modern.normalized(), modern.canonical());
    }

    @Test
    void nicRejectsMalformed() {
        for (String bad : new String[]{null, "", "853400937", "853400937Z", "19853400093X"}) {
            assertThrows(IllegalArgumentException.class, () -> Nic.parse(bad));
        }
    }

    @Test
    void mobileNumberNormalisesLocalForm() {
        assertEquals("+94771234567", MobileNumber.parse("0771234567").e164());
        assertEquals(MobileNumber.parse("+94771234567"), MobileNumber.parse("0771234567"));
        assertThrows(IllegalArgumentException.class, () -> MobileNumber.parse("94771234567"));
    }

    @Test
    void newErrorCodesHaveTheirStatus() {
        checkCodes(409, "INTEGRATION_MISSING ORG_CODE_EXHAUSTED ORG_INITIALIZERS_MISSING MOBILE_IN_USE NIC_DUPLICATE_WARNING UNSYNCED_READINGS AGENCY_LINKED REFRESH_RACE SETTING_CHANGE_REFUSED TICKET_LINKS_UNRESOLVED DOCUMENT_NUMBER_EXHAUSTED");
        checkCodes(403, "APP_NOT_ALLOWED ACCOUNT_NOT_ACTIVATED ACCOUNT_LOCKED PASSWORD_CONFIRMATION_REQUIRED SCOPE_VIOLATION ORG_INACTIVE");
        checkCodes(400, "OTP_INVALID OTP_EXPIRED SETTING_INVALID");
        checkCodes(429, "OTP_RATE_LIMITED");
    }

    private static void checkCodes(int status, String names) {
        for (String name : names.split(" ")) {
            ErrorCode code = ErrorCode.valueOf(name);
            assertEquals(status, code.httpStatus(), name);
            assertEquals(ErrorCode.Origin.V2, code.origin(), name);
        }
    }

    @Test
    void identityEventsKeepTheEnvelope() throws ReflectiveOperationException {
        String names = "OrgCreated OrgUpdated OrgStatusChanged UserRegistered UserStatusChanged UserRoleChanged SessionRevoked SettingChanged SupportTicketStatusChanged OtpSmsSent";
        for (String name : names.split(" ")) {
            Class<?> type = Class.forName("com.softwater.identity.api.event." + name);
            assertTrue(type.isRecord());
            var fields = type.getRecordComponents();
            String[] components = Arrays.stream(fields).map(c -> c.getName()).toArray(String[]::new);
            assertArrayEquals(new String[]{"eventId", "orgId", "occurredAt"}, Arrays.copyOf(components, 3));
            if (name.equals("OtpSmsSent") || name.equals("UserRegistered")) {
                assertArrayEquals(name.equals("OtpSmsSent") ? new String[]{"userId", "purpose", "outcome"}
                        : new String[]{"userId", "mobile", "language"}, Arrays.copyOfRange(components, 3, fields.length));
            }
            Class<?>[] types = Arrays.stream(fields).map(c -> c.getType()).toArray(Class<?>[]::new);
            assertArrayEquals(new Class<?>[]{UUID.class, UUID.class, Instant.class}, Arrays.copyOf(types, 3));
            DomainEvent event = (DomainEvent) type.getDeclaredConstructor(types).newInstance(new Object[fields.length]);
            assertEquals(1, event.schemaVersion());
            assertEquals(new UUID(0, 0), event.orgId());
        }
    }
}
