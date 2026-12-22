package ro.mathlms.content;

/** How a class's own tests go when the class is deleted with everything; the quiz module does the deleting. */
public interface ClassTestRemoval {

    /** Deletes the test with its results; {@code evenWhileWritten}: also the attempts students have open right now. */
    void remove(Long quizId, boolean evenWhileWritten);
}
