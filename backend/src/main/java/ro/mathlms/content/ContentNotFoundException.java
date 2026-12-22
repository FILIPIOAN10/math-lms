package ro.mathlms.content;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** A content entity (class, book, chapter, exercise) does not exist for the given id. */
public class ContentNotFoundException extends DomainException {
    public ContentNotFoundException(String what, Long id) {
        super(HttpStatus.NOT_FOUND, "No " + what + " with id " + id);
    }

    public ContentNotFoundException(String message) {
        super(HttpStatus.NOT_FOUND, message);
    }
}
