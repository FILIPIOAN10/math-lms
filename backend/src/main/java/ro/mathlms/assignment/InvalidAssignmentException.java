package ro.mathlms.assignment;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** The assignment breaks a rule (draft quiz, wrong class, deadline in the past...). */
public class InvalidAssignmentException extends DomainException {
    public InvalidAssignmentException(String message) {
        super(HttpStatus.BAD_REQUEST, message);
    }
}
