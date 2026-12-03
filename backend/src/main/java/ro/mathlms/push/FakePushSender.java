package ro.mathlms.push;

/** Local fallback when push is disabled; the handler will skip sending in this configuration. */
public class FakePushSender implements PushSender {
    @Override public int send(PushSubscription subscription, String payload) { return 201; }
}
