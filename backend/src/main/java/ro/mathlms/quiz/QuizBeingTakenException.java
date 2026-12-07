package ro.mathlms.quiz;

/**
 * A delete of a published test students are writing right now: refused (409), with how many attempts are open, so a
 * delete of several tests at once can offer to unpublish these first.
 */
public class QuizBeingTakenException extends QuizInUseException {

    private final long inProgress;

    public QuizBeingTakenException(String message, long inProgress) {
        super(message);
        this.inProgress = inProgress;
    }

    public long inProgress() {
        return inProgress;
    }
}
