package ro.mathlms.quiz;

/**
 * One student's choice on one grilă of a paper that counts: what {@link QuizStatsService} counts per option, with how
 * sure the student said they were ({@code confidence} null = not said, or a timed test, where it is never asked).
 */
public record OptionChoice(Long attemptId, Long itemId, Long optionId, Boolean correct, Confidence confidence) {

    public OptionChoice(Long attemptId, Long itemId, Long optionId, Boolean correct) {
        this(attemptId, itemId, optionId, correct, null);
    }
}
