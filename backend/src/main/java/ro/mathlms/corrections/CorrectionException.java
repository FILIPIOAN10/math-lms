package ro.mathlms.corrections;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** Why this question cannot be corrected (any more), said to the student. */
public class CorrectionException extends DomainException {
    public CorrectionException(String message) {
        super(HttpStatus.CONFLICT, message);
    }
}
