package com.softwater.platform.testfixtures;

import com.softwater.platform.api.error.ErrorCode;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import com.softwater.platform.api.numbering.*;

public final class FakeDocumentNumbers implements DocumentNumbers {
    private final Map<String, Integer> counters = new HashMap<>();
    private final java.util.function.Supplier<UUID> org;

    public FakeDocumentNumbers() {
        this(() -> new UUID(0, 0));
    }

    public FakeDocumentNumbers(java.util.function.Supplier<UUID> org) {
        this.org = org;
    }

    @Override
    public synchronized DocumentNumber allocate(DocType type, LocalDate documentDate) {
        String key = type.national() ? type.prefix() : org.get() + "/" + type.prefix();
        int next = counters.getOrDefault(key, 0) + 1;
        if (next > 9_999_999) throw new com.softwater.platform.api.error.BusinessException(ErrorCode.DOCUMENT_NUMBER_EXHAUSTED);
        counters.put(key, next);
        String standard = String.format(Locale.ROOT, "%s-%07d", type.prefix(), next);
        if (!type.monthly()) return new DocumentNumber(standard, null);
        String month = String.format(Locale.ROOT, "%04d%02d", documentDate.getYear(), documentDate.getMonthValue());
        int sequence = counters.merge(key + "/" + month, 1, Integer::sum);
        return new DocumentNumber(standard, String.format(Locale.ROOT, "%s-%s-%02d", month, type.prefix(), sequence));
    }
}
