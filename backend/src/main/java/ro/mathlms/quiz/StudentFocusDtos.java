package ro.mathlms.quiz;

import java.time.Instant;
import java.util.List;

/** Response DTOs of „Pe elevi": what each student of one test has to work on. */
public final class StudentFocusDtos {

    private StudentFocusDtos() {
    }

    /**
     * A chapter one student is weak at in this test: {@code earned} of {@code possible} points. {@code enChapterId} is
     * null when the questions point to a textbook chapter only (no EN page to open).
     */
    public record FocusTopicDto(Long enChapterId, String code, String title, int earned, int possible) {
    }

    /** A chapter of the whole class: {@code students} are under the bar there, {@code percent} of all its points earned. */
    public record ClassTopicDto(Long enChapterId, String code, String title, int students, int percent) {
    }

    /**
     * One student's paper that counts (their highest grade): the numbers of the questions where points were lost, with the
     * requirements when only some lost them ("III.1 b)"), and the chapters to work on, the weakest first.
     * {@code parentSeenAt} = when the parent confirmed they saw it (null = not yet).
     */
    public record StudentRowDto(Long studentId, String fullName, Long attemptId, int score,
                                List<String> missed, List<FocusTopicDto> focus, Instant parentSeenAt) {
    }

    /** Students weakest first; {@code classFocus} = where most of the class is weak. */
    public record QuizStudentsDto(Long quizId, int maxScore, List<StudentRowDto> students, List<ClassTopicDto> classFocus) {
    }
}
