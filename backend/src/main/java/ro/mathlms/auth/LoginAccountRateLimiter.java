package ro.mathlms.auth;

import io.micrometer.core.instrument.MeterRegistry;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import ro.mathlms.common.ClientIp;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Locale;

/**
 * Ceilings on WRONG passwords, on top of the filter that counts every sign-in of an address (RateLimitConfig): one for
 * the account (credential stuffing comes from many addresses) and one for the address (a common password tried on many
 * accounts). Right passwords are free, so a class behind its school's one address gets in together.
 *
 * <p>A stranger who knows the admin's address cannot lock them out by sending requests, only by
 * guessing wrong {@link #MAX_FAILURES} times - and then only for {@link #WINDOW}, after which the counter expires. A
 * successful sign-in clears the account's count, never the address's: one's own account must not buy more guesses.
 *
 * <p>Redis sees keyed digests (key from {@link SecretKeys}), never the email or the address. Fail-closed: when
 * Redis cannot be read, {@link #requireNotBlocked} throws {@link LoginRateLimitUnavailableException} BEFORE the
 * password is checked, so "401 vs 500" can never become a password oracle.
 */
@Service
public class LoginAccountRateLimiter {

    static final int MAX_FAILURES = 10;
    static final Duration WINDOW = Duration.ofMinutes(15);
    /** A class makes some typos; about as many guesses as the old limit of 5 sign-ins a minute allowed. */
    static final int MAX_ADDRESS_FAILURES = 30;
    static final Duration ADDRESS_WINDOW = Duration.ofMinutes(5);
    private static final String PREFIX = "login-failures:";
    private static final String ADDRESS_PREFIX = "login-failures-address:";

    private final StringRedisTemplate redis;
    private final MeterRegistry meters;
    private final boolean enabled;
    private final byte[] key;
    private final ClientIp clientIp;

    public LoginAccountRateLimiter(StringRedisTemplate redis, MeterRegistry meters, SecretKeys keys, ClientIp clientIp,
                                   @Value("${rate.limit.enabled:true}") boolean enabled) {
        this.redis = redis;
        this.meters = meters;
        this.enabled = enabled;
        this.key = keys.loginPseudonyms();
        this.clientIp = clientIp;
    }

    /** Throws when this account or this address has had too many wrong passwords lately, or when that cannot be checked. */
    public void requireNotBlocked(String email, HttpServletRequest request) {
        if (!enabled) {
            return;
        }
        requireBelow(redisKey(email), MAX_FAILURES, WINDOW, "login-account");
        requireBelow(addressKey(request), MAX_ADDRESS_FAILURES, ADDRESS_WINDOW, "login-address");
    }

    private void requireBelow(String redisKey, int max, Duration window, String rule) {
        String value;
        Long ttl;
        try {
            value = redis.opsForValue().get(redisKey);
            ttl = value == null ? null : redis.getExpire(redisKey);
        } catch (RuntimeException e) {
            throw new LoginRateLimitUnavailableException(e);
        }
        if (value != null && parse(value) >= max) {
            meters.counter("rate_limit_blocked", "rule", rule).increment();
            long retryAfter = ttl == null || ttl <= 0 ? window.toSeconds() : ttl;
            throw new LoginRateLimitExceededException(retryAfter);
        }
    }

    /** Counts one wrong password; a window starts at its first failure. Best effort: Redis was readable a moment ago. */
    public void recordFailure(String email, HttpServletRequest request) {
        if (!enabled) {
            return;
        }
        count(redisKey(email), WINDOW);
        count(addressKey(request), ADDRESS_WINDOW);
    }

    private void count(String redisKey, Duration window) {
        try {
            Long count = redis.opsForValue().increment(redisKey);
            if (count != null && count == 1L) {
                redis.expire(redisKey, window);
            }
        } catch (RuntimeException ignored) {
            // The next attempt's requireNotBlocked fails closed if Redis is really gone.
        }
    }

    /** A right password: the account starts clean again. */
    public void recordSuccess(String email) {
        if (!enabled) {
            return;
        }
        try {
            redis.delete(redisKey(email));
        } catch (RuntimeException ignored) {
            // Harmless: the counter expires by itself.
        }
    }

    String redisKey(String email) {
        return PREFIX + digest(email);
    }

    String addressKey(HttpServletRequest request) {
        return ADDRESS_PREFIX + digest(clientIp.of(request));
    }

    private static long parse(String value) {
        try {
            return Long.parseLong(value);
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private String digest(String text) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            byte[] normalized = text == null ? new byte[0]
                    : text.strip().toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8);
            return HexFormat.of().formatHex(mac.doFinal(normalized));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HMAC-SHA256 unavailable", e);
        }
    }
}
