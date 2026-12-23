package com.softwater.platform.api.attention;

public record AttentionItem(String kind, long count, String severity, String title, String link) {
}
