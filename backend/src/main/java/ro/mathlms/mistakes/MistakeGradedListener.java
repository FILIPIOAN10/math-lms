package ro.mathlms.mistakes;

import org.springframework.stereotype.Component;
import ro.mathlms.quiz.AttemptMode;
import ro.mathlms.quiz.GradedListener;
import ro.mathlms.quiz.QuizAttempt;

/** A graded test feeds the notebook, in the grading transaction: its wrong answers in, its right ones towards learned. */
@Component
public class MistakeGradedListener implements GradedListener {

    private final MistakeNotebookService notebook;

    public MistakeGradedListener(MistakeNotebookService notebook) {
        this.notebook = notebook;
    }

    @Override
    public void attemptGraded(QuizAttempt attempt) {
        if (attempt.getMode() == AttemptMode.PRACTICE) {
            return;
        }
        notebook.recordAttempt(attempt);
    }
}
