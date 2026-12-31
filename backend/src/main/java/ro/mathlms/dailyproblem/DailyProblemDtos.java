package ro.mathlms.dailyproblem;

import ro.mathlms.enchapter.EnChapterLinkDto;

import java.util.List;

/** What „Problema zilei” sends to the review page. */
public final class DailyProblemDtos {

    private DailyProblemDtos() {
    }

    /** {@code problem} null = none now: today's is done ({@code doneToday}), or there is none to give. */
    public record DailyProblemDto(boolean doneToday, ProblemDto problem) {
    }

    /**
     * The problem with its barem, which the page keeps closed until the student has solved it on paper: they grade
     * themself, so nothing is given away. {@code itemId} is set for a question of a test (its picture is served as every
     * question's), null for an exercise of the collection ({@code GET /api/quiz/daily-problem/{id}/image}).
     * {@code points} is null where the source has none: always for the collection, and for a problem with requirements
     * (each has its own).
     */
    public record ProblemDto(Long id, Long itemId,
                             boolean again, // they had it before and did not finish it
                             EnChapterLinkDto chapter, String statement, String image, Integer points, String solution,
                             List<ProblemPartDto> parts, List<String> hints,
                             String videoId) { // the explanation on video, shown with the barem; null = none
    }

    /** One requirement: a), b)... */
    public record ProblemPartDto(String label, Integer points, String statement, String solution) {
    }
}
