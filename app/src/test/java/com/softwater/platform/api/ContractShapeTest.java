package com.softwater.platform.api;

import com.softwater.platform.api.kernel.MobileNumber;
import com.softwater.platform.api.kernel.Nic;
import com.softwater.platform.api.numbering.DocType;
import com.softwater.platform.api.security.*;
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
}
