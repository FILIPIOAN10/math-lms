package ro.mathlms.push;

import nl.martijndwars.webpush.Notification;
import nl.martijndwars.webpush.PushService;
import nl.martijndwars.webpush.Encoding;
import org.apache.http.client.config.RequestConfig;
import org.apache.http.client.methods.CloseableHttpResponse;
import org.apache.http.client.methods.HttpPost;
import org.apache.http.impl.client.CloseableHttpClient;
import org.apache.http.impl.client.HttpClients;
import org.bouncycastle.jce.provider.BouncyCastleProvider;

import java.security.GeneralSecurityException;
import java.security.Security;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

/**
 * The Web Push implementation. It is only configured when a complete VAPID keypair is present. The library signs and
 * encrypts the request; it is sent with our own client because the library's has no timeouts, and a push service that
 * stops answering would otherwise hold the outbox (and every email behind it) forever.
 */
public class WebPushSender implements PushSender {
    private static final int TTL_SECONDS = 24 * 60 * 60;
    /** Connect, wait for a pooled connection, and wait between bytes of the answer: each at most this long. */
    static final Duration DEFAULT_TIMEOUT = Duration.ofSeconds(10);
    private final PushService pushService;
    private final CloseableHttpClient http;

    public WebPushSender(PushProperties properties) {
        this(properties, DEFAULT_TIMEOUT);
    }

    WebPushSender(PushProperties properties, Duration timeout) {
        Security.addProvider(new BouncyCastleProvider());
        try {
            this.pushService = new PushService(properties.publicKey(), properties.privateKey(), properties.subject());
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("The configured VAPID keypair is invalid", e);
        }
        int millis = Math.toIntExact(timeout.toMillis());
        RequestConfig limits = RequestConfig.custom()
                .setConnectTimeout(millis)
                .setConnectionRequestTimeout(millis)
                .setSocketTimeout(millis)
                .build();
        this.http = HttpClients.custom().useSystemProperties().setDefaultRequestConfig(limits).build();
    }

    @Override
    public int send(PushSubscription stored, String payload) {
        try {
            Notification notification = new Notification(stored.getEndpoint(), stored.getP256dh(), stored.getAuth(),
                    payload.getBytes(StandardCharsets.UTF_8), TTL_SECONDS);
            // the same encoding the library's own send() uses
            HttpPost request = pushService.preparePost(notification, Encoding.AESGCM);
            try (CloseableHttpResponse response = http.execute(request)) {
                return response.getStatusLine().getStatusCode();
            }
        } catch (Exception e) {
            if (e instanceof InterruptedException) Thread.currentThread().interrupt();
            throw new IllegalStateException("Web Push delivery failed", e);
        }
    }
}
