package com.softwater.platform.api.sms;

public interface SmsGateway {
    /** Refusals are results. Retry only known non-acceptance. Uncertain sends are permanent AMBIGUOUS failures. */
    SmsSendResult send(String clientRef, String sender, String mobile, String text, boolean unicode);
}
