package ro.mathlms.quiz;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** A student tried to act on a quiz attempt that is not theirs. */
public class QuizAccessException extends DomainException {
    public QuizAccessException(String message) {
        super(HttpStatus.FORBIDDEN, message);
    }
}
