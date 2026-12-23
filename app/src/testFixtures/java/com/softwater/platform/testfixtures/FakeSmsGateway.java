package com.softwater.platform.testfixtures;

import java.util.ArrayList;
import java.util.List;

import com.softwater.platform.api.sms.*;

public final class FakeSmsGateway implements SmsGateway {
    public record Send(String clientRef, String sender, String mobile, String text, boolean unicode) {}

    public final List<Send> sends = new ArrayList<>();
    public SmsSendResult result = new SmsSendResult(SmsSendResult.Status.ACCEPTED, null, null);

    @Override
    public SmsSendResult send(String clientRef, String sender, String mobile, String text, boolean unicode) {
        sends.add(new Send(clientRef, sender, mobile, text, unicode));
        return result;
    }
}
