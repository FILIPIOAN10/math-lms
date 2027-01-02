package ro.mathlms.tutor;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.time.Duration;

/**
 * The tutor ({@code app.tutor.*}): hints for a question, from the EN chapter pages only. Off unless switched on.
 * {@code timeout} must stay under nginx's 60 s, because the teacher waits for the answer. {@code studentEnabled} opens
 * the student's "Nu înțeleg…" box ({@link StudentTutorService}) - a separate switch, because there a pupil's own text
 * goes to the model provider; {@code studentDailyLimit} is how many questions each student may ask per day.
 */
@ConfigurationProperties(prefix = "app.tutor")
public record TutorProperties(
        @DefaultValue("false") boolean enabled,
        @DefaultValue("55s") Duration timeout,
        @DefaultValue("false") boolean studentEnabled,
        @DefaultValue("20") int studentDailyLimit
) {
}
