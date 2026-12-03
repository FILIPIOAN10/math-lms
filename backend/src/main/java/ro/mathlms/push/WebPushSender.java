package ro.mathlms.push;

import nl.martijndwars.webpush.Notification;
import nl.martijndwars.webpush.PushService;
import org.apache.http.HttpResponse;
import org.bouncycastle.jce.provider.BouncyCastleProvider;

import java.security.GeneralSecurityException;
import java.security.Security;
import java.nio.charset.StandardCharsets;

/** The Web Push implementation. It is only configured when a complete VAPID keypair is present. */
public class WebPushSender implements PushSender {
    private static final int TTL_SECONDS = 24 * 60 * 60;
    private final PushService pushService;

    public WebPushSender(PushProperties properties) {
        Security.addProvider(new BouncyCastleProvider());
        try {
            this.pushService = new PushService(properties.publicKey(), properties.privateKey(), properties.subject());
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("The configured VAPID keypair is invalid", e);
        }
    }

    @Override
    public int send(PushSubscription stored, String payload) {
        try {
            Notification notification = new Notification(stored.getEndpoint(), stored.getP256dh(), stored.getAuth(),
                    payload.getBytes(StandardCharsets.UTF_8), TTL_SECONDS);
            HttpResponse response = pushService.send(notification);
            return response.getStatusLine().getStatusCode();
        } catch (Exception e) {
            if (e instanceof InterruptedException) Thread.currentThread().interrupt();
            throw new IllegalStateException("Web Push delivery failed", e);
        }
    }
}
