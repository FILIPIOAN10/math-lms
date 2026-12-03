package ro.mathlms.quiz;

/**
 * Told when an attempt becomes GRADED, inside the grading transaction (like {@link SubmissionListener} on hand-in):
 * what it writes commits or rolls back with the grade.
 */
public interface GradedListener {
    void attemptGraded(QuizAttempt attempt);
}
