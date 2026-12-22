package ro.mathlms.assignment;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** No assignment with that id. */
public class AssignmentNotFoundException extends DomainException {
    public AssignmentNotFoundException(String message) {
        super(HttpStatus.NOT_FOUND, message);
    }
}
