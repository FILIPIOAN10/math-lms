package ro.mathlms.quiz;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** Students already have attempts on the quiz; deleting it would destroy their answers and grades (→ 409). */
public class QuizInUseException extends DomainException {
    public QuizInUseException(String message) {
        super(HttpStatus.CONFLICT, message);
    }
}
