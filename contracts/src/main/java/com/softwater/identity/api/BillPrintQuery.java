package com.softwater.identity.api;

import java.util.List;
import java.util.UUID;

/** Name fixed to BillPrintQuery (04 used BillPrintSetupQuery; D-009). */
public interface BillPrintQuery {
    record Param(int index, String name, double x, double y, boolean enabled) {
    }

    record BillPrintView(int width, int height, double fontSize, List<Param> params) {
    }

    BillPrintView get(UUID orgId);
}
