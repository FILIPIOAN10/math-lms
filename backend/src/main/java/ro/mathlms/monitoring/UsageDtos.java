package ro.mathlms.monitoring;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

public final class UsageDtos {

    /** The most events one request may carry. */
    static final int MAX_EVENTS = 20;

    private UsageDtos() {
    }

    public record UsageReport(@NotEmpty @Size(max = MAX_EVENTS) List<@NotNull @Valid UsageEvent> events) {
    }

    /** How many times people with this role opened this page. */
    public record PageUsageDto(String page, String role, long count) {
    }

    /** {@code pages}: the most opened first. The rest: how many times each thing happened, whoever did it. */
    public record UsageSummaryDto(int days, List<PageUsageDto> pages, long testsStarted, long testsSubmitted,
                                  long testsLeft, long photosRejected, long toursSkipped, long tutorOpened,
                                  long lessonChecks) {
    }
}
