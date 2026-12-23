package com.softwater.platform.api.numbering;

import java.time.LocalDate;

public interface DocumentNumbers {
    /** Mandatory caller transaction. Rollback restores counters. Fails with DOCUMENT_NUMBER_EXHAUSTED. */
    DocumentNumber allocate(DocType type, LocalDate documentDate);
}
