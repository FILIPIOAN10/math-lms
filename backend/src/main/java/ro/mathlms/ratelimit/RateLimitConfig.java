package ro.mathlms.ratelimit;

import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import ro.mathlms.common.ClientIp;

import java.time.Duration;
import java.util.Collections;
import java.util.List;

/**
 * The rule table — the ONE place that decides what is limited. Order matters: the first rule matching
 * (method + path) wins, so specific patterns go before broad ones. {@code rate.limit.enabled=false} empties the
 * list and turns the filter into a no-op (used by tests and by the local E2E suite, which logs in dozens of
 * times a minute from one IP).
 */
@Configuration
public class RateLimitConfig {

    @Bean
    public List<RateLimitRule> rateLimitRules(@Value("${rate.limit.enabled:true}") boolean enabled) {
        if (!enabled) {
            return Collections.emptyList();
        }
        Duration minute = Duration.ofMinutes(1);
        return List.of(
                // Brute force / enumeration targets: tight, per IP.
                // Roomy, since a school is one address and a class signs in together (ClassLoadTest). The strict part counts
                // only wrong passwords, per account and per address: auth/LoginAccountRateLimiter.
                new RateLimitRule("login", "POST", "/api/auth/login", 60, minute, RateLimitKeyType.IP, true),
                // 6-digit codes: on top of the 5 attempts per sign-in, a cap per IP.
                new RateLimitRule("two-factor", "POST", "/api/auth/2fa/verify", 10, minute, RateLimitKeyType.IP, true),
                new RateLimitRule("forgot-password", "POST", "/api/auth/forgot-password", 3, Duration.ofMinutes(15), RateLimitKeyType.IP, true),
                new RateLimitRule("reset-password", "POST", "/api/auth/reset-password", 5, Duration.ofMinutes(15), RateLimitKeyType.IP, true),
                new RateLimitRule("register", "POST", "/api/auth/register", 5, Duration.ofHours(1), RateLimitKeyType.IP, true),
                // The SPA refreshes silently on every 401, and a class that came in together does it together, every 15
                // minutes. The token is random, so there is nothing here to guess.
                new RateLimitRule("refresh", "POST", "/api/auth/refresh", 120, minute, RateLimitKeyType.IP, true),
                // Guessing the current password from a stolen session, and erasure requests that each send an email.
                new RateLimitRule("change-password", "POST", "/api/me/password", 5, Duration.ofMinutes(15), RateLimitKeyType.USER),
                // Guessing a 6-digit code from a stolen session: one budget for enable, disable and new recovery codes.
                new RateLimitRule("two-factor-manage", "POST", "/api/me/2fa/*", 5, Duration.ofMinutes(15),
                        RateLimitKeyType.USER, true),
                new RateLimitRule("messages-send", "POST", "/api/messages/conversations/*/messages", 30,
                        Duration.ofMinutes(10), RateLimitKeyType.USER, true),
                // Calendar clients poll their private feed without a signed-in LMS session.
                new RateLimitRule("calendar-feed", "GET", "/api/calendar/feed/*.ics", 120,
                        Duration.ofMinutes(1), RateLimitKeyType.TOKEN),
                // Each one emails an address the student typed: enough to correct a mistake, not to bother strangers.
                new RateLimitRule("consent-parent-request", "POST", "/api/consent/parent-request", 6, Duration.ofHours(1),
                        RateLimitKeyType.USER, true),
                // Guessing a parent's link; roomy, since a parents' meeting answers from one school address.
                new RateLimitRule("consent-link", "POST", "/api/public/consent/*", 120, Duration.ofMinutes(10),
                        RateLimitKeyType.IP, true),
                // Errors from browsers: a page sends 5 at most (lib/clientErrors.ts), and this bounds the log and the alert.
                new RateLimitRule("client-errors", "POST", "/api/public/client-errors", 30, Duration.ofMinutes(10),
                        RateLimitKeyType.USER, true),
                // Numbers about use: a page sends them every 10 seconds at most (lib/usage.ts), so 60 in 10 minutes and room
                // for a second tab. Fails open: counting is not worth refusing anything for.
                new RateLimitRule("usage", "POST", "/api/usage", 120, Duration.ofMinutes(10), RateLimitKeyType.USER),
                // „Spune-ne ce nu merge”: enough for a bad day, not to bury the admin.
                new RateLimitRule("feedback", "POST", "/api/feedback", 10, Duration.ofHours(1), RateLimitKeyType.USER),
                new RateLimitRule("gdpr-erase", "POST", "/api/users/gdpr/erase", 3, Duration.ofHours(1), RateLimitKeyType.USER),
                // Each one builds a whole account into a ZIP (or emails a link): bounded per person.
                new RateLimitRule("gdpr-export", "POST", "/api/users/gdpr/export", 5, Duration.ofHours(1), RateLimitKeyType.USER),
                // 7.1: a live session's 6-digit code, against guessing one of another class.
                new RateLimitRule("live-join", "POST", "/api/live/join", 10, minute, RateLimitKeyType.USER, true),
                // Expensive per-student write: the photo upload (image decoding + disk).
                new RateLimitRule("photo-upload", "POST", "/api/quiz/attempts/*/responses/*/photo", 20, minute, RateLimitKeyType.USER),
                // Each one is a paid AI call over a whole test: bounds the provider bill like the import's daily pages.
                new RateLimitRule("en-chapter-suggestions", "POST", "/api/admin/quizzes/*/en-chapter-suggestions", 30,
                        Duration.ofDays(1), RateLimitKeyType.USER),
                // Three paid model calls per question (the tutor's levels): a whole paper twice over, per teacher per day.
                new RateLimitRule("tutor-hints", "POST", "/api/admin/quiz-items/*/tutor-hints", 60,
                        Duration.ofDays(1), RateLimitKeyType.USER),
                // „De ce am greșit?": one paid tutor call per wrong option drafted, per teacher per day.
                new RateLimitRule("mistake-from-lessons", "POST", "/api/admin/quiz-options/*/mistake-from-lessons", 100,
                        Duration.ofDays(1), RateLimitKeyType.USER),
                // The student's AI box: the daily cap is in the database (StudentTutorService); this only stops a burst.
                new RateLimitRule("student-tutor", "POST", "/api/quiz/tutor/explain", 10,
                        Duration.ofMinutes(1), RateLimitKeyType.USER),
                // One paid call per wrong option: a whole paper's options, a few times over, per teacher per day.
                new RateLimitRule("mistake-suggestion", "POST", "/api/admin/quiz-options/*/mistake-suggestion", 100,
                        Duration.ofDays(1), RateLimitKeyType.USER)
        );
    }

    /**
     * Puts the filter in the servlet chain AFTER Spring Security (whose chain has a negative order), so the
     * SecurityContext is already populated when a USER-keyed rule asks who the caller is.
     */
    @Bean
    public FilterRegistrationBean<RateLimitFilter> rateLimitFilterRegistration(
            RedisRateLimitService service, List<RateLimitRule> rules, RateLimitPrincipalResolver principalResolver,
            ClientIp clientIp, MeterRegistry meterRegistry) {
        FilterRegistrationBean<RateLimitFilter> registration = new FilterRegistrationBean<>(
                new RateLimitFilter(service, rules, principalResolver, clientIp, meterRegistry));
        registration.setOrder(Ordered.LOWEST_PRECEDENCE);
        return registration;
    }
}
