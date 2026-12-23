package com.softwater.platform.api.numbering;

public enum DocType {
    INV(true, false),
    REC(true, false),
    VOU(true, false),
    PO(true, false),
    SO(true, false),
    GRN(true, false),
    SRN(true, false),
    FTV(true, false),
    MCN(true, false),
    SR(true, false),
    WO(true, false),
    JV(true, false),
    BILL(true, false),
    APC(true, false),
    VD(true, false),
    TKT(false, false),
    JE(false, false),
    CIF(false, false),
    EMP(false, false),
    SUP(false, false),
    ITM(false, true);

    private final boolean monthly;
    private final boolean national;

    DocType(boolean monthly, boolean national) {
        this.monthly = monthly;
        this.national = national;
    }

    public String prefix() { return name(); }

    public boolean monthly() { return monthly; }

    public boolean national() { return national; }
}
