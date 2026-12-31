package ro.mathlms.quiz;

import ro.mathlms.content.SchoolClass;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * Teacher-side views of student attempts (the grading screen). Unlike {@link StudentQuizDtos}
 * these carry the correct answer and the barem — this is the ADMIN view.
 */
public final class AdminAttemptDtos {

    private AdminAttemptDtos() {
    }

    /** One row of the grading queue. */
    public record AdminAttemptSummaryDto(
            Long attemptId,
            Long quizId,
            String quizTitle,
            Long studentId,
            String studentName,
            QuizAttemptStatus status,
            Instant submittedAt,
            Integer score,
            int maxScore,
            String schoolClassName // the class the test is for; null = a test for every student
    ) {
        public static AdminAttemptSummaryDto from(QuizAttempt attempt, int maxScore) {
            SchoolClass schoolClass = attempt.getQuiz().getSchoolClass();
            return new AdminAttemptSummaryDto(
                    attempt.getId(),
                    attempt.getQuiz().getId(),
                    attempt.getQuiz().getTitle(),
                    attempt.getStudent().getId(),
                    attempt.getStudent().getFullName(),
                    attempt.getStatus(),
                    attempt.getSubmittedAt(),
                    attempt.getScore(),
                    maxScore,
                    schoolClass == null ? null : schoolClass.getName());
        }
    }

    /** One item of an attempt as the teacher reviews it. {@code itemId} is what the grade call needs. */
    public record AdminItemReviewDto(
            Long itemId,
            int position,
            QuizItemType type,
            String statement,
            int points,
            String barem,
            String selectedOptionText,
            String correctOptionText,
            Boolean correct,
            Integer awardedPoints,
            boolean photoUploaded,
            String teacherComment,
            String section, // the heading it sits under; null = none
            String image, // the picture under the statement: a version token for its URL, or null
            List<Long> photoIds, // S2: the pages of the answer, oldest first
            Map<Long, List<PhotoInk.Line>> photoInk, // what the teacher wrote on them, by photo id
            List<PartDtos.GradedPartDto> parts, // requirements a), b)... graded one by one; empty = none
            String selectedOptionLetter, // "a", "b"... as on the paper test; null = no answer / not a grilă
            String correctOptionLetter,
            // „De ce am greșit?" answered from the paper itself: the wrong option chosen (null = right, none, not a
            // grilă), the teacher's explanation of it and its lesson (null = not written), how many students of the
            // test are waiting for one on that option, and the typical mistake it is tagged with (V118; null = none).
            Long selectedOptionId,
            String mistake,
            ro.mathlms.enchapter.LessonLinks.LessonLinkDto mistakeLesson,
            int explanationRequests,
            Long misconceptionId,
            boolean teacherAudio, // the spoken comment is recorded (V139)
            Integer correctedPoints // what the student's correction of it earned (V142); null = not tried
    ) {
    }

    /** A whole attempt for grading: header + every item, in quiz order. */
    public record AdminAttemptDetailDto(
            Long attemptId,
            String quizTitle,
            String studentName,
            QuizAttemptStatus status,
            Instant submittedAt,
            Integer score,
            int maxScore,
            List<AdminItemReviewDto> items,
            String teacherComment, // on the whole paper
            Integer attemptsAllowed, // this student's limit at the test, their extra attempts included; null = no limit
            int attemptsUsed,        // the handed-in tests that count against it
            Integer focusLostCount,  // 3.4: how often the student left the running test; null = the test does not count it
            String paperVariant,     // 7.3: "A".."D" for a paper sheet (its barem's letters follow it); null = in the app
            Integer correctedScore   // the score with what the corrections earned (V142); null = nothing earned
    ) {
        public AdminAttemptDetailDto(Long attemptId, String quizTitle, String studentName, QuizAttemptStatus status,
                                     Instant submittedAt, Integer score, int maxScore, List<AdminItemReviewDto> items,
                                     String teacherComment, Integer attemptsAllowed, int attemptsUsed,
                                     Integer focusLostCount) {
            this(attemptId, quizTitle, studentName, status, submittedAt, score, maxScore, items, teacherComment,
                    attemptsAllowed, attemptsUsed, focusLostCount, null, null);
        }

        public AdminAttemptDetailDto(Long attemptId, String quizTitle, String studentName, QuizAttemptStatus status,
                                     Instant submittedAt, Integer score, int maxScore, List<AdminItemReviewDto> items,
                                     String teacherComment, Integer attemptsAllowed, int attemptsUsed) {
            this(attemptId, quizTitle, studentName, status, submittedAt, score, maxScore, items, teacherComment,
                    attemptsAllowed, attemptsUsed, null);
        }
    }
}
