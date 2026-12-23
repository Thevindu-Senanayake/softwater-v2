package com.softwater.platform.api.sms;

public record SmsSendResult(Status status, String providerMessageId, String errorCode) {
    public enum Status { ACCEPTED, RETRYABLE_FAILURE, PERMANENT_FAILURE }
}
