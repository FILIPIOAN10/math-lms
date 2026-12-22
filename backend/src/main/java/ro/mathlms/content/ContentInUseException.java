package ro.mathlms.content;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** The item still has content hanging off it, so deleting it would orphan or lose that content (→ 409). */
public class ContentInUseException extends DomainException {
    public ContentInUseException(String message) {
        super(HttpStatus.CONFLICT, message);
    }
}
