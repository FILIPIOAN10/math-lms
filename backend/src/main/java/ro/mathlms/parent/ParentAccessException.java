package ro.mathlms.parent;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/**
 * A parent asked for a student who is not their child, or an attempt that is not that child's.
 * One exception for "not yours" and "does not exist" so the answer never confirms that an id exists.
 */
public class ParentAccessException extends DomainException {
    public ParentAccessException(String message) {
        super(HttpStatus.FORBIDDEN, message);
    }
}
