package ro.mathlms.lessonflow;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * The lesson flow ({@code app.lesson-flow.*}). Off unless switched on: a lesson is written by the strongest model and
 * costs far more than any other AI call of the app. {@code corrections}: how many times a lesson with red claims is
 * sent back to the model before the teacher reads it; {@code dailyCallLimit}: calls to the model per day, for
 * everybody (one lesson takes two, and two more for each correction).
 */
@ConfigurationProperties(prefix = "app.lesson-flow")
public record LessonFlowProperties(
        @DefaultValue("false") boolean enabled,
        @DefaultValue("1") int corrections,
        @DefaultValue("12") int dailyCallLimit
) {
}
