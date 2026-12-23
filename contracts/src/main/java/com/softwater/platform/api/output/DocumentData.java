package com.softwater.platform.api.output;

import java.util.List;
import java.util.Map;
import java.util.UUID;

public record DocumentData(String type, UUID id, String ref, UUID orgId, String status,
                           List<String> marks, Map<String, Object> header,
                           Map<String, List<Map<String, Object>>> sections) {
}
