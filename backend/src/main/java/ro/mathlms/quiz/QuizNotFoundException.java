package ro.mathlms.quiz;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** A quiz or quiz item does not exist for the given id. */
public class QuizNotFoundException extends DomainException {
    public QuizNotFoundException(String what, Long id) {
        super(HttpStatus.NOT_FOUND, "No " + what + " with id " + id);
    }
}
