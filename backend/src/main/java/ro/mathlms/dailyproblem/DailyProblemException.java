package ro.mathlms.dailyproblem;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** A result that does not fit the student's problem of the day; the message is shown as is (Romanian). */
public class DailyProblemException extends DomainException {

    public DailyProblemException(String message) {
        super(HttpStatus.CONFLICT, message);
    }
}
