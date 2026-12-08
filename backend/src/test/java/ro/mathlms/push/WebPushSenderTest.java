package ro.mathlms.push;

import nl.martijndwars.webpush.Utils;
import org.bouncycastle.jce.ECNamedCurveTable;
import org.bouncycastle.jce.interfaces.ECPrivateKey;
import org.bouncycastle.jce.interfaces.ECPublicKey;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.ServerSocket;
import java.net.Socket;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.SecureRandom;
import java.security.Security;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

/**
 * A push service that takes the connection and never answers must not hold the outbox forever: the send gives up after
 * its timeout, and the outbox records a failed attempt and moves on to the next event (password resets, reminders).
 */
class WebPushSenderTest {

    private ServerSocket silent;
    private final List<Socket> accepted = new ArrayList<>();

    @BeforeAll
    static void provider() {
        Security.addProvider(new BouncyCastleProvider());
    }

    @AfterEach
    void close() throws IOException {
        for (Socket socket : accepted) socket.close();
        if (silent != null) silent.close();
    }

    @Test
    void gives_up_on_a_push_service_that_never_answers() throws Exception {
        silent = new ServerSocket(0);
        Thread acceptor = new Thread(() -> {
            try {
                while (!silent.isClosed()) accepted.add(silent.accept()); // accept, then say nothing
            } catch (IOException ignored) {
                // closed by the test
            }
        });
        acceptor.setDaemon(true);
        acceptor.start();

        WebPushSender sender = new WebPushSender(vapid(), Duration.ofMillis(500));
        PushSubscription subscription = subscription("http://127.0.0.1:" + silent.getLocalPort() + "/push/abc");

        long started = System.nanoTime();
        assertTimeoutPreemptively(Duration.ofSeconds(10), () ->
                assertThatThrownBy(() -> sender.send(subscription, "{\"title\":\"Test\"}"))
                        .isInstanceOf(IllegalStateException.class));
        assertThat(Duration.ofNanos(System.nanoTime() - started)).isLessThan(Duration.ofSeconds(5));
    }

    @Test
    void the_production_timeout_is_short() {
        assertThat(WebPushSender.DEFAULT_TIMEOUT).isLessThanOrEqualTo(Duration.ofSeconds(15));
    }

    private static PushProperties vapid() throws Exception {
        KeyPair keys = p256();
        String publicKey = base64Url(Utils.encode((ECPublicKey) keys.getPublic()));
        String privateKey = base64Url(Utils.encode((ECPrivateKey) keys.getPrivate()));
        return new PushProperties(true, publicKey, privateKey, "mailto:test@example.invalid");
    }

    private static PushSubscription subscription(String endpoint) throws Exception {
        String p256dh = base64Url(Utils.encode((ECPublicKey) p256().getPublic()));
        byte[] auth = new byte[16];
        new SecureRandom().nextBytes(auth);
        return new PushSubscription(1L, endpoint, p256dh, base64Url(auth), "test", Instant.now());
    }

    private static KeyPair p256() throws Exception {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("ECDH", BouncyCastleProvider.PROVIDER_NAME);
        generator.initialize(ECNamedCurveTable.getParameterSpec("prime256v1"), new SecureRandom());
        return generator.generateKeyPair();
    }

    private static String base64Url(byte[] bytes) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }
}
