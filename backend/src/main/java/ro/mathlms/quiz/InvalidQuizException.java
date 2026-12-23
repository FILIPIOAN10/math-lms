package ro.mathlms.quiz;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** A quiz-authoring rule was violated (e.g. a grilă without exactly one correct option). */
public class InvalidQuizException extends DomainException {
    /** The question sent is not one of the test's: only a page left open while the test changed asks for it. */
    static InvalidQuizException notInThisTest() {
        return new InvalidQuizException("Întrebarea nu e din acest test.");
    }

    public InvalidQuizException(String message) {
        super(HttpStatus.BAD_REQUEST, message);
    }

    /** For a kind of its own that answers another status. */
    protected InvalidQuizException(HttpStatus status, String message) {
        super(status, message);
    }
}
