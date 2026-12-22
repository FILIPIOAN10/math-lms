package ro.mathlms.auth;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.after;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;

/**
 * A session's whole life over real HTTP, with the cookies a browser would keep: the refresh token changes at every
 * use and the old one is dead, signing out everywhere (or on one other device) really ends the other device's
 * session, an idle or week-old session is closed by the server, and a password reset link works once, ends every
 * session and never says whether an account exists. Like the SPA, a device echoes its XSRF-TOKEN cookie on a write;
 * another site cannot, so it signs nobody out.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class SessionLifecycleIntegrationTest {

    private static final String PASSWORD = "parola-veche-1";
    private static final ObjectMapper JSON = new ObjectMapper();

    @LocalServerPort private int port;
    @Autowired private UserRepository users;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private StringRedisTemplate redis;
    @MockitoBean private EmailService emails;

    private String email;

    @BeforeEach
    void anActiveStudent() {
        email = "sesiune" + System.nanoTime() + "@scoala.ro";
        User user = User.registerLocal(email, "Elev Sesiune", passwordEncoder.encode(PASSWORD), Role.STUDENT);
        user.verifyEmail();
        user.approve(Role.STUDENT);
        users.save(user);
    }

    @Test
    void refreshChangesTheTokenAndTheOldOneIsRefused() {
        Device laptop = signedIn(PASSWORD);
        String first = laptop.refreshToken();

        HttpResponse<String> refreshed = laptop.post("/api/auth/refresh");
        assertThat(refreshed.statusCode()).isEqualTo(200);
        assertThat(laptop.refreshToken()).isNotEqualTo(first);
        assertThat(String.join("\n", refreshed.headers().allValues("Set-Cookie")))
                .contains(RefreshTokenService.REFRESH_COOKIE_NAME + "=", "HttpOnly", "Path=/api/auth", "SameSite=Lax");
        assertThat(laptop.get("/api/auth/me").statusCode()).isEqualTo(200);

        // A copy of the cookie taken before the refresh is worth nothing; the real browser goes on
        assertThat(new Device(first).post("/api/auth/refresh").statusCode()).isEqualTo(401);
        assertThat(laptop.post("/api/auth/refresh").statusCode()).isEqualTo(200);
    }

    @Test
    void refreshNeedsNoAccessCookieButNeedsARefreshOne() {
        Device onlyRefresh = new Device(signedIn(PASSWORD).refreshToken());
        assertThat(onlyRefresh.get("/api/auth/me").statusCode()).isEqualTo(401);
        assertThat(onlyRefresh.post("/api/auth/refresh").statusCode()).isEqualTo(200);
        assertThat(onlyRefresh.get("/api/auth/me").statusCode()).isEqualTo(200);

        assertThat(new Device(null).post("/api/auth/refresh").statusCode()).isEqualTo(401);
        assertThat(new Device("inventat").post("/api/auth/refresh").statusCode()).isEqualTo(401);
    }

    @Test
    void logoutEndsThisDeviceOnly() {
        Device laptop = signedIn(PASSWORD);
        Device phone = signedIn(PASSWORD);
        String laptopToken = laptop.refreshToken();

        assertThat(laptop.post("/api/auth/logout").statusCode()).isEqualTo(204);

        assertThat(laptop.get("/api/auth/me").statusCode()).as("the browser forgot its cookies").isEqualTo(401);
        assertThat(new Device(laptopToken).post("/api/auth/refresh").statusCode()).isEqualTo(401);
        assertThat(phone.post("/api/auth/refresh").statusCode()).isEqualTo(200);
    }

    @Test
    void logoutEverywhereEndsTheOtherDeviceAtOnceEvenWithItsAccessCookie() {
        Device laptop = signedIn(PASSWORD);
        Device phone = signedIn(PASSWORD);

        assertThat(laptop.post("/api/auth/logout-all").statusCode()).isEqualTo(204);

        assertThat(phone.get("/api/auth/me").statusCode()).as("its access cookie had not expired").isEqualTo(401);
        assertThat(phone.post("/api/auth/refresh").statusCode()).isEqualTo(401);
        assertThat(signedIn(PASSWORD).get("/api/auth/me").statusCode()).as("signing in again works").isEqualTo(200);
    }

    @Test
    void anotherSiteCannotSignAnyoneOut() {
        Device laptop = signedIn(PASSWORD);
        Device phone = signedIn(PASSWORD);
        String phoneSession = redis.opsForValue().get("refresh:token:" + phone.refreshToken());

        laptop.echoesCsrf = false; // the browser sends the cookies along, but another site cannot read one into the header
        assertThat(laptop.post("/api/auth/logout").statusCode()).isEqualTo(403);
        assertThat(laptop.post("/api/auth/logout-all").statusCode()).isEqualTo(403);
        assertThat(laptop.delete("/api/auth/sessions/" + phoneSession).statusCode()).isEqualTo(403);
        assertThat(laptop.post("/api/auth/activity").statusCode()).isEqualTo(403);
        assertThat(laptop.post("/api/auth/refresh").statusCode()).as("the SPA renews without the header").isEqualTo(200);

        assertThat(laptop.get("/api/auth/me").statusCode()).isEqualTo(200);
        assertThat(phone.post("/api/auth/refresh").statusCode()).isEqualTo(200);
    }

    @Test
    void oneOtherDeviceCanBeSignedOutAndOnlyByItsOwner() {
        Device laptop = signedIn(PASSWORD);
        Device phone = signedIn(PASSWORD);
        JsonNode sessions = JSON.readTree(laptop.get("/api/auth/sessions").body());
        assertThat(sessions).hasSize(2);
        String phoneSession = redis.opsForValue().get("refresh:token:" + phone.refreshToken());
        assertThat(sessions.valueStream().filter(s -> s.get("current").asBoolean()).map(s -> s.get("sessionId").asString()))
                .hasSize(1).doesNotContain(phoneSession);

        // Somebody else, who knows the id
        String owner = email;
        anActiveStudent();
        assertThat(signedIn(PASSWORD).delete("/api/auth/sessions/" + phoneSession).statusCode()).isEqualTo(401);
        email = owner;
        assertThat(phone.post("/api/auth/refresh").statusCode()).isEqualTo(200);

        assertThat(laptop.delete("/api/auth/sessions/" + phoneSession).statusCode()).isEqualTo(204);
        assertThat(phone.post("/api/auth/refresh").statusCode()).isEqualTo(401);
        assertThat(laptop.post("/api/auth/refresh").statusCode()).isEqualTo(200);
    }

    @Test
    void theServerClosesASessionLeftIdleAndOneAWeekOldHoweverBusy() {
        Device idle = signedIn(PASSWORD);
        age(idle, "lastUsedAt", Duration.ofMinutes(61));
        assertThat(idle.post("/api/auth/activity").statusCode()).isEqualTo(401);
        assertThat(idle.post("/api/auth/refresh").statusCode()).as("closed for good, not revived").isEqualTo(401);

        Device almost = signedIn(PASSWORD);
        age(almost, "lastUsedAt", Duration.ofMinutes(58));
        assertThat(almost.post("/api/auth/activity").statusCode()).isEqualTo(200);

        Device old = signedIn(PASSWORD);
        age(old, "createdAt", Duration.ofDays(7).plusMinutes(1));
        assertThat(old.post("/api/auth/refresh").statusCode()).isEqualTo(401);
    }

    @Test
    void aResetLinkWorksOnceAndEndsEverySession() {
        Device thief = signedIn(PASSWORD);
        String token = resetTokenFor(email);

        assertThat(reset(token, "parola-noua-22").statusCode()).isEqualTo(204);

        assertThat(thief.get("/api/auth/me").statusCode()).isEqualTo(401);
        assertThat(thief.post("/api/auth/refresh").statusCode()).isEqualTo(401);
        assertThat(login(PASSWORD).statusCode()).isEqualTo(401);
        assertThat(login("parola-noua-22").statusCode()).isEqualTo(200);

        assertThat(reset(token, "alta-parola-333").statusCode()).as("the same link again").isEqualTo(400);
        assertThat(login("parola-noua-22").statusCode()).as("and it changed nothing").isEqualTo(200);
    }

    @Test
    void aPasswordTooLongForBcryptIsRefusedAndTheLinkStillWorks() {
        String token = resetTokenFor(email);

        assertThat(reset(token, "ș".repeat(40)).statusCode()).as("80 bytes").isEqualTo(400);

        String longest = "ș".repeat(36);
        assertThat(reset(token, longest).statusCode()).as("72 bytes, the most BCrypt takes").isEqualTo(204);
        assertThat(login(longest).statusCode()).isEqualTo(200);
    }

    @Test
    void aResetTokenThatWasTamperedWithOrMeantForSomethingElseIsRefused() {
        String token = resetTokenFor(email);
        // The payload's last character changed: the signature no longer fits
        int dot = token.lastIndexOf('.');
        char changed = token.charAt(dot - 2) == 'A' ? 'B' : 'A';
        assertThat(reset(token.substring(0, dot - 2) + changed + token.substring(dot - 1), "parola-noua-22").statusCode())
                .isEqualTo(400);
        assertThat(new Device(null).get("/api/auth/verify-email?token=" + token).statusCode())
                .as("a reset link confirms no email").isEqualTo(400);
        assertThat(login(PASSWORD).statusCode()).isEqualTo(200);
    }

    @Test
    void forgotPasswordAnswersTheSameForAnUnknownEmailAndSendsNothing() {
        HttpResponse<String> known = new Device(null).post("/api/auth/forgot-password", Map.of("email", email));
        String nobody = "nimeni" + System.nanoTime() + "@scoala.ro";
        HttpResponse<String> unknown = new Device(null).post("/api/auth/forgot-password", Map.of("email", nobody));

        assertThat(unknown.statusCode()).isEqualTo(known.statusCode()).isEqualTo(200);
        assertThat(unknown.body()).isEqualTo(known.body());
        verify(emails, timeout(5000)).sendPasswordResetEmail(eq(email), any());
        verify(emails, after(500).never()).sendPasswordResetEmail(eq(nobody), any());
    }

    // --- helpers ---

    /** Asks for the reset email and takes the token out of it (it is written in the background). */
    private String resetTokenFor(String address) {
        assertThat(new Device(null).post("/api/auth/forgot-password", Map.of("email", address)).statusCode()).isEqualTo(200);
        ArgumentCaptor<String> token = ArgumentCaptor.forClass(String.class);
        verify(emails, timeout(5000)).sendPasswordResetEmail(eq(address), token.capture());
        return token.getValue();
    }

    private HttpResponse<String> reset(String token, String newPassword) {
        return new Device(null).post("/api/auth/reset-password", Map.of("token", token, "newPassword", newPassword));
    }

    private HttpResponse<String> login(String password) {
        return new Device(null).post("/api/auth/login", Map.of("email", email, "password", password));
    }

    private Device signedIn(String password) {
        Device device = new Device(null);
        assertThat(device.post("/api/auth/login", Map.of("email", email, "password", password)).statusCode()).isEqualTo(200);
        return device;
    }

    /** Moves one of the session's times into the past, as if the device had been left alone. */
    private void age(Device device, String field, Duration by) {
        String session = redis.opsForValue().get("refresh:token:" + device.refreshToken());
        redis.opsForHash().put("refresh:session:" + session, field, String.valueOf(Instant.now().minus(by).toEpochMilli()));
    }

    /** One browser: keeps the cookies it is given (drops the expired ones) and sends them back. */
    private final class Device {
        private final HttpClient http = HttpClient.newHttpClient();
        private final Map<String, String> cookies = new HashMap<>();
        private boolean echoesCsrf = true;

        Device(String refreshToken) {
            if (refreshToken != null) {
                cookies.put(RefreshTokenService.REFRESH_COOKIE_NAME, refreshToken);
            }
        }

        String refreshToken() {
            return cookies.get(RefreshTokenService.REFRESH_COOKIE_NAME);
        }

        HttpResponse<String> get(String path) {
            return send("GET", path, null);
        }

        HttpResponse<String> delete(String path) {
            return send("DELETE", path, null);
        }

        HttpResponse<String> post(String path) {
            return send("POST", path, null);
        }

        HttpResponse<String> post(String path, Object body) {
            return send("POST", path, body);
        }

        private HttpResponse<String> send(String method, String path, Object body) {
            HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                    .header("Content-Type", "application/json")
                    .method(method, body == null ? HttpRequest.BodyPublishers.noBody()
                            : HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(body)));
            if (!cookies.isEmpty()) {
                request.header("Cookie", String.join("; ",
                        cookies.entrySet().stream().map(c -> c.getKey() + "=" + c.getValue()).toList()));
            }
            if (echoesCsrf && cookies.containsKey("XSRF-TOKEN")) {
                request.header("X-XSRF-TOKEN", cookies.get("XSRF-TOKEN"));
            }
            try {
                HttpResponse<String> response = http.send(request.build(), HttpResponse.BodyHandlers.ofString());
                for (String cookie : response.headers().allValues("Set-Cookie")) {
                    String[] pair = cookie.split(";", 2)[0].split("=", 2);
                    if (cookie.contains("Max-Age=0")) {
                        cookies.remove(pair[0]);
                    } else {
                        cookies.put(pair[0], pair[1]);
                    }
                }
                return response;
            } catch (IOException e) {
                throw new IllegalStateException(method + " " + path, e);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException(method + " " + path, e);
            }
        }
    }
}
