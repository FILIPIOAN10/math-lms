package ro.mathlms.quiz;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** A quiz-authoring rule was violated (e.g. a grilă without exactly one correct option). */
public class InvalidQuizException extends DomainException {
    public InvalidQuizException(String message) {
        super(HttpStatus.BAD_REQUEST, message);
    }

    /** For a kind of its own that answers another status. */
    protected InvalidQuizException(HttpStatus status, String message) {
        super(status, message);
    }
}
