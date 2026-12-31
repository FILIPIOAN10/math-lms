package ro.mathlms.user;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * What a student's agreement (V127) opens and what its absence stops, asked by every module here. {@code required} is on
 * unless the school keeps the agreements outside the app ({@code CONSENT_REQUIRED=false}); then nothing is asked and
 * nothing is stopped.
 */
@ConfigurationProperties(prefix = "app.consent")
public record ConsentPolicy(boolean required) {

    /**
     * A student without the agreement: they sign in, but only the page that asks for it opens
     * ({@code JwtCookieAuthFilter}), nothing is sent to them and the nightly jobs leave them out. The same for a made-up
     * student of a demo class, whatever {@code required} says.
     */
    public boolean stops(User user) {
        return user.isDemo() || required && user.getRole() == Role.STUDENT && user.getConsentState() != ConsentState.GIVEN;
    }

    /** May an AI provider read this student's own photos and questions? Only with the separate agreement for that. */
    public boolean allowsAi(User student) {
        return !student.isDemo() && (!required || student.getConsentState() == ConsentState.GIVEN && student.isAiConsent());
    }
}
