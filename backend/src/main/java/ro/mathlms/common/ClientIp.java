package ro.mathlms.common;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * The address a request came from: the rate limits count by it and „Dispozitive conectate” shows it. X-Forwarded-For is
 * believed only when told to, behind a proxy of ours that sets it (nginx in the production compose): anyone can write
 * that header, and with it pick a fresh rate limit or hide where a session was opened from.
 */
@Component
public class ClientIp {

    private final boolean trustForwardedFor;

    public ClientIp(@Value("${rate.limit.trust-x-forwarded-for:false}") boolean trustForwardedFor) {
        this.trustForwardedFor = trustForwardedFor;
    }

    public String of(HttpServletRequest request) {
        String forwardedFor = request.getHeader("X-Forwarded-For");
        if (trustForwardedFor && forwardedFor != null && !forwardedFor.isBlank()) {
            return forwardedFor.split(",")[0].trim();
        }
        return request.getRemoteAddr();
    }
}
