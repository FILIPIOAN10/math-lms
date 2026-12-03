package ro.mathlms.push;

/** Sends one encrypted Web Push payload and returns the push-service HTTP status. */
public interface PushSender {
    int send(PushSubscription subscription, String payload);
}
