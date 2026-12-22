package ro.mathlms.gdpr;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** An account that may not erase itself from inside the app (the teacher's); the message is shown as is. */
public class ErasureNotAllowedException extends DomainException {

    public ErasureNotAllowedException(String message) {
        super(HttpStatus.CONFLICT, message);
    }
}
