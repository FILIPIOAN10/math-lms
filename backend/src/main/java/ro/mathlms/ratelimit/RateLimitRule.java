package ro.mathlms.ratelimit;

import java.time.Duration;

/** One rule: at most {@code limit} requests per {@code window}, keyed by IP, user, or a token in the URL. */
public record RateLimitRule(String name, String method, String pathPattern, long limit, Duration window,
                            RateLimitKeyType keyType, boolean failClosed) {

    /** Existing/business routes retain fail-open behavior unless a rule explicitly requires the store. */
    public RateLimitRule(String name, String method, String pathPattern, long limit, Duration window,
                         RateLimitKeyType keyType) {
        this(name, method, pathPattern, limit, window, keyType, false);
    }
}
