package ro.mathlms.recap;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** A request or an imported file the collection cannot take (400), in Romanian for the screen. */
public class InvalidRecapException extends DomainException {
    public InvalidRecapException(String message) {
        super(HttpStatus.BAD_REQUEST, message);
    }
}
