package ro.mathlms.content;

import java.util.Map;

/**
 * A plain delete of a class that still has books or tests of its own: refused (409), with how many of each a delete
 * {@code withContents} would take along, so the menu can ask a second, explicit time.
 */
public class ClassHasContentsException extends ContentInUseException {

    private final long books;
    private final long quizzes;

    public ClassHasContentsException(String message, long books, long quizzes) {
        super(message);
        this.books = books;
        this.quizzes = quizzes;
    }

    @Override
    public Map<String, String> headers() {
        return Map.of(SchoolClassController.BOOKS_HEADER, String.valueOf(books),
                SchoolClassController.QUIZZES_HEADER, String.valueOf(quizzes));
    }

    public long books() {
        return books;
    }

    public long quizzes() {
        return quizzes;
    }
}
