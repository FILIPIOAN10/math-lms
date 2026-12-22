package ro.mathlms.content;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** A uniqueness rule would be violated (e.g. two books with the same title in one class). */
public class DuplicateContentException extends DomainException {
    public DuplicateContentException(String message) {
        super(HttpStatus.CONFLICT, message);
    }
}
