package ro.mathlms.assignment;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** This quiz is already assigned to that class. */
public class AssignmentConflictException extends DomainException {
    public AssignmentConflictException(String message) {
        super(HttpStatus.CONFLICT, message);
    }
}
