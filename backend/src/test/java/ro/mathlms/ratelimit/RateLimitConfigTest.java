package ro.mathlms.ratelimit;

import org.junit.jupiter.api.Test;
import org.springframework.util.AntPathMatcher;

import java.time.Duration;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class RateLimitConfigTest {

    private final List<RateLimitRule> rules = new RateLimitConfig().rateLimitRules(true);

    /** Every button that spends money on a model answers to a daily limit per teacher. */
    @Test
    void aPaidMistakeSuggestionHasADailyLimitPerTeacher() {
        RateLimitRule rule = rules.stream()
                .filter(r -> r.method().equals("POST")
                        && new AntPathMatcher().match(r.pathPattern(), "/api/admin/quiz-options/7/mistake-suggestion"))
                .findFirst().orElseThrow();

        assertThat(rule.window()).isEqualTo(Duration.ofDays(1));
        assertThat(rule.keyType()).isEqualTo(RateLimitKeyType.USER);
    }

    /** The student's AI box has its daily cap in the database; the filter only stops a burst of questions. */
    @Test
    void theStudentsTutorBoxHasAPerMinuteLimitPerStudent() {
        RateLimitRule rule = rules.stream()
                .filter(r -> r.method().equals("POST")
                        && new AntPathMatcher().match(r.pathPattern(), "/api/quiz/tutor/explain"))
                .findFirst().orElseThrow();

        assertThat(rule.window()).isEqualTo(Duration.ofMinutes(1));
        assertThat(rule.keyType()).isEqualTo(RateLimitKeyType.USER);
    }

    /** „Propune din lecții" is a paid tutor call per option: a daily limit per teacher, like the other AI buttons. */
    @Test
    void aMistakeDraftFromTheLessonsHasADailyLimitPerTeacher() {
        RateLimitRule rule = rules.stream()
                .filter(r -> r.method().equals("POST")
                        && new AntPathMatcher().match(r.pathPattern(), "/api/admin/quiz-options/7/mistake-from-lessons"))
                .findFirst().orElseThrow();

        assertThat(rule.window()).isEqualTo(Duration.ofDays(1));
        assertThat(rule.keyType()).isEqualTo(RateLimitKeyType.USER);
    }

    /** With Redis down nobody may guess passwords or codes uncounted, but a student's photo must still go through. */
    @Test
    void withRedisDownSignInIsRefusedAndAStudentsPhotoIsNot() {
        for (String path : List.of("/api/auth/login", "/api/auth/2fa/verify", "/api/auth/forgot-password",
                "/api/auth/reset-password", "/api/auth/register", "/api/auth/refresh", "/api/me/2fa/disable")) {
            assertThat(rule(path).failClosed()).as(path).isTrue();
        }
        assertThat(rule("/api/quiz/attempts/5/responses/9/photo").failClosed()).isFalse();
    }

    private RateLimitRule rule(String path) {
        return rules.stream()
                .filter(r -> r.method().equals("POST") && new AntPathMatcher().match(r.pathPattern(), path))
                .findFirst().orElseThrow(() -> new AssertionError("no rule for " + path));
    }

    @Test
    void noRulesWhenSwitchedOff() {
        assertThat(new RateLimitConfig().rateLimitRules(false)).isEmpty();
    }
}
