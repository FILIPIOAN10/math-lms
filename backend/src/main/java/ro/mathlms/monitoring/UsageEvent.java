package ro.mathlms.monitoring;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Something that happened in the app (frontend lib/usage.ts), to be counted. Never who: the app sends no name. */
public record UsageEvent(@NotNull Name name, @Size(max = 300) String page) {

    public enum Name {
        PAGE_VIEW, TEST_STARTED, TEST_SUBMITTED, TEST_LEFT, PHOTO_REJECTED, TOUR_SKIPPED, TUTOR_OPENED,
        LESSON_CHECK
    }
}
