package ro.mathlms.recap;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** What the teacher asks cannot be done in the collection's present state (409), in Romanian for the screen. */
public class RecapConflictException extends DomainException {
    public RecapConflictException(String message) {
        super(HttpStatus.CONFLICT, message);
    }
}
