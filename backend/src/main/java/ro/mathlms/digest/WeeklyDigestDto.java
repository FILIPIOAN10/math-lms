package ro.mathlms.digest;

import java.time.LocalDate;
import java.util.List;

/**
 * One week of one student, Monday to Sunday (Bucharest), as Monday's summary tells it: how much was worked (questions,
 * estimated minutes, days with work), the tests handed in and graded, the badges, homework missed, and the review
 * streak on Monday morning. {@code quiet} = nothing was done that week (the gentle version).
 */
public record WeeklyDigestDto(
        LocalDate weekStart,
        LocalDate weekEnd,
        String studentName,
        int questions,
        int minutes,
        int activeDays,
        int testsHandedIn,
        List<Grade> grades,
        List<String> badges,
        int homeworkMissed,
        int streak,
        boolean quiet
) {
    public record Grade(String quizTitle, int score, int maxScore) {
    }
}
